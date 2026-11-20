import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { getAllocationsBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import { AllocationsWorkspace } from "@/modules/cpc/allocations-workspace";

export default async function CostAllocationPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }
  const boot = await getAllocationsBootstrapAction();
  if (!boot.ok) {
    return (
      <main className="p-6 text-sm text-destructive">{boot.error}</main>
    );
  }
  return (
    <AllocationsWorkspace
      settings={boot.data.settings}
      costCentres={boot.data.costCentres}
      groups={boot.data.groups}
      initialKeyFigures={boot.data.keyFigures}
      initialCycles={boot.data.cycles}
      initialRuns={boot.data.runs}
      defaultPeriodMonth={boot.data.defaultPeriodMonth}
      canRunAllocations={boot.data.canRunAllocations}
    />
  );
}
