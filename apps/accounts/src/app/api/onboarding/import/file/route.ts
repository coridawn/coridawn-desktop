import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@indisoftpro/auth";
import { createDb, schema } from "@indisoftpro/db";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";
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

  // Check if user uploaded a Tally native data folder / proprietary backup
  if (isTallyDataFolder(filename)) {
    return NextResponse.json(
      {
        error:
          "Tally's native data folder or backup cannot be read directly. Please use the TallyPrime Bridge agent, or export to XML from Tally (Alt+E > Masters/Transactions > XML).",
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
          "ZIP archives are not supported. Extract a Tally XML export or Indisoftpro CSV template and upload it directly.",
      },
      { status: 422 },
    );
  }

  const adapter = findMatchingAdapter(buffer, filename);
  if (!adapter) {
    return NextResponse.json(
      {
        error:
          "Unsupported file format. Please upload an official Tally XML export or an Indisoftpro CSV template. For proprietary desktop formats (Busy, Vyapar, Zoho), please export to standard XML or CSV.",
      },
      { status: 422 },
    );
  }

  try {
    const profile = await adapter.readCompanyProfile(buffer);
    const db = createDb();

    // Create import_job
    const [job] = await db
      .insert(schema.importJob)
      .values({
        userId: session.user.id,
        sourceType: adapter.id,
        status: "profile_ready",
        companyProfile: profile,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      .returning();

    if (!job) {
      return NextResponse.json(
        { error: "Failed to initialize import job" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      jobId: job.id,
      profile,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to parse import file";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
