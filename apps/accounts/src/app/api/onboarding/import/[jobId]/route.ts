import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq, and } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createDb, schema } from "@indisoftpro/db";

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

export async function GET(_req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createDb();
  const [job] = await db
    .select()
    .from(schema.importJob)
    .where(
      and(
        eq(schema.importJob.id, jobId),
        eq(schema.importJob.userId, session.user.id),
      ),
    )
    .limit(1);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json({ job });
}
