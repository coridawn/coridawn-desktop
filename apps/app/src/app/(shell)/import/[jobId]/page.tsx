import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { and, eq } from "drizzle-orm";
import { auth } from "@coridawn/auth";
import { createSql, schema, withTenantTx, withUserTx } from "@coridawn/db";
import { listAccountMasters } from "@coridawn/services/accounts";
import {
  ENTITY_LABELS,
  REASON_MESSAGES,
  getImportSummary,
} from "@coridawn/kernel";
import { BoxesIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import ImportCentreLoading from "./import-centre-loading";
import { ImportCentreView } from "./import-centre-view";

export const metadata: Metadata = { title: "Tally import" };
export const dynamic = "force-dynamic";

type ImportJob = typeof schema.importJob.$inferSelect;

async function ImportCentreContent({
  job,
  companyId,
  userId,
  role,
}: {
  job: ImportJob;
  companyId: string;
  userId: string;
  role: string;
}) {
  const sqlClient = createSql();
  const [company, summary, accountGroups] = await Promise.all([
    withTenantTx(sqlClient, companyId, userId, async (tx) => {
      const [row] = await tx
        .select({
          legalName: schema.company.legalName,
          tradeName: schema.company.tradeName,
        })
        .from(schema.company)
        .where(eq(schema.company.id, companyId))
        .limit(1);
      return row ?? null;
    }),
    withUserTx(sqlClient, userId, (tx) => getImportSummary(tx, job.id)),
    listAccountMasters({
      companyId,
      userId,
      period: { key: "custom", from: "2000-01-01", to: "2099-12-31" },
    }).catch(() => []),
  ]);

  return (
    <ImportCentreView
      canRun={role === "owner" || role === "admin"}
      accountGroups={accountGroups}
      companyName={company?.tradeName || company?.legalName || "Your company"}
      jobId={job.id}
      labels={{ entities: ENTITY_LABELS, reasons: REASON_MESSAGES }}
      lastError={job.lastError}
      role={role}
      sourceCompany={job.sourceCompany}
      sourceType={job.sourceType}
      stage={job.stage}
      status={job.status}
      summary={summary}
    />
  );
}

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
          illustration="system-forbidden"
          description="Sign in to review what was staged from Tally and to start the import."
          icon={BoxesIcon}
          title="Sign in to continue"
        />
      </main>
    );
  }

  const sqlClient = createSql();
  const [job] = await withUserTx(sqlClient, session.user.id, (tx) =>
    tx
      .select()
      .from(schema.importJob)
      .where(
        and(
          eq(schema.importJob.id, jobId),
          eq(schema.importJob.userId, session.user.id),
        ),
      )
      .limit(1),
  );

  if (!job) notFound();

  if (!job.companyId) {
    return (
      <main className="p-6">
        <EmptyScene
          illustration="onboarding-setup"
          description="This import job is not linked to a company yet. Finish the onboarding wizard so the staged Tally data has somewhere to land."
          icon={BoxesIcon}
          title="Company setup is not finished"
        />
      </main>
    );
  }

  const companyId = job.companyId;
  const [membership] = await withUserTx(sqlClient, session.user.id, (tx) =>
    tx
      .select({
        role: schema.membership.role,
        isActive: schema.membership.isActive,
      })
      .from(schema.membership)
      .where(
        and(
          eq(schema.membership.companyId, companyId),
          eq(schema.membership.userId, session.user.id),
        ),
      )
      .limit(1),
  );

  if (!membership?.isActive) {
    return (
      <main className="p-6">
        <EmptyScene
          illustration="system-forbidden"
          description="Your membership for this company is inactive, so its import records are not available to you."
          icon={BoxesIcon}
          title="No access to this company"
        />
      </main>
    );
  }

  return (
    <Suspense fallback={<ImportCentreLoading />}>
      <ImportCentreContent
        job={job}
        companyId={job.companyId}
        userId={session.user.id}
        role={membership.role}
      />
    </Suspense>
  );
}
