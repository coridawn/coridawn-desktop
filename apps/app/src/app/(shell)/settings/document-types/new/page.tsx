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
  findCatalogBlueprint,
  STUDIO_STARTER_BLUEPRINTS,
} from "@coridawn/services/custom-document-types";
import { createTransactionService } from "@coridawn/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { UpgradeGate } from "@/components/billing/upgrade-gate";
import { DocumentStudio } from "@/modules/custom-docs/studio/document-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New Document Type — Document Studio — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const txService = createTransactionService();

export default async function NewCustomDocumentTypePage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; ai?: string }>;
}) {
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

  const sp = await searchParams;
  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
  const [accounts, costCentres] = await Promise.all([
    txService.listAccounts(scope),
    listCostCentres(scope).catch(() => []),
  ]);

  const templateItem = sp.template ? findCatalogBlueprint(sp.template) : null;
  const baseBlueprint =
    templateItem?.blueprint ?? STUDIO_STARTER_BLUEPRINTS[0]!.blueprint;
  const forkedBlueprint = templateItem
    ? {
        ...baseBlueprint,
        code: `${baseBlueprint.code}-custom`,
        name: `${baseBlueprint.name} (Custom)`,
        prefix: `${baseBlueprint.prefix.slice(0, 6)}C`,
      }
    : baseBlueprint;

  return (
    <DocumentStudio
      initialBlueprint={forkedBlueprint}
      accounts={accounts}
      costCentres={costCentres.map((c) => ({ id: c.id, name: c.name }))}
      companyStateCode={tenant.stateCode ?? undefined}
      autoFocusAi={sp.ai === "1"}
      sourceTemplateCode={templateItem?.code ?? null}
    />
  );
}
