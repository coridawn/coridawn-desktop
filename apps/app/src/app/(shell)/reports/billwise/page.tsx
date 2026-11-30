import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import {
  getBillWiseOutstandingReport,
  getMsmePaymentsDueReport,
} from "@indisoftpro/services/billwise";
import { ClockIcon } from "@indisoftpro/ui/components/ui/icons";
import { BillWiseReportsView } from "@/components/billwise/billwise-reports-view";
import { SceneHeader } from "@/components/shell/scene-header";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

export const metadata: Metadata = {
  title: "Bill-Wise Outstanding & Ageing — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function BillWiseReportsPage() {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );

  const [receivables, payables, msme] = await Promise.all([
    getBillWiseOutstandingReport(scope, { side: "receivables" }),
    getBillWiseOutstandingReport(scope, { side: "payables" }),
    getMsmePaymentsDueReport(scope),
  ]);

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={
          <ClockIcon className="size-5 text-chart-1" aria-hidden="true" />
        }
        title="Bill-wise outstanding & ageing"
        description="Receivables & payables ageing by due date, unallocated items, and MSME Sec 43B(h) tracker."
      />
      <BillWiseReportsView
        receivables={receivables.parties}
        payables={payables.parties}
        msmeRows={msme.rows}
        totalMsmeAtRiskPaise={msme.totalAtRiskPaise}
        canEdit={resolved.tenant.role !== "viewer"}
      />
    </main>
  );
}
