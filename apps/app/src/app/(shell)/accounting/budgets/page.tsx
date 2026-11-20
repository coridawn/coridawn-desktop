import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { getBudgetsBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import { BudgetsWorkspace } from "@/modules/cpc/budgets-workspace";

export default async function BudgetsPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }
  const boot = await getBudgetsBootstrapAction();
  if (!boot.ok) {
    return (
      <main className="p-6 text-sm text-destructive">{boot.error}</main>
    );
  }
  return (
    <BudgetsWorkspace
      settings={boot.data.settings}
      costCentres={boot.data.costCentres}
      profitCentres={boot.data.profitCentres}
      groups={boot.data.groups}
      initialBudgets={boot.data.budgets}
      defaultFiscalYearName={boot.data.defaultFiscalYearName}
      canManageBudgets={boot.data.canManageBudgets}
      canApproveBudgets={boot.data.canApproveBudgets}
    />
  );
}
