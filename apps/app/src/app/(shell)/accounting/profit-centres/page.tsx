import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import { CentresWorkspace } from "@/modules/cpc/centres-workspace";

export default async function ProfitCentresPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }
  const boot = await getCpcBootstrapAction();
  if (!boot.ok) {
    return <main className="p-6 text-sm text-destructive">{boot.error}</main>;
  }
  return (
    <CentresWorkspace
      dimension="profit_centre"
      settings={boot.data.settings}
      categories={boot.data.categories}
      costCentres={boot.data.costCentres}
      profitCentres={boot.data.profitCentres}
      canManage={boot.data.canManageProfitCentres}
      unallocatedCount={boot.data.unallocatedCount}
    />
  );
}
