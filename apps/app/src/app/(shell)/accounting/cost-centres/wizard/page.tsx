import { redirect } from "next/navigation";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import { CpcSetupWizard } from "@/modules/cpc/cpc-wizard";

export default async function CostCentresWizardPage() {
  const res = await resolveTenant();
  if (!res.ok) {
    if (res.block === "no-company" || res.block === "not-a-member") {
      redirect("/onboarding");
    }
    return <TenantBlocked block={res.block} />;
  }
  const boot = await getCpcBootstrapAction();
  if (!boot.ok) {
    return (
      <main className="p-6 text-sm text-destructive">{boot.error}</main>
    );
  }
  return <CpcSetupWizard groups={boot.data.groups} />;
}
