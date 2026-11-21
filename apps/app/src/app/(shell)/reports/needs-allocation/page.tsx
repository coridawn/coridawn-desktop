import { redirect } from "next/navigation";
import { authorize } from "@indisoftpro/services/security";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import {
  getCpcBootstrapAction,
  getNeedsAllocationQueueAction,
} from "@/app/(shell)/accounting/cpc-actions";
import { NeedsAllocationScreen } from "@/modules/cpc/needs-allocation-screen";

export default async function NeedsAllocationPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }

  const [bootRes, queueRes] = await Promise.all([
    getCpcBootstrapAction(),
    getNeedsAllocationQueueAction(),
  ]);

  if (!bootRes.ok) {
    return (
      <main className="p-6 text-sm text-destructive">{bootRes.error}</main>
    );
  }
  if (!queueRes.ok) {
    return (
      <main className="p-6 text-sm text-destructive">{queueRes.error}</main>
    );
  }

  const canReclassify = authorize(
    res.tenant.role,
    "analysis.reclassify",
  ).allowed;

  return (
    <NeedsAllocationScreen
      settings={bootRes.data.settings}
      categories={bootRes.data.categories}
      costCentres={bootRes.data.costCentres}
      profitCentres={bootRes.data.profitCentres}
      initialQueue={queueRes.data}
      canReclassify={canReclassify}
    />
  );
}
