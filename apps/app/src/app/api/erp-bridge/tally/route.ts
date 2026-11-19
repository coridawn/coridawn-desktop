import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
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
  assertTallyOutboundRequestSafe,
  detectTallyFlavor,
  sanitizeTallyXml,
  TallyCircuitBreaker,
} from "@indisoftpro/services/tally-safety";
import {
  buildTallyCompanyCollectionXml,
  buildTallyCompanyObjectXml,
  buildTallyHandshakeXml,
  buildTallyTaxUnitCollectionXml,
  buildTallyTdlCollectionXml,
  extractTallyLineError,
  TALLY_SYNC_PHASES,
  TallyTdlError,
} from "@indisoftpro/services/tally-bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";

const tallyCircuitBreaker = new TallyCircuitBreaker({
  failureThreshold: 3,
  cooldownMs: 30_000,
});

const requestSchema = z.object({
  action: z.enum(["handshake", "sync"]),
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

async function postToTallyWithRetry(
  url: string,
  xmlBody: string,
  attempts = 2,
  targetCompanyName?: string,
  timeoutMs = 20_000,
): Promise<{ text: string; latencyMs: number; serverHeader: string | null }> {
  assertTallyOutboundRequestSafe(xmlBody, targetCompanyName);
  let lastError: Error | null = null;
  for (let i = 0; i < attempts; i += 1) {
    tallyCircuitBreaker.assertClosed(url);
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=utf-8" },
        body: xmlBody,
        signal: controller.signal,
      }).finally(() => clearTimeout(timeout));

      const latencyMs = Date.now() - start;
      if (!res.ok) {
        throw new Error(`Tally responded with HTTP ${res.status}`);
      }
      const text = sanitizeTallyXml(await res.text());
      const lineError = extractTallyLineError(text);
      if (lineError) {
        tallyCircuitBreaker.recordSuccess(url);
        throw new TallyTdlError(lineError);
      }
      tallyCircuitBreaker.recordSuccess(url);
      return {
        text,
        latencyMs,
        serverHeader: res.headers.get("server"),
      };
    } catch (err) {
      if (err instanceof TallyTdlError) {
        throw err;
      }
      tallyCircuitBreaker.recordFailure(url);
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(
          `Tally listener timed out after ${Math.round(timeoutMs / 1000)}s. Ensure no modal dialog is open inside Tally and retry.`,
          { cause: err },
        );
      }
      lastError = err instanceof Error ? err : new Error(String(err));
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 250 * 2 ** i));
      }
    }
  }
  throw (
    lastError ?? new Error("Unable to reach Tally listener on configured port")
  );
}

async function tryPostTallyXmlNode(
  url: string,
  xmlBody: string,
  companyName?: string,
  timeoutMs = 6000,
): Promise<XmlNode | null> {
  try {
    const res = await postToTallyWithRetry(
      url,
      xmlBody,
      1,
      companyName,
      timeoutMs,
    );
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
      const { text, latencyMs, serverHeader } = await postToTallyWithRetry(
        baseUrl,
        buildTallyHandshakeXml(),
        2,
        companyName,
        10_000,
      );
      const listRoot = parseXml(text);
      const listCompanyNodes = findNodes(listRoot, "COMPANY");
      const activeCompanyName =
        tagText(listRoot, "SVCURRENTCOMPANY")?.trim() || undefined;

      // Enrich company metadata + TallyPrime 3+/4+/5+ TaxUnit GST registrations cleanly
      const richCompaniesRoot = await tryPostTallyXmlNode(
        baseUrl,
        buildTallyCompanyCollectionXml(companyName ?? activeCompanyName),
        companyName ?? activeCompanyName,
        6_000,
      );
      const taxUnitsRoot = await tryPostTallyXmlNode(
        baseUrl,
        buildTallyTaxUnitCollectionXml(companyName ?? activeCompanyName),
        companyName ?? activeCompanyName,
        6_000,
      );

      const seenNames: string[] = [];
      for (const node of [
        ...listCompanyNodes,
        ...(richCompaniesRoot ? findNodes(richCompaniesRoot, "COMPANY") : []),
      ]) {
        const nm = tagText(node, "NAME")?.trim() || node.attrs["name"]?.trim();
        if (nm && !seenNames.includes(nm)) seenNames.push(nm);
      }

      const rootsForProfile: XmlNode[] = [
        ...(richCompaniesRoot ? [richCompaniesRoot] : []),
        listRoot,
        ...(taxUnitsRoot ? [taxUnitsRoot] : []),
      ];

      const companies = seenNames.map((name) => {
        const isCurrentTarget =
          name === (companyName ?? activeCompanyName) || seenNames.length === 1;
        const companyRoots: XmlNode[] = [
          ...(richCompaniesRoot ? [richCompaniesRoot] : []),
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
            findNodes(richCompaniesRoot ?? listRoot, "COMPANY")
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

    for (const phase of TALLY_SYNC_PHASES) {
      const requestXml = buildTallyTdlCollectionXml({
        collectionName: phase.collectionName,
        objectType: phase.objectType,
        companyName,
        fromDate: phase.usePeriod ? cleanFrom : undefined,
        toDate: phase.usePeriod ? cleanTo : undefined,
      });

      try {
        const res = await postToTallyWithRetry(
          baseUrl,
          requestXml,
          phase.required !== false ? 2 : 1,
          companyName,
          20_000,
        );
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
        // Optional auxiliary collections (units/stock groups/godowns/items/vouchers)
        // degrade to warnings instead of aborting the whole Tally sync.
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

    // Fetch complete Company + TallyPrime TaxUnit GSTIN profile for the selected company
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

    // Include vouchers payload cleanly for <CMPGSTIN>/<COMPANYGSTIN> fallback only
    for (const item of extractedPayloads) {
      if (item.collection === "Voucher") {
        try {
          profileRoots.push(parseXml(item.xml));
        } catch {
          // ignore unparseable fallback slice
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
            logEntry.staged = stagedCount;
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
