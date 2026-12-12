import type { Metadata } from "next";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { BookOpenIcon } from "@coridawn/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { AccountsScreen } from "@/modules/accounts/accounts-screen";
import {
  getAccountMastersAction,
  getOpeningBalanceSummaryAction,
} from "./actions";

export const metadata: Metadata = { title: "Chart of accounts — Coridawn" };

export default async function AccountsPage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          title="Chart of accounts"
          description="Groups, ledgers and opening balances."
          icon={
            <BookOpenIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const [mastersResult, openingResult] = await Promise.all([
    getAccountMastersAction(),
    getOpeningBalanceSummaryAction(),
  ]);

  if (!mastersResult.ok || !openingResult.ok) {
    const errorMessage = !mastersResult.ok
      ? mastersResult.error
      : !openingResult.ok
        ? openingResult.error
        : "Chart of accounts could not be read.";
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          title="Chart of accounts"
          description="Groups, ledgers and opening balances."
          icon={
            <BookOpenIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
        />
        <EmptyState
          icon={BookOpenIcon}
          title="Chart of accounts could not be read"
          description={errorMessage}
        />
      </main>
    );
  }

  return (
    <main className="min-h-0 flex-1 px-4 py-4 sm:px-6">
      <AccountsScreen
        groups={mastersResult.data}
        canWrite={resolution.tenant.role !== "viewer"}
        canAdjustSuspense={
          resolution.tenant.role === "owner" ||
          resolution.tenant.role === "admin"
        }
        openingBalanceSummary={openingResult.data}
      />
    </main>
  );
}
