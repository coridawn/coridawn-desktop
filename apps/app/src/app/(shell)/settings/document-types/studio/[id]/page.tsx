import { accountsUrl } from "@coridawn/config/urls";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { systemClock } from "@coridawn/contracts";
import { synthesizeDefaultGraphForFields } from "@coridawn/kernel/document-type-compiler";
import {
  checkCustomDocumentTypesEntitlement,
  resolvePeriod,
} from "@coridawn/services";
import { listCostCentres } from "@coridawn/services/cpc";
import {
  findCatalogBlueprint,
  getCustomDocumentTypeById,
  STUDIO_STARTER_BLUEPRINTS,
} from "@coridawn/services/custom-document-types";
import { createTransactionService } from "@coridawn/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { UpgradeGate } from "@/components/billing/upgrade-gate";
import { DocumentStudio } from "@/modules/custom-docs/studio/document-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Document Studio — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const txService = createTransactionService();
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DocumentStudioRoutePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") {
      redirect(`${ACCOUNTS_URL}/sign-in`);
    }
    redirect("/onboarding");
  }

  const { id } = await params;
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
  const [accounts, costCentres] = await Promise.all([
    txService.listAccounts(scope),
    listCostCentres(scope).catch(() => []),
  ]);

  if (id === "new") {
    return (
      <DocumentStudio
        initialBlueprint={STUDIO_STARTER_BLUEPRINTS[0]!.blueprint}
        accounts={accounts}
        costCentres={costCentres.map((c) => ({ id: c.id, name: c.name }))}
        companyStateCode={tenant.stateCode ?? undefined}
      />
    );
  }

  if (UUID_RE.test(id)) {
    const doc = await getCustomDocumentTypeById(scope, id, {
      requireEntitled: true,
    });
    if (!doc) notFound();
    const fields = doc.layoutJson.fields.map((f, i) => ({
      id: f.id,
      key: f.key,
      label: f.label,
      type: f.type,
      colSpan: (f.colSpan === 3 ||
      f.colSpan === 4 ||
      f.colSpan === 6 ||
      f.colSpan === 8 ||
      f.colSpan === 12
        ? f.colSpan
        : 6) as 3 | 4 | 6 | 8 | 12,
      required: f.required,
      order: i,
      audience: f.audience ?? ("both" as const),
    }));
    const graph = synthesizeDefaultGraphForFields(fields);
    const bp = doc.blueprintJson ?? {
      schemaVersion: doc.schemaVersion ?? 1,
      code: doc.code,
      name: doc.name,
      description: doc.description,
      category: doc.category,
      baseVoucherType: doc.baseVoucherType,
      prefix: doc.prefix,
      iconName: doc.iconName,
      numbering: {
        format: doc.numberingFormat,
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner", "admin", "accountant"],
      fields,
      nodes: graph.nodes,
      edges: graph.edges,
      sampleValues: {},
      badges: [],
      suggestedNewLedgers: [],
    };
    return (
      <DocumentStudio
        initialBlueprint={bp}
        editingId={doc.id}
        accounts={accounts}
        costCentres={costCentres.map((c) => ({ id: c.id, name: c.name }))}
        companyStateCode={tenant.stateCode ?? undefined}
        sourceTemplateCode={doc.sourceTemplateCode ?? null}
      />
    );
  }

  const catalogTpl = findCatalogBlueprint(id);
  if (!catalogTpl) notFound();

  return (
    <DocumentStudio
      initialBlueprint={{
        ...catalogTpl.blueprint,
        code: `${catalogTpl.code}-custom`,
        name: `${catalogTpl.name} (Custom)`,
        prefix: `${catalogTpl.prefix.slice(0, 6)}C`,
      }}
      accounts={accounts}
      costCentres={costCentres.map((c) => ({ id: c.id, name: c.name }))}
      companyStateCode={tenant.stateCode ?? undefined}
      sourceTemplateCode={catalogTpl.code}
    />
  );
}
