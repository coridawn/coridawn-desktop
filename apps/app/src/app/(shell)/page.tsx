import type { Metadata } from "next";
import * as React from "react";
import { resolveTenant, resolveUser } from "@/lib/tenant-context";
import { loadDashboard, parsePeriodSelection } from "@/lib/dashboard-data";
import { getSetupChecklistAction } from "./automation/actions";
import { HomeView } from "./home-view";

export const metadata: Metadata = {
  title: "Home — Indisoftpro",
};

export default async function HomePage(): Promise<React.ReactElement> {
  const [user, tenantRes, checklistRes] = await Promise.all([
    resolveUser(),
    resolveTenant(),
    getSetupChecklistAction(),
  ]);

  const companyName = tenantRes.ok
    ? tenantRes.tenant.companyName
    : "Demo Traders Pvt Ltd";
  const userName = (user?.name ? user.name.split(" ")[0] : "there") || "there";
  const isDemo = tenantRes.ok ? Boolean(tenantRes.tenant.isDemo) : false;

  const dashboardData = tenantRes.ok
    ? await loadDashboard(
        tenantRes.tenant,
        parsePeriodSelection({ period: "this_month" }),
      )
    : {
        period: {
          key: "this_month" as const,
          from: "2026-11-01",
          to: "2026-11-30",
        },
        kpis: [],
        observations: [],
        trend: [],
        topCustomers: [],
        expenses: [],
        cashFlow: [],
        overdue: [],
        recent: [],
      };

  return (
    <main className="flex flex-col min-h-full" lang="en">
      <HomeView
        companyName={companyName}
        userName={userName}
        isDemo={isDemo}
        dashboardData={dashboardData}
        checklist={checklistRes.ok ? checklistRes.data : undefined}
      />
    </main>
  );
}
