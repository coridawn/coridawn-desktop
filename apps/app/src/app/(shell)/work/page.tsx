import { accountsUrl } from "@indisoftpro/config/urls";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createSql } from "@indisoftpro/db";
import { listWorkHubWorkspace } from "@indisoftpro/services/work-hub";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { WorkHubWorkspace } from "@/modules/work/work-hub-workspace";
import type { Period } from "@indisoftpro/contracts";

export const metadata: Metadata = {
  title: "Work Hub — Indisoftpro",
};

export const dynamic = "force-dynamic";

const ACCOUNTS_URL = accountsUrl("", process.env);
const sql = createSql();

export default async function WorkHubPage() {
  const tenantRes = await resolveTenant();
  if (!tenantRes.ok) {
    if (tenantRes.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const today = new Date().toISOString().slice(0, 10);
  const period: Period = { key: "custom", from: today, to: today };
  const scope = reportScope(tenantRes.tenant, period);
  const initialWorkspace = await listWorkHubWorkspace(
    sql,
    scope,
    tenantRes.tenant.role,
  );

  return (
    <WorkHubWorkspace
      currentUserId={tenantRes.tenant.userId}
      initialWorkspace={initialWorkspace}
    />
  );
}
