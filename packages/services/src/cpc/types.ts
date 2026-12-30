import { z } from "zod";
import type { IsoDate, Money } from "@coridawn/contracts";

export class CpcValidationError extends Error {
  readonly code: string;
  constructor(message: string, code = "CPC_VALIDATION_ERROR") {
    super(message);
    this.name = "CpcValidationError";
    this.code = code;
  }
}

export const ANALYSIS_MODES = ["none", "optional", "mandatory"] as const;
export type AnalysisMode = (typeof ANALYSIS_MODES)[number];

export const COST_CENTRE_TYPES = [
  "production",
  "service",
  "administration",
  "selling",
  "project",
  "other",
] as const;
export type CostCentreType = (typeof COST_CENTRE_TYPES)[number];

export const CENTRE_STATUSES = ["active", "blocked", "closed"] as const;
export type CentreStatus = (typeof CENTRE_STATUSES)[number];

export const SHARE_BASES = ["amount", "percent", "equal", "derived"] as const;
export type ShareBasis = (typeof SHARE_BASES)[number];

export const DERIVATION_SOURCES = [
  "user",
  "rule",
  "default",
  "suggestion",
] as const;
export type DerivationSource = (typeof DERIVATION_SOURCES)[number];

export const DERIVATION_STEPS = [
  "user",
  "template",
  "cost_centre_default_pc",
  "item",
  "party",
  "document",
  "ledger",
  "company",
  "unassigned",
] as const;
export type DerivationStep = (typeof DERIVATION_STEPS)[number];

export const CC_PC_APPLICABILITY = [
  "required",
  "optional",
  "not_applicable",
  "excluded",
  "inherited_strict",
] as const;
export type CcPcApplicability = (typeof CC_PC_APPLICABILITY)[number];

export const DEFAULT_DERIVATION_ORDER: readonly DerivationStep[] = [
  "user",
  "template",
  "item",
  "cost_centre_default_pc",
  "party",
  "document",
  "ledger",
  "company",
  "unassigned",
];

export const BUDGET_CONTROL_MODES = ["off", "warn", "block"] as const;
export type BudgetControlMode = (typeof BUDGET_CONTROL_MODES)[number];

export const FISCAL_MONTH_LABELS = [
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
  "Jan",
  "Feb",
  "Mar",
] as const;

export const SETUP_TEMPLATE_IDS = [
  "trading",
  "manufacturing",
  "services",
  "retail_d2c",
  "blank",
] as const;
export type SetupTemplateId = (typeof SETUP_TEMPLATE_IDS)[number];

export interface CpcSettings {
  costProfitCentresEnabled: boolean;
  envKillSwitchActive: boolean;
  effectiveEnabled: boolean;
  trackCostCentres: boolean;
  trackProfitCentres: boolean;
  trackCostCategories: boolean;
  cpcApplyFromDate: IsoDate | null;
  defaultProfitCentreId: string | null;
  allowMultiCentreSplits: boolean;
  budgetControlMode: BudgetControlMode;
  cpcDerivationOrder: DerivationStep[];
  cpcSplitRoundingRule: "largest_remainder";
}

export const updateCpcSettingsSchema = z.object({
  costProfitCentresEnabled: z.boolean().optional(),
  trackCostCentres: z.boolean().optional(),
  trackProfitCentres: z.boolean().optional(),
  trackCostCategories: z.boolean().optional(),
  cpcApplyFromDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Apply from date must be YYYY-MM-DD")
    .nullable()
    .optional(),
  defaultProfitCentreId: z.string().uuid().nullable().optional(),
  allowMultiCentreSplits: z.boolean().optional(),
  budgetControlMode: z.enum(BUDGET_CONTROL_MODES).optional(),
  cpcDerivationOrder: z.array(z.enum(DERIVATION_STEPS)).min(1).optional(),
  cpcSplitRoundingRule: z.enum(["largest_remainder"]).optional(),
});

export type UpdateCpcSettingsInput = z.input<typeof updateCpcSettingsSchema>;

export interface CostCategoryRow {
  id: string;
  code: string;
  name: string;
  isPrimary: boolean;
  active: boolean;
  sortOrder: number;
}

export const createCostCategorySchema = z.object({
  code: z.string().trim().min(1, "Enter a category code.").max(32),
  name: z.string().trim().min(1, "Enter a category name.").max(120),
  active: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(9999).optional().default(10),
});

export interface CostCentreRow {
  id: string;
  categoryId: string;
  categoryName: string;
  parentId: string | null;
  code: string;
  name: string;
  alias?: string | null;
  type: CostCentreType;
  ownerUserId: string | null;
  ownerUserName?: string | null;
  ownerUserEmail?: string | null;
  defaultProfitCentreId: string | null;
  defaultProfitCentreName: string | null;
  validFrom: IsoDate | null;
  validTo: IsoDate | null;
  status: CentreStatus;
  path: string;
  fullPathLabel: string;
  depth: number;
  sortOrder: number;
  budgetControlMode: BudgetControlMode | null;
  notes: string | null;
  mtdActual: Money;
  budgetAmount: Money;
  budgetUsedPct: number | null;
  isUsed: boolean;
  transactionCount?: number;
  periodRevenue?: Money;
  periodExpense?: Money;
  netMargin?: Money;
}

export const createCostCentreSchema = z.object({
  categoryId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  code: z.string().trim().max(32).optional().nullable(),
  name: z.string().trim().min(1, "Enter a cost centre name.").max(120),
  alias: z.string().trim().max(120).optional().nullable(),
  type: z.enum(COST_CENTRE_TYPES).optional().default("other"),
  ownerUserId: z.string().trim().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
  validFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid from must be YYYY-MM-DD")
    .optional()
    .nullable(),
  validTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid to must be YYYY-MM-DD")
    .optional()
    .nullable(),
  status: z.enum(CENTRE_STATUSES).optional().default("active"),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0),
  budgetControlMode: z.enum(BUDGET_CONTROL_MODES).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export type CreateCostCentreInput = z.input<typeof createCostCentreSchema>;

export const updateCostCentreSchema = createCostCentreSchema.partial();
export type UpdateCostCentreInput = z.input<typeof updateCostCentreSchema>;

export interface ReportingSegmentRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  active: boolean;
  sortOrder: number;
}

export interface ProfitCentreRow {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  segmentId: string | null;
  segmentName: string | null;
  ownerUserId: string | null;
  ownerUserName?: string | null;
  ownerUserEmail?: string | null;
  gstin: string | null;
  godownId: string | null;
  godownName: string | null;
  validFrom: IsoDate | null;
  validTo: IsoDate | null;
  status: CentreStatus;
  isSystem: boolean;
  path: string;
  fullPathLabel: string;
  depth: number;
  sortOrder: number;
  budgetControlMode: BudgetControlMode | null;
  notes: string | null;
  mtdActual: Money;
  budgetAmount: Money;
  budgetUsedPct: number | null;
  isUsed: boolean;
  transactionCount?: number;
  periodRevenue?: Money;
  periodExpense?: Money;
  netMargin?: Money;
  linkedCostCentreCount?: number;
}

export const createProfitCentreSchema = z.object({
  parentId: z.string().uuid().optional().nullable(),
  code: z.string().trim().max(32).optional().nullable(),
  name: z.string().trim().min(1, "Enter a profit centre name.").max(120),
  segmentId: z.string().uuid().optional().nullable(),
  ownerUserId: z.string().trim().optional().nullable(),
  gstin: z.string().trim().max(15).optional().nullable(),
  godownId: z.string().uuid().optional().nullable(),
  validFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid from must be YYYY-MM-DD")
    .optional()
    .nullable(),
  validTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid to must be YYYY-MM-DD")
    .optional()
    .nullable(),
  status: z.enum(CENTRE_STATUSES).optional().default("active"),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0),
  budgetControlMode: z.enum(BUDGET_CONTROL_MODES).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export type CreateProfitCentreInput = z.input<typeof createProfitCentreSchema>;

export const updateProfitCentreSchema = createProfitCentreSchema.partial();
export type UpdateProfitCentreInput = z.input<typeof updateProfitCentreSchema>;

export interface CentreImpactPreview {
  centreId: string;
  draftVoucherCount: number;
  postedVoucherCount: number;
  openPoCount: number;
  budgetLineCount: number;
  childCount: number;
  otherReferenceCount?: number;
  canHardDelete: boolean;
  summary: string;
}

export interface SetupTemplateNode {
  tempKey: string;
  parentKey?: string | null;
  code: string;
  name: string;
  type?: CostCentreType;
  kind: "cost_centre" | "profit_centre";
}

export interface SetupWizardInput {
  trackDepartments: boolean;
  trackProjects: boolean;
  trackBranches: boolean;
  trackChannels: boolean;
  templateId: SetupTemplateId;
  customNodes?: SetupTemplateNode[];
  mandatoryAccountGroupIds: string[];
  defaultSalesProfitCentreCode?: string | null;
  applyFromDate?: IsoDate | null;
}

export interface AllocationTemplateDto {
  id: string;
  name: string;
  costCategoryId: string | null;
  rows: Array<{
    costCentreId: string;
    costCentreName?: string;
    percent: string;
  }>;
  isActive: boolean;
}

export const CPC_TRANSACTION_CLASSES = [
  "SALES_REVENUE",
  "SALES_RETURN_CREDIT_NOTE",
  "COGS",
  "COGS_REVERSAL",
  "DIRECT_DEPT_EXPENSE",
  "SHARED_OVERHEAD_EXPENSE",
  "OVERHEAD_ALLOCATION_IN",
  "OVERHEAD_ALLOCATION_OUT",
  "INVENTORY_RECLASSIFICATION",
  "BALANCE_SHEET_MOVEMENT",
  "STATISTICAL_ONLY",
] as const;
export type CpcTransactionClass = (typeof CPC_TRANSACTION_CLASSES)[number];

export const PNL_IMPACT_STATUSES = [
  "INCLUDED_PNL",
  "INCLUDED_ALLOCATION",
  "EXCLUDED_INVENTORY_RECLASS",
  "EXCLUDED_BALANCE_SHEET",
  "EXCLUDED_STATISTICAL",
] as const;
export type PnlImpactStatus = (typeof PNL_IMPACT_STATUSES)[number];

export type CpcBreakupPresentationMode = "management" | "ledger";
export type CpcMatrixMeasure =
  | "all"
  | "net_profit"
  | "gross_profit"
  | "revenue"
  | "cogs"
  | "direct_expenses"
  | "allocated_overheads";

export type PcComparisonMode =
  "single" | "pop" | "mom" | "qoq" | "yoy" | "budget";
export type CpcRegisterFilterMode =
  "all" | "pnl_active" | "excluded" | "reversals";

export interface ProfitCentreUnitEconomicsRow {
  profitCentreId: string;
  profitCentreName: string;
  stockItemId: string | null;
  itemName: string;
  sku: string | null;
  hsnCode: string | null;
  uom: string | null;
  netQtySold: string;
  netRevenue: Money;
  avgSellingPrice: Money;
  netCogs: Money;
  avgCostPerUnit: Money;
  grossProfit: Money;
  grossProfitPerUnit: Money;
  grossMarginPct: string;
  closingStockQty: string;
  closingStockValue: Money;
  gmroi: string | null;
}

export interface UnitEconomicsReport {
  fromDate: IsoDate;
  toDate: IsoDate;
  profitCentreId: string | null;
  profitCentreName: string | null;
  totals: {
    netQtySold: string;
    netRevenue: Money;
    netCogs: Money;
    grossProfit: Money;
    grossMarginPct: string;
    closingStockQty: string;
    closingStockValue: Money;
  };
  rows: ProfitCentreUnitEconomicsRow[];
}

export interface ExcludedScheduleRow {
  category:
    | "INVENTORY_RECLASSIFICATION"
    | "TAX_AND_DUTIES"
    | "BALANCE_SHEET_CONTROL"
    | "STATISTICAL_ONLY";
  label: string;
  description: string;
  voucherCount: number;
  lineCount: number;
  grossDebitPaise: number;
  grossDebit: Money;
  grossCreditPaise: number;
  grossCredit: Money;
  netMovementPaise: number;
  netMovement: Money;
}

export interface CpcMappingDiagnostic {
  id: string;
  severity: "warning" | "info" | "action";
  title: string;
  detail: string;
  href?: string;
}

export interface CpcGlAccountGroupReconRow {
  accountGroupId: string;
  accountGroupName: string;
  accountId: string;
  accountName: string;
  nature: string;
  glNetPnlPaise: number;
  glNetPnl: Money;
  allocatedCcPaise: number;
  allocatedCc: Money;
  unallocatedCcPaise: number;
  unallocatedCc: Money;
  allocatedPcPaise: number;
  allocatedPc: Money;
  unallocatedPcPaise: number;
  unallocatedPc: Money;
  variancePaise: number;
  variance: Money;
}
