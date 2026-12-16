import { accountsUrl } from "@coridawn/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import * as React from "react";
import { resolveTenant, resolveUser } from "@/lib/tenant-context";
import { loadDashboard, parsePeriodSelection } from "@/lib/dashboard-data";
import { getSetupChecklistAction } from "./automation/actions";
import { getHomeCanvasStateAction } from "./canvas-actions";
import { createBillingService } from "@coridawn/services";
import { createSql } from "@coridawn/db";
import { listWorkHubWorkspace } from "@coridawn/services/work-hub";
import { listHomeQuickFixes } from "@coridawn/services/quick-fix";
import { reportScope } from "@/lib/tenant-context";
import { parseMigrationSource } from "@/lib/getting-started";
import { HomeView } from "./home-view";

export const metadata: Metadata = {
  title: "Home — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const sql = createSql();

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{
    period?: string;
    onboarding?: string;
    migration?: string;
  }>;
}): Promise<React.ReactElement> {
  const [user, tenantRes, resolvedSearch] = await Promise.all([
    resolveUser(),
    resolveTenant(),
    searchParams ??
      Promise.resolve(
        {} as { period?: string; onboarding?: string; migration?: string },
      ),
  ]);

  if (!tenantRes.ok) {
    if (tenantRes.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const period = parsePeriodSelection({
    period: resolvedSearch?.period ?? "this_month",
  });

  const today = new Date().toISOString().slice(0, 10);
  const workPeriod = { key: "custom" as const, from: today, to: today };
  const [dashboardData, checklistRes, canvasRes, subRes, workRes, quickFixes] =
    await Promise.all([
      loadDashboard(tenantRes.tenant, period),
      getSetupChecklistAction(),
      getHomeCanvasStateAction(),
      createBillingService()
        .getSubscription(tenantRes.tenant.companyId)
        .catch(() => null),
      listWorkHubWorkspace(
        sql,
        reportScope(tenantRes.tenant, workPeriod),
        tenantRes.tenant.role,
      ).catch(() => null),
      listHomeQuickFixes(reportScope(tenantRes.tenant, workPeriod)).catch(
        () => ({
          totalRecordsNeedingAttention: 0,
          totalMissingFields: 0,
          groups: [],
        }),
      ),
    ]);

  const myDayTasks =
    workRes?.tasks.filter((t) => t.status !== "done").slice(0, 6) ?? [];

  const companyName = tenantRes.tenant.companyName;
  const userName = (user?.name ? user.name.split(" ")[0] : "there") || "there";
  const isDemo = Boolean(tenantRes.tenant.isDemo);
  const initialOnboardingComplete = resolvedSearch?.onboarding === "complete";
  const initialMigrationSource = parseMigrationSource(resolvedSearch?.migration);
  const isFreePlan =
    subRes?.planName?.toLowerCase() === "free" ||
    String(subRes?.status ?? "").toLowerCase() === "free";

  return (
    <main className="flex flex-col min-h-full" lang="en">
      <HomeView
        companyId={tenantRes.tenant.companyId}
        companyName={companyName}
        activeFyName={tenantRes.tenant.activeFyName ?? "FY 2026–27"}
        userName={userName}
        isDemo={isDemo}
        userRole={tenantRes.tenant.role}
        subscriptionStatus={subRes?.status}
        subscriptionPlanName={subRes?.planDisplayName}
        trialDaysLeft={subRes?.trialDaysLeft}
        isFreePlan={isFreePlan}
        initialOnboardingComplete={initialOnboardingComplete}
        initialMigrationSource={initialMigrationSource}
        dashboardData={dashboardData}
        checklist={checklistRes.ok ? checklistRes.data : undefined}
        initialCanvasState={canvasRes.ok ? canvasRes.data : undefined}
        initialMyDayTasks={myDayTasks}
        initialQuickFixes={quickFixes}
        canWriteWorkTasks={workRes?.canWrite ?? true}
      />
    </main>
  );
}
