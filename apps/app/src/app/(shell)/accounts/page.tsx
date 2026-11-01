import type { Metadata } from "next";
import { LandmarkIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { AccountsScreen } from "@/modules/accounts/accounts-screen";
import { getAccountMastersAction } from "./actions";

export const metadata: Metadata = { title: "Accounts — Indisoftpro" };

export default async function AccountsPage() {
  const header = (
    <SceneHeader
      description="Account groups and the accounts used to record your business activity."
      icon={<LandmarkIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Accounts"
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 p-6">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getAccountMastersAction();
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 p-6">
        {header}
        <EmptyScene
          description={result.error}
          icon={LandmarkIcon}
          title="Accounts could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 p-6">
      {header}
      <AccountsScreen
        canWrite={resolution.tenant.role !== "viewer"}
        groups={result.data}
      />
    </main>
  );
}
