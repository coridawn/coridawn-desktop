import { notFound, redirect } from "next/navigation";
import { getBridgeStatusSnapshot } from "@indisoftpro/services/bridge";
import { authorize } from "@indisoftpro/services/security";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { isBridgeDownloadAvailable } from "@/app/api/bridge/v2/_shared";
import { BridgeSettingsClient } from "@/modules/bridge/bridge-settings-client";

export const dynamic = "force-dynamic";

function isBridgeUiEnabled(): boolean {
  const flag =
    process.env.NEXT_PUBLIC_BRIDGE_V2_ENABLED ?? process.env.BRIDGE_V2_ENABLED;
  if (flag === "false") return false;
  return true;
}

export default async function BridgeSettingsPage() {
  if (!isBridgeUiEnabled()) {
    notFound();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    if (
      resolution.block === "no-company" ||
      resolution.block === "not-a-member"
    ) {
      redirect("/onboarding");
    }
    return <TenantBlocked block={resolution.block} />;
  }

  const { tenant } = resolution;
  const snapshot = await getBridgeStatusSnapshot(
    tenant.companyId,
    tenant.userId,
  );
  const entitlementsEnabled =
    process.env.BRIDGE_ENTITLEMENTS_ENABLED === "true";

  return (
    <div className="mx-auto max-w-6xl p-6">
      <BridgeSettingsClient
        initial={snapshot}
        canManage={authorize(tenant.role, "settings:manage").allowed}
        canPost={authorize(tenant.role, "voucher:post").allowed}
        canReverse={authorize(tenant.role, "voucher:reverse").allowed}
        entitlementsEnabled={entitlementsEnabled}
        downloadAvailable={isBridgeDownloadAvailable()}
      />
    </div>
  );
}
