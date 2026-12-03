import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import {
  getCpcBootstrapAction,
  getCpcReportsSuiteAction,
} from "@/app/(shell)/accounting/cpc-actions";
import { CpcReportsSuite } from "@/modules/cpc/cpc-reports-suite";

export const metadata: Metadata = {
  title: "Cost & Profit Centre Reports",
};

export default async function CostProfitCentresReportsPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }

  const [boot, suite] = await Promise.all([
    getCpcBootstrapAction(),
    getCpcReportsSuiteAction(),
  ]);

  if (!boot.ok) {
    return <main className="p-6 text-sm text-destructive">{boot.error}</main>;
  }
  if (!suite.ok) {
    return <main className="p-6 text-sm text-destructive">{suite.error}</main>;
  }

  return (
    <CpcReportsSuite
      initialSuite={suite.data}
      settings={boot.data.settings}
      categories={boot.data.categories}
      costCentres={boot.data.costCentres}
      profitCentres={boot.data.profitCentres}
      canReclassify={
        boot.data.canManageCostCentres || boot.data.canManageProfitCentres
      }
    />
  );
}
