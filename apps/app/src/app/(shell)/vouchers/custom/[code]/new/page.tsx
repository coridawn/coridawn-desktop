import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { systemClock } from "@indisoftpro/contracts";
import {
  checkCustomDocumentTypesEntitlement,
  resolvePeriod,
} from "@indisoftpro/services";
import { getCustomDocumentTypeByCode } from "@indisoftpro/services/custom-document-types";
import { createTransactionService } from "@indisoftpro/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { UpgradeGate } from "@/components/billing/upgrade-gate";
import { CustomDocEntryForm } from "@/modules/custom-docs/custom-doc-entry-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New custom document entry — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const txService = createTransactionService();

export default async function NewCustomDocumentEntryPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const { code } = await params;
  const tenant = resolved.tenant;
  const entitlement = await checkCustomDocumentTypesEntitlement(
    tenant.companyId,
  );
  if (!entitlement.allowed) {
    return (
      <UpgradeGate
        currentPlanLabel={entitlement.planName}
        description={entitlement.reason}
        backHref="/vouchers/new"
        backLabel="Back to vouchers"
      />
    );
  }

  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
  const [docType, accounts] = await Promise.all([
    getCustomDocumentTypeByCode(scope, code, { requireEntitled: true }),
    txService.listAccounts(scope),
  ]);

  if (!docType) notFound();

  const today = systemClock.now().toISOString().slice(0, 10);

  return (
    <CustomDocEntryForm
      docType={docType}
      accounts={accounts}
      defaultDate={today}
    />
  );
}
