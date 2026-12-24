import { accountsUrl } from "@coridawn/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@coridawn/contracts";
import {
  checkCustomDocumentTypesEntitlement,
  resolvePeriod,
} from "@coridawn/services";
import { listCostCentres } from "@coridawn/services/cpc";
import {
  listCustomDocumentTypes,
  listCustomDocumentVoucherCounts,
  listSystemVoucherCounts,
  SYSTEM_DOCUMENT_BLUEPRINTS,
} from "@coridawn/services/custom-document-types";
import { createTransactionService } from "@coridawn/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { DocumentTypesCatalog } from "@/modules/custom-docs/document-types-catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Document Types Studio — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const txService = createTransactionService();

export default async function DocumentTypesSettingsPage() {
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
  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));

  const [customItems, customCounts, systemCounts, accounts, costCentres] =
    await Promise.all([
      entitlement.allowed
        ? listCustomDocumentTypes(scope, { requireEntitled: true }).catch(
            () => [],
          )
        : Promise.resolve([]),
      entitlement.allowed
        ? listCustomDocumentVoucherCounts(scope).catch(() => ({}))
        : Promise.resolve({}),
      listSystemVoucherCounts(scope).catch(() => ({})),
      txService.listAccounts(scope).catch(() => []),
      listCostCentres(scope).catch(() => []),
    ]);

  const canEdit = tenant.role !== "viewer" && tenant.role !== "ca_auditor";

  return (
    <DocumentTypesCatalog
      systemCatalog={SYSTEM_DOCUMENT_BLUEPRINTS}
      customItems={customItems}
      customCounts={customCounts}
      systemCounts={systemCounts}
      accounts={accounts}
      costCentres={costCentres.map((c) => ({ id: c.id, name: c.name }))}
      companyStateCode={tenant.stateCode ?? undefined}
      canEdit={canEdit}
      entitled={entitlement.allowed}
      planName={entitlement.planName}
    />
  );
}
