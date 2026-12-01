import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, withTenantTx, withUserTx, schema } from "@indisoftpro/db";
import {
  cleanTallyXml,
  computePreCommitReconciliation,
  decodeErpBuffer,
  extractTallyCompanyProfile,
  isBusyDocument,
  isTallyJsonContent,
  isTallyXmlContent,
  stageBusyPayload,
  stageTallyBundle,
  stageTallyJson,
  stageTallyXml,
} from "@indisoftpro/kernel";
import {
  createBridgeBatchFromStagedImportInTx,
  isBridgeV2UnifiedOnboardingEnabled,
} from "@indisoftpro/services/bridge";
import { authorize } from "@indisoftpro/services/security";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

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

  const formData = await req.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "File exceeds 50 MB limit" },
      { status: 413 },
    );
  }

  const filename = file.name || "export.xml";
  const lowerName = filename.toLowerCase();
  if (
    lowerName.endsWith(".900") ||
    lowerName.endsWith(".tsf") ||
    lowerName.endsWith(".sav") ||
    lowerName.endsWith(".bds")
  ) {
    return NextResponse.json(
      {
        error:
          "Native Tally/BUSY binary data files (.900/.tsf/.sav/.bds) cannot be parsed directly. Use the Local Bridge Connector (port 9000) or export Masters/DayBook as XML, JSON, or CSV.",
      },
      { status: 422 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return NextResponse.json(
      {
        error:
          "ZIP archives are not supported. Extract and upload the XML/JSON/CSV file directly.",
      },
      { status: 422 },
    );
  }

  const text = decodeErpBuffer(buffer);
  const trimmed = text.trim();
  const isTallyXml = isTallyXmlContent(trimmed);
  const isTallyJson = !isTallyXml && isTallyJsonContent(trimmed, filename);
  const isBusy = !isTallyXml && !isTallyJson && isBusyDocument(text, filename);

  if (!isTallyXml && !isTallyJson && !isBusy) {
    return NextResponse.json(
      {
        error:
          "Unrecognised ERP export format. Upload a Tally XML/JSON export (Master.xml, Master.json, DayBook), or a BUSY XML/JSON/CSV export.",
      },
      { status: 422 },
    );
  }

  const mode = String(formData.get("mode") ?? "")
    .trim()
    .toLowerCase();
  let linkedCompanyId: string | null = null;
  if (mode !== "onboarding") {
    const resolved = await resolveTenant();
    if (!resolved.ok) {
      return NextResponse.json(
        { error: "Active company membership required for ERP uploads." },
        { status: 403 },
      );
    }
    const authz = authorize(resolved.tenant.role, "settings:manage");
    if (!authz.allowed) {
      return NextResponse.json(
        {
          error:
            authz.reason ??
            "Only owners and admins can upload company migration files.",
        },
        { status: 403 },
      );
    }
    linkedCompanyId = resolved.tenant.companyId;
  }

  try {
    const sqlClient = createSql();
    const runTx = async (
      tx: Parameters<Parameters<typeof withUserTx>[2]>[0],
    ) => {
      const sourceType = isBusy ? "busy_xml" : "tally_xml";
      const [job] = await tx
        .insert(schema.importJob)
        .values({
          userId: session.user.id,
          companyId: linkedCompanyId,
          sourceType,
          status: "profile_ready",
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        })
        .returning();

      if (!job) throw new Error("Failed to create import job");

      let profile: Record<string, unknown>;
      if (isBusy) {
        const staged = await stageBusyPayload(tx, {
          jobId: job.id,
          userId: session.user.id,
          companyId: linkedCompanyId,
          content: text,
          filename,
        });
        profile = staged.profile as unknown as Record<string, unknown>;
      } else if (isTallyJson) {
        const staged = await stageTallyJson(tx, {
          jobId: job.id,
          userId: session.user.id,
          companyId: linkedCompanyId,
          json: trimmed,
          filename,
        });
        profile = staged.profile as unknown as Record<string, unknown>;
      } else {
        const cleanXml = cleanTallyXml(trimmed);
        profile = extractTallyCompanyProfile(cleanXml) as unknown as Record<
          string,
          unknown
        >;
        const bundleRes = await stageTallyBundle(tx, {
          jobId: job.id,
          userId: session.user.id,
          companyId: linkedCompanyId,
          xml: cleanXml,
        });
        if (bundleRes.totalStaged === 0) {
          await stageTallyXml(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: linkedCompanyId,
            xml: cleanXml,
          });
        }
      }

      const reconciliation = await computePreCommitReconciliation(tx, job.id);
      await tx
        .update(schema.importJob)
        .set({
          companyProfile: profile,
          sourceCompany: String(profile.legalName ?? "Imported Company"),
          totalMasters: String(reconciliation.counts.totalMasters),
          totalVouchers: String(reconciliation.counts.vouchers),
          updatedAt: new Date(),
        })
        .where(eq(schema.importJob.id, job.id));

      let bridgeJobId: string | null = null;
      let bridgeBatchId: string | null = null;
      let bridgeStatus: string | null = null;
      if (linkedCompanyId && isBridgeV2UnifiedOnboardingEnabled()) {
        const stagedBatch = await createBridgeBatchFromStagedImportInTx(
          tx as never,
          {
            companyId: linkedCompanyId,
            userId: session.user.id,
            importJobId: job.id,
            sourceKind: "initial",
            committed: false,
            emitNotification: true,
          },
        );
        bridgeJobId = stagedBatch.bridgeJobId;
        bridgeBatchId = stagedBatch.batchId;
        bridgeStatus = stagedBatch.status;
      }

      return {
        jobId: job.id,
        bridgeJobId,
        bridgeBatchId,
        bridgeStatus,
        profile,
        reconciliation,
      };
    };

    const result = linkedCompanyId
      ? await withTenantTx(sqlClient, linkedCompanyId, session.user.id, runTx)
      : await withUserTx(sqlClient, session.user.id, runTx);

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to parse ERP export",
      },
      { status: 422 },
    );
  }
}
