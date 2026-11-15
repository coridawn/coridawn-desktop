import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, withUserTx, schema } from "@indisoftpro/db";
import { GST_STATES } from "@indisoftpro/tax";
import {
  computePreCommitReconciliation,
  findNodes,
  parseTallyDate,
  parseXml,
  stageTallyBundle,
  stageTallyXml,
  tagText,
} from "@indisoftpro/kernel";
import {
  assertTallyOutboundRequestSafe,
  detectTallyFlavor,
  sanitizeTallyXml,
  TallyCircuitBreaker,
} from "@indisoftpro/services/tally-safety";
import { isTrustedAppOrigin } from "@/lib/request-security";

const tallyCircuitBreaker = new TallyCircuitBreaker({
  failureThreshold: 3,
  cooldownMs: 30_000,
});

const requestSchema = z.object({
  action: z.enum(["handshake", "sync"]),
  host: z.string().trim().min(1).max(120).default("127.0.0.1"),
  port: z.coerce.number().int().min(1).max(65535).default(9000),
  companyName: z.string().trim().max(200).optional(),
  fromDate: z.string().regex(/^\d{8}$|^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{8}$|^\d{4}-\d{2}-\d{2}$/).optional(),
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildCollectionXml(
  collectionId: string,
  companyName?: string,
  extraVars = "",
): string {
  const companyVar = companyName
    ? `<SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>`
    : "";
  return `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>${escapeXml(collectionId)}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${companyVar}
        ${extraVars}
      </STATICVARIABLES>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

async function postToTallyWithRetry(
  url: string,
  xmlBody: string,
  attempts = 3,
  targetCompanyName?: string,
): Promise<{ text: string; latencyMs: number; serverHeader: string | null }> {
  assertTallyOutboundRequestSafe(xmlBody, targetCompanyName);
  let lastError: Error | null = null;
  for (let i = 0; i < attempts; i += 1) {
    tallyCircuitBreaker.assertClosed(url);
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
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
      tallyCircuitBreaker.recordSuccess(url);
      return {
        text,
        latencyMs,
        serverHeader: res.headers.get("server"),
      };
    } catch (err) {
      tallyCircuitBreaker.recordFailure(url);
      lastError = err instanceof Error ? err : new Error(String(err));
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 250 * 2 ** i));
      }
    }
  }
  throw lastError ?? new Error("Unable to reach Tally listener on configured port");
}

function matchStateCode(stateName?: string): string | undefined {
  if (!stateName) return undefined;
  const lower = stateName.toLowerCase().trim();
  return GST_STATES.find(
    (s) =>
      s.name.toLowerCase() === lower || lower.includes(s.name.toLowerCase()),
  )?.code;
}

export async function POST(req: Request) {
  if (!isTrustedAppOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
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

  const { action, host, port, companyName, fromDate, toDate } = parsed.data;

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
        buildCollectionXml("List of Companies", companyName),
        2,
        companyName,
      );
      const root = parseXml(text);
      const companyNodes = findNodes(root, "COMPANY");
      const activeCompanyName =
        tagText(root, "SVCURRENTCOMPANY")?.trim() || undefined;

      const companies = companyNodes.map((node) => {
        const name =
          tagText(node, "NAME")?.trim() ||
          node.attrs["name"] ||
          "Unnamed Company";
        const gstin =
          tagText(node, "GSTIN")?.trim() ||
          tagText(node, "PARTYGSTIN")?.trim() ||
          undefined;
        const stateName = tagText(node, "STATENAME")?.trim() || undefined;
        const booksFrom = parseTallyDate(tagText(node, "BOOKSFROM")) ?? undefined;
        const startingFrom =
          parseTallyDate(tagText(node, "STARTINGFROM")) ?? undefined;
        const guid = tagText(node, "GUID")?.trim() || undefined;
        return {
          name,
          gstin: gstin?.toUpperCase(),
          stateName,
          stateCode: matchStateCode(stateName),
          booksFrom,
          startingFrom,
          guid,
        };
      });

      const version = detectTallyFlavor(text, serverHeader);

      return NextResponse.json({
        connected: true,
        latencyMs,
        version,
        activeCompany:
          companies.find((c) => c.name === activeCompanyName) ?? companies[0] ?? null,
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

  // action === "sync": Sequential 4-phase extraction (single-threaded Tally listener)
  try {
    const cleanFrom = fromDate ? fromDate.replace(/-/g, "") : "20260401";
    const cleanTo = toDate ? toDate.replace(/-/g, "") : "20270331";
    const periodVars = `<SVFROMDATE>${cleanFrom}</SVFROMDATE><SVTODATE>${cleanTo}</SVTODATE>`;

    const phases: Array<{
      id: string;
      label: string;
      collection: string;
      vars?: string;
    }> = [
      { id: "groups", label: "Phase 1 · Account Groups", collection: "List of Groups" },
      { id: "ledgers", label: "Phase 2 · Ledgers & Parties", collection: "List of Ledgers" },
      { id: "units", label: "Phase 3a · Units of Measure", collection: "List of Units" },
      { id: "items", label: "Phase 3b · Stock Items & HSN", collection: "List of Stock Items" },
      {
        id: "vouchers",
        label: "Phase 4 · Vouchers & Day Book",
        collection: "Day Book",
        vars: periodVars,
      },
    ];

    const phaseLogs: Array<{
      id: string;
      label: string;
      status: "done" | "error";
      latencyMs: number;
      staged: number;
      error?: string;
    }> = [];

    const extractedPayloads: Array<{ collection: string; xml: string }> = [];
    for (const phase of phases) {
      const res = await postToTallyWithRetry(
        baseUrl,
        buildCollectionXml(phase.collection, companyName, phase.vars ?? ""),
        3,
        companyName,
      );
      extractedPayloads.push({ collection: phase.collection, xml: res.text });
      phaseLogs.push({
        id: phase.id,
        label: phase.label,
        status: "done",
        latencyMs: res.latencyMs,
        staged: 0,
      });
    }

    const { jobId, reconciliation } = await withUserTx(
      createSql(),
      session.user.id,
      async (tx) => {
        const [job] = await tx
          .insert(schema.importJob)
          .values({
            userId: session.user.id,
            sourceType: "tally_bridge",
            status: "profile_ready",
            sourceCompany: companyName ?? "Live Tally Company",
            companyProfile: {
              legalName: companyName ?? "Live Tally Company",
              sourceAdapter: "tally_bridge",
              fyStart: "2026-04-01",
              booksBeginDate: "2026-04-01",
              currency: "INR",
              numberFormat: "indian",
            },
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          })
          .returning();

        if (!job) throw new Error("Failed to initialize live bridge job");

        for (let idx = 0; idx < extractedPayloads.length; idx += 1) {
          const item = extractedPayloads[idx]!;
          const bundleRes = await stageTallyBundle(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: null,
            xml: item.xml,
            sequence: idx,
          });
          if (bundleRes.totalStaged === 0) {
            await stageTallyXml(tx, {
              jobId: job.id,
              userId: session.user.id,
              companyId: null,
              entityHint: item.collection,
              xml: item.xml,
              sequence: idx,
            }).catch(() => undefined);
          }
          if (phaseLogs[idx]) {
            phaseLogs[idx]!.staged = bundleRes.totalStaged;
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
