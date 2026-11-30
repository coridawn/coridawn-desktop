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
  title: "Settle Payables — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function SettlePayablesPage() {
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
  const suppliers = await partySvc.listParties(scope, { side: "creditor" });

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={<RepeatIcon className="size-5 text-chart-1" aria-hidden="true" />}
        title="Settle supplier bills"
        description="Match open purchase bills against supplier advances, on-account payments, and debit notes."
      />
      <SettlementWorkspace
        parties={suppliers.map((s) => ({ id: s.accountId, name: s.name }))}
        partyLabel="Supplier"
        canEdit={resolved.tenant.role !== "viewer"}
      />
    </main>
  );
}
