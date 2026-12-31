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
import { getCustomDocumentTypeById } from "@coridawn/services/custom-document-types";
import { createTransactionService } from "@coridawn/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { UpgradeGate } from "@/components/billing/upgrade-gate";
import { DocumentStudio } from "@/modules/custom-docs/studio/document-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit Document Type — Document Studio — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);
const txService = createTransactionService();

export default async function EditCustomDocumentTypePage({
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
  const [doc, accounts, costCentres] = await Promise.all([
    getCustomDocumentTypeById(scope, id, { requireEntitled: true }),
    txService.listAccounts(scope),
    listCostCentres(scope).catch(() => []),
  ]);

  if (!doc) notFound();

  const initialBlueprint =
    doc.blueprintJson ??
    (() => {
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
        placeholder: f.placeholder,
        helpText: f.helpText,
        defaultValue: f.defaultValue,
        options: f.options,
        order: i,
        audience: f.audience ?? ("both" as const),
      }));
      const graph = synthesizeDefaultGraphForFields(fields, {
        preset: "simple_double_entry",
        amountFieldKey: doc.postingRulesJson.amountFieldKey,
        debitAccountId: doc.postingRulesJson.defaultDebitAccountId,
        creditAccountId: doc.postingRulesJson.defaultCreditAccountId,
      });
      return {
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
    })();

  return (
    <DocumentStudio
      initialBlueprint={initialBlueprint}
      editingId={doc.id}
      accounts={accounts}
      costCentres={costCentres.map((c) => ({ id: c.id, name: c.name }))}
      companyStateCode={tenant.stateCode ?? undefined}
      sourceTemplateCode={doc.sourceTemplateCode ?? null}
    />
  );
}
