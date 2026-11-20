import type { Metadata } from "next";
import { LandmarkIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { AccountsScreen } from "@/modules/accounts/accounts-screen";
import {
  getAccountMastersAction,
  getOpeningBalanceSummaryAction,
} from "./actions";

export const metadata: Metadata = { title: "Chart of accounts — Indisoftpro" };

export default async function AccountsPage() {
  const header = (
    <SceneHeader
      description="Account groups and the accounts used to record your business activity."
      icon={<LandmarkIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Chart of accounts"
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const [accountsResult, openingBalanceResult] = await Promise.all([
    getAccountMastersAction(),
    getOpeningBalanceSummaryAction(),
  ]);
  if (!accountsResult.ok || !openingBalanceResult.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={
            !accountsResult.ok
              ? accountsResult.error
              : !openingBalanceResult.ok
                ? openingBalanceResult.error
                : "Opening balances could not be read."
          }
          icon={LandmarkIcon}
          title="Accounts and opening balances could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <AccountsScreen
        canWrite={resolution.tenant.role !== "viewer"}
        canAdjustSuspense={resolution.tenant.role === "owner"}
        groups={accountsResult.data}
        openingBalanceSummary={openingBalanceResult.data}
      />
    </main>
  );
}
