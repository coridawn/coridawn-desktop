import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@coridawn/ui/components/ui/button";
import { BellIcon, LandmarkIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { BankScreen } from "@/modules/bank/bank-screen";
import { resolveTenant } from "@/lib/tenant-context";
import { getAccountsForVoucherAction } from "../vouchers/actions";
import { getBankOverviewAction } from "./actions";

export const metadata = {
  title: "Banking — Coridawn",
} satisfies Metadata;

export default async function BankPage() {
  const header = (
    <SceneHeader
      description="Import a statement, match lines to your entries, and see what is still open in each account."
      icon={<LandmarkIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Banking"
      actions={
        <Button
          variant="tertiary"
          size="sm"
          shape="control"
          render={<Link href="/notifications" />}
        >
          <BellIcon aria-hidden="true" className="size-3.5" />
          Notices
        </Button>
      }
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

  const [overview, accounts] = await Promise.all([
    getBankOverviewAction(),
    getAccountsForVoucherAction(),
  ]);

  if (!overview.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={overview.error}
          icon={LandmarkIcon}
          title="Bank data could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <BankScreen
        accounts={accounts.ok ? accounts.data : []}
        overview={overview.data}
      />
    </main>
  );
}
