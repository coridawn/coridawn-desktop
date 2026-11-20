"use server";

import { revalidatePath } from "next/cache";
import {
  listAccountMasters,
  type AccountGroupRow,
} from "@indisoftpro/services/accounts";
import {
  bulkAssignNeedsAllocation,
  bulkUpdateCostCentres,
  commitImportCpcMastersCsv,
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  deleteOrArchiveCostCentre,
  deleteOrArchiveProfitCentre,
  dryRunImportCpcMastersCsv,
  exportCpcMastersCsv,
  exportTallyCostCentresXml,
  getCentreImpactPreview,
  getCpcDashboardWidgets,
  getCpcSettings,
  getCpcMastersCsvTemplate,
  getNeedsAllocationQueue,
  importTallyCostCentresXml,
  listAllocationTemplates,
  listCostCategories,
  listCostCentres,
  listProfitCentres,
  reclassifyVoucherLineAnalysis,
  runCpcSetupWizard,
  saveAllocationTemplate,
  updateAccountGroupAnalysisModes,
  updateCostCentre,
  updateCpcSettings,
  updateProfitCentre,
  type AnalysisMode,
  type AllocationTemplateDto,
  type CentreImpactPreview,
  type CostCategoryRow,
  type CostCentreRow,
  type CpcDashboardWidgets,
  type CpcSettings,
  type CreateCostCentreInput,
  type CreateProfitCentreInput,
  type MastersDryRunResult,
  type NeedsAllocationQueueResult,
  type ProfitCentreRow,
  type ReclassifyVoucherLineInput,
  type ReclassifyVoucherLineResult,
  type SetupWizardInput,
  type UpdateCostCentreInput,
  type UpdateCpcSettingsInput,
  type UpdateProfitCentreInput,
} from "@indisoftpro/services/cpc";
import { authorize } from "@indisoftpro/services/security";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

export interface CpcBootstrapData {
  settings: CpcSettings;
  categories: CostCategoryRow[];
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  groups: AccountGroupRow[];
  canManageCostCentres: boolean;
  canManageProfitCentres: boolean;
}

export async function getCpcBootstrapAction(): Promise<
  GateResult<CpcBootstrapData>
> {
  const gate = await readGate();
  return attempt(gate, "load cost and profit centres setup", async (scope, tenant) => {
    const [settings, categories, costCentres, profitCentres, groups] =
      await Promise.all([
        getCpcSettings(scope),
        listCostCategories(scope),
        listCostCentres(scope),
        listProfitCentres(scope),
        listAccountMasters(scope),
      ]);
    return {
      settings,
      categories,
      costCentres,
      profitCentres,
      groups,
      canManageCostCentres: authorize(tenant.role, "cc.manage").allowed,
      canManageProfitCentres: authorize(tenant.role, "pc.manage").allowed,
    };
  });
}

export async function updateCpcSettingsAction(
  input: UpdateCpcSettingsInput,
): Promise<GateResult<CpcSettings>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "update cost and profit centre settings", async (scope) => {
    const updated = await updateCpcSettings(scope, input);
    revalidatePath("/", "layout");
    revalidatePath("/settings/cost-profit-centres");
    revalidatePath("/accounting/cost-centres");
    revalidatePath("/accounting/profit-centres");
    return updated;
  });
}

export async function updateGroupAnalysisModesAction(
  updates: Array<{
    groupId: string;
    costCentreMode: AnalysisMode;
    profitCentreMode: AnalysisMode;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
  }>,
): Promise<GateResult<{ ok: true }>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "update account group analysis rules", async (scope) => {
    await updateAccountGroupAnalysisModes(scope, updates);
    revalidatePath("/settings/cost-profit-centres");
    revalidatePath("/accounts");
    return { ok: true as const };
  });
}

export async function runCpcSetupWizardAction(
  input: SetupWizardInput,
): Promise<
  GateResult<{
    createdCostCentres: number;
    createdProfitCentres: number;
    settings: CpcSettings;
  }>
> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "run cost and profit centre wizard", async (scope) => {
    const res = await runCpcSetupWizard(scope, input);
    revalidatePath("/", "layout");
    revalidatePath("/settings/cost-profit-centres");
    revalidatePath("/accounting/cost-centres");
    revalidatePath("/accounting/profit-centres");
    return res;
  });
}

export async function createCostCategoryAction(input: {
  code: string;
  name: string;
}): Promise<GateResult<CostCategoryRow>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "create cost category", async (scope) => {
    const row = await createCostCategory(scope, input);
    revalidatePath("/accounting/cost-centres");
    return row;
  });
}

export async function listCostCentresAction(): Promise<
  GateResult<CostCentreRow[]>
> {
  const gate = await readGate();
  return attempt(gate, "list cost centres", (scope) => listCostCentres(scope));
}

export async function createCostCentreAction(
  input: CreateCostCentreInput,
): Promise<GateResult<CostCentreRow>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "create cost centre", async (scope) => {
    const row = await createCostCentre(scope, input);
    revalidatePath("/accounting/cost-centres");
    return row;
  });
}

export async function updateCostCentreAction(
  id: string,
  input: UpdateCostCentreInput,
): Promise<GateResult<CostCentreRow>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "update cost centre", async (scope) => {
    const row = await updateCostCentre(scope, id, input);
    revalidatePath("/accounting/cost-centres");
    return row;
  });
}

export async function getCentreImpactPreviewAction(
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
): Promise<GateResult<CentreImpactPreview>> {
  const gate = await readGate();
  return attempt(gate, "preview centre impact", (scope) =>
    getCentreImpactPreview(scope, dimension, centreId),
  );
}

export async function deleteOrArchiveCostCentreAction(
  id: string,
): Promise<GateResult<{ mode: "deleted" | "archived"; impact: CentreImpactPreview }>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "archive or delete cost centre", async (scope) => {
    const res = await deleteOrArchiveCostCentre(scope, id);
    revalidatePath("/accounting/cost-centres");
    return res;
  });
}

export async function bulkUpdateCostCentresAction(input: {
  ids: string[];
  action: "block" | "close" | "activate" | "move";
  targetParentId?: string | null;
}): Promise<GateResult<{ updated: number }>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "bulk update cost centres", async (scope) => {
    const res = await bulkUpdateCostCentres(scope, input);
    revalidatePath("/accounting/cost-centres");
    return res;
  });
}

export async function listProfitCentresAction(): Promise<
  GateResult<ProfitCentreRow[]>
> {
  const gate = await readGate();
  return attempt(gate, "list profit centres", (scope) =>
    listProfitCentres(scope),
  );
}

export async function createProfitCentreAction(
  input: CreateProfitCentreInput,
): Promise<GateResult<ProfitCentreRow>> {
  const gate = await writeGate("pc.manage");
  return attempt(gate, "create profit centre", async (scope) => {
    const row = await createProfitCentre(scope, input);
    revalidatePath("/accounting/profit-centres");
    return row;
  });
}

export async function updateProfitCentreAction(
  id: string,
  input: UpdateProfitCentreInput,
): Promise<GateResult<ProfitCentreRow>> {
  const gate = await writeGate("pc.manage");
  return attempt(gate, "update profit centre", async (scope) => {
    const row = await updateProfitCentre(scope, id, input);
    revalidatePath("/accounting/profit-centres");
    return row;
  });
}

export async function deleteOrArchiveProfitCentreAction(
  id: string,
): Promise<GateResult<{ mode: "deleted" | "archived"; impact: CentreImpactPreview }>> {
  const gate = await writeGate("pc.manage");
  return attempt(gate, "archive or delete profit centre", async (scope) => {
    const res = await deleteOrArchiveProfitCentre(scope, id);
    revalidatePath("/accounting/profit-centres");
    return res;
  });
}

export async function getCpcCsvTemplateAction(
  kind: "cost_centre" | "profit_centre",
): Promise<GateResult<string>> {
  const gate = await readGate();
  return attempt(gate, "generate CSV template", async () =>
    getCpcMastersCsvTemplate(kind),
  );
}

export async function dryRunImportCpcMastersAction(
  kind: "cost_centre" | "profit_centre",
  csvText: string,
): Promise<GateResult<MastersDryRunResult>> {
  const gate = await readGate();
  return attempt(gate, "validate masters import", (scope) =>
    dryRunImportCpcMastersCsv(scope, kind, csvText),
  );
}

export async function commitImportCpcMastersAction(
  kind: "cost_centre" | "profit_centre",
  csvText: string,
): Promise<GateResult<{ created: number; updated: number }>> {
  const gate = await writeGate(
    kind === "cost_centre" ? "cc.manage" : "pc.manage",
  );
  return attempt(gate, "import masters CSV", async (scope) => {
    const res = await commitImportCpcMastersCsv(scope, kind, csvText);
    if (res.errors.length > 0) {
      throw new Error(res.errors[0]!.error);
    }
    revalidatePath("/accounting/cost-centres");
    revalidatePath("/accounting/profit-centres");
    return { created: res.created, updated: res.updated };
  });
}

export async function exportCpcMastersAction(
  kind: "cost_centre" | "profit_centre",
): Promise<GateResult<string>> {
  const gate = await readGate();
  return attempt(gate, "export masters CSV", (scope) =>
    exportCpcMastersCsv(scope, kind),
  );
}

export async function importTallyCostCentresXmlAction(
  xmlContent: string,
): Promise<
  GateResult<{ categoriesCreated: number; costCentresCreated: number }>
> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "import Tally XML cost centres", async (scope) => {
    const res = await importTallyCostCentresXml(scope, xmlContent);
    revalidatePath("/accounting/cost-centres");
    return res;
  });
}

export async function exportTallyCostCentresXmlAction(): Promise<
  GateResult<string>
> {
  const gate = await readGate();
  return attempt(gate, "export Tally XML cost centres", (scope) =>
    exportTallyCostCentresXml(scope),
  );
}

export async function listAllocationTemplatesAction(): Promise<
  GateResult<AllocationTemplateDto[]>
> {
  const gate = await readGate();
  return attempt(gate, "list allocation templates", (scope) =>
    listAllocationTemplates(scope),
  );
}

export async function saveAllocationTemplateAction(input: {
  name: string;
  costCategoryId?: string | null;
  rows: Array<{ costCentreId: string; costCentreName?: string; percent: string }>;
}): Promise<GateResult<AllocationTemplateDto>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "save allocation template", (scope) =>
    saveAllocationTemplate(scope, input),
  );
}

export async function reclassifyVoucherLineAction(
  input: ReclassifyVoucherLineInput,
): Promise<GateResult<ReclassifyVoucherLineResult>> {
  const gate = await writeGate("analysis.reclassify");
  return attempt(gate, "reclassify voucher line analysis", async (scope) => {
    const res = await reclassifyVoucherLineAnalysis(scope, input);
    revalidatePath(`/vouchers/${res.voucherId}`);
    revalidatePath("/vouchers");
    revalidatePath("/reports/needs-allocation");
    revalidatePath("/reports");
    return res;
  });
}

export async function getNeedsAllocationQueueAction(
  filters?: Parameters<typeof getNeedsAllocationQueue>[1],
): Promise<GateResult<NeedsAllocationQueueResult>> {
  const gate = await readGate();
  return attempt(gate, "load needs allocation queue", (scope) =>
    getNeedsAllocationQueue(scope, filters),
  );
}

export async function bulkAssignNeedsAllocationAction(
  input: Parameters<typeof bulkAssignNeedsAllocation>[1],
): Promise<GateResult<{ updated: number }>> {
  const gate = await writeGate("analysis.reclassify");
  return attempt(gate, "bulk assign needs allocation", async (scope) => {
    const res = await bulkAssignNeedsAllocation(scope, input);
    revalidatePath("/vouchers");
    revalidatePath("/reports/needs-allocation");
    revalidatePath("/reports");
    return res;
  });
}

export async function getCpcDashboardWidgetsAction(): Promise<
  GateResult<CpcDashboardWidgets>
> {
  const gate = await readGate();
  return attempt(gate, "load cost and profit dashboard widgets", (scope) =>
    getCpcDashboardWidgets(scope),
  );
}
