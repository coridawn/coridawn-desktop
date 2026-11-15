import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, withUserTx, schema } from "@indisoftpro/db";
import { GST_STATES } from "@indisoftpro/tax";
import {
  computePreCommitReconciliation,
  isBusyDocument,
  stageBusyPayload,
  stageTallyBundle,
  stageTallyXml,
} from "@indisoftpro/kernel";
import { isTrustedAppOrigin } from "@/lib/request-security";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

function findXmlTag(xml: string, tag: string): string | undefined {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match?.[1]?.replace(/<!\[CDATA\[(.*?)\]\]>/gi, "$1").trim() || undefined;
}

function extractTallyProfile(xml: string) {
  const gstin = findXmlTag(xml, "GSTIN") || findXmlTag(xml, "PARTYGSTIN");
  const stateName = findXmlTag(xml, "STATENAME") || findXmlTag(xml, "STATE");
  const stateCode = stateName
    ? GST_STATES.find((s) =>
        stateName.toLowerCase().includes(s.name.toLowerCase()),
      )?.code
    : gstin && /^\d{2}/.test(gstin)
      ? gstin.slice(0, 2)
      : undefined;

  return {
    legalName:
      findXmlTag(xml, "SVCURRENTCOMPANY") ||
      findXmlTag(xml, "COMPANYNAME") ||
      findXmlTag(xml, "NAME") ||
      "Imported Tally Company",
    gstin: gstin?.toUpperCase(),
    pan:
      findXmlTag(xml, "INCOMETAXNUMBER") ||
      findXmlTag(xml, "PAN") ||
      (gstin && gstin.length >= 12 ? gstin.slice(2, 12).toUpperCase() : undefined),
    stateCode,
    fyStart: "2026-04-01",
    booksBeginDate: "2026-04-01",
    currency: "INR",
    numberFormat: "indian",
    sourceAdapter: "tally_xml",
  };
}

export async function POST(req: Request) {
  if (!isTrustedAppOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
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
    lowerName.endsWith(".sav")
  ) {
    return NextResponse.json(
      {
        error:
          "Native Tally binary data folders (.900/.tsf/.sav) cannot be read directly in browser upload. Use the Local Bridge Connector (port 9000) or export to XML from Tally (Alt+E > XML).",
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
      { error: "ZIP archives are not supported. Extract and upload the XML/JSON/CSV file directly." },
      { status: 422 },
    );
  }

  const text = buffer.toString("utf-8");
  const trimmed = text.trim();
  const lowerSample = trimmed.slice(0, 4096).toLowerCase();
  const isTallyXml =
    lowerSample.includes("<envelope") ||
    lowerSample.includes("<tallymessage") ||
    (lowerSample.includes("<company") && lowerSample.includes("<startingfrom"));
  const isBusy = !isTallyXml && isBusyDocument(text, filename);

  if (!isTallyXml && !isBusy) {
    return NextResponse.json(
      {
        error:
          "Unrecognised ERP export format. Upload a Tally XML export, or a BUSY XML/JSON/CSV export.",
      },
      { status: 422 },
    );
  }

  try {
    const result = await withUserTx(
      createSql(),
      session.user.id,
      async (tx) => {
        const sourceType = isBusy ? "busy_xml" : "tally_xml";
        const [job] = await tx
          .insert(schema.importJob)
          .values({
            userId: session.user.id,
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
            companyId: null,
            content: text,
            filename,
          });
          profile = staged.profile as unknown as Record<string, unknown>;
        } else {
          profile = extractTallyProfile(text);
          const bundleRes = await stageTallyBundle(tx, {
            jobId: job.id,
            userId: session.user.id,
            companyId: null,
            xml: text,
          });
          if (bundleRes.totalStaged === 0) {
            await stageTallyXml(tx, {
              jobId: job.id,
              userId: session.user.id,
              companyId: null,
              xml: text,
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

        return { jobId: job.id, profile, reconciliation };
      },
    );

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
