import { accountsUrl } from "@coridawn/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@coridawn/contracts";
import {
  checkCustomDocumentTypesEntitlement,
  resolvePeriod,
} from "@coridawn/services";
import {
  listCustomDocumentTypes,
  listCustomDocumentVoucherCounts,
} from "@coridawn/services/custom-document-types";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { UpgradeGate } from "@/components/billing/upgrade-gate";
import { CustomDocsList } from "@/modules/custom-docs/custom-docs-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Custom document types — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function CustomDocumentTypesSettingsPage() {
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
        backHref="/settings/profile"
        backLabel="Back to settings"
      />
    );
  }

  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
  const [items, counts] = await Promise.all([
    listCustomDocumentTypes(scope, { requireEntitled: true }),
    listCustomDocumentVoucherCounts(scope),
  ]);

  const canEdit =
    tenant.role !== "viewer" && tenant.role !== "ca_auditor";

  return (
    <CustomDocsList
      items={items}
      countsByDocId={counts}
      canEdit={canEdit}
    />
  );
}
