import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, withUserTx, schema } from "@indisoftpro/db";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";
import {
  cleanTallyXml,
  computePreCommitReconciliation,
  decodeErpBuffer,
  isTallyJsonContent,
  stageBusyPayload,
  stageTallyBundle,
  stageTallyJson,
  stageTallyXml,
} from "@indisoftpro/kernel";
import {
  findMatchingAdapter,
  isTallyDataFolder,
  isZipArchive,
} from "@/lib/import";

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

export async function POST(req: Request) {
  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "File exceeds maximum size limit of 50 MB" },
      { status: 413 },
    );
  }

  const filename = file.name || "upload";

  if (isTallyDataFolder(filename)) {
    return NextResponse.json(
      {
        error:
          "Tally's native data folder or backup cannot be read directly. Please use the TallyPrime Bridge connector, or export to XML from Tally (Alt+E > Masters/Transactions > XML).",
      },
      { status: 422 },
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (isZipArchive(buffer)) {
    return NextResponse.json(
      {
        error:
          "ZIP archives are not supported. Extract a Tally XML, BUSY XML/JSON, or CSV export and upload it directly.",
      },
      { status: 422 },
    );
  }

  const adapter = findMatchingAdapter(buffer, filename);
  if (!adapter) {
    return NextResponse.json(
      {
        error:
          "Unsupported file format. Please upload a Tally XML export, a BUSY XML/JSON/CSV export, or an Indisoftpro CSV template.",
      },
      { status: 422 },
    );
  }

  try {
    const profile = await adapter.readCompanyProfile(buffer);
    const rawText = decodeErpBuffer(buffer);
    const isTallyJson =
      adapter.id === "tally_xml" && isTallyJsonContent(rawText, filename);
    const cleanXml =
      adapter.id === "tally_xml" && !isTallyJson
        ? cleanTallyXml(rawText)
        : rawText;

    const { jobId, reconciliation } = await withUserTx(
      createSql(),
      session.user.id,
      async (tx) => {
        const [job] = await tx
          .insert(schema.importJob)
          .values({
            userId: session.user.id,
            sourceType: adapter.id,
            status: "profile_ready",
            companyProfile: profile,
            sourceCompany: profile.legalName,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          })
          .returning();

        if (!job) {
          throw new Error("Failed to initialize import job");
        }

        if (adapter.id === "busy_xml") {
          await stageBusyPayload(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: null,
            content: rawText,
            filename,
          });
        } else if (adapter.id === "tally_xml" && isTallyJson) {
          await stageTallyJson(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: null,
            json: rawText,
            filename,
          });
        } else if (adapter.id === "tally_xml") {
          const bundleRes = await stageTallyBundle(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: null,
            xml: cleanXml,
          });
          if (bundleRes.totalStaged === 0) {
            await stageTallyXml(tx, {
              jobId: job.id,
              userId: session.user.id,
              companyId: null,
              xml: cleanXml,
            }).catch(() => undefined);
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
      profile,
      reconciliation,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to parse import file";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
