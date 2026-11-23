import type { Metadata } from "next";
import Link from "next/link";
import { CalculatorIcon } from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant, reportScope } from "@/lib/tenant-context";
import {
  listChargesAction,
  listTdsTcsRegisterAction,
} from "@/app/(shell)/charges/actions";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  financialYearOf,
  systemClock,
  type IsoDate,
  type Period,
} from "@indisoftpro/contracts";
import { TdsTcsScreen } from "@/modules/gst/tds-tcs-screen";

export const metadata: Metadata = {
  title: "TDS, TCS & Charges — Indisoftpro",
};

export default async function TdsTcsPage() {
  const header = (
    <SceneHeader
      actions={
        <Button variant="tertiary" size="sm" render={<Link href="/gst" />}>
          Back to tax summary
        </Button>
      }
      description="Statutory TDS/TCS register (ITA 2025 Sec. 393/394), PAN overrides, and ledger-backed additional charges."
      icon={
        <CalculatorIcon aria-hidden="true" className="size-5 text-chart-1" />
      }
      title="TDS, TCS & Charges"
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

  const today = systemClock.today();
  const fy = financialYearOf(today);
  const period: Period = {
    key: "this_fy",
    from: fy.from as IsoDate,
    to: fy.to as IsoDate,
    compareFrom: null,
    compareTo: null,
  };
  const scope = reportScope(resolution.tenant, period);

  const [regRes, chgRes, accounts] = await Promise.all([
    listTdsTcsRegisterAction(fy.from, fy.to),
    listChargesAction(undefined, true),
    createTransactionService().listAccounts(scope),
  ]);

  if (!regRes.ok || !chgRes.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={
            !regRes.ok
              ? regRes.error
              : !chgRes.ok
                ? chgRes.error
                : "Could not load TDS/TCS data."
          }
          icon={CalculatorIcon}
          title="TDS/TCS workspace unavailable"
        />
      </main>
    );
  }

  const ledgers = accounts
    .filter(
      (a) =>
        !a.isParty &&
        (a.reservedKey === "direct_expenses" ||
          a.reservedKey === "indirect_expenses" ||
          a.reservedKey === "indirect_incomes" ||
          a.reservedKey === "direct_incomes"),
    )
    .map((a) => ({ id: a.id, name: a.name }));

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <TdsTcsScreen
        register={regRes.data}
        charges={chgRes.data}
        ledgers={ledgers}
        canWrite={resolution.tenant.role !== "viewer"}
      />
    </main>
  );
}
