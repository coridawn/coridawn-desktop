import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { auth } from "@indisoftpro/auth";
import { createSql, withUserTx, schema } from "@indisoftpro/db";
import {
  computePreCommitReconciliation,
  extractTallyCompanyProfileFromNodes,
  findNodes,
  parseXml,
  stageTallyBundle,
  stageTallyXml,
  tagText,
  type XmlNode,
} from "@indisoftpro/kernel";
import {
  detectTallyFlavor,
  TallyCircuitBreaker,
  TallySequentialQueue,
} from "@indisoftpro/services/tally-safety";
import {
  buildTallyCompanyCollectionXml,
  buildTallyCompanyObjectXml,
  buildTallyHandshakeXml,
  buildTallyTaxUnitCollectionXml,
  buildTallyTdlCollectionXml,
  fetchTallyVouchersChunked,
  postToTallyBridge,
  TALLY_SYNC_PHASES,
} from "@indisoftpro/services/tally-bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";

const tallyCircuitBreaker = new TallyCircuitBreaker({
  failureThreshold: 3,
  cooldownMs: 30_000,
});
const tallySequentialQueue = new TallySequentialQueue(200);

const requestSchema = z.object({
  action: z.enum(["handshake", "preview", "sync"]),
  host: z.string().trim().min(1).max(120).default("127.0.0.1"),
  port: z.coerce.number().int().min(1).max(65535).default(9000),
  companyName: z.string().trim().max(200).optional(),
  fromDate: z
    .string()
    .regex(/^\d{8}$|^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  toDate: z
    .string()
    .regex(/^\d{8}$|^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  selectedPhases: z.array(z.string()).optional(),
  linkActiveCompany: z.boolean().optional(),
});

function assertSafeLocalHost(host: string): string {
  const normalized = host.trim().toLowerCase();
  if (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1"
  ) {
    return `http://${normalized === "::1" ? "[::1]" : normalized}`;
  }
  throw new Error(
    "For security, direct Tally connections are restricted to loopback (127.0.0.1 / localhost). Use the Indisoftpro Bridge Relay for remote Tally servers.",
  );
}

async function tryPostTallyXmlNode(
  url: string,
  xmlBody: string,
  companyName?: string,
  timeoutMs = 8000,
): Promise<XmlNode | null> {
  try {
    const res = await postToTallyBridge({
      endpoint: url,
      xml: xmlBody,
      companyName,
      timeoutMs,
      maxAttempts: 1,
      breaker: tallyCircuitBreaker,
      queue: tallySequentialQueue,
    });
    return parseXml(res.text);
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  if (!isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request payload" },
      { status: 400 },
    );
  }

  const {
    action,
    host,
    port,
    companyName,
    fromDate,
    toDate,
    selectedPhases,
    linkActiveCompany,
  } = parsed.data;

  let baseUrl: string;
  try {
    baseUrl = `${assertSafeLocalHost(host)}:${port}`;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid host" },
      { status: 400 },
    );
  }

  if (action === "handshake") {
    try {
      const { text, latencyMs, serverHeader } = await postToTallyBridge({
        endpoint: baseUrl,
        xml: buildTallyHandshakeXml(companyName),
        companyName,
        timeoutMs: 10_000,
        maxAttempts: 2,
        breaker: tallyCircuitBreaker,
        queue: tallySequentialQueue,
      });
      const listRoot = parseXml(text);
      const listCompanyNodes = findNodes(listRoot, "COMPANY");
      const activeCompanyName =
        tagText(listRoot, "SVCURRENTCOMPANY")?.trim() || undefined;

      const taxUnitsRoot =
        companyName || activeCompanyName
          ? await tryPostTallyXmlNode(
              baseUrl,
              buildTallyTaxUnitCollectionXml(companyName ?? activeCompanyName),
              companyName ?? activeCompanyName,
              6_000,
            )
          : null;

      const seenNames: string[] = [];
      for (const node of listCompanyNodes) {
        const nm = tagText(node, "NAME")?.trim() || node.attrs["name"]?.trim();
        if (nm && !seenNames.includes(nm)) seenNames.push(nm);
      }

      const rootsForProfile: XmlNode[] = [
        listRoot,
        ...(taxUnitsRoot ? [taxUnitsRoot] : []),
      ];

      const companies = seenNames.map((name) => {
        const isCurrentTarget =
          name === (companyName ?? activeCompanyName) || seenNames.length === 1;
        const companyRoots: XmlNode[] = [
          listRoot,
          ...(isCurrentTarget && taxUnitsRoot ? [taxUnitsRoot] : []),
        ];
        const profile = extractTallyCompanyProfileFromNodes(companyRoots, {
          targetCompanyName: name,
          sourceFormat: "xml",
        });
        return {
          name,
          tradeName: profile.tradeName,
          gstin: profile.gstin,
          pan: profile.pan,
          gstRegistrationType: profile.gstRegistrationType,
          stateName: profile.stateName,
          stateCode: profile.stateCode,
          address: profile.address,
          pincode: profile.pincode,
          phone: profile.phone,
          email: profile.email,
          booksFrom: profile.booksBeginDate,
          startingFrom: profile.fyStart,
          guid:
            listCompanyNodes
              .find(
                (n) =>
                  (tagText(n, "NAME") ?? n.attrs["name"] ?? "").trim() === name,
              )
              ?.children.find((c) => c.name.toLowerCase() === "guid")
              ?.text.trim() || undefined,
        };
      });

      const version = detectTallyFlavor(text, serverHeader);
      const fallbackActive =
        companies.length === 0 && rootsForProfile.length > 0
          ? extractTallyCompanyProfileFromNodes(rootsForProfile, {
              targetCompanyName: activeCompanyName,
              sourceFormat: "xml",
            })
          : null;

      return NextResponse.json({
        connected: true,
        latencyMs,
        version,
        activeCompany:
          companies.find((c) => c.name === activeCompanyName) ??
          companies[0] ??
          (fallbackActive
            ? {
                name: fallbackActive.legalName,
                tradeName: fallbackActive.tradeName,
                gstin: fallbackActive.gstin,
                pan: fallbackActive.pan,
                gstRegistrationType: fallbackActive.gstRegistrationType,
                stateName: fallbackActive.stateName,
                stateCode: fallbackActive.stateCode,
                address: fallbackActive.address,
                pincode: fallbackActive.pincode,
                phone: fallbackActive.phone,
                email: fallbackActive.email,
                booksFrom: fallbackActive.booksBeginDate,
                startingFrom: fallbackActive.fyStart,
              }
            : null),
        companies,
      });
    } catch (err) {
      return NextResponse.json({
        connected: false,
        latencyMs: null,
        version: null,
        companies: [],
        activeCompany: null,
        error:
          err instanceof Error
            ? `Cannot connect to Tally on ${baseUrl} (${err.message}). Ensure TallyPrime / Tally.ERP 9 is open with F12 > Client/Server XML enabled on port ${port}, or upload an exported XML file.`
            : "Tally connection failed",
      });
    }
  }

  if (action === "preview") {
    try {
      const ledgerXml = buildTallyTdlCollectionXml({
        collectionName: "ISP_Ledgers",
        objectType: "Ledger",
        companyName,
      });
      const itemXml = buildTallyTdlCollectionXml({
        collectionName: "ISP_StockItems",
        objectType: "StockItem",
        companyName,
      });

      const ledgerRes = await postToTallyBridge({
        endpoint: baseUrl,
        xml: ledgerXml,
        companyName,
        timeoutMs: 12_000,
        maxAttempts: 2,
        breaker: tallyCircuitBreaker,
        queue: tallySequentialQueue,
      });
      const itemNode = await tryPostTallyXmlNode(
        baseUrl,
        itemXml,
        companyName,
        10_000,
      );

      const ledgerRoot = parseXml(ledgerRes.text);
      const ledgerNodes = findNodes(ledgerRoot, "LEDGER");
      const itemNodes = itemNode ? findNodes(itemNode, "STOCKITEM") : [];

      let totalClosingDr = new Decimal(0);
      let totalClosingCr = new Decimal(0);
      const sampleLedgers = ledgerNodes.slice(0, 5).map((node) => {
        const name =
          tagText(node, "NAME")?.trim() || node.attrs["name"]?.trim() || "—";
        const parent = tagText(node, "PARENT")?.trim() || "—";
        const closingRaw = tagText(node, "CLOSINGBALANCE")?.trim() || "0";
        return { name, parent, closingBalance: closingRaw };
      });

      for (const node of ledgerNodes) {
        const raw = (tagText(node, "CLOSINGBALANCE") ?? "0")
          .replace(/[^0-9.-]/g, "")
          .trim();
        if (!raw) continue;
        try {
          const d = new Decimal(raw);
          if (d.isNegative()) totalClosingDr = totalClosingDr.plus(d.abs());
          else totalClosingCr = totalClosingCr.plus(d);
        } catch {
          // ignore malformed numeric
        }
      }

      const sampleItems = itemNodes.slice(0, 5).map((node) => ({
        name:
          tagText(node, "NAME")?.trim() || node.attrs["name"]?.trim() || "—",
        unit: tagText(node, "BASEUNITS")?.trim() || "—",
        hsn: tagText(node, "HSNCODE")?.trim() || "—",
      }));

      return NextResponse.json({
        success: true,
        counts: {
          ledgers: ledgerNodes.length,
          stockItems: itemNodes.length,
        },
        trialBalanceChecksum: {
          totalDebits: totalClosingDr.toFixed(2),
          totalCredits: totalClosingCr.toFixed(2),
          difference: totalClosingDr.minus(totalClosingCr).abs().toFixed(2),
        },
        sampleLedgers,
        sampleItems,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to preview Tally company data",
        },
        { status: 502 },
      );
    }
  }

  // action === "sync": Sequential extraction using inline TDL collections
  try {
    const cleanFrom = fromDate ? fromDate.replace(/-/g, "") : "20260401";
    const cleanTo = toDate ? toDate.replace(/-/g, "") : "20270331";

    let linkedCompanyId: string | null = null;
    if (linkActiveCompany) {
      const resolved = await resolveTenant();
      if (resolved.ok) {
        linkedCompanyId = resolved.tenant.companyId;
      }
    }

    const activePhases =
      selectedPhases && selectedPhases.length > 0
        ? TALLY_SYNC_PHASES.filter(
            (p) => p.required || selectedPhases.includes(p.id),
          )
        : TALLY_SYNC_PHASES;

    const phaseLogs: Array<{
      id: string;
      label: string;
      status: "done" | "warning" | "error";
      latencyMs: number;
      staged: number;
      error?: string;
    }> = [];

    const extractedPayloads: Array<{
      logIdx: number;
      collection: string;
      xml: string;
    }> = [];

    for (const phase of activePhases) {
      if (phase.objectType === "Voucher") {
        try {
          const chunked = await fetchTallyVouchersChunked({
            endpoint: baseUrl,
            companyName,
            fromDate: cleanFrom,
            toDate: cleanTo,
            windowDays: 7,
            timeoutMs: 25_000,
            breaker: tallyCircuitBreaker,
            queue: tallySequentialQueue,
          });
          const logIdx = phaseLogs.length;
          for (const xmlChunk of chunked.xmlChunks) {
            extractedPayloads.push({
              logIdx,
              collection: "Voucher",
              xml: xmlChunk,
            });
          }
          phaseLogs.push({
            id: phase.id,
            label: `${phase.label} (${chunked.xmlChunks.length} slices)`,
            status: "done",
            latencyMs: chunked.totalLatencyMs,
            staged: 0,
          });
        } catch (vchErr) {
          const msg =
            vchErr instanceof Error ? vchErr.message : String(vchErr);
          phaseLogs.push({
            id: phase.id,
            label: phase.label,
            status: "warning",
            latencyMs: 0,
            staged: 0,
            error: msg,
          });
        }
        continue;
      }

      const requestXml = buildTallyTdlCollectionXml({
        collectionName: phase.collectionName,
        objectType: phase.objectType,
        companyName,
      });

      try {
        const res = await postToTallyBridge({
          endpoint: baseUrl,
          xml: requestXml,
          companyName,
          timeoutMs: 20_000,
          maxAttempts: phase.required !== false ? 2 : 1,
          breaker: tallyCircuitBreaker,
          queue: tallySequentialQueue,
        });
        const logIdx = phaseLogs.length;
        extractedPayloads.push({
          logIdx,
          collection: phase.objectType,
          xml: res.text,
        });
        phaseLogs.push({
          id: phase.id,
          label: phase.label,
          status: "done",
          latencyMs: res.latencyMs,
          staged: 0,
        });
      } catch (phaseErr) {
        const msg =
          phaseErr instanceof Error ? phaseErr.message : String(phaseErr);
        if (phase.required !== false && extractedPayloads.length === 0) {
          throw phaseErr;
        }
        phaseLogs.push({
          id: phase.id,
          label: phase.label,
          status: phase.required !== false ? "error" : "warning",
          latencyMs: 0,
          staged: 0,
          error: msg,
        });
      }
    }

    if (extractedPayloads.length === 0) {
      throw new Error(
        phaseLogs[0]?.error ||
          "Could not extract any data from the local Tally listener.",
      );
    }

    const profileRoots: XmlNode[] = [];
    if (companyName) {
      const objNode = await tryPostTallyXmlNode(
        baseUrl,
        buildTallyCompanyObjectXml(companyName),
        companyName,
        6_000,
      );
      if (objNode) profileRoots.push(objNode);
    }
    const colNode = await tryPostTallyXmlNode(
      baseUrl,
      buildTallyCompanyCollectionXml(companyName),
      companyName,
      6_000,
    );
    if (colNode) profileRoots.push(colNode);

    const taxUnitNode = await tryPostTallyXmlNode(
      baseUrl,
      buildTallyTaxUnitCollectionXml(companyName),
      companyName,
      6_000,
    );
    if (taxUnitNode) profileRoots.push(taxUnitNode);

    for (const item of extractedPayloads) {
      if (item.collection === "Voucher") {
        try {
          profileRoots.push(parseXml(item.xml));
        } catch {
          // ignore
        }
      }
    }

    const extractedProfile = extractTallyCompanyProfileFromNodes(profileRoots, {
      targetCompanyName: companyName,
      sourceFormat: "xml",
    });
    const companyProfile = {
      ...extractedProfile,
      legalName:
        extractedProfile.legalName !== "Imported Tally Company"
          ? extractedProfile.legalName
          : (companyName ?? extractedProfile.legalName),
      sourceAdapter: "tally_bridge" as const,
    };

    const { jobId, reconciliation } = await withUserTx(
      createSql(),
      session.user.id,
      async (tx) => {
        const [job] = await tx
          .insert(schema.importJob)
          .values({
            userId: session.user.id,
            companyId: linkedCompanyId,
            sourceType: "tally_bridge",
            status: "profile_ready",
            sourceCompany: companyProfile.legalName,
            companyProfile,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          })
          .returning();

        if (!job) throw new Error("Failed to initialize live bridge job");

        for (let idx = 0; idx < extractedPayloads.length; idx += 1) {
          const item = extractedPayloads[idx]!;
          const bundleRes = await stageTallyBundle(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: linkedCompanyId,
            xml: item.xml,
            sequence: idx,
          });
          let stagedCount = bundleRes.totalStaged;
          if (stagedCount === 0) {
            const singleRes = await stageTallyXml(tx, {
              jobId: job.id,
              userId: session.user.id,
              companyId: linkedCompanyId,
              entityHint: item.collection,
              xml: item.xml,
              sequence: idx,
            }).catch(() => null);
            stagedCount = singleRes?.staged ?? 0;
          }
          const logEntry = phaseLogs[item.logIdx];
          if (logEntry) {
            logEntry.staged += stagedCount;
          }
        }

        const report = await computePreCommitReconciliation(tx, job.id);
        await tx
          .update(schema.importJob)
          .set({
            totalMasters: String(report.counts.totalMasters),
            totalVouchers: String(report.counts.vouchers),
            updatedAt: new Date(),
          })
          .where(eq(schema.importJob.id, job.id));

        return { jobId: job.id, reconciliation: report };
      },
    );

    return NextResponse.json({
      success: true,
      jobId,
      profile: companyProfile,
      phases: phaseLogs,
      reconciliation,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Sequential Tally sync failed",
      },
      { status: 502 },
    );
  }
}
