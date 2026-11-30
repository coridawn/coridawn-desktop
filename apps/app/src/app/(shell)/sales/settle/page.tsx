import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import { createPartyService } from "@indisoftpro/services/parties";
import { RepeatIcon } from "@indisoftpro/ui/components/ui/icons";
import { SettlementWorkspace } from "@/components/billwise/settlement-workspace";
import { SceneHeader } from "@/components/shell/scene-header";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

export const metadata: Metadata = {
  title: "Settle Receivables — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function SettleReceivablesPage() {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );
  const partySvc = createPartyService();
  const customers = await partySvc.listParties(scope, { side: "debtor" });

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={<RepeatIcon className="size-5 text-chart-1" aria-hidden="true" />}
        title="Settle customer bills"
        description="Match open sales invoices against customer advances, on-account receipts, and credit notes."
      />
      <SettlementWorkspace
        parties={customers.map((c) => ({ id: c.accountId, name: c.name }))}
        partyLabel="Customer"
        canEdit={resolved.tenant.role !== "viewer"}
      />
    </main>
  );
}
