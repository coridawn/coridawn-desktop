import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@indisoftpro/contracts";
import {
  checkCustomDocumentTypesEntitlement,
  resolvePeriod,
} from "@indisoftpro/services";
import { createTransactionService } from "@indisoftpro/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { UpgradeGate } from "@/components/billing/upgrade-gate";
import { CustomDocWizard } from "@/modules/custom-docs/custom-doc-wizard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New custom document type — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const txService = createTransactionService();

export default async function NewCustomDocumentTypePage() {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const tenant = resolved.tenant;
  const entitlement = await checkCustomDocumentTypesEntitlement(
    tenant.companyId,
  );
  if (!entitlement.allowed) {
    return (
      <UpgradeGate
        currentPlanLabel={entitlement.planName}
        description={entitlement.reason}
        backHref="/settings/document-types"
        backLabel="Back"
      />
    );
  }

  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
  const accounts = await txService.listAccounts(scope);

  return <CustomDocWizard accounts={accounts} />;
}
