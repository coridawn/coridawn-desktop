import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, withUserTx, schema } from "@indisoftpro/db";
import {
  computePreCommitReconciliation,
  stageBusyPayload,
} from "@indisoftpro/kernel";
import { isTrustedAppOrigin } from "@/lib/request-security";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    host: z.string().trim().default("127.0.0.1"),
    port: z.coerce.number().int().min(1).max(65535).default(9100),
  }),
  z.object({
    action: z.literal("ingest"),
    content: z.string().min(1, "Payload content is required"),
    filename: z.string().optional(),
  }),
]);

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

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 },
    );
  }

  if (parsed.data.action === "status") {
    const normalizedHost = parsed.data.host.toLowerCase();
    if (
      normalizedHost !== "127.0.0.1" &&
      normalizedHost !== "localhost" &&
      normalizedHost !== "::1"
    ) {
      return NextResponse.json(
        { error: "BUSY Companion relay must run on localhost / 127.0.0.1." },
        { status: 400 },
      );
    }

    const url = `http://${normalizedHost === "::1" ? "[::1]" : normalizedHost}:${parsed.data.port}/health`;
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(url, { signal: controller.signal }).finally(() =>
        clearTimeout(timeout),
      );
      const latencyMs = Date.now() - started;
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      return NextResponse.json({
        connected: true,
        latencyMs,
        mode: "companion_odbc_relay",
        companies: Array.isArray(data.companies) ? data.companies : [],
      });
    } catch {
      return NextResponse.json({
        connected: false,
        latencyMs: null,
        mode: "file_export_recommended",
        companies: [],
        error:
          "Local BUSY Companion ODBC Relay is not running on this machine. Use Zero-Install File Ingestion below to upload BUSY Masters/Transactions XML, JSON, or Excel-CSV dumps.",
      });
    }
  }

  try {
    const { content, filename } = parsed.data;
    const { jobId, profile, reconciliation } = await withUserTx(
      createSql(),
      session.user.id,
      async (tx) => {
        const [job] = await tx
          .insert(schema.importJob)
          .values({
            userId: session.user.id,
            sourceType: "busy_xml",
            status: "profile_ready",
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          })
          .returning();
        if (!job) throw new Error("Failed to initialize BUSY import job");

        const staged = await stageBusyPayload(tx, {
          jobId: job.id,
          userId: session.user.id,
          companyId: null,
          content,
          filename,
        });

        const report = await computePreCommitReconciliation(tx, job.id);
        await tx
          .update(schema.importJob)
          .set({
            companyProfile: staged.profile,
            sourceCompany: staged.profile.legalName,
            totalMasters: String(report.counts.totalMasters),
            totalVouchers: String(report.counts.vouchers),
            updatedAt: new Date(),
          })
          .where(eq(schema.importJob.id, job.id));

        return {
          jobId: job.id,
          profile: staged.profile,
          reconciliation: report,
        };
      },
    );

    return NextResponse.json({
      success: true,
      jobId,
      profile,
      reconciliation,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to stage BUSY data",
      },
      { status: 422 },
    );
  }
}
