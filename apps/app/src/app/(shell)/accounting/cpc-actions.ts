"use server";

import { revalidatePath } from "next/cache";
import {
  listAccountMasters,
  type AccountGroupRow,
} from "@coridawn/services/accounts";
import {
  approveBudget,
  applyDefaultBackfill,
  auditCpcIntegrity,
  batchResolveUnallocatedWithAi,
  bulkAssignNeedsAllocation,
  bulkUpdateCostCentres,
  carryForwardSkfValues,
  commitImportCpcMastersCsv,
  computeBudgetPhasing,
  computeWeightedSettlementAnalysisRatios,
  createAllocationCycle,
  createBudget,
  createCostCategory,
  createCostCentre,
  createCpcRule,
  createProfitCentre,
  createRevisedBudgetVersion,
  createStatisticalKeyFigure,
  deleteOrArchiveCostCentre,
  deleteOrArchiveProfitCentre,
  dryRunImportCpcMastersCsv,
  exportCpcMastersCsv,
  exportTallyCostCentresXml,
  fiscalYearInfoForDate,
  generateGroundedCfoInsights,
  getBudget,
  getBudgetVsActualReport,
  getCentreImpactPreview,
  getCentreTimeline,
  getCentreWhereUsed,
  getCostCentreDrilldownVouchers,
  getCpcDashboardWidgets,
  getCpcSettings,
  getCpcTierSettings,
  getGlobalControllingTimeline,
  getIndAs108SegmentReport,
  getMatrixCellDrilldownVouchers,
  getProfitCentreBalanceSheetReport,
  getProfitCentreUnitEconomics,
  getCpcMastersCsvTemplate,
  getNeedsAllocationQueue,
  getVoucherCausalTimeline,
  importTallyCostCentresXml,
  listAllocationCycles,
  listAllocationCycleRuns,
  listAllocationTemplates,
  listBudgets,
  listCentreAuditLog,
  listCompanyMembersForAccess,
  listCostCategories,
  listCostCentres,
  listCpcRules,
  listProfitCentres,
  listStatisticalKeyFigures,
  listStatisticalKeyValues,
  listUserAnalysisAccess,
  lockBudget,
  previewAllocationCycle,
  previewDefaultBackfill,
  reclassifyVoucherLineAnalysis,
  reverseAllocationCycleRun,
  runAllocationCycle,
  runCpcReport,
  runCpcSetupWizard,
  saveAllocationTemplate,
  saveBudgetLines,
  saveLearnedCpcRule,
  setUserAnalysisAccess,
  suggestBundleForLines,
  suggestPeriodEndAllocationDraft,
  suggestStockItemDefaults,
  translateNaturalLanguageToCpcConfig,
  updateAccountGroupAnalysisModes,
  updateAllocationCycle,
  updateCentreGovernance,
  updateCostCentre,
  updateCpcSettings,
  updateCpcTierSettings,
  updateProfitCentre,
  upsertStatisticalKeyValues,
  validateCentresForDateInTx,
  type AllocationCycleDto,
  type BatchUnallocatedProposal,
  type AllocationCyclePreview,
  type AllocationCycleReceiverConfig,
  type AllocationCycleRunDto,
  type AllocationViewMode,
  type AnalysisMode,
  type AllocationTemplateDto,
  type BackfillApplyResult,
  type BackfillPreviewResult,
  type BudgetDetail,
  type BudgetDimension,
  type BudgetLineInput,
  type BudgetSummaryRow,
  type BudgetVsActualReport,
  type CentreAuditLogEntry,
  type CentreImpactPreview,
  type ClonedCentreValidationWarning,
  type CompanyMemberForAccessDto,
  type ComputePhasingInput,
  type ComputePhasingResult,
  type CostCategoryRow,
  type CostCentreDrilldownRow,
  type CostCentreRow,
  type CpcBreakupPresentationMode,
  type CpcDashboardWidgets,
  type CpcIntegrityAuditResult,
  type CpcMatrixMeasure,
  type CpcRegisterFilterMode,
  type CpcReportResult,
  type CpcRuleDto,
  type CpcSettings,
  type CpcTimelineCategory,
  type CpcTimelineEventDto,
  type SuggestBundleLinesInput,
  type CreateBudgetInput,
  type CreateCostCentreInput,
  type CreateProfitCentreInput,
  type GlReconciliationResult,
  type GroundedCfoInsight,
  type MastersDryRunResult,
  type MatrixCellDrilldownRow,
  type NeedsAllocationQueueResult,
  type PcComparisonMode,
  type PeriodEndAllocationDraftSuggestion,
  type ProfitCentreRow,
  type ReclassifyVoucherLineInput,
  type ReclassifyVoucherLineResult,
  type SetupWizardInput,
  type StatisticalKeyFigureDto,
  type StatisticalKeyValueDto,
  type UnitEconomicsReport,
  type UpdateCostCentreInput,
  type UpdateCpcSettingsInput,
  type UpdateProfitCentreInput,
  type UserAnalysisAccessRow,
  verifyCpcGlReconciliation,
} from "@coridawn/services/cpc";
import { generateCpcAuditWorkbookBuffer } from "@coridawn/importers";
import type { IsoDate } from "@coridawn/contracts";
import { authorize } from "@coridawn/services/security";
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
  unallocatedCount: number;
  canManageCostCentres: boolean;
  canManageProfitCentres: boolean;
}

export async function getCpcBootstrapAction(): Promise<
  GateResult<CpcBootstrapData>
> {
  const gate = await readGate();
  return attempt(
    gate,
    "load cost and profit centres setup",
    async (scope, tenant) => {
      const [
        settings,
        categories,
        costCentres,
        profitCentres,
        groups,
        widgets,
      ] = await Promise.all([
        getCpcSettings(scope),
        listCostCategories(scope),
        listCostCentres(scope),
        listProfitCentres(scope),
        listAccountMasters(scope),
        getCpcDashboardWidgets(scope),
      ]);
      return {
        settings,
        categories,
        costCentres,
        profitCentres,
        groups,
        unallocatedCount: widgets.unallocatedCount,
        canManageCostCentres: authorize(tenant.role, "cc.manage").allowed,
        canManageProfitCentres: authorize(tenant.role, "pc.manage").allowed,
      };
    },
  );
}

export async function updateCpcSettingsAction(
  input: UpdateCpcSettingsInput,
): Promise<GateResult<CpcSettings>> {
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
  return attempt(
    gate,
    "update cost and profit centre settings",
    async (scope) => {
      const updated = await updateCpcSettings(scope, input);
      revalidatePath("/", "layout");
      revalidatePath("/settings/cost-profit-centres");
      revalidatePath("/accounting/cost-centres");
      revalidatePath("/accounting/profit-centres");
      return updated;
    },
  );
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
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
  return attempt(gate, "update account group analysis rules", async (scope) => {
    await updateAccountGroupAnalysisModes(scope, updates);
    revalidatePath("/settings/cost-profit-centres");
    revalidatePath("/accounts");
    return { ok: true as const };
  });
}

export async function runCpcSetupWizardAction(input: SetupWizardInput): Promise<
  GateResult<{
    createdCostCentres: number;
    createdProfitCentres: number;
    settings: CpcSettings;
  }>
> {
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
): Promise<
  GateResult<{ mode: "deleted" | "archived"; impact: CentreImpactPreview }>
> {
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
  const gate = await writeGate("pc.manage", {
    requiredFeature: "profit_centres",
  });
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
  const gate = await writeGate("pc.manage", {
    requiredFeature: "profit_centres",
  });
  return attempt(gate, "update profit centre", async (scope) => {
    const row = await updateProfitCentre(scope, id, input);
    revalidatePath("/accounting/profit-centres");
    return row;
  });
}

export async function deleteOrArchiveProfitCentreAction(
  id: string,
): Promise<
  GateResult<{ mode: "deleted" | "archived"; impact: CentreImpactPreview }>
> {
  const gate = await writeGate("pc.manage", {
    requiredFeature: "profit_centres",
  });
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
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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
  rows: Array<{
    costCentreId: string;
    costCentreName?: string;
    percent: string;
  }>;
}): Promise<GateResult<AllocationTemplateDto>> {
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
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

export interface BudgetsBootstrapData {
  settings: CpcSettings;
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  groups: AccountGroupRow[];
  budgets: BudgetSummaryRow[];
  defaultFiscalYearName: string;
  canManageBudgets: boolean;
  canApproveBudgets: boolean;
}

export async function getBudgetsBootstrapAction(): Promise<
  GateResult<BudgetsBootstrapData>
> {
  const gate = await readGate();
  return attempt(gate, "load budgets workspace", async (scope, tenant) => {
    const [settings, costCentres, profitCentres, groups, budgets] =
      await Promise.all([
        getCpcSettings(scope),
        listCostCentres(scope),
        listProfitCentres(scope),
        listAccountMasters(scope),
        listBudgets(scope),
      ]);
    const today = scope.period.to;
    const defaultFy = fiscalYearInfoForDate(today).fiscalYearName;
    return {
      settings,
      costCentres,
      profitCentres,
      groups,
      budgets,
      defaultFiscalYearName: defaultFy,
      canManageBudgets: authorize(tenant.role, "budget.manage").allowed,
      canApproveBudgets: authorize(tenant.role, "budget.approve").allowed,
    };
  });
}

export async function listBudgetsAction(opts?: {
  fiscalYearName?: string;
  dimension?: BudgetDimension;
}): Promise<GateResult<BudgetSummaryRow[]>> {
  const gate = await readGate();
  return attempt(gate, "list budgets", (scope) => listBudgets(scope, opts));
}

export async function getBudgetAction(
  budgetId: string,
): Promise<GateResult<BudgetDetail | null>> {
  const gate = await readGate();
  return attempt(gate, "load budget detail", (scope) =>
    getBudget(scope, budgetId),
  );
}

export async function createBudgetAction(
  input: CreateBudgetInput,
): Promise<GateResult<BudgetDetail>> {
  const gate = await writeGate("budget.manage", { requiredFeature: "budgets" });
  return attempt(gate, "create budget", async (scope) => {
    const detail = await createBudget(scope, input);
    revalidatePath("/accounting/budgets");
    return detail;
  });
}

export async function saveBudgetLinesAction(
  budgetId: string,
  lines: BudgetLineInput[],
): Promise<GateResult<BudgetDetail>> {
  const gate = await writeGate("budget.manage", { requiredFeature: "budgets" });
  return attempt(gate, "save budget lines", async (scope) => {
    const detail = await saveBudgetLines(scope, budgetId, lines);
    revalidatePath("/accounting/budgets");
    return detail;
  });
}

export async function computeBudgetPhasingAction(
  input: ComputePhasingInput,
): Promise<GateResult<ComputePhasingResult>> {
  const gate = await readGate();
  return attempt(gate, "compute budget phasing", (scope) =>
    computeBudgetPhasing(scope, input),
  );
}

export async function approveBudgetAction(
  budgetId: string,
): Promise<GateResult<BudgetDetail>> {
  const gate = await writeGate("budget.approve");
  return attempt(gate, "approve budget", async (scope) => {
    const detail = await approveBudget(scope, budgetId);
    revalidatePath("/accounting/budgets");
    return detail;
  });
}

export async function lockBudgetAction(
  budgetId: string,
): Promise<GateResult<BudgetDetail>> {
  const gate = await writeGate("budget.approve");
  return attempt(gate, "lock budget", async (scope) => {
    const detail = await lockBudget(scope, budgetId);
    revalidatePath("/accounting/budgets");
    return detail;
  });
}

export async function createRevisedBudgetVersionAction(
  budgetId: string,
  versionLabel?: string,
): Promise<GateResult<BudgetDetail>> {
  const gate = await writeGate("budget.manage", { requiredFeature: "budgets" });
  return attempt(gate, "create revised budget version", async (scope) => {
    const detail = await createRevisedBudgetVersion(
      scope,
      budgetId,
      versionLabel,
    );
    revalidatePath("/accounting/budgets");
    return detail;
  });
}

export async function getBudgetVsActualReportAction(opts?: {
  budgetId?: string;
  fiscalYearName?: string;
  dimension?: BudgetDimension;
  includeCommittedPos?: boolean;
}): Promise<GateResult<BudgetVsActualReport>> {
  const gate = await readGate();
  return attempt(gate, "load budget vs actual report", (scope) =>
    getBudgetVsActualReport(scope, opts),
  );
}

export interface AllocationsBootstrapData {
  settings: CpcSettings;
  costCentres: CostCentreRow[];
  groups: AccountGroupRow[];
  keyFigures: StatisticalKeyFigureDto[];
  cycles: AllocationCycleDto[];
  runs: AllocationCycleRunDto[];
  defaultPeriodMonth: string;
  canRunAllocations: boolean;
}

export async function getAllocationsBootstrapAction(): Promise<
  GateResult<AllocationsBootstrapData>
> {
  const gate = await readGate();
  return attempt(
    gate,
    "load cost allocation workspace",
    async (scope, tenant) => {
      const [settings, costCentres, groups, keyFigures, cycles, runs] =
        await Promise.all([
          getCpcSettings(scope),
          listCostCentres(scope),
          listAccountMasters(scope),
          listStatisticalKeyFigures(scope),
          listAllocationCycles(scope),
          listAllocationCycleRuns(scope),
        ]);
      return {
        settings,
        costCentres,
        groups,
        keyFigures,
        cycles,
        runs,
        defaultPeriodMonth: scope.period.to.slice(0, 7),
        canRunAllocations: authorize(tenant.role, "allocation.run").allowed,
      };
    },
  );
}

export async function listStatisticalKeyFiguresAction(): Promise<
  GateResult<StatisticalKeyFigureDto[]>
> {
  const gate = await readGate();
  return attempt(gate, "list statistical key figures", (scope) =>
    listStatisticalKeyFigures(scope),
  );
}

export async function createStatisticalKeyFigureAction(input: {
  code: string;
  name: string;
  unit: string;
}): Promise<GateResult<StatisticalKeyFigureDto>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(gate, "create statistical key figure", async (scope) => {
    const row = await createStatisticalKeyFigure(scope, input);
    revalidatePath("/accounting/cost-allocation");
    return row;
  });
}

export async function listStatisticalKeyValuesAction(opts?: {
  periodMonth?: string;
  keyFigureId?: string;
}): Promise<GateResult<StatisticalKeyValueDto[]>> {
  const gate = await readGate();
  return attempt(gate, "list statistical key values", (scope) =>
    listStatisticalKeyValues(scope, opts),
  );
}

export async function upsertStatisticalKeyValuesAction(
  entries: Array<{
    keyFigureId: string;
    costCentreId: string;
    periodMonth: string;
    value: string | number;
  }>,
): Promise<GateResult<{ saved: number }>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(gate, "save statistical key values", async (scope) => {
    const res = await upsertStatisticalKeyValues(scope, entries);
    revalidatePath("/accounting/cost-allocation");
    return res;
  });
}

export async function carryForwardSkfValuesAction(input: {
  fromMonth: string;
  toMonth: string;
  keyFigureId?: string | null;
}): Promise<GateResult<{ copied: number }>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(
    gate,
    "carry forward statistical key values",
    async (scope) => {
      const res = await carryForwardSkfValues(
        scope,
        input.fromMonth,
        input.toMonth,
        input.keyFigureId,
      );
      revalidatePath("/accounting/cost-allocation");
      return res;
    },
  );
}

export async function listAllocationCyclesAction(): Promise<
  GateResult<AllocationCycleDto[]>
> {
  const gate = await readGate();
  return attempt(gate, "list allocation cycles", (scope) =>
    listAllocationCycles(scope),
  );
}

export async function createAllocationCycleAction(input: {
  name: string;
  senderCostCentreIds: string[];
  senderAccountGroupIds?: string[];
  receivers: AllocationCycleReceiverConfig[];
}): Promise<GateResult<AllocationCycleDto>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(gate, "create allocation cycle", async (scope) => {
    const row = await createAllocationCycle(scope, input);
    revalidatePath("/accounting/cost-allocation");
    return row;
  });
}

export async function updateAllocationCycleAction(
  cycleId: string,
  input: Parameters<typeof updateAllocationCycle>[2],
): Promise<GateResult<AllocationCycleDto>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(gate, "update allocation cycle", async (scope) => {
    const row = await updateAllocationCycle(scope, cycleId, input);
    revalidatePath("/accounting/cost-allocation");
    return row;
  });
}

export async function previewAllocationCycleAction(
  cycleId: string,
  periodMonth: string,
): Promise<GateResult<AllocationCyclePreview>> {
  const gate = await readGate();
  return attempt(gate, "preview allocation cycle", (scope) =>
    previewAllocationCycle(scope, cycleId, periodMonth),
  );
}

export async function runAllocationCycleAction(input: {
  cycleId: string;
  periodMonth: string;
  idempotencyKey?: string | null;
}): Promise<GateResult<AllocationCycleRunDto>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(gate, "run allocation cycle", async (scope) => {
    const run = await runAllocationCycle(scope, input);
    revalidatePath("/accounting/cost-allocation");
    revalidatePath("/reports");
    revalidatePath("/");
    return run;
  });
}

export async function listAllocationCycleRunsAction(): Promise<
  GateResult<AllocationCycleRunDto[]>
> {
  const gate = await readGate();
  return attempt(gate, "list allocation runs", (scope) =>
    listAllocationCycleRuns(scope),
  );
}

export async function reverseAllocationCycleRunAction(input: {
  runId: string;
  reason: string;
}): Promise<GateResult<AllocationCycleRunDto>> {
  const gate = await writeGate("allocation.run", {
    requiredFeature: "cost_allocation",
  });
  return attempt(gate, "reverse allocation run", async (scope) => {
    const run = await reverseAllocationCycleRun(
      scope,
      input.runId,
      input.reason,
    );
    revalidatePath("/accounting/cost-allocation");
    revalidatePath("/reports");
    revalidatePath("/");
    return run;
  });
}

export async function listCompanyMembersForAccessAction(): Promise<
  GateResult<CompanyMemberForAccessDto[]>
> {
  const gate = await readGate();
  return attempt(gate, "list company members for access control", (scope) =>
    listCompanyMembersForAccess(scope),
  );
}

export async function listUserAnalysisAccessAction(
  targetUserId?: string,
): Promise<GateResult<UserAnalysisAccessRow[]>> {
  const gate = await readGate();
  return attempt(gate, "list user analysis access", (scope) =>
    listUserAnalysisAccess(scope, targetUserId),
  );
}

export async function setUserAnalysisAccessAction(
  input: Parameters<typeof setUserAnalysisAccess>[1],
): Promise<GateResult<{ ok: true }>> {
  const gate = await writeGate("cc.manage", {
    requiredFeature: "cost_centres",
  });
  return attempt(gate, "update user centre access", async (scope) => {
    await setUserAnalysisAccess(scope, input);
    revalidatePath("/accounting/cost-centres");
    revalidatePath("/accounting/profit-centres");
    return { ok: true as const };
  });
}

export async function previewDefaultBackfillAction(input: {
  fromDate: string;
  toDate: string;
}): Promise<GateResult<BackfillPreviewResult>> {
  const gate = await writeGate("analysis.reclassify");
  return attempt(gate, "preview default backfill", (scope) =>
    previewDefaultBackfill(scope, {
      fromDate: input.fromDate as Parameters<
        typeof previewDefaultBackfill
      >[1]["fromDate"],
      toDate: input.toDate as Parameters<
        typeof previewDefaultBackfill
      >[1]["toDate"],
    }),
  );
}

export async function applyDefaultBackfillAction(input: {
  fromDate: string;
  toDate: string;
}): Promise<GateResult<BackfillApplyResult>> {
  const gate = await writeGate("analysis.reclassify");
  return attempt(gate, "apply default backfill", async (scope) => {
    const res = await applyDefaultBackfill(scope, {
      fromDate: input.fromDate as Parameters<
        typeof applyDefaultBackfill
      >[1]["fromDate"],
      toDate: input.toDate as Parameters<
        typeof applyDefaultBackfill
      >[1]["toDate"],
    });
    revalidatePath("/vouchers");
    revalidatePath("/reports");
    revalidatePath("/reports/needs-allocation");
    revalidatePath("/reports/cost-profit-centres");
    revalidatePath("/settings/cost-profit-centres");
    return res;
  });
}

export interface CpcReportsSuitePayload {
  fromDate: IsoDate;
  toDate: IsoDate;
  allocationMode: AllocationViewMode;
  breakupPresentation: CpcBreakupPresentationMode;
  matrixMeasure: CpcMatrixMeasure;
  comparisonMode: PcComparisonMode;
  registerFilter: CpcRegisterFilterMode;
  profitCentrePnl: CpcReportResult;
  pcComparison: CpcReportResult;
  costCentreSummary: CpcReportResult;
  costCentreBreakup: CpcReportResult;
  allocationMatrix: CpcReportResult;
  voucherRegister: CpcReportResult;
  unitEconomics: UnitEconomicsReport;
  reconciliation: GlReconciliationResult;
  audit: CpcIntegrityAuditResult;
}

export async function getCpcReportsSuiteAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
  allocationMode?: AllocationViewMode;
  costCategoryId?: string | null;
  postingType?: "REAL" | "STATISTICAL" | "ALL";
  includeNetZeroPairs?: boolean;
  breakupPresentation?: CpcBreakupPresentationMode;
  matrixMeasure?: CpcMatrixMeasure;
  comparisonMode?: PcComparisonMode;
  registerFilter?: CpcRegisterFilterMode;
}): Promise<GateResult<CpcReportsSuitePayload>> {
  const gate = await readGate();
  return attempt(
    gate,
    "load cost and profit centre financial reports",
    async (scope) => {
      const fromDate = opts?.fromDate ?? scope.period.from;
      const toDate = opts?.toDate ?? scope.period.to;
      const allocationMode: AllocationViewMode =
        opts?.allocationMode ?? "post_allocation";
      const breakupPresentation: CpcBreakupPresentationMode =
        opts?.breakupPresentation ?? "management";
      const matrixMeasure: CpcMatrixMeasure = opts?.matrixMeasure ?? "all";
      const comparisonMode: PcComparisonMode = opts?.comparisonMode ?? "single";
      const registerFilter: CpcRegisterFilterMode =
        opts?.registerFilter ?? "all";
      const reportOpts = {
        fromDate,
        toDate,
        allocationMode,
        costCategoryId: opts?.costCategoryId ?? null,
        postingType: opts?.postingType ?? "REAL",
        includeNetZeroPairs: opts?.includeNetZeroPairs ?? true,
        breakupPresentation,
        matrixMeasure,
        comparisonMode,
        registerFilter,
      };
      const [
        profitCentrePnl,
        pcComparison,
        costCentreSummary,
        costCentreBreakup,
        allocationMatrix,
        voucherRegister,
        unitEconomics,
        reconciliation,
        audit,
      ] = await Promise.all([
        runCpcReport(scope, "pc-pnl", reportOpts),
        runCpcReport(scope, "pc-comparison", reportOpts),
        runCpcReport(scope, "cc-summary", reportOpts),
        runCpcReport(scope, "cc-breakup", reportOpts),
        runCpcReport(scope, "pc-cc-cross", reportOpts),
        runCpcReport(scope, "cc-voucher-register", reportOpts),
        getProfitCentreUnitEconomics(scope, { fromDate, toDate }),
        verifyCpcGlReconciliation(scope, reportOpts),
        auditCpcIntegrity(scope, { fromDate, toDate }),
      ]);
      return {
        fromDate,
        toDate,
        allocationMode,
        breakupPresentation,
        matrixMeasure,
        comparisonMode,
        registerFilter,
        profitCentrePnl,
        pcComparison,
        costCentreSummary,
        costCentreBreakup,
        allocationMatrix,
        voucherRegister,
        unitEconomics,
        reconciliation,
        audit,
      };
    },
  );
}

export async function getMatrixCellDrilldownAction(opts: {
  costCentreId: string;
  profitCentreId: string;
  fromDate?: IsoDate;
  toDate?: IsoDate;
  costCategoryId?: string | null;
  allocationMode?: AllocationViewMode;
}): Promise<GateResult<MatrixCellDrilldownRow[]>> {
  const gate = await readGate();
  return attempt(gate, "load matrix cell vouchers", (scope) =>
    getMatrixCellDrilldownVouchers(scope, opts),
  );
}

export async function getProfitCentreUnitEconomicsAction(opts?: {
  profitCentreId?: string | null;
  fromDate?: IsoDate;
  toDate?: IsoDate;
}): Promise<GateResult<UnitEconomicsReport>> {
  const gate = await readGate();
  return attempt(gate, "load profit centre unit economics", (scope) =>
    getProfitCentreUnitEconomics(scope, opts),
  );
}

export async function suggestPeriodEndAllocationDraftAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
  preferredDriver?: "revenue" | "direct_cost" | "equal";
}): Promise<GateResult<PeriodEndAllocationDraftSuggestion>> {
  const gate = await readGate();
  return attempt(
    gate,
    "suggest period-end overhead allocation draft",
    (scope) => suggestPeriodEndAllocationDraft(scope, opts),
  );
}

export async function exportCpcWorkbookXlsxAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
  allocationMode?: AllocationViewMode;
  costCategoryId?: string | null;
  postingType?: "REAL" | "STATISTICAL" | "ALL";
  includeNetZeroPairs?: boolean;
}): Promise<GateResult<{ filename: string; base64: string }>> {
  const gate = await readGate();
  return attempt(
    gate,
    "export CA/CMA audit workbook (.xlsx)",
    async (scope, tenant) => {
      const fromDate = opts?.fromDate ?? scope.period.from;
      const toDate = opts?.toDate ?? scope.period.to;
      const reportOpts = {
        fromDate,
        toDate,
        allocationMode: opts?.allocationMode ?? ("post_allocation" as const),
        costCategoryId: opts?.costCategoryId ?? null,
        postingType: opts?.postingType ?? ("REAL" as const),
        includeNetZeroPairs: opts?.includeNetZeroPairs ?? true,
      };
      const [
        pcPnl,
        unitEconomics,
        ccSummary,
        ccPnl,
        ccBreakupMgmt,
        ccBreakupLedger,
        matrix,
        register,
        reconciliation,
      ] = await Promise.all([
        runCpcReport(scope, "pc-pnl", reportOpts),
        getProfitCentreUnitEconomics(scope, { fromDate, toDate }),
        runCpcReport(scope, "cc-summary", reportOpts),
        runCpcReport(scope, "cc-pnl", reportOpts),
        runCpcReport(scope, "cc-breakup", {
          ...reportOpts,
          breakupPresentation: "management",
        }),
        runCpcReport(scope, "cc-breakup", {
          ...reportOpts,
          breakupPresentation: "ledger",
        }),
        runCpcReport(scope, "pc-cc-cross", reportOpts),
        runCpcReport(scope, "cc-voucher-register", {
          ...reportOpts,
          registerFilter: "all",
        }),
        verifyCpcGlReconciliation(scope, reportOpts),
      ]);
      const out = await generateCpcAuditWorkbookBuffer({
        companyName: tenant.companyName,
        fromDate,
        toDate,
        pcPnl,
        unitEconomics,
        ccSummary,
        ccPnl,
        ccBreakupMgmt,
        ccBreakupLedger,
        matrix,
        register,
        reconciliation,
      });
      return {
        filename: out.filename,
        base64: out.buffer.toString("base64"),
      };
    },
  );
}

export async function getCostCentreDrilldownAction(opts: {
  costCentreId: string;
  fromDate?: IsoDate;
  toDate?: IsoDate;
  costCategoryId?: string | null;
}): Promise<GateResult<CostCentreDrilldownRow[]>> {
  const gate = await readGate();
  return attempt(gate, "load cost centre voucher drilldown", (scope) =>
    getCostCentreDrilldownVouchers(scope, opts),
  );
}

export async function bulkReclassifyAuditItemsAction(input: {
  items: Array<{
    voucherLineId: string;
    costCentreId?: string | null;
    profitCentreId?: string | null;
  }>;
  reason?: string;
}): Promise<GateResult<{ updated: number }>> {
  const gate = await writeGate("analysis.reclassify");
  return attempt(gate, "apply CPC audit corrections", async (scope) => {
    let updated = 0;
    const reason = input.reason?.trim() || "Applied from CPC Data Purity Audit";
    for (const item of input.items) {
      await reclassifyVoucherLineAnalysis(scope, {
        voucherLineId: item.voucherLineId,
        reason,
        allocations: item.costCentreId
          ? [
              {
                costCentreId: item.costCentreId,
                percent: 100,
                shareBasis: "percent",
              },
            ]
          : undefined,
        profitCentreId: item.profitCentreId,
      });
      updated++;
    }
    revalidatePath("/reports/cost-profit-centres");
    revalidatePath("/reports/needs-allocation");
    revalidatePath("/accounting/cost-centres");
    revalidatePath("/accounting/profit-centres");
    return { updated };
  });
}

export async function saveLearnedCpcRuleAction(input: {
  ruleName: string;
  voucherType?: string | null;
  accountId?: string | null;
  partyAccountId?: string | null;
  stockItemId?: string | null;
  stockGroupId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
}): Promise<GateResult<{ id: string }>> {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "save learned CPC classification rule", (scope) =>
    saveLearnedCpcRule(scope, input),
  );
}

export async function batchResolveUnallocatedWithAiAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
}): Promise<
  GateResult<{ proposals: BatchUnallocatedProposal[]; aiUsed: boolean }>
> {
  const gate = await readGate();
  return attempt(gate, "resolve unallocated transactions with AI", (scope) =>
    batchResolveUnallocatedWithAi(scope, opts),
  );
}

export async function generateGroundedCfoInsightsAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
}): Promise<GateResult<GroundedCfoInsight>> {
  const gate = await readGate();
  return attempt(gate, "generate grounded CFO insights", (scope) =>
    generateGroundedCfoInsights(scope, opts),
  );
}

export async function getCentreWhereUsedAction(
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
) {
  const gate = await readGate();
  return attempt(gate, "inspect centre where-used references", (scope) =>
    getCentreWhereUsed(scope, dimension, centreId),
  );
}

export async function updateCentreGovernanceAction(
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
  input: Parameters<typeof updateCentreGovernance>[3],
) {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "update centre lifecycle and lock matrix", (scope) =>
    updateCentreGovernance(scope, dimension, centreId, input),
  );
}

export async function getProfitCentreBalanceSheetAction(asOfDate?: IsoDate) {
  const gate = await readGate();
  return attempt(gate, "load Profit Centre Balance Sheet & ROCE", (scope) =>
    getProfitCentreBalanceSheetReport(scope, { asOfDate }),
  );
}

export async function getIndAs108SegmentReportAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
}) {
  const gate = await readGate();
  return attempt(gate, "load Ind AS 108 segment report", (scope) =>
    getIndAs108SegmentReport(scope, opts),
  );
}

export async function getCpcTierSettingsAction() {
  const gate = await readGate();
  return attempt(gate, "load CPC tier settings", (scope) =>
    getCpcTierSettings(scope),
  );
}

export async function updateCpcTierSettingsAction(
  input: Parameters<typeof updateCpcTierSettings>[1],
) {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "update CPC tier settings", (scope) =>
    updateCpcTierSettings(scope, input),
  );
}

export async function translateNlControllingPromptAction(prompt: string) {
  const gate = await readGate();
  return attempt(gate, "translate controlling rule prompt", (scope) =>
    translateNaturalLanguageToCpcConfig(scope, prompt),
  );
}

export async function saveTranslatedCpcRuleAction(
  input: Parameters<typeof createCpcRule>[1],
) {
  const gate = await writeGate("cc.manage");
  return attempt(gate, "save no-code controlling rule", (scope) =>
    createCpcRule(scope, input),
  );
}

export async function listCpcRulesAction(): Promise<GateResult<CpcRuleDto[]>> {
  const gate = await readGate();
  return attempt(gate, "list controlling rules", (scope) =>
    listCpcRules(scope),
  );
}

export async function listCentreAuditLogAction(
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
): Promise<GateResult<CentreAuditLogEntry[]>> {
  const gate = await readGate();
  return attempt(gate, "load centre master audit log", (scope) =>
    listCentreAuditLog(scope, dimension, centreId),
  );
}

export async function getCentreTimelineAction(opts: {
  dimension: "cost_centre" | "profit_centre";
  centreId: string;
  category?: CpcTimelineCategory | "all";
  limit?: number;
  offset?: number;
}): Promise<GateResult<{ events: CpcTimelineEventDto[]; hasMore: boolean }>> {
  const gate = await readGate();
  return attempt(gate, "load centre timeline", (scope) =>
    getCentreTimeline(scope, opts),
  );
}

export async function getVoucherCausalTimelineAction(
  voucherId: string,
): Promise<
  GateResult<{
    voucherNumber: string | null;
    correlationId: string | null;
    events: CpcTimelineEventDto[];
  }>
> {
  const gate = await readGate();
  return attempt(gate, "load voucher causal timeline", (scope) =>
    getVoucherCausalTimeline(scope, voucherId),
  );
}

export async function getGlobalControllingTimelineAction(opts?: {
  fromDate?: IsoDate;
  toDate?: IsoDate;
  category?: CpcTimelineCategory | "all";
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<
  GateResult<{
    events: CpcTimelineEventDto[];
    totalCount: number;
    hasMore: boolean;
  }>
> {
  const gate = await readGate();
  return attempt(gate, "load global controlling timeline", (scope) =>
    getGlobalControllingTimeline(scope, opts),
  );
}

export async function suggestBundleForLinesAction(
  input: SuggestBundleLinesInput,
) {
  const gate = await readGate();
  return attempt(gate, "compute batched smart suggestions", (scope) =>
    suggestBundleForLines(scope, input),
  );
}

export async function suggestStockItemDefaultsAction(
  input: Parameters<typeof suggestStockItemDefaults>[1],
) {
  const gate = await readGate();
  return attempt(gate, "suggest stock item defaults", (scope) =>
    suggestStockItemDefaults(scope, input),
  );
}

export async function computeSettlementRatiosAction(
  settledBills: ReadonlyArray<{
    voucherId: string | null;
    voucherNumber?: string | null;
    allocatedAmount: string;
  }>,
) {
  const gate = await readGate();
  return attempt(
    gate,
    "compute settlement cost and profit centre ratios",
    (scope) => computeWeightedSettlementAnalysisRatios(scope, settledBills),
  );
}

export async function validateClonedCentresAction(opts: {
  targetDate: IsoDate;
  refs: ReadonlyArray<{
    dimension: "cost_centre" | "profit_centre";
    id: string;
  }>;
  postingKind?: "expense" | "revenue" | "allocation";
}): Promise<
  GateResult<{
    validCostCentreIds: string[];
    validProfitCentreIds: string[];
    warnings: ClonedCentreValidationWarning[];
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    const { createSql, withTenantTx } = await import("@coridawn/db");
    const dbSql = createSql();
    const res = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      (tx) =>
        validateCentresForDateInTx(
          tx,
          gate.scope.companyId,
          opts.targetDate,
          opts.refs,
          opts.postingKind ?? "expense",
        ),
    );
    return {
      ok: true,
      data: {
        validCostCentreIds: Array.from(res.validCostCentreIds),
        validProfitCentreIds: Array.from(res.validProfitCentreIds),
        warnings: res.warnings,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to validate centres for target date.",
      code: "VALIDATE_CLONED_CENTRES_FAILED",
    };
  }
}
