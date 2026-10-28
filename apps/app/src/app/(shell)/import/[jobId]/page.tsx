import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createDb, createSql, schema, withUserTx } from "@indisoftpro/db";
import {
  ENTITY_LABELS,
  REASON_MESSAGES,
  getImportSummary,
} from "@indisoftpro/kernel";
import { BoxesIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { ImportCentreView } from "./import-centre-view";

export const metadata: Metadata = { title: "Tally import" };
export const dynamic = "force-dynamic";

export default async function ImportCentrePage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return (
      <main className="p-6">
        <EmptyScene
          description="Sign in to review what was staged from Tally and to start the import."
          icon={BoxesIcon}
          title="Sign in to continue"
        />
      </main>
    );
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

  if (!job) notFound();

  if (!job.companyId) {
    return (
      <main className="p-6">
        <EmptyScene
          description="This import job is not linked to a company yet. Finish the onboarding wizard so the staged Tally data has somewhere to land."
          icon={BoxesIcon}
          title="Company setup is not finished"
        />
      </main>
    );
  }

  const [membership] = await db
    .select({
      role: schema.membership.role,
      isActive: schema.membership.isActive,
    })
    .from(schema.membership)
    .where(
      and(
        eq(schema.membership.companyId, job.companyId),
        eq(schema.membership.userId, session.user.id),
      ),
    )
    .limit(1);

  if (!membership?.isActive) {
    return (
      <main className="p-6">
        <EmptyScene
          description="Your membership for this company is inactive, so its import records are not available to you."
          icon={BoxesIcon}
          title="No access to this company"
        />
      </main>
    );
  }

  const [company] = await db
    .select({
      legalName: schema.company.legalName,
      tradeName: schema.company.tradeName,
    })
    .from(schema.company)
    .where(eq(schema.company.id, job.companyId))
    .limit(1);

  const sqlClient = createSql();
  const summary = await withUserTx(sqlClient, session.user.id, (tx) =>
    getImportSummary(tx, jobId),
  );

  return (
    <ImportCentreView
      canRun={membership.role === "owner" || membership.role === "admin"}
      companyName={company?.tradeName || company?.legalName || "Your company"}
      jobId={jobId}
      labels={{ entities: ENTITY_LABELS, reasons: REASON_MESSAGES }}
      lastError={job.lastError}
      role={membership.role}
      sourceCompany={job.sourceCompany}
      sourceType={job.sourceType}
      stage={job.stage}
      status={job.status}
      summary={summary}
    />
  );
}
