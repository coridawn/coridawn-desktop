import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatQty,
  formatRate6,
  largestRemainderAllocate,
  roundTo,
} from "@coridawn/contracts/money";
import {
  reverseBillAllocationsInTx,
  syncBillWiseForPostedVoucherInTx,
} from "../billwise/engine";

ensureMoneyDecimalConfig();
import {
  createDb,
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  withTenantTx,
  ensureCompanyMasters,
} from "@coridawn/db";
import {
  createAndPostVoucher,
  createDraftVoucher,
  postVoucher,
  reverseVoucher,
  updateDraftVoucher,
  validateGstVoucherNumber,
  withAtomicIdempotencyInTx,
  type CreateVoucherInput,
  type VoucherLineInput,
} from "@coridawn/kernel";
import {
  computeChargeGst,
  computeTdsOrTcs,
  createTaxEngine,
  evaluateSec34CreditNoteDeadline,
  getIndianFyBounds,
  resolvePartyPan,
  validateCreditDebitNoteLinks,
  type NoteOriginalInvoiceRef,
  type Sec197CertificateInput,
} from "@coridawn/tax";
import { validateVoucherCandidate } from "@coridawn/validation";
import {
  generateVoucherEffectExplanation,
  getDocTypeCapabilities,
  resolveCreditPeriodAndDueDate,
  type CreditDebitNoteReasonCode,
  type GstRegistrationType,
  type GstSupplyType,
  type IsoDate,
  type Money,
  type OriginalInvoiceLink,
  type ReportScope,
  type StockMovement,
  type TaxEngine,
  type TaxResult,
} from "@coridawn/contracts";
import { parseAndMigratePartyAddressContact } from "../parties/index";
import { resolveDefaultGodown } from "../stock/masters";
import { resolvePaperCompanyHeader } from "./document-viewmodel";
import {
  assertGodownAllowsDirectPostingInTx,
  capitalizeLandedCostInTx,
  cogsContraInTx,
  issueRate,
  purchaseContraInTx,
  recordStockMovementInTx,
  resolveCompanyGodownPolicy,
  reverseVoucherStockMovementsInTx,
} from "../stock/postings";
import { resolveBatchLineConversionSnapshotsInTx } from "../stock/unit-snapshot";
import { recordGstDocument } from "../gst/documents";
import { assertCompanyWriteAllowed } from "../billing/entitlements";
import { loadTaxRates } from "../gst/rates";
import {
  finalizePurchaseBillProcurementInTx,
  reversePurchaseBillProcurementInTx,
  type PurchaseBillProcurementLink,
} from "../procurement";
import { loadOpenBills } from "../report-queries";
import {
  buildFlowLines,
  buildRcmPaymentFlowLines,
  ENTRY_FLOWS,
  type BookEffect,
  isBalanced,
  lineAmount,
  type BuildFlowArgs,
  type EntryFlow,
  type FlowCharge,
  type FlowCostCentreAllocationInput,
  type FlowLine,
  type FlowPostingLineMeta,
  type FlowStatutoryTax,
  type TaxComponent,
  isBlankFlowLine,
  resolveDefaultFlowLedger,
  resolveDiscountLedgerId,
  resolveLineDiscount,
} from "./flows";
import {
  ensurePrimaryCategoryInTx,
  ensureUnassignedPcInTx,
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
} from "../cpc/masters";
import {
  deriveAnalysis,
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
  type ExplicitCostAllocationInput,
  type LedgerAnalysisConfig,
  type SelectableCentreRef,
} from "../cpc/derivation";
import { evaluateBudgetControlInTx } from "../cpc/budgets";
import { moneyToPaise } from "../cpc/split-rounding";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";
import {
  applyProcurementCostCentreGuard,
  rescaleCostCentreAllocations,
} from "../cpc/reference-pickup";

type Tx = ReturnType<typeof createDb>;

const pgClient = createSql();
const WALK_IN_PARTY_ID = "walk-in";
const WALK_IN_PARTY_NAME = "Walk-in / Cash Customer";
const OWNER_PARTY_ID = "owner";
const OWNER_PARTY_NAME = "Owner / Proprietor";

export interface FlowAccount {
  id: string;
  name: string;
  code?: string | null;
  ledgerKind?: "general" | "customer" | "supplier";
  isSystem?: boolean;
  isParty: boolean;
  partyType: string | null;
  reservedKey: string | null;
  groupName?: string | null;
  nature: string | null;
  balance: Money;
  balanceType: string;
  creditPeriodDays: number | null;
  stateCode: string | null;
  gstin: string | null;
  gstinStatus?: string | null;
  gstTaxpayerType?: string | null;
  gstRegistrationType?: string | null;
  gstReturnStatus?: {
    itcRiskStatus?: string | null;
    latestGstr1Period?: string | null;
  } | null;
  aadhaarSeedingStatus?: string | null;
  msmeCategory?: string | null;
  pan?: string | null;
  defaultTdsSection?: string | null;
  defaultTcsSection?: string | null;
  entityStatus?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  groupDefaultCostCentreId?: string | null;
  groupDefaultProfitCentreId?: string | null;
  ccApplicability?: string | null;
  pcApplicability?: string | null;
  defaultGodownId?: string | null;
  defaultSalesperson?: string | null;
  defaultSplitTemplateId?: string | null;
  defaultExpenseLedgerId?: string | null;
}

export interface OpenBill {
  billName: string;
  voucherId: string | null;
  voucherNumber: string | null;
  voucherDate: IsoDate;
  dueDate: IsoDate | null;
  billed: Money;
  settled: Money;
  outstanding: Money;
}

export interface TimelineEvent {
  at: string;
  label: string;
  voucherId: string | null;
  voucherNumber: string | null;
  amount: Money | null;
}

export interface NewParty {
  name: string;
  partyType: "debtor" | "creditor";
  gstin?: string | null;
  stateCode?: string | null;
  pan?: string | null;
  address?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  gstinStatus?: string | null;
  gstTaxpayerType?: string | null;
  gstConstitution?: string | null;
  gstRegistrationType?: string | null;
  phone?: string | null;
  email?: string | null;
  creditPeriodDays?: number | null;
  billWiseEnabled?: boolean;
}

/** Everything the guided form sends. The tenant comes from the scope, never the body. */
export interface FlowSubmission {
  flow: EntryFlow;
  partyAccountId: string;
  cashAccountId: string;
  toAccountId: string;
  date: IsoDate;
  narration: string | null;
  /** Invoice or bill reference. Required when the flow raises a bill. */
  reference: string;
  /** Distinct supplier invoice number for purchase vouchers (stored separately from internal PUR/... number). */
  supplierInvoiceNumber?: string | null;
  supplierInvoiceDate?: IsoDate | null;
  /** DEC-06: Linked original invoices for credit/debit notes (or explicit reasonCode). */
  originalInvoices?: readonly OriginalInvoiceLink[];
  reasonCode?: CreditDebitNoteReasonCode | null;
  /** Enforces strict capability validation (purchase supplier invoice, CN/DN linking). */
  enforceCapabilityRules?: boolean;
  voucherNumber?: string;
  customVoucherNumber?: boolean;
  dueDate: IsoDate | null;
  creditPeriodDays: number | null;
  /** Prices in the lines already include GST. */
  taxInclusive?: boolean;
  documentDiscount?: string | null;
  roundOff?: string | null;
  confirmNegativeStock?: boolean;
  supplyType?: GstSupplyType | null;
  placeOfSupplyStateCode?: string | null;
  settlement?: {
    mode: "paid_full" | "partly_paid" | "on_credit";
    cashAccountId?: string | null;
    amount?: string | null;
    reference?: string | null;
  };
  items: Array<FlowLine & { sacCode?: string | null; weight?: string | null }>;
  charges?: Array<{
    chargeMasterId?: string | null;
    label: string;
    accountId?: string | null;
    amount: string;
    gstHandling?: "follow_principal" | "sac_rate" | "none";
    sacCode?: string | null;
    gstRate?: string;
    affectsLandedCost?: boolean;
    landedCostBasis?: "value" | "qty" | "weight";
    costCentreId?: string | null;
    profitCentreId?: string | null;
    costCentreAllocations?: FlowCostCentreAllocationInput[];
  }>;
  tds?: {
    sectionCode: string;
    baseAmount?: string;
    rate?: string;
    partyPan?: string | null;
    accountId?: string | null;
    /** Default true; set false only for manual below-threshold deduction overrides. */
    applyThreshold?: boolean;
  } | null;
  tcs?: {
    sectionCode: string;
    baseAmount?: string;
    rate?: string;
    partyPan?: string | null;
    accountId?: string | null;
    applyThreshold?: boolean;
  } | null;
  enforceNoteLinking?: boolean;
  isServiceVoucher?: boolean;
  isReverseCharge?: boolean;
  serviceBillingMode?: "one_time" | "recurring" | "milestone" | null;
  serviceMilestoneLabel?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  originalVoucherId?: string | null;
  salesOrderId?: string | null;
  deliveryNoteId?: string | null;
  salesperson?: string | null;
  internalOrderId?: string | null;
  budgetOverrideReason?: string | null;
  journal: Array<{
    accountId: string;
    debit: string;
    credit: string;
    profitCentreId?: string | null;
    profitCentreSource?: "user" | "rule" | "default" | "suggestion" | null;
    costCentreAllocations?: FlowCostCentreAllocationInput[];
    templateId?: string | null;
    internalOrderId?: string | null;
    costCategoryValues?: Record<string, string> | null;
    godownId?: string | null;
    itcEligibility?:
      | "eligible"
      | "ineligible_17_5"
      | "capital_goods"
      | "input_services"
      | null;
    tdsSection?: string | null;
    tdsRate?: string | null;
    discountAmount?: string | null;
    discountPercent?: string | null;
    narration?: string | null;
    postingType?: "REAL" | "STATISTICAL" | null;
  }>;
  amount: string;
  allocations: Array<{
    billType: "against_ref" | "advance" | "on_account";
    billName: string;
    amount: string;
  }>;
  /** Stock rows, only sent when the company has inventory on. */
  stock: Array<{
    stockItemId: string;
    stockItemName: string;
    godownId: string | null;
    godownName: string | null;
    quantity: string;
    unitSymbol: string | null;
    enteredQty?: string | null;
    enteredUnitId?: string | null;
    enteredUnitSymbol?: string | null;
    conversionFactor?: string | null;
    baseQty?: string | null;
    ratePerEnteredUnit?: string | null;
    rate: string;
    amount: string;
    direction: "in" | "out";
    batchName?: string | null;
    manufacturingDate?: string | null;
    expiryDate?: string | null;
    serialNumber?: string | null;
    godownOverridden?: boolean;
    accountId?: string | null;
    profitCentreId?: string | null;
    costCentreId?: string | null;
    internalOrderId?: string | null;
    itcEligibility?:
      | "eligible"
      | "ineligible_17_5"
      | "capital_goods"
      | "input_services"
      | null;
    tdsSection?: string | null;
    tdsRate?: string | null;
    discountPercent?: string | null;
    sourceOrderLineId?: string | null;
    sourceGrnLineId?: string | null;
    sourceChallanLineId?: string | null;
  }>;
  procurement?: PurchaseBillProcurementLink | null;
}

function withoutBlankFlowLines(submission: FlowSubmission): FlowSubmission {
  if (!submission.flow.hasItems) return submission;
  const items = submission.items.filter((line) => !isBlankFlowLine(line));
  return items.length === submission.items.length
    ? submission
    : { ...submission, items };
}

function resolveDefaultParty(
  submission: FlowSubmission,
  list: FlowAccount[],
): FlowSubmission {
  if (submission.partyAccountId === OWNER_PARTY_ID) {
    const ownerParty =
      list.find(
        (account) =>
          account.name === "Proprietor Capital" ||
          account.name === OWNER_PARTY_NAME ||
          (account as FlowAccount & { code?: string | null }).code ===
            "OWNER_CAP",
      ) ??
      list.find(
        (account) =>
          account.partyType === null &&
          account.reservedKey === "capital_account" &&
          account.name !== "Stock opening",
      );
    if (!ownerParty) {
      throw new Error(
        "The Owner / Proprietor capital account is missing. Refresh your accounts and try again.",
      );
    }
    return { ...submission, partyAccountId: ownerParty.id };
  }

  if (submission.partyAccountId !== WALK_IN_PARTY_ID) return submission;

  const walkInParty = list.find(
    (account) =>
      account.isParty &&
      account.partyType === "debtor" &&
      account.name === WALK_IN_PARTY_NAME,
  );
  if (!walkInParty) {
    throw new Error(
      "The walk-in customer account is missing. Refresh your accounts and try again.",
    );
  }

  return { ...submission, partyAccountId: walkInParty.id };
}

export interface PostedFlow {
  voucherId: string;
  voucherNumber: string;
  total: Money;
  /** True when any tax rate used was a placeholder the CA has not signed off. */
  hasUnverifiedRates: boolean;
  unresolved: string[];
  receiptVoucherId?: string | null;
  receiptVoucherNumber?: string | null;
  settledAmount?: string;
  budgetWarnings?: string[];
}

/** What the same entry would do to the books, computed without writing anything. */
export interface FlowPreview {
  effects: BookEffect[];
  lines: VoucherLineInput[];
  total: Money;
  tax: TaxResult;
}

export interface TransactionService {
  listAccounts(scope: ReportScope): Promise<FlowAccount[]>;
  listOpenBills(
    scope: ReportScope,
    partyAccountId: string,
  ): Promise<OpenBill[]>;
  createParty(
    scope: ReportScope,
    party: NewParty,
  ): Promise<{ id: string; name: string }>;
  computeTax(
    scope: ReportScope,
    submission: FlowSubmission,
  ): Promise<TaxResult>;
  previewFlow(
    scope: ReportScope,
    submission: FlowSubmission,
  ): Promise<FlowPreview>;
  postFlow(
    scope: ReportScope,
    submission: FlowSubmission,
    options?: {
      draftVoucherId?: string;
      idempotencyKey?: string;
      afterPostInTx?: (
        tx: ReturnType<typeof createDb>,
        posted: PostedFlow,
      ) => Promise<void>;
    },
  ): Promise<PostedFlow>;
  amendFlow(
    scope: ReportScope,
    originalVoucherId: string,
    submission: FlowSubmission,
    options?: {
      idempotencyKey?: string;
      afterPostInTx?: (
        tx: ReturnType<typeof createDb>,
        posted: PostedFlow,
      ) => Promise<void>;
    },
  ): Promise<PostedFlow>;
  saveFlowDraft(
    scope: ReportScope,
    submission: FlowSubmission,
    voucherId?: string,
  ): Promise<{ voucherId: string }>;
  postRcmGstPayment(
    scope: ReportScope,
    input: {
      date: IsoDate;
      challanNo: string;
      challanDate: IsoDate;
      rcmSourceVoucherIds?: string[];
      narration?: string | null;
      cgst?: string;
      sgst?: string;
      igst?: string;
      cess?: string;
      recognizeItc?: boolean;
    },
  ): Promise<{ voucherId: string; voucherNumber: string; totalPaid: Money }>;
  getTimeline(scope: ReportScope, voucherId: string): Promise<TimelineEvent[]>;
}

const CASH_KEYS = ["cash_in_hand", "bank_accounts"];

const TAX_LEDGER_NAMES: Record<
  "cgst" | "sgst" | "igst" | "cess" | "roundOff",
  { output: string; input: string }
> = {
  cgst: { output: "Output CGST", input: "Input CGST" },
  sgst: { output: "Output SGST", input: "Input SGST" },
  igst: { output: "Output IGST", input: "Input IGST" },
  cess: { output: "Output Cess", input: "Input Cess" },
  roundOff: { output: "Round Off", input: "Round Off" },
};

/** A sale collects output tax; a purchase claims input tax. Returns invert both. */
function taxIsOutput(flow: EntryFlow): boolean {
  return flow.id === "sale" || flow.id === "purchase-return";
}

export function createTransactionService(deps?: {
  tax?: TaxEngine;
}): TransactionService {
  const injectedTax = deps?.tax;

  async function accounts(tx: Tx, companyId: string): Promise<FlowAccount[]> {
    const caps = await getCpcSchemaCapsInTx(tx);
    const rows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      ledger_kind: "general" | "customer" | "supplier" | null;
      is_system: boolean;
      is_party: boolean;
      party_type: string | null;
      reserved_key: string | null;
      group_name: string | null;
      nature: string | null;
      balance: string;
      balance_type: string;
      credit_period_days: number | null;
      state_code: string | null;
      gstin: string | null;
      gstin_status: string | null;
      gst_taxpayer_type: string | null;
      gst_registration_type: string | null;
      gst_return_status: {
        itcRiskStatus?: string | null;
        latestGstr1Period?: string | null;
      } | null;
      aadhaar_seeding_status: string | null;
      msme_category: string | null;
      pan: string | null;
      default_tds_section: string | null;
      default_tcs_section: string | null;
      entity_status: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
      group_default_cost_centre_id: string | null;
      group_default_profit_centre_id: string | null;
      cc_applicability: string | null;
      pc_applicability: string | null;
      default_godown_id: string | null;
      default_salesperson: string | null;
      default_split_template_id: string | null;
      default_expense_ledger_id: string | null;
    }>(sql`
      SELECT a.id,
             a.name,
             a.code,
             a.ledger_kind,
             COALESCE(a.is_system, false) AS is_system,
             a.is_party,
             a.party_type,
             g.reserved_key,
             g.name AS group_name,
             g.nature,
             COALESCE(b.net_balance, a.opening_balance, 0)::text AS balance,
             COALESCE(b.net_balance_type, a.opening_balance_type, 'Dr') AS balance_type,
             a.credit_period_days,
             a.state_code,
             a.gstin,
             a.gstin_status,
             a.gst_taxpayer_type,
             a.gst_registration_type,
             a.gst_return_status,
             a.aadhaar_seeding_status,
             a.msme_category,
             a.pan,
             a.default_tds_section,
             a.default_tcs_section,
             a.entity_status,
             a.default_cost_centre_id::text,
             a.default_profit_centre_id::text,
             g.default_cost_centre_id::text AS group_default_cost_centre_id,
             g.default_profit_centre_id::text AS group_default_profit_centre_id,
             ${caps.accountGroupApplicability ? sql`COALESCE(a.cc_applicability_override, g.cc_applicability)` : sql`NULL::text`} AS cc_applicability,
             ${caps.accountGroupApplicability ? sql`COALESCE(a.pc_applicability_override, g.pc_applicability)` : sql`NULL::text`} AS pc_applicability,
             ${caps.hasPickupHydrationCols ? sql`a.default_godown_id::text` : sql`NULL::text`} AS default_godown_id,
             ${caps.hasPickupHydrationCols ? sql`a.default_salesperson` : sql`NULL::text`} AS default_salesperson,
             ${caps.hasPickupHydrationCols ? sql`a.default_split_template_id::text` : sql`NULL::text`} AS default_split_template_id,
             ${caps.hasPickupHydrationCols ? sql`a.default_expense_ledger_id::text` : sql`NULL::text`} AS default_expense_ledger_id
      FROM account a
      LEFT JOIN account_group g ON g.id = a.account_group_id
      LEFT JOIN account_balance b ON b.account_id = a.id AND b.company_id = a.company_id
      WHERE a.company_id = ${companyId}
        AND COALESCE(a.is_archived, false) = false
      ORDER BY a.name
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      ledgerKind:
        r.ledger_kind ??
        (r.party_type === "debtor"
          ? "customer"
          : r.party_type === "creditor"
            ? "supplier"
            : "general"),
      isSystem: r.is_system,
      isParty: r.is_party,
      partyType: r.party_type,
      reservedKey: r.reserved_key,
      groupName: r.group_name,
      nature: r.nature,
      balance: formatMoney(D(r.balance)),
      balanceType: r.balance_type,
      creditPeriodDays: r.credit_period_days,
      stateCode: r.state_code,
      gstin: r.gstin,
      gstinStatus: r.gstin_status,
      gstTaxpayerType: r.gst_taxpayer_type,
      gstRegistrationType: r.gst_registration_type,
      gstReturnStatus: r.gst_return_status,
      aadhaarSeedingStatus: r.aadhaar_seeding_status,
      msmeCategory: r.msme_category,
      pan: resolvePartyPan({ pan: r.pan, gstin: r.gstin }),
      defaultTdsSection: r.default_tds_section,
      defaultTcsSection: r.default_tcs_section,
      entityStatus: r.entity_status,
      defaultCostCentreId: r.default_cost_centre_id,
      defaultProfitCentreId: r.default_profit_centre_id,
      groupDefaultCostCentreId: r.group_default_cost_centre_id,
      groupDefaultProfitCentreId: r.group_default_profit_centre_id,
      ccApplicability: r.cc_applicability,
      pcApplicability: r.pc_applicability,
      defaultGodownId: r.default_godown_id,
      defaultSalesperson: r.default_salesperson,
      defaultSplitTemplateId: r.default_split_template_id,
      defaultExpenseLedgerId: r.default_expense_ledger_id,
    }));
  }

  function nameMap(list: FlowAccount[]): Record<string, string> {
    return Object.fromEntries(list.map((a) => [a.id, a.name]));
  }

  /**
   * The four item flows are the only ones TaxEngine is asked about. The engine
   * reads tax_rate; nothing here ever supplies a rate of its own.
   */
  async function computeTaxFor(
    tx: Tx,
    scope: ReportScope,
    submission: FlowSubmission,
    list: FlowAccount[],
  ): Promise<TaxResult> {
    const { flow } = submission;
    if (!flow.hasItems) {
      return {
        lines: [],
        taxableValue: "0.00",
        cgst: "0.00",
        sgst: "0.00",
        igst: "0.00",
        cess: "0.00",
        roundOff: "0.00",
        grandTotal: "0.00",
        hasUnverifiedRates: false,
        unresolved: [],
      };
    }
    const party = list.find((a) => a.id === submission.partyAccountId);
    const rows = await tx.execute<{
      state_code: string | null;
      gstin: string | null;
      gst_registration_type: string | null;
    }>(sql`
      SELECT state_code, gstin, gst_registration_type
      FROM company
      WHERE id = ${scope.companyId}
      LIMIT 1
    `);
    const normalizeReg = (
      val: string | null | undefined,
    ): GstRegistrationType | null => {
      const n = val?.trim().toLowerCase();
      if (n === "regular" || n === "composition" || n === "unregistered") {
        return n;
      }
      return null;
    };
    const companyState =
      rows[0]?.state_code ?? rows[0]?.gstin?.slice(0, 2) ?? null;
    const companyRegType = normalizeReg(rows[0]?.gst_registration_type);
    const partyRegType = normalizeReg(
      party?.gstRegistrationType ??
        (party?.gstTaxpayerType?.toLowerCase().includes("composition")
          ? "composition"
          : null),
    );
    const supplyType: GstSupplyType = submission.supplyType ?? "regular";
    const explicitPos = submission.placeOfSupplyStateCode?.trim() || null;
    const partyState =
      explicitPos ??
      party?.stateCode ??
      party?.gstin?.slice(0, 2) ??
      companyState;
    const documentType =
      flow.voucherType === "sales" ||
      flow.voucherType === "purchase" ||
      flow.voucherType === "credit_note" ||
      flow.voucherType === "debit_note"
        ? flow.voucherType
        : "sales";
    const isOutward =
      documentType === "sales" || documentType === "credit_note";
    const engine =
      injectedTax ??
      createTaxEngine((companyId, ids) =>
        loadTaxRates((query) => tx.execute(query), companyId, ids),
      );

    // Document discount proportional allocation across lines
    const rawLines = submission.items.map((item) => {
      const lineNominal = lineAmount(item);
      return {
        item,
        nominal: lineNominal.greaterThan(0) ? lineNominal : new Decimal(0),
      };
    });

    const totalNominal = rawLines.reduce(
      (acc, l) => acc.plus(l.nominal),
      new Decimal(0),
    );

    const docDiscount = new Decimal(submission.documentDiscount || "0");
    let allocatedDiscount = new Decimal(0);

    const lines = rawLines.map((l, idx) => {
      let lineDocDiscount = new Decimal(0);
      if (docDiscount.greaterThan(0) && totalNominal.greaterThan(0)) {
        if (idx === rawLines.length - 1) {
          lineDocDiscount = docDiscount.minus(allocatedDiscount);
        } else {
          lineDocDiscount = docDiscount
            .times(l.nominal)
            .dividedBy(totalNominal)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          allocatedDiscount = allocatedDiscount.plus(lineDocDiscount);
        }
      }
      const netTaxable = l.nominal.minus(lineDocDiscount);
      return {
        lineId: l.item.key,
        taxableValue: formatMoney(
          netTaxable.greaterThan(0) ? netTaxable : D(0),
        ),
        taxRateId: l.item.taxRateId,
      };
    });

    const roundOffTo: "1" | "0.05" | "0.10" | null =
      submission.roundOff === "1" || submission.roundOff === "1.00"
        ? "1"
        : submission.roundOff === "0.05"
          ? "0.05"
          : submission.roundOff === "0.10"
            ? "0.10"
            : submission.roundOff === "none" || submission.roundOff === null
              ? null
              : "1";

    const docTaxResult = await engine.computeDocumentTax({
      companyId: scope.companyId,
      documentType,
      date: submission.date,
      supplierStateCode: flow.party === "supplier" ? partyState : companyState,
      recipientStateCode: flow.party === "customer" ? partyState : companyState,
      placeOfSupplyStateCode: explicitPos,
      supplyType,
      supplierRegistrationType: isOutward ? companyRegType : partyRegType,
      recipientRegistrationType: isOutward ? partyRegType : companyRegType,
      isReverseCharge: Boolean(submission.isReverseCharge),
      isTaxInclusive: submission.taxInclusive ?? false,
      lines,
      roundOffTo,
    });

    const validCharges = (submission.charges ?? []).filter((c) =>
      new Decimal(c.amount || "0").gt(0),
    );
    if (validCharges.length === 0) {
      return docTaxResult;
    }

    const isInterState =
      Boolean(docTaxResult.isInterState) ||
      (Boolean(companyState) &&
        Boolean(partyState) &&
        companyState !== partyState);
    const principalLines = docTaxResult.lines.map((l) => ({
      taxableValue: l.taxableValue,
      gstRatePercent: l.ratePercent,
    }));
    const zeroChargeTax =
      Boolean(docTaxResult.taxDisabledReason) ||
      supplyType === "export_wop" ||
      supplyType === "sez_wop";

    let extraTaxable = new Decimal(0);
    let extraCgst = new Decimal(0);
    let extraSgst = new Decimal(0);
    let extraIgst = new Decimal(0);

    for (const ch of validCharges) {
      const chTax = computeChargeGst(
        {
          amount: ch.amount,
          gstHandling: zeroChargeTax
            ? "none"
            : (ch.gstHandling ?? "follow_principal"),
          sacRatePercent: zeroChargeTax ? "0" : (ch.gstRate ?? "0"),
        },
        principalLines,
        isInterState,
      );
      extraTaxable = extraTaxable.plus(chTax.taxableAmount);
      extraCgst = extraCgst.plus(chTax.cgst);
      extraSgst = extraSgst.plus(chTax.sgst);
      extraIgst = extraIgst.plus(chTax.igst);
    }

    const nextTaxable = new Decimal(docTaxResult.taxableValue).plus(
      extraTaxable,
    );
    const nextCgst = new Decimal(docTaxResult.cgst).plus(extraCgst);
    const nextSgst = new Decimal(docTaxResult.sgst).plus(extraSgst);
    const nextIgst = new Decimal(docTaxResult.igst).plus(extraIgst);
    const rawTotal = nextTaxable
      .plus(nextCgst)
      .plus(nextSgst)
      .plus(nextIgst)
      .plus(docTaxResult.cess);

    let nextRoundOff = new Decimal(0);
    let nextGrand = rawTotal;
    if (roundOffTo) {
      const unit = new Decimal(roundOffTo);
      nextGrand = rawTotal
        .dividedBy(unit)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .times(unit)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      nextRoundOff = nextGrand.minus(rawTotal);
    }

    return {
      ...docTaxResult,
      taxableValue: formatMoney(nextTaxable),
      cgst: formatMoney(nextCgst),
      sgst: formatMoney(nextSgst),
      igst: formatMoney(nextIgst),
      roundOff: formatMoney(nextRoundOff),
      grandTotal: formatMoney(nextGrand),
    };
  }

  function taxComponents(result: TaxResult, flow: EntryFlow): TaxComponent[] {
    const output = taxIsOutput(flow);
    const parts: Array<
      ["cgst" | "sgst" | "igst" | "cess" | "roundOff", string]
    > = [
      ["cgst", result.cgst],
      ["sgst", result.sgst],
      ["igst", result.igst],
      ["cess", result.cess],
      ["roundOff", result.roundOff],
    ];
    return parts
      .filter(([, amount]) => !new Decimal(amount).isZero())
      .map(([key, amount]) => ({
        accountName: output
          ? TAX_LEDGER_NAMES[key].output
          : TAX_LEDGER_NAMES[key].input,
        amount,
      }));
  }

  function findLedgerByNameOrKey(
    list: FlowAccount[],
    targetName: string,
    fallbackKey?: string,
  ): string | null {
    const exact = list.find(
      (a) => a.name.toLowerCase() === targetName.toLowerCase(),
    );
    if (exact) return exact.id;
    if (fallbackKey) {
      const byKey = list.find((a) => a.reservedKey === fallbackKey);
      if (byKey) return byKey.id;
    }
    return null;
  }

  function resolveEnrichedCharges(
    submission: FlowSubmission,
    list: FlowAccount[],
    tax: TaxResult,
  ): FlowCharge[] {
    const isInterState =
      tax.isInterState ??
      (new Decimal(tax.igst || "0").gt(0) &&
        new Decimal(tax.cgst || "0").isZero());
    const zeroChargeTax =
      Boolean(tax.taxDisabledReason) ||
      tax.supplyType === "export_wop" ||
      tax.supplyType === "sez_wop";
    const principalLines = tax.lines.map((l) => ({
      taxableValue: l.taxableValue,
      gstRatePercent: l.ratePercent,
    }));
    const isImportSubmission =
      submission.supplyType?.toUpperCase() === "IMPORT";
    const fallbackLedger =
      findLedgerByNameOrKey(list, "Freight Charges", "direct_expenses") ??
      findLedgerByNameOrKey(
        list,
        "Other Service Charges",
        "indirect_incomes",
      ) ??
      resolveDefaultFlowLedger(list, submission.flow.id, {
        isImport: isImportSubmission,
        supplyType: submission.supplyType ?? null,
      }) ??
      list[0]?.id ??
      "";

    return (submission.charges ?? [])
      .filter((c) => !new Decimal(c.amount || "0").isZero())
      .map((c) => {
        const chTax = computeChargeGst(
          {
            amount: c.amount,
            gstHandling: zeroChargeTax
              ? "none"
              : (c.gstHandling ?? "follow_principal"),
            sacRatePercent: zeroChargeTax ? "0" : (c.gstRate ?? "0"),
          },
          principalLines,
          isInterState,
        );
        const byName =
          (!c.accountId && c.label
            ? list.find(
                (a) => a.name.toLowerCase() === c.label.trim().toLowerCase(),
              )?.id
            : null) ?? null;
        return {
          chargeMasterId: c.chargeMasterId ?? null,
          label: c.label,
          accountId: c.accountId || byName || fallbackLedger,
          amount: formatMoney(D(c.amount || "0")),
          gstHandling: c.gstHandling ?? "follow_principal",
          sacCode: c.sacCode ?? null,
          gstRate: chTax.effectiveRatePercent,
          cgst: chTax.cgst,
          sgst: chTax.sgst,
          igst: chTax.igst,
          affectsLandedCost: c.affectsLandedCost ?? false,
          landedCostBasis: c.landedCostBasis ?? "value",
          costCentreId: c.costCentreId ?? null,
          profitCentreId: c.profitCentreId ?? null,
          costCentreAllocations: c.costCentreAllocations,
        };
      });
  }

  interface StatutoryRuntimeContext {
    payerPriorFyTurnover: string | null;
    smallPayerExempt: boolean;
    rcmItcRecognition: "on_payment" | "on_posting";
    gstr9FilingDate: string | null;
    priorBaseBySection: Record<
      string,
      {
        fyBase: string;
        fyTax: string;
        monthBase: string;
        monthTax: string;
      }
    >;
    sec197BySection: Record<
      string,
      Sec197CertificateInput & { id: string; usedBase?: string }
    >;
  }

  async function loadStatutoryContextInTx(
    tx: Tx,
    companyId: string,
    submission: FlowSubmission,
    party: FlowAccount | undefined,
  ): Promise<StatutoryRuntimeContext> {
    const [coRows, gstRows] = await Promise.all([
      tx.execute<{
        prior_fy_turnover: string | null;
        small_payer_tds_exempt: boolean;
      }>(sql`
        SELECT prior_fy_turnover::text,
               COALESCE(small_payer_tds_exempt, false) AS small_payer_tds_exempt
        FROM company
        WHERE id = ${companyId}::uuid
        LIMIT 1
      `),
      tx.execute<{
        rcm_itc_recognition: string | null;
        gstr9_filing_date: string | null;
      }>(sql`
        SELECT COALESCE(rcm_itc_recognition, 'on_payment') AS rcm_itc_recognition,
               gstr9_filing_date::text AS gstr9_filing_date
        FROM gst_settings
        WHERE company_id = ${companyId}::uuid
        LIMIT 1
      `),
    ]);

    const ctx: StatutoryRuntimeContext = {
      payerPriorFyTurnover: coRows[0]?.prior_fy_turnover ?? null,
      smallPayerExempt: Boolean(coRows[0]?.small_payer_tds_exempt),
      rcmItcRecognition:
        gstRows[0]?.rcm_itc_recognition === "on_posting"
          ? "on_posting"
          : "on_payment",
      gstr9FilingDate: gstRows[0]?.gstr9_filing_date ?? null,
      priorBaseBySection: {},
      sec197BySection: {},
    };

    const sectionCodes = Array.from(
      new Set(
        [
          submission.tds?.sectionCode,
          submission.tcs?.sectionCode,
          ...submission.items.map((i) => i.tdsSection),
          ...submission.journal.map((j) => j.tdsSection),
        ]
          .map((s) => s?.trim())
          .filter((s): s is string => Boolean(s)),
      ),
    );
    if (sectionCodes.length === 0) return ctx;

    const { fyStart, fyEnd, monthStart, monthEnd } = getIndianFyBounds(
      submission.date,
    );
    const resolvedPan = resolvePartyPan({
      pan: submission.tds?.partyPan ?? submission.tcs?.partyPan ?? party?.pan,
      gstin: party?.gstin,
    });

    for (const sec of sectionCodes) {
      if (party?.id || resolvedPan) {
        const aggRows = await tx.execute<{
          fy_base: string;
          fy_tax: string;
          month_base: string;
          month_tax: string;
        }>(sql`
          SELECT
            COALESCE(SUM(CASE WHEN v.date BETWEEN ${fyStart}::date AND ${fyEnd}::date
                              THEN l.base_amount ELSE 0 END), 0)::text AS fy_base,
            COALESCE(SUM(CASE WHEN v.date BETWEEN ${fyStart}::date AND ${fyEnd}::date
                              THEN l.tax_amount ELSE 0 END), 0)::text AS fy_tax,
            COALESCE(SUM(CASE WHEN v.date BETWEEN ${monthStart}::date AND ${monthEnd}::date
                              THEN l.base_amount ELSE 0 END), 0)::text AS month_base,
            COALESCE(SUM(CASE WHEN v.date BETWEEN ${monthStart}::date AND ${monthEnd}::date
                              THEN l.tax_amount ELSE 0 END), 0)::text AS month_tax
          FROM voucher_tds_tcs_line l
          JOIN voucher v ON v.id = l.voucher_id AND v.company_id = l.company_id
          WHERE l.company_id = ${companyId}::uuid
            AND l.section_code = ${sec}
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND COALESCE(v.is_optional, false) = false
            AND COALESCE(v.is_post_dated, false) = false
            AND v.date <= ${submission.date}::date
            AND (
              ${
                resolvedPan
                  ? sql`UPPER(l.party_pan) = ${resolvedPan}`
                  : sql`FALSE`
              }
              OR ${
                party?.id
                  ? sql`EXISTS (
                      SELECT 1 FROM voucher_line vl
                      WHERE vl.voucher_id = v.id
                        AND vl.company_id = v.company_id
                        AND vl.account_id = ${party.id}::uuid
                        AND vl.is_party = true
                    )`
                  : sql`FALSE`
              }
            )
        `);
        if (aggRows[0]) {
          ctx.priorBaseBySection[sec] = {
            fyBase: aggRows[0].fy_base,
            fyTax: aggRows[0].fy_tax,
            monthBase: aggRows[0].month_base,
            monthTax: aggRows[0].month_tax,
          };
        }
      }

      if (resolvedPan) {
        try {
          const certRows = await tx.execute<{
            id: string;
            certificate_number: string;
            lower_rate_percent: string;
            max_amount: string | null;
            utilized_amount: string;
            valid_from: string;
            valid_to: string;
          }>(sql`
            SELECT id::text, certificate_number, lower_rate_percent::text,
                   max_amount::text, utilized_amount::text,
                   valid_from::text, valid_to::text
            FROM sec197_certificate
            WHERE company_id = ${companyId}::uuid
              AND section_code = ${sec}
              AND UPPER(party_pan) = ${resolvedPan}
              AND is_active = true
              AND ${submission.date}::date BETWEEN valid_from AND valid_to
            ORDER BY valid_to DESC
            LIMIT 1
          `);
          const cert = certRows[0];
          if (cert) {
            ctx.sec197BySection[sec] = {
              id: cert.id,
              certificateNumber: cert.certificate_number,
              lowerRatePercent: cert.lower_rate_percent,
              maxAmount: cert.max_amount,
              utilizedAmount: cert.utilized_amount,
              validFrom: cert.valid_from,
              validTo: cert.valid_to,
            };
          }
        } catch {
          // Safe fallback before migration 202612061000 runs
        }
      }
    }

    return ctx;
  }

  function resolveStatutoryTaxes(
    submission: FlowSubmission,
    list: FlowAccount[],
    tax: TaxResult,
    party: FlowAccount | undefined,
    statutoryCtx?: StatutoryRuntimeContext,
  ): {
    tds: FlowStatutoryTax | null;
    tdsLines: FlowStatutoryTax[];
    tcs: FlowStatutoryTax | null;
    trackedZeroSections: Array<{
      kind: "tds" | "tcs";
      direction: "payable" | "receivable";
      sectionCode: string;
      statutoryRef: string;
      baseAmount: string;
      rate: string;
      panMissing: boolean;
      partyPan: string | null;
      accountId: string;
    }>;
    usedSec197: Array<{ id: string; coveredBase: string }>;
  } {
    const lineTaxableByKey = new Map(
      tax.lines.map((l) => [l.lineId, new Decimal(l.taxableValue || "0")]),
    );
    const netItemsTaxable =
      tax.lines.length > 0
        ? tax.lines.reduce(
            (s, l) => s.plus(new Decimal(l.taxableValue || "0")),
            new Decimal(0),
          )
        : submission.items.reduce(
            (s, i) => s.plus(lineAmount(i)),
            new Decimal(0),
          );

    const isReturnFlow =
      submission.flow.id === "sale-return" ||
      submission.flow.id === "purchase-return";
    const trackedZeroSections: Array<{
      kind: "tds" | "tcs";
      direction: "payable" | "receivable";
      sectionCode: string;
      statutoryRef: string;
      baseAmount: string;
      rate: string;
      panMissing: boolean;
      partyPan: string | null;
      accountId: string;
    }> = [];
    const usedSec197: Array<{ id: string; coveredBase: string }> = [];
    const runningSectionDelta = new Map<
      string,
      { base: Decimal; tax: Decimal }
    >();

    const resolveOne = (
      kind: "tds" | "tcs",
      cfg: FlowSubmission["tds"],
    ): FlowStatutoryTax | null => {
      if (!cfg?.sectionCode) return null;
      const defaultTcsBase =
        tax.lines.length > 0
          ? new Decimal(tax.grandTotal || "0")
          : netItemsTaxable;
      const baseAmount =
        cfg.baseAmount && D(cfg.baseAmount).gt(0)
          ? cfg.baseAmount
          : formatMoney(kind === "tcs" ? defaultTcsBase : netItemsTaxable);
      const agg = statutoryCtx?.priorBaseBySection[cfg.sectionCode];
      const delta = runningSectionDelta.get(cfg.sectionCode);
      const cumFyPaid = D(agg?.fyBase ?? "0.00").plus(delta?.base ?? 0);
      const priorFyTax = D(agg?.fyTax ?? "0.00").plus(delta?.tax ?? 0);
      const cumMonthPaid = D(agg?.monthBase ?? "0.00").plus(delta?.base ?? 0);
      const priorMonthTax = D(agg?.monthTax ?? "0.00").plus(delta?.tax ?? 0);
      const cert = statutoryCtx?.sec197BySection[cfg.sectionCode] ?? null;

      const computed = computeTdsOrTcs({
        kind,
        sectionCode: cfg.sectionCode,
        date: submission.date,
        baseAmount,
        overrideRatePercent: cfg.rate,
        partyPan: cfg.partyPan ?? party?.pan ?? null,
        partyGstin: party?.gstin ?? null,
        cumulativeFyPaid: formatMoney(cumFyPaid),
        priorFyTaxDeducted: formatMoney(priorFyTax),
        cumulativeMonthPaid: formatMoney(cumMonthPaid),
        priorMonthTaxDeducted: formatMoney(priorMonthTax),
        payerPriorFyTurnover: statutoryCtx?.payerPriorFyTurnover ?? null,
        smallPayerExempt: statutoryCtx?.smallPayerExempt ?? false,
        sec197Certificate: cert,
        // Return notes reverse prior deducted tax directly unless caller enables thresholds;
        // regular purchases/sales always check statutory thresholds by default (DEC-01).
        enforceThresholds: isReturnFlow
          ? cfg.applyThreshold === true
          : cfg.applyThreshold !== false,
      });

      const isSaleSide =
        submission.flow.id === "sale" || submission.flow.id === "sale-return";
      const direction: "payable" | "receivable" =
        kind === "tds"
          ? isSaleSide
            ? "receivable"
            : "payable"
          : isSaleSide
            ? "payable"
            : "receivable";
      const targetLedgerName =
        kind === "tds"
          ? direction === "receivable"
            ? "TDS Receivable"
            : "TDS Payable"
          : direction === "receivable"
            ? "TCS Receivable"
            : "TCS Payable";
      const accountId =
        cfg.accountId ||
        findLedgerByNameOrKey(
          list,
          targetLedgerName,
          direction === "receivable" ? "current_assets" : "duties_taxes",
        ) ||
        "";
      if (!accountId) return null;

      const prevDelta = runningSectionDelta.get(cfg.sectionCode) ?? {
        base: D(0),
        tax: D(0),
      };
      runningSectionDelta.set(cfg.sectionCode, {
        base: prevDelta.base.plus(D(computed.baseAmount || "0")),
        tax: prevDelta.tax.plus(D(computed.taxAmount || "0")),
      });

      if (new Decimal(computed.taxAmount).lte(0)) {
        if (!isReturnFlow && new Decimal(computed.baseAmount).gt(0)) {
          trackedZeroSections.push({
            kind,
            direction,
            sectionCode: computed.sectionCode,
            statutoryRef: computed.statutoryRef,
            baseAmount: computed.baseAmount,
            rate: computed.ratePercent,
            panMissing: computed.panMissing,
            partyPan: computed.partyPan,
            accountId,
          });
        }
        return null;
      }

      if (computed.sec197Applied && cert) {
        usedSec197.push({ id: cert.id, coveredBase: computed.baseAmount });
      }

      return {
        kind,
        direction,
        sectionCode: computed.sectionCode,
        statutoryRef: computed.statutoryRef,
        baseAmount: computed.baseAmount,
        rate: computed.ratePercent,
        taxAmount: computed.taxAmount,
        panMissing: computed.panMissing,
        partyPan: computed.partyPan,
        accountId,
        isRcm: Boolean(submission.isReverseCharge),
      };
    };

    // Per-line TDS on items (e.g. mixed Goods + Service bills): compute ONLY on lines with an active tdsSection
    const itemTdsEntries = submission.items
      .map((item) => {
        const sec = item.tdsSection?.trim();
        if (!sec) return null;
        const base = lineTaxableByKey.get(item.key) ?? lineAmount(item);
        const effBase = base.gt(0) ? base : D(0);
        if (effBase.lte(0)) return null;
        return {
          sectionCode: sec,
          overrideRate: item.tdsRate?.trim() || undefined,
          base: effBase,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    const journalTdsEntries =
      itemTdsEntries.length === 0 && submission.flow.id === "adjustment"
        ? submission.journal
            .map((j) => {
              const sec = j.tdsSection?.trim();
              const debitDec = D(j.debit || "0");
              if (!sec || debitDec.lte(0)) return null;
              return {
                sectionCode: sec,
                overrideRate: j.tdsRate?.trim() || undefined,
                base: debitDec,
              };
            })
            .filter((e): e is NonNullable<typeof e> => e !== null)
        : [];

    const activeLineTdsEntries =
      itemTdsEntries.length > 0 ? itemTdsEntries : journalTdsEntries;

    let resolvedTds: FlowStatutoryTax | null;
    let extraTdsLines: FlowStatutoryTax[] = [];

    if (activeLineTdsEntries.length > 0) {
      const grouped = new Map<
        string,
        { sectionCode: string; overrideRate?: string; base: Decimal }
      >();
      for (const entry of activeLineTdsEntries) {
        const key = `${entry.sectionCode}::${entry.overrideRate ?? ""}`;
        const cur = grouped.get(key) ?? {
          sectionCode: entry.sectionCode,
          overrideRate: entry.overrideRate,
          base: D(0),
        };
        cur.base = cur.base.plus(entry.base);
        grouped.set(key, cur);
      }
      const computedList: FlowStatutoryTax[] = [];
      for (const grp of grouped.values()) {
        const res = resolveOne("tds", {
          sectionCode: grp.sectionCode,
          baseAmount: formatMoney(grp.base),
          rate: grp.overrideRate,
          partyPan: submission.tds?.partyPan,
          accountId:
            submission.tds?.sectionCode === grp.sectionCode
              ? submission.tds?.accountId
              : undefined,
          applyThreshold: submission.tds?.applyThreshold,
        });
        if (res) computedList.push(res);
      }
      resolvedTds = computedList[0] ?? null;
      extraTdsLines = computedList.slice(1);
    } else {
      resolvedTds = resolveOne("tds", submission.tds);
    }

    return {
      tds: resolvedTds,
      tdsLines: extraTdsLines,
      tcs: resolveOne("tcs", submission.tcs),
      trackedZeroSections,
      usedSec197,
    };
  }

  function buildArgs(
    scope: ReportScope,
    submission: FlowSubmission,
    list: FlowAccount[],
    tax: TaxResult,
    statutoryCtx?: StatutoryRuntimeContext,
  ): BuildFlowArgs & {
    _trackedZeroSections?: ReturnType<
      typeof resolveStatutoryTaxes
    >["trackedZeroSections"];
    _usedSec197?: ReturnType<typeof resolveStatutoryTaxes>["usedSec197"];
  } {
    const names = nameMap(list);
    const party = list.find((a) => a.id === submission.partyAccountId);
    const cash = list.find((a) => a.id === submission.cashAccountId);
    const to = list.find((a) => a.id === submission.toAccountId);
    const defaultPartyLabel =
      submission.partyAccountId === OWNER_PARTY_ID
        ? OWNER_PARTY_NAME
        : submission.partyAccountId === WALK_IN_PARTY_ID
          ? WALK_IN_PARTY_NAME
          : submission.flow.party === "customer"
            ? "Customer Account"
            : submission.flow.party === "supplier"
              ? "Supplier Account"
              : "Party Account";
    const enrichedCharges = resolveEnrichedCharges(submission, list, tax);
    const { tds, tdsLines, tcs, trackedZeroSections, usedSec197 } =
      resolveStatutoryTaxes(submission, list, tax, party, statutoryCtx);
    const rcmPayableAccountId = submission.isReverseCharge
      ? (findLedgerByNameOrKey(list, "RCM Payable") ?? null)
      : null;
    const rcmItcDeferredAccountId = submission.isReverseCharge
      ? (findLedgerByNameOrKey(list, "RCM ITC Deferred", "input_tax_credit") ??
        null)
      : null;

    return {
      flow: submission.flow,
      accounts: {
        partyAccountId: submission.partyAccountId,
        partyName: party?.name ?? defaultPartyLabel,
        counterLedgerIsParty: party
          ? Boolean(
              party.isParty &&
              (party.partyType === "debtor" || party.partyType === "creditor"),
            )
          : true,
        cashAccountId: submission.cashAccountId,
        cashAccountName: cash?.name ?? "Cash / Bank",
        toAccountId: submission.toAccountId,
        toAccountName: to?.name ?? "Bank Account",
        names,
      },
      items: submission.items,
      tax: taxComponents(tax, submission.flow),
      netByLine:
        submission.flow.hasItems && tax.lines.length > 0
          ? Object.fromEntries(
              tax.lines.map((line) => [line.lineId, line.taxableValue]),
            )
          : undefined,
      documentDiscount: submission.documentDiscount ?? null,
      discountLedgerId: resolveDiscountLedgerId(list, submission.flow.id),
      isTaxInclusive: submission.taxInclusive ?? false,
      charges: enrichedCharges,
      tds,
      tdsLines,
      tcs,
      isReverseCharge: Boolean(submission.isReverseCharge),
      rcmPayableAccountId,
      rcmItcDeferredAccountId,
      rcmItcRecognition: statutoryCtx?.rcmItcRecognition ?? "on_payment",
      journal: submission.journal,
      amount: submission.amount,
      billName: submission.reference,
      dueDate: submission.dueDate,
      creditPeriodDays: submission.creditPeriodDays,
      allocations: submission.allocations.map((a) => ({
        billType: a.billType,
        billName: a.billName,
        amount: a.amount,
        dueDate: null,
        creditPeriodDays: null,
      })),
      narration: submission.narration,
      _trackedZeroSections: trackedZeroSections,
      _usedSec197: usedSec197,
    };
  }

  function matchStockToItemIndex(
    items: FlowSubmission["items"],
    stockRow: {
      stockItemId: string;
      godownId?: string | null;
      quantity?: string | null;
    },
    stockIdx: number,
    usedItemIndices: Set<number>,
  ): number {
    const sameQty = (
      a: string | null | undefined,
      b: string | null | undefined,
    ) => {
      try {
        return new Decimal(a || "0").eq(new Decimal(b || "0"));
      } catch {
        return false;
      }
    };
    const direct = items[stockIdx];
    if (
      direct &&
      !usedItemIndices.has(stockIdx) &&
      direct.stockItemId === stockRow.stockItemId &&
      ((direct.godownId ?? null) === (stockRow.godownId ?? null) ||
        !direct.godownId)
    ) {
      return stockIdx;
    }
    const predicates: Array<
      (item: FlowSubmission["items"][number]) => boolean
    > = [
      (it) =>
        it.stockItemId === stockRow.stockItemId &&
        (it.godownId ?? null) === (stockRow.godownId ?? null) &&
        sameQty(it.quantity, stockRow.quantity),
      (it) =>
        it.stockItemId === stockRow.stockItemId &&
        (it.godownId ?? null) === (stockRow.godownId ?? null),
      (it) =>
        it.stockItemId === stockRow.stockItemId &&
        sameQty(it.quantity, stockRow.quantity),
      (it) => it.stockItemId === stockRow.stockItemId,
    ];
    for (const pred of predicates) {
      const idx = items.findIndex(
        (it, i) => !usedItemIndices.has(i) && pred(it),
      );
      if (idx !== -1) return idx;
    }
    return -1;
  }

  function findDerivedLineIndexForItem(
    derivedLines: VoucherLineInput[] | undefined,
    postingLineMeta: FlowPostingLineMeta[] | undefined,
    itemLine: FlowSubmission["items"][number] | undefined,
    itemIdx: number,
    usedDerivedIdx: Set<number>,
  ): number {
    if (!derivedLines || derivedLines.length === 0) return -1;
    if (postingLineMeta && postingLineMeta.length === derivedLines.length) {
      const byMetaIdx = postingLineMeta.findIndex(
        (m, di) =>
          !usedDerivedIdx.has(di) && m.kind === "item" && m.index === itemIdx,
      );
      if (byMetaIdx !== -1) return byMetaIdx;
    }
    if (!itemLine) return -1;
    const exactPcIdx = derivedLines.findIndex(
      (dl, di) =>
        !usedDerivedIdx.has(di) &&
        !dl.isParty &&
        dl.accountId === itemLine.accountId &&
        (!itemLine.profitCentreId ||
          dl.profitCentreId === itemLine.profitCentreId),
    );
    if (exactPcIdx !== -1) return exactPcIdx;
    return derivedLines.findIndex(
      (dl, di) =>
        !usedDerivedIdx.has(di) &&
        !dl.isParty &&
        dl.accountId === itemLine.accountId,
    );
  }

  function toVoucherInput(
    scope: ReportScope,
    submission: FlowSubmission,
    lines: VoucherLineInput[],
    list: FlowAccount[],
    mode: "draft" | "post" = "post",
    postingLineMeta?: FlowPostingLineMeta[],
  ): CreateVoucherInput {
    const partyName =
      list.find((a) => a.id === submission.partyAccountId)?.name ?? null;
    const defaultFlowLedgerId = resolveDefaultFlowLedger(
      list,
      submission.flow.id,
      {
        isImport: submission.supplyType?.toUpperCase() === "IMPORT",
        supplyType: submission.supplyType ?? null,
      },
    );

    // Ensure every line carries a valid non-empty accountId from the company's ledger
    const sanitizedLines = lines.map((l) => {
      const resolvedAccountId =
        l.accountId || defaultFlowLedgerId || list[0]?.id || "";
      return {
        ...l,
        accountId: resolvedAccountId,
      };
    });

    const explicitCustomNumber =
      mode === "post" &&
      submission.customVoucherNumber === true &&
      submission.voucherNumber &&
      submission.voucherNumber.trim() !== "" &&
      submission.voucherNumber.trim().toUpperCase() !== "DRAFT"
        ? submission.voucherNumber.trim().toUpperCase()
        : undefined;

    const usedStockItemIdx = new Set<number>();
    const usedDerivedIdx = new Set<number>();

    return {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: submission.flow.voucherType,
      date: submission.date,
      narration: submission.narration,
      partyName,
      noteReasonCode: submission.reasonCode ?? null,
      originalInvoiceLinks: submission.originalInvoices
        ? [...submission.originalInvoices]
        : [],
      referenceNo:
        submission.flow.voucherType === "purchase"
          ? submission.supplierInvoiceNumber?.trim() ||
            submission.reference ||
            null
          : submission.reference || null,
      referenceDate:
        submission.flow.voucherType === "purchase"
          ? (submission.supplierInvoiceDate ?? null)
          : null,
      voucherNumber: mode === "draft" ? "DRAFT" : explicitCustomNumber,
      customVoucherNumber: Boolean(explicitCustomNumber),
      isInvoice: submission.flow.createsBill,
      purchaseOrderId: submission.procurement?.purchaseOrderId ?? null,
      grnId: submission.procurement?.grnIds?.[0] ?? null,
      isServiceVoucher: Boolean(submission.isServiceVoucher),
      isReverseCharge: Boolean(submission.isReverseCharge),
      serviceBillingMode: submission.serviceBillingMode ?? null,
      serviceMilestoneLabel: submission.serviceMilestoneLabel ?? null,
      defaultCostCentreId: submission.defaultCostCentreId ?? null,
      defaultProfitCentreId: submission.defaultProfitCentreId ?? null,
      lines: sanitizedLines,
      stockLines: submission.stock.map((s, sIdx) => {
        const matchedItemIdx = matchStockToItemIndex(
          submission.items,
          s,
          sIdx,
          usedStockItemIdx,
        );
        if (matchedItemIdx !== -1) {
          usedStockItemIdx.add(matchedItemIdx);
        }
        const matchedItem =
          matchedItemIdx !== -1 ? submission.items[matchedItemIdx] : undefined;
        const dIdx = findDerivedLineIndexForItem(
          sanitizedLines,
          postingLineMeta,
          matchedItem,
          matchedItemIdx,
          usedDerivedIdx,
        );
        if (dIdx !== -1) usedDerivedIdx.add(dIdx);
        const derivedLine = dIdx !== -1 ? sanitizedLines[dIdx] : undefined;
        const procLine =
          matchedItemIdx !== -1
            ? submission.procurement?.lines?.[matchedItemIdx]
            : undefined;
        const discInfo = matchedItem
          ? resolveLineDiscount(matchedItem)
          : {
              discountAmount: D(0),
              discountPercent: s.discountPercent ?? null,
            };

        return {
          stockItemId: s.stockItemId,
          stockItemName: s.stockItemName,
          godownId: s.godownId ?? matchedItem?.godownId ?? null,
          godownName: s.godownName,
          batchName: s.batchName ?? null,
          serialNumber: s.serialNumber ?? null,
          quantity: s.quantity,
          billedQuantity: s.quantity,
          unitSymbol: s.unitSymbol,
          enteredQty: s.enteredQty ?? s.quantity,
          enteredUnitId: s.enteredUnitId ?? matchedItem?.uomId ?? null,
          enteredUnitSymbol: s.enteredUnitSymbol ?? s.unitSymbol ?? null,
          conversionFactor:
            s.conversionFactor ?? matchedItem?.conversionFactor ?? "1.000000",
          baseQty: s.baseQty ?? null,
          ratePerEnteredUnit: s.ratePerEnteredUnit ?? s.rate,
          rate: s.rate,
          amount: s.amount,
          discount: formatMoney(discInfo.discountAmount),
          hsnSac: matchedItem?.hsnSac ?? matchedItem?.sacCode ?? null,
          gstRate: matchedItem?.gstRate ?? null,
          accountId:
            s.accountId ??
            matchedItem?.accountId ??
            derivedLine?.accountId ??
            null,
          profitCentreId:
            s.profitCentreId ??
            derivedLine?.profitCentreId ??
            matchedItem?.profitCentreId ??
            null,
          costCentreId:
            s.costCentreId ??
            derivedLine?.costCentreAllocations?.[0]?.costCentreId ??
            matchedItem?.costCentreAllocations?.[0]?.costCentreId ??
            null,
          internalOrderId:
            s.internalOrderId ??
            matchedItem?.internalOrderId ??
            derivedLine?.internalOrderId ??
            null,
          itcEligibility:
            s.itcEligibility ??
            matchedItem?.itcEligibility ??
            derivedLine?.itcEligibility ??
            null,
          tdsSection:
            s.tdsSection ??
            matchedItem?.tdsSection ??
            derivedLine?.tdsSection ??
            null,
          tdsRate:
            s.tdsRate ?? matchedItem?.tdsRate ?? derivedLine?.tdsRate ?? null,
          discountPercent:
            s.discountPercent ??
            discInfo.discountPercent ??
            derivedLine?.discountPercent ??
            null,
          sourceOrderLineId:
            s.sourceOrderLineId ??
            matchedItem?.sourceOrderLineId ??
            procLine?.purchaseOrderLineId ??
            null,
          sourceGrnLineId:
            s.sourceGrnLineId ??
            matchedItem?.sourceGrnLineId ??
            procLine?.grnLineId ??
            null,
          sourceChallanLineId:
            s.sourceChallanLineId ?? matchedItem?.sourceChallanLineId ?? null,
        };
      }),
    };
  }

  async function applyCpcDerivationInTx(
    tx: Tx,
    scope: ReportScope,
    submission: FlowSubmission,
    posting: { lines: VoucherLineInput[]; lineMeta?: FlowPostingLineMeta[] },
    mode: "draft" | "post",
  ): Promise<VoucherLineInput[]> {
    const settings = await getCpcSettingsInTx(tx, scope.companyId);
    if (!settings.effectiveEnabled) {
      return posting.lines;
    }

    const primaryCat = await ensurePrimaryCategoryInTx(tx, scope.companyId);
    const unassignedPcId = await ensureUnassignedPcInTx(tx, scope.companyId);

    const referencedAccountIds = Array.from(
      new Set(posting.lines.map((l) => l.accountId).filter(Boolean)),
    );

    const caps = await getCpcSchemaCapsInTx(tx);
    const [groupRows, accountRows, ccRows, pcRows, ccAccess, pcAccess] =
      await Promise.all([
        tx.execute<{
          id: string;
          name: string;
          parent_id: string | null;
          nature: string;
          reserved_key: string | null;
          cost_centre_mode: string;
          profit_centre_mode: string;
          cc_applicability: string | null;
          pc_applicability: string | null;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, name, parent_id::text, nature, reserved_key,
            cost_centre_mode, profit_centre_mode,
            ${caps.accountGroupApplicability ? sql`cc_applicability, pc_applicability` : sql`NULL::text AS cc_applicability, NULL::text AS pc_applicability`},
            default_cost_centre_id::text, default_profit_centre_id::text
          FROM account_group
          WHERE company_id = ${scope.companyId}::uuid
        `),
        referencedAccountIds.length === 0
          ? Promise.resolve([])
          : tx.execute<{
              id: string;
              name: string;
              account_group_id: string;
              nature: string;
              is_party: boolean;
              is_system: boolean;
              cost_centre_mode_override: string | null;
              profit_centre_mode_override: string | null;
              cc_applicability_override: string | null;
              pc_applicability_override: string | null;
              default_cost_centre_id: string | null;
              default_profit_centre_id: string | null;
            }>(sql`
              SELECT a.id::text, a.name, a.account_group_id::text, g.nature,
                a.is_party, a.is_system,
                a.cost_centre_mode_override, a.profit_centre_mode_override,
                ${caps.accountGroupApplicability ? sql`a.cc_applicability_override, a.pc_applicability_override` : sql`NULL::text AS cc_applicability_override, NULL::text AS pc_applicability_override`},
                a.default_cost_centre_id::text, a.default_profit_centre_id::text
              FROM account a
              JOIN account_group g ON g.id = a.account_group_id
              WHERE a.company_id = ${scope.companyId}::uuid
                AND a.id IN (${sql.join(
                  referencedAccountIds.map((id) => sql`${id}::uuid`),
                  sql`, `,
                )})
            `),
        tx.execute<{
          id: string;
          name: string;
          code: string | null;
          sort_order: number;
          status: string;
          valid_from: string | null;
          valid_to: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, name, code, sort_order, status,
            valid_from::text, valid_to::text, default_profit_centre_id::text
          FROM cost_centre
          WHERE company_id = ${scope.companyId}::uuid
        `),
        tx.execute<{
          id: string;
          name: string;
          code: string;
          sort_order: number;
          status: string;
          valid_from: string | null;
          valid_to: string | null;
          is_system: boolean;
        }>(sql`
          SELECT id::text, name, code, sort_order, status,
            valid_from::text, valid_to::text, is_system
          FROM profit_centre
          WHERE company_id = ${scope.companyId}::uuid
        `),
        getUserAllowedCentreScope(
          tx,
          scope.companyId,
          scope.userId,
          "cost_centre",
          "post",
        ),
        getUserAllowedCentreScope(
          tx,
          scope.companyId,
          scope.userId,
          "profit_centre",
          "post",
        ),
      ]);

    const groupMap = new Map<string, AccountGroupAnalysisNode>(
      groupRows.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          parentId: g.parent_id,
          nature: g.nature,
          reservedKey: g.reserved_key,
          costCentreMode:
            g.cost_centre_mode as AccountGroupAnalysisNode["costCentreMode"],
          profitCentreMode:
            g.profit_centre_mode as AccountGroupAnalysisNode["profitCentreMode"],
          ccApplicability: g.cc_applicability,
          pcApplicability: g.pc_applicability,
          defaultCostCentreId: g.default_cost_centre_id,
          defaultProfitCentreId: g.default_profit_centre_id,
        },
      ]),
    );

    const accountMap = new Map<string, LedgerAnalysisConfig>(
      accountRows.map((a) => [
        a.id,
        {
          accountId: a.id,
          accountName: a.name,
          accountGroupId: a.account_group_id,
          nature: a.nature,
          isParty: a.is_party,
          isSystem: a.is_system,
          costCentreModeOverride:
            (a.cost_centre_mode_override as LedgerAnalysisConfig["costCentreModeOverride"]) ??
            null,
          profitCentreModeOverride:
            (a.profit_centre_mode_override as LedgerAnalysisConfig["profitCentreModeOverride"]) ??
            null,
          ccApplicabilityOverride: a.cc_applicability_override,
          pcApplicabilityOverride: a.pc_applicability_override,
          defaultCostCentreId: a.default_cost_centre_id,
          defaultProfitCentreId: a.default_profit_centre_id,
        },
      ]),
    );

    const costCentresById = new Map<string, SelectableCentreRef>(
      ccRows.map((c) => [
        c.id,
        {
          id: c.id,
          name: c.name,
          code: c.code,
          sortOrder: c.sort_order,
          status: c.status,
          validFrom: c.valid_from,
          validTo: c.valid_to,
          defaultProfitCentreId: c.default_profit_centre_id,
        },
      ]),
    );

    const profitCentresById = new Map<string, SelectableCentreRef>(
      pcRows.map((p) => [
        p.id,
        {
          id: p.id,
          name: p.name,
          code: p.code,
          sortOrder: p.sort_order,
          status: p.status,
          validFrom: p.valid_from,
          validTo: p.valid_to,
          isSystem: p.is_system,
        },
      ]),
    );

    const itemIds = Array.from(
      new Set(
        (posting.lineMeta ?? [])
          .map((m) => m.stockItemId)
          .filter((x): x is string => Boolean(x)),
      ),
    );
    const itemDefaultsMap = new Map<
      string,
      {
        itemDefaultCostCentreId: string | null;
        itemDefaultProfitCentreId: string | null;
        itemGroupDefaultCostCentreId: string | null;
        itemGroupDefaultProfitCentreId: string | null;
      }
    >();
    if (itemIds.length > 0) {
      const itemRows = await tx.execute<{
        id: string;
        default_cost_centre_id: string | null;
        default_profit_centre_id: string | null;
        grp_default_cost_centre_id: string | null;
        grp_default_profit_centre_id: string | null;
      }>(sql`
        SELECT i.id::text,
          i.default_cost_centre_id::text,
          i.default_profit_centre_id::text,
          sg.default_cost_centre_id::text AS grp_default_cost_centre_id,
          sg.default_profit_centre_id::text AS grp_default_profit_centre_id
        FROM stock_item i
        LEFT JOIN stock_group sg ON sg.id = i.stock_group_id AND sg.company_id = i.company_id
        WHERE i.company_id = ${scope.companyId}::uuid
          AND i.id IN (${sql.join(
            itemIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
      `);
      for (const r of itemRows) {
        itemDefaultsMap.set(r.id, {
          itemDefaultCostCentreId: r.default_cost_centre_id,
          itemDefaultProfitCentreId: r.default_profit_centre_id,
          itemGroupDefaultCostCentreId: r.grp_default_cost_centre_id,
          itemGroupDefaultProfitCentreId: r.grp_default_profit_centre_id,
        });
      }
    }

    const templateIds = Array.from(
      new Set(
        (posting.lineMeta ?? [])
          .map((m) => m.templateId)
          .filter((x): x is string => Boolean(x)),
      ),
    );
    const templateMap = new Map<
      string,
      Array<{
        costCentreId: string;
        percent: string;
        costCategoryId?: string | null;
      }>
    >();
    if (templateIds.length > 0) {
      const tplRows = await tx.execute<{
        id: string;
        cost_category_id: string | null;
        rows: Array<{ costCentreId: string; percent: string }>;
      }>(sql`
        SELECT id::text, cost_category_id::text, rows
        FROM allocation_template
        WHERE company_id = ${scope.companyId}::uuid
          AND is_active = true
          AND id IN (${sql.join(
            templateIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
      `);
      for (const r of tplRows) {
        templateMap.set(
          r.id,
          (r.rows ?? []).map((row) => ({
            costCentreId: row.costCentreId,
            percent: row.percent,
            costCategoryId: r.cost_category_id,
          })),
        );
      }
    }

    const partyAccount = submission.partyAccountId
      ? accountMap.get(submission.partyAccountId)
      : undefined;

    const enrichedLines: VoucherLineInput[] = [];
    for (let idx = 0; idx < posting.lines.length; idx++) {
      const line = posting.lines[idx]!;
      const meta = posting.lineMeta?.[idx];
      const ledgerCfg = accountMap.get(line.accountId);
      if (!ledgerCfg) {
        enrichedLines.push(line);
        continue;
      }

      const linePostingType = meta?.postingType ?? line.postingType ?? null;
      const explicitAllocsWithType:
        | Array<
            ExplicitCostAllocationInput & {
              postingType?: "REAL" | "STATISTICAL";
            }
          >
        | undefined =
        meta?.explicitCostAllocations && meta.explicitCostAllocations.length > 0
          ? meta.explicitCostAllocations.map((a) => ({
              costCategoryId: a.costCategoryId ?? null,
              costCentreId: a.costCentreId,
              amountPaise: a.amountPaise ?? null,
              amount: a.amount ?? null,
              percent: a.percent ?? null,
              shareBasis: a.shareBasis,
              source: a.source ?? "user",
              postingType: a.postingType ?? linePostingType ?? "REAL",
            }))
          : line.costCentreAllocations && line.costCentreAllocations.length > 0
            ? line.costCentreAllocations
                .filter((a): a is typeof a & { costCentreId: string } =>
                  Boolean(a.costCentreId),
                )
                .map((a) => ({
                  costCategoryId: a.costCategoryId ?? null,
                  costCentreId: a.costCentreId,
                  amountPaise: a.amountPaise ?? null,
                  amount: a.amount,
                  shareBasis: a.shareBasis,
                  source: a.source,
                  postingType: a.postingType ?? linePostingType ?? "REAL",
                }))
            : undefined;

      const effectiveMode = resolveEffectiveAnalysisMode(ledgerCfg, groupMap);
      const isCcExcluded = effectiveMode.ccApplicability === "excluded";
      const isPcExcluded = effectiveMode.pcApplicability === "excluded";

      const explicitAllocs: ExplicitCostAllocationInput[] | undefined =
        explicitAllocsWithType?.filter((a) =>
          isCcExcluded ? a.postingType === "STATISTICAL" : true,
        );
      const explicitAllocsClean =
        explicitAllocs && explicitAllocs.length > 0
          ? explicitAllocs
          : undefined;

      const explicitPcId = isPcExcluded
        ? null
        : (meta?.explicitProfitCentreId ?? line.profitCentreId ?? null);

      if (mode === "post") {
        if (
          ccAccess.restricted &&
          explicitAllocsClean?.some(
            (a) => !ccAccess.allowedIds.has(a.costCentreId),
          )
        ) {
          throw new Error(
            `You do not have permission to post to the selected cost centre on line ${idx + 1}.`,
          );
        }
        if (
          pcAccess.restricted &&
          explicitPcId &&
          explicitPcId !== unassignedPcId &&
          !pcAccess.allowedIds.has(explicitPcId)
        ) {
          throw new Error(
            `You do not have permission to post to the selected profit centre on line ${idx + 1}.`,
          );
        }
      }

      const absPaise = D(line.debit || "0").gt(0)
        ? parseInt(roundTo(D(line.debit).times(100), 0).toString(), 10)
        : parseInt(roundTo(D(line.credit || "0").times(100), 0).toString(), 10);

      const itemDef = meta?.stockItemId
        ? itemDefaultsMap.get(meta.stockItemId)
        : undefined;

      const derived = deriveAnalysis(
        {
          lineNo: idx + 1,
          ledgerName: line.ledgerName || ledgerCfg.accountName,
          amountPaise: absPaise,
          explicitProfitCentreId: explicitPcId,
          explicitCostAllocations: explicitAllocsClean,
          templateRows: meta?.templateId
            ? templateMap.get(meta.templateId)
            : undefined,
        },
        {
          postingDate: submission.date,
          applyFromDate: settings.cpcApplyFromDate,
          trackCostCentres: settings.trackCostCentres,
          trackProfitCentres: settings.trackProfitCentres,
          derivationOrder: settings.cpcDerivationOrder,
          primaryCategoryId: primaryCat.id,
          effectiveMode,
          costCentresById,
          profitCentresById,
          itemDefaultCostCentreId: itemDef?.itemDefaultCostCentreId ?? null,
          itemDefaultProfitCentreId: itemDef?.itemDefaultProfitCentreId ?? null,
          itemGroupDefaultCostCentreId:
            itemDef?.itemGroupDefaultCostCentreId ?? null,
          itemGroupDefaultProfitCentreId:
            itemDef?.itemGroupDefaultProfitCentreId ?? null,
          partyDefaultCostCentreId: partyAccount?.defaultCostCentreId ?? null,
          partyDefaultProfitCentreId:
            partyAccount?.defaultProfitCentreId ?? null,
          documentDefaultCostCentreId: submission.defaultCostCentreId ?? null,
          documentDefaultProfitCentreId:
            submission.defaultProfitCentreId ?? null,
          companyDefaultProfitCentreId: settings.defaultProfitCentreId ?? null,
          unassignedProfitCentreId: unassignedPcId,
        },
      );

      if (mode === "post" && derived.errors.length > 0) {
        throw new Error(derived.errors[0]!);
      }

      const postingTypeByCcId = new Map<string, "REAL" | "STATISTICAL">();
      for (const a of explicitAllocsWithType ?? []) {
        if (a.postingType) {
          postingTypeByCcId.set(a.costCentreId, a.postingType);
        }
      }
      const finalProfitCentreId = isPcExcluded ? null : derived.profitCentreId;

      enrichedLines.push({
        ...line,
        costCentreName:
          derived.costAllocations.length > 0
            ? derived.costAllocations.map((a) => a.costCentreName).join(", ")
            : (line.costCentreName ?? null),
        costCentreAllocations: derived.costAllocations.map((a) => ({
          costCategoryId: a.costCategoryId,
          costCentreId: a.costCentreId,
          costCentreName: a.costCentreName,
          amount: formatMoney(D(a.amountPaise).div(100)),
          amountPaise: a.amountPaise,
          sharePercent: a.sharePercent,
          shareBasis: a.shareBasis,
          source: a.source,
          postingType:
            postingTypeByCcId.get(a.costCentreId) ?? linePostingType ?? "REAL",
          profitCentreId: finalProfitCentreId,
          createdBy: scope.userId,
        })),
        profitCentreId: finalProfitCentreId,
        profitCentreSource: isPcExcluded ? null : derived.profitCentreSource,
      });
    }

    return enrichedLines;
  }

  async function inheritLinkedDocumentAnalysisInTx(
    tx: Tx,
    scope: ReportScope,
    submission: FlowSubmission,
    options?: { referenceId?: string; accountsList?: FlowAccount[] },
  ): Promise<FlowSubmission> {
    let nextHeaderCcId = submission.defaultCostCentreId ?? null;
    let nextHeaderPcId = submission.defaultProfitCentreId ?? null;
    let nextSalesperson = submission.salesperson ?? null;
    let nextInternalOrderId = submission.internalOrderId ?? null;
    let nextItems = submission.items;
    let itemsChanged = false;
    const caps = await getCpcSchemaCapsInTx(tx);
    const ledgerById = new Map(
      (options?.accountsList ?? []).map((a) => [a.id, a]),
    );

    // 1. Purchase Bill <- GRN / Purchase Order analysis inheritance (enforcing resale stock vs expense guard)
    if (
      submission.flow.id === "purchase" &&
      submission.procurement &&
      (submission.procurement.lines.length > 0 ||
        submission.procurement.purchaseOrderId ||
        (submission.procurement.grnIds?.length ?? 0) > 0)
    ) {
      const proc = submission.procurement;
      const grnLineIds = proc.lines
        .map((l) => l.grnLineId)
        .filter((x): x is string => Boolean(x));
      const poLineIds = proc.lines
        .map((l) => l.purchaseOrderLineId)
        .filter((x): x is string => Boolean(x));

      type InheritedSourceAnalysis = {
        costCentreId: string | null;
        profitCentreId: string | null;
        internalOrderId: string | null;
        itemType: string | null;
        expenseAccountId: string | null;
        allocationsJson: Array<{
          costCategoryId?: string | null;
          costCentreId: string;
          costCentreName?: string | null;
          percent?: string | number | null;
          amount?: string | null;
          amountPaise?: number | null;
          shareBasis?: "amount" | "percent" | "equal" | "derived";
        }> | null;
      };
      const byGrnLine = new Map<string, InheritedSourceAnalysis>();
      const byPoLine = new Map<string, InheritedSourceAnalysis>();

      if (grnLineIds.length > 0) {
        const rows = await tx.execute<{
          id: string;
          cost_centre_id: string | null;
          profit_centre_id: string | null;
          internal_order_id: string | null;
          item_type: string | null;
          expense_account_id: string | null;
          allocations_json: InheritedSourceAnalysis["allocationsJson"];
        }>(sql`
          SELECT gl.id::text,
            COALESCE(gl.cost_centre_id, g.cost_centre_id, pol.cost_centre_id, po.cost_centre_id)::text AS cost_centre_id,
            COALESCE(gl.profit_centre_id, g.profit_centre_id, pol.profit_centre_id, po.profit_centre_id, si.default_profit_centre_id, sg.default_profit_centre_id)::text AS profit_centre_id,
            ${caps.hasPickupHydrationCols ? sql`COALESCE(gl.internal_order_id, pol.internal_order_id, g.internal_order_id, po.internal_order_id)::text` : sql`NULL::text`} AS internal_order_id,
            COALESCE(si.item_type, 'stock') AS item_type,
            si.expense_account_id::text AS expense_account_id,
            COALESCE(gl.allocations_json, pol.allocations_json) AS allocations_json
          FROM grn_line gl
          JOIN goods_receipt_note g ON g.id = gl.grn_id
          LEFT JOIN purchase_order_line pol ON pol.id = gl.purchase_order_line_id
          LEFT JOIN purchase_order po ON po.id = COALESCE(gl.purchase_order_id, g.purchase_order_id)
          LEFT JOIN stock_item si ON si.id = gl.stock_item_id AND si.company_id = gl.company_id
          LEFT JOIN stock_group sg ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
          WHERE gl.company_id = ${scope.companyId}::uuid
            AND gl.id IN (${sql.join(
              grnLineIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `);
        for (const r of rows) {
          byGrnLine.set(r.id, {
            costCentreId: r.cost_centre_id,
            profitCentreId: r.profit_centre_id,
            internalOrderId: r.internal_order_id,
            itemType: r.item_type,
            expenseAccountId: r.expense_account_id,
            allocationsJson: r.allocations_json,
          });
        }
      }

      if (poLineIds.length > 0) {
        const rows = await tx.execute<{
          id: string;
          cost_centre_id: string | null;
          profit_centre_id: string | null;
          internal_order_id: string | null;
          item_type: string | null;
          expense_account_id: string | null;
          allocations_json: InheritedSourceAnalysis["allocationsJson"];
        }>(sql`
          SELECT pol.id::text,
            COALESCE(pol.cost_centre_id, po.cost_centre_id)::text AS cost_centre_id,
            COALESCE(pol.profit_centre_id, po.profit_centre_id, si.default_profit_centre_id, sg.default_profit_centre_id)::text AS profit_centre_id,
            ${caps.hasPickupHydrationCols ? sql`COALESCE(pol.internal_order_id, po.internal_order_id)::text` : sql`NULL::text`} AS internal_order_id,
            COALESCE(si.item_type, 'stock') AS item_type,
            si.expense_account_id::text AS expense_account_id,
            pol.allocations_json
          FROM purchase_order_line pol
          JOIN purchase_order po ON po.id = pol.purchase_order_id
          LEFT JOIN stock_item si ON si.id = pol.stock_item_id AND si.company_id = pol.company_id
          LEFT JOIN stock_group sg ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
          WHERE pol.company_id = ${scope.companyId}::uuid
            AND pol.id IN (${sql.join(
              poLineIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `);
        for (const r of rows) {
          byPoLine.set(r.id, {
            costCentreId: r.cost_centre_id,
            profitCentreId: r.profit_centre_id,
            internalOrderId: r.internal_order_id,
            itemType: r.item_type,
            expenseAccountId: r.expense_account_id,
            allocationsJson: r.allocations_json,
          });
        }
      }

      if (!nextHeaderCcId || !nextHeaderPcId || !nextInternalOrderId) {
        if (proc.grnIds && proc.grnIds.length > 0) {
          const hdrRows = await tx.execute<{
            cost_centre_id: string | null;
            profit_centre_id: string | null;
            internal_order_id: string | null;
          }>(sql`
            SELECT COALESCE(g.cost_centre_id, po.cost_centre_id)::text AS cost_centre_id,
                   COALESCE(g.profit_centre_id, po.profit_centre_id)::text AS profit_centre_id,
                   ${caps.hasPickupHydrationCols ? sql`COALESCE(g.internal_order_id, po.internal_order_id)::text` : sql`NULL::text`} AS internal_order_id
            FROM goods_receipt_note g
            LEFT JOIN purchase_order po ON po.id = g.purchase_order_id
            WHERE g.company_id = ${scope.companyId}::uuid
              AND g.id = ${proc.grnIds[0]!}::uuid
            LIMIT 1
          `);
          if (hdrRows[0]) {
            nextHeaderCcId = nextHeaderCcId ?? hdrRows[0].cost_centre_id;
            nextHeaderPcId = nextHeaderPcId ?? hdrRows[0].profit_centre_id;
            nextInternalOrderId =
              nextInternalOrderId ?? hdrRows[0].internal_order_id;
          }
        } else if (proc.purchaseOrderId) {
          const hdrRows = await tx.execute<{
            cost_centre_id: string | null;
            profit_centre_id: string | null;
            internal_order_id: string | null;
          }>(sql`
            SELECT cost_centre_id::text, profit_centre_id::text,
              ${caps.hasPickupHydrationCols ? sql`internal_order_id::text` : sql`NULL::text`} AS internal_order_id
            FROM purchase_order
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${proc.purchaseOrderId}::uuid
            LIMIT 1
          `);
          if (hdrRows[0]) {
            nextHeaderCcId = nextHeaderCcId ?? hdrRows[0].cost_centre_id;
            nextHeaderPcId = nextHeaderPcId ?? hdrRows[0].profit_centre_id;
            nextInternalOrderId =
              nextInternalOrderId ?? hdrRows[0].internal_order_id;
          }
        }
      }

      let anyLineKeptRealCc = false;
      nextItems = nextItems.map((item, idx) => {
        const linked = proc.lines[idx];
        const inherited =
          (linked?.grnLineId ? byGrnLine.get(linked.grnLineId) : undefined) ??
          (linked?.purchaseOrderLineId
            ? byPoLine.get(linked.purchaseOrderLineId)
            : undefined);
        if (!inherited) return item;

        const hasExplicitCc = Boolean(
          item.costCentreAllocations && item.costCentreAllocations.length > 0,
        );
        const hasExplicitPc = Boolean(item.profitCentreId);
        const acctMeta = item.accountId
          ? ledgerById.get(item.accountId)
          : undefined;
        const lineNetDec = lineAmount(item);
        const lineNetPaise = Math.max(
          0,
          moneyToPaise(formatMoney(lineNetDec.gt(0) ? lineNetDec : D(0))),
        );

        let nextAllocs = item.costCentreAllocations;
        if (!hasExplicitCc) {
          const rawCandidateAllocs =
            inherited.allocationsJson && inherited.allocationsJson.length > 0
              ? inherited.allocationsJson.map((a) => ({
                  costCategoryId: a.costCategoryId ?? null,
                  costCentreId: a.costCentreId,
                  costCentreName: a.costCentreName ?? null,
                  percent: a.percent != null ? String(a.percent) : undefined,
                  amount: a.amount ?? undefined,
                  shareBasis:
                    a.percent !== null && a.percent !== undefined
                      ? ("percent" as const)
                      : (a.shareBasis ?? ("equal" as const)),
                }))
              : inherited.costCentreId
                ? [
                    {
                      costCentreId: inherited.costCentreId,
                      percent: "100",
                      shareBasis: "derived" as const,
                    },
                  ]
                : [];

          const isResale =
            inherited.itemType !== "service" &&
            (acctMeta?.ccApplicability === "not_applicable" ||
              acctMeta?.ccApplicability === "excluded");

          const guard = applyProcurementCostCentreGuard({
            isResaleStock: isResale,
            ccApplicability: acctMeta?.ccApplicability ?? null,
            costCentreId: inherited.costCentreId,
            allocations: rawCandidateAllocs,
          });

          if (guard.realAllocations.length === 0 && !guard.realCostCentreId) {
            nextAllocs = undefined;
          } else {
            const sourceList =
              guard.realAllocations.length > 0
                ? guard.realAllocations
                : guard.realCostCentreId
                  ? [{ costCentreId: guard.realCostCentreId, percent: "100" }]
                  : [];
            const scaled =
              lineNetPaise > 0
                ? rescaleCostCentreAllocations({
                    allocations: sourceList,
                    targetAmountPaise: lineNetPaise,
                  })
                : [];
            if (scaled.length > 0) {
              anyLineKeptRealCc = true;
              nextAllocs = scaled.map((a) => ({
                costCategoryId: a.costCategoryId ?? null,
                costCentreId: a.costCentreId,
                costCentreName: a.costCentreName,
                amount: a.amount,
                percent: a.percent,
                shareBasis: "percent",
                source: "default" as const,
              }));
            } else {
              if (guard.realAllocations.length > 0) anyLineKeptRealCc = true;
              nextAllocs = guard.realAllocations.map((a) => ({
                costCategoryId: a.costCategoryId ?? null,
                costCentreId: a.costCentreId,
                costCentreName: a.costCentreName ?? null,
                amount: a.amount ?? null,
                percent: a.percent ?? null,
                shareBasis: a.shareBasis ?? "percent",
                source: "default" as const,
              }));
            }
          }
        } else if (nextAllocs && nextAllocs.length > 0) {
          anyLineKeptRealCc = true;
        }
        const nextPc = hasExplicitPc
          ? item.profitCentreId
          : (inherited.profitCentreId ?? null);
        const nextIo =
          item.internalOrderId ?? inherited.internalOrderId ?? null;
        if (
          nextAllocs !== item.costCentreAllocations ||
          nextPc !== item.profitCentreId ||
          nextIo !== (item.internalOrderId ?? null)
        ) {
          itemsChanged = true;
          return {
            ...item,
            costCentreAllocations: nextAllocs,
            profitCentreId: nextPc,
            profitCentreSource:
              nextPc && !hasExplicitPc ? "default" : item.profitCentreSource,
            internalOrderId: nextIo,
          };
        }
        return item;
      });
      if (!anyLineKeptRealCc && !submission.defaultCostCentreId) {
        nextHeaderCcId = null;
      }
    }

    // 2. Credit / Debit Notes <- Original invoice inheritance (with proportional % splits preserved)
    if (
      submission.flow.voucherType === "credit_note" ||
      submission.flow.voucherType === "debit_note"
    ) {
      let origId = options?.referenceId ?? submission.originalVoucherId ?? null;
      if (!origId && submission.allocations.length > 0) {
        const refBill = submission.allocations.find(
          (a) => a.billType === "against_ref" && a.billName,
        );
        if (refBill) {
          const matchedV = await tx.execute<{ id: string }>(sql`
            SELECT v.id::text
            FROM voucher v
            JOIN bill_allocation ba ON ba.voucher_id = v.id AND ba.company_id = v.company_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND v.status = 'posted'
              AND v.is_cancelled = false
              AND ba.bill_name = ${refBill.billName}
              ${submission.partyAccountId ? sql`AND ba.account_id = ${submission.partyAccountId}::uuid` : sql``}
            ORDER BY v.date DESC
            LIMIT 1
          `);
          origId = matchedV[0]?.id ?? null;
        }
      }

      if (origId) {
        const hdrRows = await tx.execute<{
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
          salesperson: string | null;
          internal_order_id: string | null;
        }>(sql`
          SELECT default_cost_centre_id::text, default_profit_centre_id::text,
            ${caps.hasPickupHydrationCols ? sql`salesperson, internal_order_id::text` : sql`NULL::text AS salesperson, NULL::text AS internal_order_id`}
          FROM voucher
          WHERE company_id = ${scope.companyId}::uuid AND id = ${origId}::uuid
          LIMIT 1
        `);
        if (hdrRows[0]) {
          nextHeaderCcId = nextHeaderCcId ?? hdrRows[0].default_cost_centre_id;
          nextHeaderPcId =
            nextHeaderPcId ?? hdrRows[0].default_profit_centre_id;
          nextSalesperson = nextSalesperson ?? hdrRows[0].salesperson;
          nextInternalOrderId =
            nextInternalOrderId ?? hdrRows[0].internal_order_id;
        }

        const origLineRows = await tx.execute<{
          line_id: string;
          account_id: string;
          profit_centre_id: string | null;
          internal_order_id: string | null;
          line_amount: string;
        }>(sql`
          SELECT vl.id::text AS line_id, vl.account_id::text,
            vl.profit_centre_id::text,
            ${caps.hasPickupHydrationCols ? sql`vl.internal_order_id::text` : sql`NULL::text AS internal_order_id`},
            GREATEST(vl.debit, vl.credit)::text AS line_amount
          FROM voucher_line vl
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE vl.company_id = ${scope.companyId}::uuid
            AND vl.voucher_id = ${origId}::uuid
            AND vl.is_party = false
            AND a.is_party = false
            AND g.nature IN ('income', 'expense')
            AND COALESCE(g.reserved_key, '') <> 'duties_taxes'
            AND lower(a.name) NOT IN ('round off', 'opening balance difference', 'profit & loss a/c')
          ORDER BY vl.created_at ASC
        `);

        const origAllocRows = await tx.execute<{
          voucher_line_id: string;
          cost_category_id: string | null;
          cost_centre_id: string | null;
          cost_centre_name: string | null;
          amount_paise: number;
          share_percent: string | null;
        }>(sql`
          SELECT voucher_line_id::text, cost_category_id::text, cost_centre_id::text,
            cost_centre_name, amount_paise::int AS amount_paise, share_percent::text
          FROM cost_centre_allocation
          WHERE company_id = ${scope.companyId}::uuid
            AND voucher_id = ${origId}::uuid
            AND superseded_by IS NULL
            AND cost_centre_id IS NOT NULL
        `);
        const allocsByLine = new Map<
          string,
          Array<(typeof origAllocRows)[number]>
        >();
        for (const a of origAllocRows) {
          const arr = allocsByLine.get(a.voucher_line_id) ?? [];
          arr.push(a);
          allocsByLine.set(a.voucher_line_id, arr);
        }

        nextItems = nextItems.map((item, idx) => {
          const origLine =
            origLineRows.find((r) => r.account_id === item.accountId) ??
            origLineRows[idx];
          if (!origLine) return item;
          const hasExplicitCc = Boolean(
            item.costCentreAllocations && item.costCentreAllocations.length > 0,
          );
          const hasExplicitPc = Boolean(item.profitCentreId);
          if (hasExplicitCc && hasExplicitPc) return item;

          const itemNetDec = lineAmount(item);
          const itemNetPaise = Math.max(
            0,
            moneyToPaise(formatMoney(itemNetDec.gt(0) ? itemNetDec : D(0))),
          );

          let nextAllocs = item.costCentreAllocations;
          if (!hasExplicitCc) {
            const lineAllocs = allocsByLine.get(origLine.line_id) ?? [];
            if (lineAllocs.length > 0) {
              const totalPaise = lineAllocs.reduce(
                (s, a) => s + a.amount_paise,
                0,
              );
              const rawDrafts = lineAllocs.map((a) => ({
                costCategoryId: a.cost_category_id,
                costCentreId: a.cost_centre_id!,
                costCentreName: a.cost_centre_name,
                percent:
                  a.share_percent ??
                  (totalPaise > 0
                    ? formatFixed(
                        D(a.amount_paise).div(totalPaise).times(100),
                        4,
                      )
                    : "100.0000"),
                shareBasis: "percent" as const,
              }));
              const scaled =
                itemNetPaise > 0
                  ? rescaleCostCentreAllocations({
                      allocations: rawDrafts,
                      targetAmountPaise: itemNetPaise,
                    })
                  : null;
              nextAllocs = scaled
                ? scaled.map((a) => ({
                    costCategoryId: a.costCategoryId ?? null,
                    costCentreId: a.costCentreId,
                    costCentreName: a.costCentreName,
                    amount: a.amount,
                    percent: a.percent,
                    shareBasis: "percent",
                    source: "default",
                  }))
                : rawDrafts.map((a) => ({
                    costCategoryId: a.costCategoryId ?? null,
                    costCentreId: a.costCentreId,
                    costCentreName: a.costCentreName ?? null,
                    percent: a.percent,
                    shareBasis: "percent",
                    source: "default",
                  }));
            }
          }
          const nextPc = hasExplicitPc
            ? item.profitCentreId
            : (origLine.profit_centre_id ?? null);
          const nextIo =
            item.internalOrderId ?? origLine.internal_order_id ?? null;
          if (
            nextAllocs !== item.costCentreAllocations ||
            nextPc !== item.profitCentreId ||
            nextIo !== (item.internalOrderId ?? null)
          ) {
            itemsChanged = true;
            return {
              ...item,
              costCentreAllocations: nextAllocs,
              profitCentreId: nextPc,
              profitCentreSource:
                nextPc && !hasExplicitPc ? "default" : item.profitCentreSource,
              internalOrderId: nextIo,
            };
          }
          return item;
        });
      }
    }

    if (
      nextHeaderCcId !== (submission.defaultCostCentreId ?? null) ||
      nextHeaderPcId !== (submission.defaultProfitCentreId ?? null) ||
      nextSalesperson !== (submission.salesperson ?? null) ||
      nextInternalOrderId !== (submission.internalOrderId ?? null) ||
      itemsChanged
    ) {
      return {
        ...submission,
        defaultCostCentreId: nextHeaderCcId,
        defaultProfitCentreId: nextHeaderPcId,
        salesperson: nextSalesperson,
        internalOrderId: nextInternalOrderId,
        items: nextItems,
      };
    }
    return submission;
  }

  /**
   * Over-allocation is rejected here because the kernel does not check it: a
   * receipt may not settle more than a bill still owes.
   */
  async function assertAllocationsCovered(
    tx: Tx,
    scope: ReportScope,
    submission: FlowSubmission,
  ): Promise<void> {
    const against = submission.allocations.filter(
      (a) => a.billType === "against_ref",
    );
    if (against.length === 0) return;
    const open = await openBills(
      tx,
      scope.companyId,
      submission.partyAccountId,
      submission.date,
    );
    const byName = new Map(open.map((b) => [b.billName, b]));
    const requested = new Map<string, Decimal>();
    for (const allocation of against) {
      const amount = new Decimal(allocation.amount || "0");
      if (amount.lte(0)) {
        throw new Error("A settlement amount must be greater than zero.");
      }
      const bill = byName.get(allocation.billName);
      if (!bill) {
        throw new Error(
          `No open bill "${allocation.billName}" for this party. It may already be settled.`,
        );
      }
      requested.set(
        allocation.billName,
        (requested.get(allocation.billName) ?? new Decimal(0)).plus(amount),
      );
    }
    for (const [billName, amount] of requested) {
      const outstanding = new Decimal(byName.get(billName)!.outstanding);
      if (amount.greaterThan(outstanding)) {
        throw new Error(
          `"${billName}" has only ${formatMoney(outstanding)} outstanding, so ${formatMoney(amount)} cannot be settled against it.`,
        );
      }
    }
    const total = against.reduce(
      (sum, a) => sum.plus(a.amount || "0"),
      new Decimal(0),
    );
    const rest = submission.allocations
      .filter((a) => a.billType !== "against_ref")
      .reduce((sum, a) => sum.plus(a.amount || "0"), new Decimal(0));
    if (
      submission.flow.settlesBills &&
      !total.plus(rest).equals(new Decimal(submission.amount || "0"))
    ) {
      throw new Error(
        "The allocations must add up to the amount received or paid.",
      );
    }
  }

  async function openBills(
    tx: Tx,
    companyId: string,
    partyAccountId: string,
    asOf: IsoDate,
  ): Promise<OpenBill[]> {
    const parties = await tx.execute<{ party_type: string | null }>(sql`
      SELECT party_type
      FROM account
      WHERE company_id = ${companyId}::uuid
        AND id = ${partyAccountId}::uuid
        AND is_party
    `);
    const side = parties[0]?.party_type;
    if (side !== "debtor" && side !== "creditor") return [];

    const rows = await loadOpenBills(
      tx,
      companyId,
      asOf,
      side,
      null,
      partyAccountId,
    );
    return rows.map((row) => ({
      billName: row.bill_name,
      voucherId: row.voucher_id,
      voucherNumber: row.voucher_number,
      voucherDate: row.voucher_date,
      dueDate: row.due_date,
      billed: formatMoney(D(row.billed)),
      settled: formatMoney(D(row.settled)),
      outstanding: formatMoney(D(row.outstanding)),
    }));
  }

  function findMatchingStockSourceIndex(
    stock: FlowSubmission["stock"],
    usedIndices: Set<number>,
    row: {
      stock_item_id: string | null;
      godown_id: string | null;
      batch_name: string | null;
      quantity: string | null;
    },
  ): number {
    if (!row.stock_item_id) return -1;
    const sameQty = (
      a: string | null | undefined,
      b: string | null | undefined,
    ) => {
      try {
        return new Decimal(a || "0").eq(new Decimal(b || "0"));
      } catch {
        return false;
      }
    };
    const checks: Array<(s: FlowSubmission["stock"][number]) => boolean> = [
      (s) =>
        s.stockItemId === row.stock_item_id &&
        (s.godownId ?? null) === (row.godown_id ?? null) &&
        (s.batchName?.trim() || null) === (row.batch_name?.trim() || null) &&
        sameQty(s.quantity, row.quantity),
      (s) =>
        s.stockItemId === row.stock_item_id &&
        (s.godownId ?? null) === (row.godown_id ?? null) &&
        (s.batchName?.trim() || null) === (row.batch_name?.trim() || null),
      (s) =>
        s.stockItemId === row.stock_item_id &&
        (s.godownId ?? null) === (row.godown_id ?? null),
      (s) => s.stockItemId === row.stock_item_id,
    ];
    for (const pred of checks) {
      const idx = stock.findIndex((s, i) => !usedIndices.has(i) && pred(s));
      if (idx !== -1) return idx;
    }
    return -1;
  }

  /** Persists additive batch manufacturing/expiry dates onto kernel-inserted voucher_stock_line rows in the same tx. */
  async function syncVoucherStockLineDatesInTx(
    tx: Tx,
    companyId: string,
    voucherId: string,
    submission: FlowSubmission,
  ): Promise<void> {
    if (submission.isServiceVoucher || submission.stock.length === 0) return;
    const hasDates = submission.stock.some(
      (s) => Boolean(s.manufacturingDate) || Boolean(s.expiryDate),
    );
    if (!hasDates) return;
    const rows = await tx.execute<{
      id: string;
      stock_item_id: string | null;
      godown_id: string | null;
      batch_name: string | null;
      quantity: string | null;
    }>(
      sql`
        SELECT id::text AS id,
               stock_item_id::text AS stock_item_id,
               godown_id::text AS godown_id,
               batch_name,
               quantity::text AS quantity
        FROM voucher_stock_line
        WHERE company_id = ${companyId}::uuid AND voucher_id = ${voucherId}::uuid
        ORDER BY id
      `,
    );
    const usedIndices = new Set<number>();
    for (const row of rows) {
      const matchIdx = findMatchingStockSourceIndex(
        submission.stock,
        usedIndices,
        row,
      );
      if (matchIdx === -1) continue;
      usedIndices.add(matchIdx);
      const src = submission.stock[matchIdx]!;
      const mfg = src.manufacturingDate?.trim() || null;
      const exp = src.expiryDate?.trim() || null;
      const itemInput = submission.items[matchIdx];
      const discType = itemInput?.discountType ?? null;
      const discVal = itemInput?.discountValue?.trim() || null;
      const freeQtyStr = itemInput?.freeQty?.trim() || null;
      if (!mfg && !exp && !discType && !discVal && !freeQtyStr) continue;
      if (mfg && exp && exp < mfg) {
        throw new Error(
          `Expiry date (${exp}) cannot be earlier than manufacturing date (${mfg}) for "${src.stockItemName}".`,
        );
      }
      await tx.execute(sql`
        UPDATE voucher_stock_line
        SET manufacturing_date = ${mfg ? sql`${mfg}::date` : sql`NULL`},
            expiry_date = ${exp ? sql`${exp}::date` : sql`NULL`},
            discount_type = ${discType},
            discount_value = ${discVal ? sql`${discVal}::numeric` : sql`NULL`},
            free_qty = ${freeQtyStr ? sql`${freeQtyStr}::numeric` : sql`0::numeric`}
        WHERE company_id = ${companyId}::uuid
          AND id = ${row.id}::uuid
      `);
    }
  }

  /** Records stock through the contract, in the same transaction as the posting. */
  async function recordStock(
    tx: Tx,
    scope: ReportScope,
    voucherId: string,
    submission: FlowSubmission,
    grnCoveredByItemIndex?: Map<
      number,
      { grnLineId: string; grnCoveredQty: Decimal; grnRate: Decimal }
    >,
    derivedLines?: VoucherLineInput[],
    postingLineMeta?: FlowPostingLineMeta[],
  ): Promise<void> {
    if (submission.isServiceVoucher || submission.stock.length === 0) return;
    const hasMultiUnitSnapCols = Boolean(
      (
        await tx.execute<{ ok: number }>(sql`
          SELECT 1 AS ok
          FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'voucher_stock_line'
            AND column_name = 'conversion_factor'
          LIMIT 1
        `)
      )[0],
    );
    const rows = await tx.execute<{
      id: string;
      stock_item_id: string | null;
      godown_id: string | null;
      batch_name: string | null;
      quantity: string | null;
      entered_qty: string | null;
      entered_unit_id: string | null;
      entered_unit_symbol: string | null;
      conversion_factor: string | null;
      base_qty: string | null;
      rate_per_entered_unit: string | null;
    }>(
      hasMultiUnitSnapCols
        ? sql`
            SELECT id,
                   stock_item_id,
                   godown_id::text AS godown_id,
                   batch_name,
                   quantity::text AS quantity,
                   entered_qty::text AS entered_qty,
                   entered_unit_id::text AS entered_unit_id,
                   entered_unit_symbol,
                   conversion_factor::text AS conversion_factor,
                   base_qty::text AS base_qty,
                   rate_per_entered_unit::text AS rate_per_entered_unit
            FROM voucher_stock_line
            WHERE company_id = ${scope.companyId} AND voucher_id = ${voucherId}
            ORDER BY created_at ASC, id ASC
          `
        : sql`
            SELECT id,
                   stock_item_id,
                   godown_id::text AS godown_id,
                   batch_name,
                   quantity::text AS quantity,
                   NULL::text AS entered_qty,
                   NULL::text AS entered_unit_id,
                   NULL::text AS entered_unit_symbol,
                   NULL::text AS conversion_factor,
                   NULL::text AS base_qty,
                   NULL::text AS rate_per_entered_unit
            FROM voucher_stock_line
            WHERE company_id = ${scope.companyId} AND voucher_id = ${voucherId}
            ORDER BY created_at ASC, id ASC
          `,
    );
    const usedIndices = new Set<number>();
    const usedItemIndices = new Set<number>();
    const usedDerivedIdx = new Set<number>();
    for (const row of rows) {
      if (!row.stock_item_id) continue;
      const matchIdx = findMatchingStockSourceIndex(
        submission.stock,
        usedIndices,
        row,
      );
      if (matchIdx === -1) continue;
      usedIndices.add(matchIdx);
      const source = submission.stock[matchIdx]!;

      const itemIdx = matchStockToItemIndex(
        submission.items,
        source,
        matchIdx,
        usedItemIndices,
      );
      if (itemIdx !== -1) {
        usedItemIndices.add(itemIdx);
      }
      const itemLine = itemIdx !== -1 ? submission.items[itemIdx] : undefined;
      let cogsProfitCentreId: string | null =
        source.profitCentreId ??
        itemLine?.profitCentreId ??
        submission.defaultProfitCentreId ??
        null;
      let cogsProfitCentreSource:
        "user" | "rule" | "default" | "suggestion" | null =
        itemLine?.profitCentreSource ?? null;
      let cogsCostCentreAllocations = (itemLine?.costCentreAllocations ?? [])
        .filter((cc): cc is typeof cc & { costCentreId: string } =>
          Boolean(cc.costCentreId),
        )
        .map((cc) => ({
          costCategoryId: cc.costCategoryId ?? null,
          costCentreId: cc.costCentreId,
          costCentreName: cc.costCentreName || "Cost Centre",
          sharePercent: cc.percent != null ? String(cc.percent) : null,
          amount: cc.amount ?? null,
          postingType:
            cc.postingType ?? itemLine?.postingType ?? ("REAL" as const),
          source: cc.source,
        }));
      const dIdx = findDerivedLineIndexForItem(
        derivedLines,
        postingLineMeta,
        itemLine,
        itemIdx,
        usedDerivedIdx,
      );
      if (derivedLines && dIdx !== -1) {
        usedDerivedIdx.add(dIdx);
        const matchedDl = derivedLines[dIdx]!;
        cogsProfitCentreId = matchedDl.profitCentreId ?? cogsProfitCentreId;
        cogsProfitCentreSource =
          matchedDl.profitCentreSource ?? cogsProfitCentreSource;
        if (
          matchedDl.costCentreAllocations &&
          matchedDl.costCentreAllocations.length > 0
        ) {
          cogsCostCentreAllocations = matchedDl.costCentreAllocations
            .filter((cc): cc is typeof cc & { costCentreId: string } =>
              Boolean(cc.costCentreId),
            )
            .map((cc) => ({
              costCategoryId: cc.costCategoryId ?? null,
              costCentreId: cc.costCentreId,
              costCentreName: cc.costCentreName || "Cost Centre",
              sharePercent:
                cc.sharePercent != null ? String(cc.sharePercent) : null,
              amount: cc.amount ?? null,
              postingType:
                cc.postingType ??
                matchedDl.postingType ??
                itemLine?.postingType ??
                ("REAL" as const),
              source: cc.source,
            }));
        }
      }

      // Skip services — services do not have physical inventory movements
      const itemRows = await tx.execute<{
        item_type: string | null;
        base_unit: string | null;
        unit_id: string | null;
      }>(sql`
        SELECT item_type, base_unit, unit_id::text
        FROM stock_item
        WHERE company_id = ${scope.companyId} AND id = ${row.stock_item_id}::uuid
        LIMIT 1
      `);
      if (
        (itemRows[0]?.item_type?.trim().toLowerCase() ?? "stock") !== "stock"
      ) {
        continue;
      }

      // Resolve immutable conversion factor: prefer persisted line snapshot > submission > live conversion lookup
      let unitFactor = new Decimal(1);
      const snapFactorStr =
        row.conversion_factor?.trim() || source.conversionFactor?.trim();
      const parsedSnapFactor = snapFactorStr
        ? new Decimal(snapFactorStr)
        : null;
      const lineUnitSym = (
        row.entered_unit_symbol ??
        source.enteredUnitSymbol ??
        source.unitSymbol ??
        ""
      )
        .trim()
        .toLowerCase();
      const baseUnitSym = (itemRows[0]?.base_unit ?? "").trim().toLowerCase();
      if (
        parsedSnapFactor &&
        parsedSnapFactor.isFinite() &&
        parsedSnapFactor.gt(0) &&
        !parsedSnapFactor.eq(1)
      ) {
        unitFactor = parsedSnapFactor;
      } else if (
        (!parsedSnapFactor || parsedSnapFactor.eq(1)) &&
        lineUnitSym &&
        baseUnitSym &&
        lineUnitSym !== baseUnitSym
      ) {
        const convRows = await tx.execute<{ factor: string }>(sql`
          SELECT c.factor::text AS factor
          FROM item_unit_conversion c
          JOIN unit u ON u.id = c.alt_unit_id AND u.company_id = c.company_id
          WHERE c.company_id = ${scope.companyId}::uuid
            AND c.item_id = ${row.stock_item_id}::uuid
            AND (LOWER(COALESCE(u.symbol, '')) = ${lineUnitSym}
                 OR LOWER(u.name) = ${lineUnitSym})
          LIMIT 1
        `);
        if (convRows[0]?.factor) {
          const parsedFactor = new Decimal(convRows[0].factor);
          if (parsedFactor.isFinite() && parsedFactor.gt(0)) {
            unitFactor = parsedFactor;
          }
        }
      }

      const grnMatch = grnCoveredByItemIndex?.get(matchIdx);
      const enteredFullQty = new Decimal(source.quantity);
      const rawFreeQty = submission.items[matchIdx]?.freeQty;
      const freeQtyDec =
        rawFreeQty && rawFreeQty.trim() !== ""
          ? Decimal.max(new Decimal(0), new Decimal(rawFreeQty))
          : new Decimal(0);
      const enteredEffectiveQty = grnMatch
        ? Decimal.max(
            new Decimal(0),
            enteredFullQty.minus(grnMatch.grnCoveredQty),
          )
        : enteredFullQty;
      const physicalEffectiveQty = enteredEffectiveQty.plus(freeQtyDec);
      if (physicalEffectiveQty.lte(0)) {
        continue;
      }
      const effectiveQty = physicalEffectiveQty
        .mul(unitFactor)
        .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

      const effectiveAmount = grnMatch
        ? formatMoney(enteredEffectiveQty.times(D(source.rate || "0")))
        : source.amount;

      let movementRate = unitFactor.eq(1)
        ? source.rate
        : D(source.rate || "0")
            .div(unitFactor)
            .toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
            .toString();
      let movementAmount = effectiveAmount;
      let purchaseReturnOrigRate: string | null = null;
      if (submission.flow.id === "sale-return" && source.direction === "in") {
        let linkedLayerRate: Decimal | null = null;
        const linkedOrigId =
          submission.originalVoucherId ??
          (await (async () => {
            const refBill = submission.allocations.find(
              (a) => a.billType === "against_ref" && a.billName,
            );
            if (!refBill) return null;
            const mv = await tx.execute<{ id: string }>(sql`
              SELECT v.id::text FROM voucher v
              JOIN bill_allocation ba ON ba.voucher_id = v.id AND ba.company_id = v.company_id
              WHERE v.company_id = ${scope.companyId}::uuid
                AND v.status = 'posted'
                AND v.is_cancelled = false
                AND ba.bill_name = ${refBill.billName}
              ORDER BY v.date DESC
              LIMIT 1
            `);
            return mv[0]?.id ?? null;
          })());

        if (linkedOrigId) {
          const origLayerRows = await tx.execute<{
            qty: string;
            val: string;
            rate: string;
          }>(sql`
            SELECT quantity::text AS qty, value::text AS val, rate::text AS rate
            FROM stock_movement
            WHERE company_id = ${scope.companyId}::uuid
              AND voucher_id = ${linkedOrigId}::uuid
              AND stock_item_id = ${row.stock_item_id}::uuid
              AND direction = 'out'
              AND quantity > 0
            ORDER BY created_at ASC
            LIMIT 1
          `);
          const lr = origLayerRows[0];
          if (lr && D(lr.qty || "0").gt(0)) {
            linkedLayerRate = D(lr.val || "0").div(D(lr.qty));
          } else if (lr && D(lr.rate || "0").gt(0)) {
            linkedLayerRate = D(lr.rate);
          }
        }

        if (linkedLayerRate && linkedLayerRate.gt(0)) {
          movementRate = formatRate6(linkedLayerRate);
          movementAmount = formatMoney(effectiveQty.times(linkedLayerRate));
        } else {
          const costInfo = await issueRate(
            tx,
            scope.companyId,
            row.stock_item_id,
            source.godownId,
            submission.date,
          );
          if (costInfo.rate.gt(0)) {
            movementRate = formatRate6(costInfo.rate);
            movementAmount = formatMoney(effectiveQty.times(costInfo.rate));
          }
        }
      } else if (
        submission.flow.id === "purchase-return" &&
        source.direction === "out"
      ) {
        const linkedOrigId = submission.originalVoucherId ?? null;
        if (linkedOrigId) {
          const origInRows = await tx.execute<{
            qty: string;
            val: string;
            rate: string;
          }>(sql`
            SELECT quantity::text AS qty, value::text AS val, rate::text AS rate
            FROM stock_movement
            WHERE company_id = ${scope.companyId}::uuid
              AND voucher_id = ${linkedOrigId}::uuid
              AND stock_item_id = ${row.stock_item_id}::uuid
              AND direction = 'in'
              AND quantity > 0
            ORDER BY created_at ASC
            LIMIT 1
          `);
          const lr = origInRows[0];
          if (lr && D(lr.qty || "0").gt(0)) {
            const rRate = D(lr.val || "0").div(D(lr.qty));
            purchaseReturnOrigRate = formatRate6(rRate);
            movementRate = purchaseReturnOrigRate;
            movementAmount = formatMoney(effectiveQty.times(rRate));
          } else if (lr && D(lr.rate || "0").gt(0)) {
            purchaseReturnOrigRate = formatRate6(D(lr.rate));
            movementRate = purchaseReturnOrigRate;
          }
        }
      }

      const effectiveGodownId =
        row.godown_id ?? source.godownId ?? itemLine?.godownId ?? null;
      const movement: StockMovement = {
        companyId: scope.companyId,
        stockItemId: row.stock_item_id,
        godownId: effectiveGodownId,
        voucherId,
        voucherLineId: null,
        direction: source.direction,
        quantity: formatQty(effectiveQty) as StockMovement["quantity"],
        enteredQty: formatQty(physicalEffectiveQty),
        enteredUnitId: row.entered_unit_id ?? source.enteredUnitId ?? null,
        enteredUnitSymbol:
          row.entered_unit_symbol ??
          source.enteredUnitSymbol ??
          source.unitSymbol ??
          null,
        conversionFactor: formatRate6(unitFactor),
        baseQty: formatQty(effectiveQty),
        ratePerEnteredUnit:
          row.rate_per_entered_unit ?? source.ratePerEnteredUnit ?? source.rate,
        rate: movementRate,
        amount: movementAmount as StockMovement["amount"],
        date: submission.date,
        batchName: source.batchName ?? null,
        serialNumber: source.serialNumber ?? null,
        manufacturingDate:
          (source.manufacturingDate as IsoDate | null | undefined) ?? null,
        expiryDate: (source.expiryDate as IsoDate | null | undefined) ?? null,
        idempotencyKey: `${voucherId}:${row.id}`,
      };
      let lineInflowContraAccountId: string | null = null;
      if (movement.direction === "in") {
        if (submission.flow.id === "sale-return") {
          lineInflowContraAccountId = await cogsContraInTx(tx, scope);
        } else {
          const candidateAccId =
            source.accountId ?? itemLine?.accountId ?? null;
          if (candidateAccId) {
            const accRows = await tx.execute<{ reserved_key: string | null }>(
              sql`
                SELECT g.reserved_key
                FROM account a
                JOIN account_group g ON g.id = a.account_group_id
                WHERE a.company_id = ${scope.companyId}::uuid
                  AND a.id = ${candidateAccId}::uuid
                LIMIT 1
              `,
            );
            if (accRows[0]?.reserved_key === "purchase_accounts") {
              lineInflowContraAccountId = candidateAccId;
            }
          }
          if (!lineInflowContraAccountId) {
            lineInflowContraAccountId = await purchaseContraInTx(
              tx,
              scope.companyId,
              voucherId,
            );
          }
        }
      }
      const outflowContraAccountId =
        movement.direction === "out" && submission.flow.id === "purchase-return"
          ? await purchaseContraInTx(tx, scope.companyId, voucherId)
          : null;
      await recordStockMovementInTx(tx, scope, movement, {
        inflowContraAccountId: lineInflowContraAccountId,
        outflowContraAccountId,
        outflowLabel: outflowContraAccountId
          ? `Purchase return — ${source.stockItemName}`
          : undefined,
        itemLabel: source.stockItemName,
        confirmNegativeStock: submission.confirmNegativeStock,
        overrideCostRate: purchaseReturnOrigRate,
        cogsAnalysis:
          movement.direction === "out" &&
          (cogsProfitCentreId || cogsCostCentreAllocations.length > 0)
            ? {
                profitCentreId: cogsProfitCentreId,
                profitCentreSource: cogsProfitCentreSource ?? "default",
                costCentreAllocations: cogsCostCentreAllocations,
              }
            : undefined,
      });
    }
  }

  function assertSubmittable(
    submission: FlowSubmission,
    list: FlowAccount[],
    hasStockItems = false,
  ): void {
    const { flow } = submission;
    if (flow.party !== "none" && !submission.partyAccountId) {
      throw new Error("Choose a party first.");
    }
    if (flow.cash !== "none" && !submission.cashAccountId) {
      throw new Error("Choose the cash or bank account.");
    }
    if (flow.id === "transfer") {
      if (!submission.toAccountId)
        throw new Error("Choose the account moving to.");
      if (submission.toAccountId === submission.cashAccountId) {
        throw new Error("Pick two different accounts for a transfer.");
      }
    }
    if (
      flow.createsBill &&
      flow.party === "supplier" &&
      !submission.reference.trim()
    ) {
      throw new Error(
        "Enter the supplier's bill number so you can settle it later.",
      );
    }
    if (flow.party !== "none") {
      const party = list.find((a) => a.id === submission.partyAccountId);
      const expected = flow.party === "customer" ? "debtor" : "creditor";
      if (party && party.partyType && party.partyType !== expected) {
        throw new Error(`${party.name} is not a ${expected} in your books.`);
      }
    }
    if (flow.cash !== "none" && submission.cashAccountId) {
      const cash = list.find((a) => a.id === submission.cashAccountId);
      if (cash && cash.reservedKey && !CASH_KEYS.includes(cash.reservedKey)) {
        throw new Error(`${cash.name} is not a cash or bank account.`);
      }
    }
    if (flow.hasItems) {
      if (submission.items.length === 0) {
        throw new Error("Add at least one line item with quantity > 0.");
      }

      for (const [idx, item] of submission.items.entries()) {
        if (
          hasStockItems &&
          !submission.isServiceVoucher &&
          !item.isServiceLine &&
          !item.stockItemId
        ) {
          throw new Error(
            `Line #${idx + 1} "${item.description || "Untitled"}" must be selected from your items or services catalog.`,
          );
        }
        const qty = new Decimal(item.quantity || "0");
        if (qty.lte(0)) {
          throw new Error(
            `Line #${idx + 1} quantity must be greater than zero.`,
          );
        }
        const rate = new Decimal(item.rate || "0");
        if (rate.lt(0)) {
          throw new Error(`Line #${idx + 1} rate cannot be negative.`);
        }
        if (flow.id === "purchase" && rate.isZero() && !item.isFreeOfCost) {
          throw new Error(
            `Line #${idx + 1} "${item.description || "Untitled"}" has a zero rate. Tick "Free of cost / sample" to record a zero-rate purchase line explicitly.`,
          );
        }
      }
    }
  }

  async function prepareValidatedSubmission(
    scope: ReportScope,
    rawSubmission: FlowSubmission,
  ): Promise<{ submission: FlowSubmission; list: FlowAccount[] }> {
    const preparedSubmission = withoutBlankFlowLines(rawSubmission);
    try {
      await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
    } catch (err) {
      console.error(
        "[ensureCompanyMasters] lazy setup failed in postFlow:",
        err,
      );
    }
    const { list, hasStockItems, lockedUptoDate } = await withTenantTx(
      pgClient,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const accs = await accounts(tx, scope.companyId);
        const stockRows = await tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM stock_item WHERE company_id = ${scope.companyId}
        `);
        const lockRows = await tx.execute<{ locked_upto_date: string }>(sql`
          SELECT locked_upto_date::text FROM period_lock
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY locked_upto_date DESC LIMIT 1
        `);
        return {
          list: accs,
          hasStockItems: (parseInt(stockRows[0]?.count ?? "0", 10) || 0) > 0,
          lockedUptoDate: lockRows[0]?.locked_upto_date ?? null,
        };
      },
    );
    const submission = resolveDefaultParty(preparedSubmission, list);
    assertSubmittable(submission, list, hasStockItems);

    const partyForRule = list.find((a) => a.id === submission.partyAccountId);
    const sharedCheck = validateVoucherCandidate({
      flowId: submission.flow.id,
      date: submission.date,
      lockedUptoDate,
      voucherNumber: submission.voucherNumber,
      customVoucherNumber: submission.customVoucherNumber,
      party: partyForRule
        ? {
            id: partyForRule.id,
            name: partyForRule.name,
            partyType: partyForRule.partyType,
            gstin: partyForRule.gstin,
            gstinStatus: partyForRule.gstinStatus,
            gstTaxpayerType: partyForRule.gstTaxpayerType,
            gstRegistrationType: partyForRule.gstRegistrationType,
            aadhaarSeedingStatus: partyForRule.aadhaarSeedingStatus,
            gstReturnStatus: partyForRule.gstReturnStatus,
            pan: partyForRule.pan,
            stateCode: partyForRule.stateCode,
          }
        : null,
      isServiceVoucher: submission.isServiceVoucher,
      isReverseCharge: submission.isReverseCharge,
      items: submission.items.map((it) => ({
        key: it.key,
        description: it.description,
        quantity: it.quantity,
        rate: it.rate,
        stockItemId: it.stockItemId,
      })),
      journalLines: submission.journal,
      cashAccountId: submission.cashAccountId,
      toAccountId: submission.toAccountId,
    });
    const blockingRule = sharedCheck.issues.find(
      (i) =>
        i.severity === "blocking" &&
        i.code !== "EMPTY_ITEMS" &&
        i.code !== "ITEM_NOT_IN_CATALOG",
    );
    if (blockingRule) {
      throw new Error(blockingRule.messageEn);
    }
    if (
      submission.customVoucherNumber &&
      submission.voucherNumber?.trim() &&
      submission.flow.hasItems &&
      !validateGstVoucherNumber(submission.voucherNumber)
    ) {
      throw new Error(
        "Invoice or bill number must be at most 16 characters using only A-Z, 0-9, / or -.",
      );
    }
    return { submission, list };
  }

  async function executePostInTx(
    tx: Tx,
    scope: ReportScope,
    list: FlowAccount[],
    submission: FlowSubmission,
    rawSubmission: FlowSubmission,
    options?: { draftVoucherId?: string; referenceId?: string },
  ): Promise<PostedFlow> {
    // Godown integrity: inherit godown from linked GRN line when present; in multi-godown
    // companies require explicit godown on every stock line (never silently default to Main Location).
    const godownPolicy =
      submission.stock.length > 0
        ? await resolveCompanyGodownPolicy(tx, scope.companyId)
        : null;
    const godownNameById = new Map(
      (godownPolicy?.godowns ?? []).map((g) => [g.id, g.name]),
    );
    const procLines = submission.procurement?.lines ?? [];

    const usedGodownItemIdx = new Set<number>();
    const resolvedStock = await Promise.all(
      submission.stock.map(async (s, idx) => {
        if (
          s.manufacturingDate &&
          s.expiryDate &&
          s.expiryDate < s.manufacturingDate
        ) {
          throw new Error(
            `Expiry date (${s.expiryDate}) cannot be earlier than manufacturing date (${s.manufacturingDate}) for "${s.stockItemName}".`,
          );
        }

        const matchedItemIdx = matchStockToItemIndex(
          submission.items,
          s,
          idx,
          usedGodownItemIdx,
        );
        if (matchedItemIdx !== -1) usedGodownItemIdx.add(matchedItemIdx);
        const matchedItem =
          matchedItemIdx !== -1 ? submission.items[matchedItemIdx] : undefined;

        let nextGodownId = s.godownId || matchedItem?.godownId || null;
        let nextGodownName = s.godownName || null;

        // Inherit godown from linked GRN line when no explicit line godown was chosen
        const matchedProc =
          (matchedItemIdx !== -1 ? procLines[matchedItemIdx] : undefined) ??
          procLines[idx];
        if (matchedProc?.grnLineId && !s.godownOverridden && !nextGodownId) {
          const grnGd = await tx.execute<{
            godown_id: string | null;
            godown_name: string | null;
          }>(sql`
            SELECT gl.godown_id::text, g.name AS godown_name
            FROM grn_line gl
            LEFT JOIN godown g ON g.id = gl.godown_id
            WHERE gl.company_id = ${scope.companyId}::uuid
              AND gl.id = ${matchedProc.grnLineId}::uuid
            LIMIT 1
          `);
          if (grnGd[0]?.godown_id) {
            nextGodownId = grnGd[0].godown_id;
            nextGodownName =
              grnGd[0].godown_name ?? godownNameById.get(nextGodownId) ?? null;
          }
        }

        if (!nextGodownId && godownPolicy) {
          if (godownPolicy.isMultiGodown) {
            throw new Error(
              `Select a godown for "${s.stockItemName}" before posting.`,
            );
          }
          const soleGodown = resolveDefaultGodown(godownPolicy.godowns);
          if (soleGodown) {
            nextGodownId = soleGodown.id;
            nextGodownName = soleGodown.name;
          }
        } else if (nextGodownId && !nextGodownName) {
          nextGodownName = godownNameById.get(nextGodownId) ?? null;
        }

        if (nextGodownId) {
          await assertGodownAllowsDirectPostingInTx(
            tx,
            scope.companyId,
            nextGodownId,
          );
        }

        if (nextGodownId !== s.godownId || nextGodownName !== s.godownName) {
          return {
            ...s,
            godownId: nextGodownId,
            godownName: nextGodownName,
          };
        }
        return s;
      }),
    );
    const resolvedStockSubmissionBase = resolvedStock.some(
      (s, i) => s !== submission.stock[i],
    )
      ? { ...submission, stock: resolvedStock }
      : submission;
    const stockSnapshots =
      resolvedStockSubmissionBase.stock.length > 0
        ? await resolveBatchLineConversionSnapshotsInTx(
            tx,
            scope.companyId,
            resolvedStockSubmissionBase.stock.map((s) => ({
              stockItemId: s.stockItemId,
              enteredQty: s.enteredQty ?? s.quantity,
              enteredUnitId: s.enteredUnitId ?? null,
              enteredUnitSymbol: s.enteredUnitSymbol ?? s.unitSymbol ?? null,
              ratePerEnteredUnit: s.ratePerEnteredUnit ?? s.rate,
              explicitFactor: s.conversionFactor ?? null,
            })),
          )
        : [];
    const resolvedStockSubmission =
      stockSnapshots.length > 0
        ? {
            ...resolvedStockSubmissionBase,
            stock: resolvedStockSubmissionBase.stock.map((s, sIdx) => {
              const snap = stockSnapshots[sIdx]!;
              return {
                ...s,
                enteredQty: snap.enteredQty,
                enteredUnitId: s.enteredUnitId ?? snap.enteredUnitId,
                enteredUnitSymbol:
                  s.enteredUnitSymbol ?? s.unitSymbol ?? snap.enteredUnitSymbol,
                conversionFactor: snap.conversionFactorToBase,
                baseQty: snap.baseQty,
                ratePerEnteredUnit: snap.ratePerEnteredUnit,
              };
            }),
          }
        : resolvedStockSubmissionBase;
    const supplierInv =
      resolvedStockSubmission.supplierInvoiceNumber?.trim() ||
      resolvedStockSubmission.reference.trim();
    if (
      resolvedStockSubmission.flow.voucherType === "purchase" &&
      resolvedStockSubmission.enforceCapabilityRules &&
      !supplierInv
    ) {
      throw new Error(
        "Purchase voucher requires the supplier's invoice number (separate from internal voucher numbering).",
      );
    }

    const autoBillRef =
      resolvedStockSubmission.flow.createsBill &&
      resolvedStockSubmission.flow.voucherType !== "purchase" &&
      !resolvedStockSubmission.reference.trim();
    let effectiveSubmission: FlowSubmission = autoBillRef
      ? {
          ...resolvedStockSubmission,
          reference: "__AUTO_VOUCHER_NO__",
        }
      : {
          ...resolvedStockSubmission,
          ...(supplierInv &&
          resolvedStockSubmission.flow.voucherType === "purchase"
            ? { reference: supplierInv }
            : {}),
        };

    const rawTax = await computeTaxFor(tx, scope, effectiveSubmission, list);
    const missingStateIssue = rawTax.unresolved.find((u) =>
      u.includes("state is missing"),
    );
    if (missingStateIssue) {
      throw new Error(missingStateIssue);
    }
    await assertAllocationsCovered(tx, scope, effectiveSubmission);
    effectiveSubmission = await inheritLinkedDocumentAnalysisInTx(
      tx,
      scope,
      effectiveSubmission,
      { ...options, accountsList: list },
    );
    const partyForCtx = list.find(
      (a) => a.id === effectiveSubmission.partyAccountId,
    );
    const statutoryCtx = await loadStatutoryContextInTx(
      tx,
      scope.companyId,
      effectiveSubmission,
      partyForCtx,
    );

    // DEC-06 & Release Safe Rollout Flag: Credit/Debit Note linking & CGST Sec. 34(2) deadline evaluation
    let noteGstTreatment: "gst_adjusted" | "commercial_only" = "gst_adjusted";
    let noteReasonCode: string | null = effectiveSubmission.reasonCode ?? null;
    const noteLinks: readonly OriginalInvoiceLink[] = [
      ...(effectiveSubmission.originalInvoices ?? []),
    ];
    let noteRecipientMustReverseItc = false;
    let noteLinkWarning: string | null = null;

    if (
      effectiveSubmission.flow.voucherType === "credit_note" ||
      effectiveSubmission.flow.voucherType === "debit_note"
    ) {
      const companyFlagRows = await tx.execute<{
        enforce_note_link: string | null;
      }>(sql`
        SELECT enforce_note_link
        FROM company
        WHERE id = ${scope.companyId}::uuid
        LIMIT 1
      `);
      const enforceNoteLinkFlag: "warn" | "enforce" =
        companyFlagRows[0]?.enforce_note_link === "enforce"
          ? "enforce"
          : "warn";
      const explicitEnforce =
        effectiveSubmission.enforceNoteLinking === true ||
        effectiveSubmission.enforceCapabilityRules === true;

      if (
        enforceNoteLinkFlag === "enforce" ||
        explicitEnforce ||
        effectiveSubmission.originalInvoices !== undefined ||
        effectiveSubmission.reasonCode !== undefined
      ) {
        const linkCheck = validateCreditDebitNoteLinks({
          voucherType: effectiveSubmission.flow.voucherType,
          noteDate: effectiveSubmission.date,
          originalInvoices: noteLinks as NoteOriginalInvoiceRef[],
          reasonCode: noteReasonCode,
        });
        if (!linkCheck.ok) {
          if (
            enforceNoteLinkFlag === "warn" &&
            !explicitEnforce &&
            noteLinks.length === 0 &&
            !noteReasonCode
          ) {
            noteReasonCode = "unlinked_legacy";
            noteLinkWarning =
              linkCheck.error ??
              "Posted without original invoice link (rollout flag enforce_note_link=warn; defaulted to unlinked_legacy).";
          } else {
            throw new Error(
              linkCheck.error ?? "Invalid credit/debit note link.",
            );
          }
        } else {
          noteReasonCode = linkCheck.reasonCode;
          noteRecipientMustReverseItc = linkCheck.recipientMustReverseItc;
        }
      } else if (noteLinks.length === 0 && !noteReasonCode) {
        noteReasonCode = "unlinked_legacy";
        noteLinkWarning =
          "Posted without original invoice link (rollout flag enforce_note_link=warn; defaulted to unlinked_legacy).";
      }

      const sec34 = evaluateSec34CreditNoteDeadline({
        voucherType: effectiveSubmission.flow.voucherType,
        noteDate: effectiveSubmission.date,
        originalInvoiceDates: noteLinks.map((l) => l.invoiceDate),
        gstr9FilingDate: statutoryCtx.gstr9FilingDate,
        reasonCode: noteReasonCode,
      });
      noteGstTreatment = sec34.treatment;
      noteRecipientMustReverseItc =
        noteRecipientMustReverseItc || sec34.recipientMustReverseItc;
    }

    const tax: TaxResult =
      effectiveSubmission.flow.voucherType === "credit_note" &&
      noteGstTreatment === "commercial_only"
        ? {
            ...rawTax,
            cgst: "0.00",
            sgst: "0.00",
            igst: "0.00",
            cess: "0.00",
            grandTotal: formatMoney(
              D(rawTax.taxableValue).plus(rawTax.roundOff || "0"),
            ),
            lines: rawTax.lines.map((l) => ({
              ...l,
              cgst: "0.00",
              sgst: "0.00",
              igst: "0.00",
              cess: "0.00",
            })),
          }
        : rawTax;

    const flowArgs = buildArgs(
      scope,
      effectiveSubmission,
      list,
      tax,
      statutoryCtx,
    );
    const posting = buildFlowLines(flowArgs);
    if (!isBalanced(posting.lines)) {
      throw new Error(
        "This entry does not balance. Check the amounts on each line.",
      );
    }
    const derivedLines = await applyCpcDerivationInTx(
      tx,
      scope,
      effectiveSubmission,
      posting,
      "post",
    );

    const budgetEval = await evaluateBudgetControlInTx(tx, scope, {
      postingDate: effectiveSubmission.date,
      sourceType: "voucher",
      sourceRef:
        effectiveSubmission.reference || effectiveSubmission.voucherNumber,
      budgetOverrideReason: effectiveSubmission.budgetOverrideReason ?? null,
      excludePoId: effectiveSubmission.procurement?.purchaseOrderId ?? null,
      entries: derivedLines
        .filter((l) => moneyToPaise(l.debit) > moneyToPaise(l.credit))
        .map((l) => ({
          accountId: l.accountId,
          amountPaise: moneyToPaise(l.debit) - moneyToPaise(l.credit),
          profitCentreId: l.profitCentreId ?? null,
          costCentreAllocations: (l.costCentreAllocations ?? [])
            .filter(
              (a): a is typeof a & { costCentreId: string } =>
                Boolean(a.costCentreId) && (a.postingType ?? "REAL") === "REAL",
            )
            .map((a) => ({
              costCategoryId: a.costCategoryId ?? null,
              costCentreId: a.costCentreId,
              amountPaise: moneyToPaise(a.amount),
            })),
        })),
    });

    let voucher: Awaited<ReturnType<typeof createAndPostVoucher>>;
    if (options?.draftVoucherId) {
      const existingDraft = await tx.execute<{ status: string }>(sql`
        SELECT status FROM voucher
        WHERE id = ${options.draftVoucherId}::uuid AND company_id = ${scope.companyId}::uuid
        LIMIT 1
      `);
      if (existingDraft[0]?.status === "draft") {
        await updateDraftVoucher(
          tx,
          options.draftVoucherId,
          toVoucherInput(
            scope,
            effectiveSubmission,
            derivedLines,
            list,
            "post",
            posting.lineMeta,
          ),
        );
        voucher = await postVoucher(
          tx,
          scope.companyId,
          scope.userId,
          options.draftVoucherId,
        );
      } else {
        voucher = await createAndPostVoucher(
          tx,
          toVoucherInput(
            scope,
            effectiveSubmission,
            derivedLines,
            list,
            "post",
            posting.lineMeta,
          ),
        );
      }
    } else {
      voucher = await createAndPostVoucher(
        tx,
        toVoucherInput(
          scope,
          effectiveSubmission,
          derivedLines,
          list,
          "post",
          posting.lineMeta,
        ),
      );
    }

    await syncVoucherStockLineDatesInTx(
      tx,
      scope.companyId,
      voucher.id,
      effectiveSubmission,
    );

    if (options?.referenceId) {
      await tx.execute(sql`
        UPDATE voucher
        SET reference_id = ${options.referenceId}::uuid
        WHERE id = ${voucher.id}::uuid
          AND company_id = ${scope.companyId}::uuid
      `);
    }

    const postPickupCaps = await getCpcSchemaCapsInTx(tx);
    if (
      postPickupCaps.hasPickupHydrationCols &&
      (effectiveSubmission.salesOrderId ||
        effectiveSubmission.deliveryNoteId ||
        effectiveSubmission.salesperson ||
        effectiveSubmission.internalOrderId)
    ) {
      await tx.execute(sql`
        UPDATE voucher
        SET sales_order_id = COALESCE(${effectiveSubmission.salesOrderId ?? null}::uuid, sales_order_id),
            delivery_note_id = COALESCE(${effectiveSubmission.deliveryNoteId ?? null}::uuid, delivery_note_id),
            salesperson = COALESCE(${effectiveSubmission.salesperson ?? null}, salesperson),
            internal_order_id = COALESCE(${effectiveSubmission.internalOrderId ?? null}::uuid, internal_order_id)
        WHERE id = ${voucher.id}::uuid
          AND company_id = ${scope.companyId}::uuid
      `);
    }

    if (autoBillRef) {
      await tx.execute(sql`
        UPDATE voucher
        SET reference_no = ${voucher.voucherNumber}
        WHERE id = ${voucher.id}::uuid
          AND company_id = ${scope.companyId}::uuid
      `);
      await tx.execute(sql`
        UPDATE bill_allocation
        SET bill_name = ${voucher.voucherNumber}
        WHERE voucher_id = ${voucher.id}::uuid
          AND company_id = ${scope.companyId}::uuid
          AND bill_name = '__AUTO_VOUCHER_NO__'
      `);
      effectiveSubmission = {
        ...effectiveSubmission,
        reference: voucher.voucherNumber,
      };
    }

    let grnCoveredByItemIndex:
      | Map<
          number,
          { grnLineId: string; grnCoveredQty: Decimal; grnRate: Decimal }
        >
      | undefined;
    if (
      effectiveSubmission.flow.id === "purchase" &&
      effectiveSubmission.procurement &&
      effectiveSubmission.procurement.lines.length > 0
    ) {
      const contraId = await purchaseContraInTx(
        tx,
        scope.companyId,
        voucher.id,
      );
      if (contraId) {
        const res = await finalizePurchaseBillProcurementInTx(tx, scope, {
          voucherId: voucher.id,
          voucherDate: effectiveSubmission.date,
          voucherNumber: voucher.voucherNumber,
          purchaseContraAccountId: contraId,
          procurement: effectiveSubmission.procurement,
        });
        grnCoveredByItemIndex = res.grnCoveredByItemIndex;
      }
    }

    await recordStock(
      tx,
      scope,
      voucher.id,
      effectiveSubmission,
      grnCoveredByItemIndex,
      derivedLines,
      posting.lineMeta,
    );

    // Persist charge master lines + allocate Purchase landed cost into perpetual inventory
    const resolvedCharges = flowArgs.charges ?? [];
    for (const ch of resolvedCharges) {
      await tx.execute(sql`
        INSERT INTO voucher_charge_line (
          company_id, voucher_id, charge_master_id, label, account_id,
          amount, gst_handling, sac_code, gst_rate, cgst, sgst, igst,
          affects_landed_cost, landed_cost_basis
        ) VALUES (
          ${scope.companyId}::uuid,
          ${voucher.id}::uuid,
          ${ch.chargeMasterId ? sql`${ch.chargeMasterId}::uuid` : sql`NULL`},
          ${ch.label},
          ${ch.accountId}::uuid,
          ${ch.amount}::numeric,
          ${ch.gstHandling ?? "follow_principal"},
          ${ch.sacCode ?? null},
          ${ch.gstRate ?? "0.00"}::numeric,
          ${ch.cgst ?? "0.00"}::numeric,
          ${ch.sgst ?? "0.00"}::numeric,
          ${ch.igst ?? "0.00"}::numeric,
          ${Boolean(ch.affectsLandedCost)},
          ${ch.landedCostBasis ?? "value"}
        )
      `);
    }

    if (
      effectiveSubmission.flow.id === "purchase" &&
      !effectiveSubmission.isServiceVoucher &&
      resolvedCharges.some(
        (c) => c.affectsLandedCost && new Decimal(c.amount || "0").gt(0),
      )
    ) {
      const candidateStockLines = effectiveSubmission.stock
        .map((s, idx) => ({ s, idx }))
        .filter(({ s }) => Boolean(s.stockItemId));
      const itemMetaIds = candidateStockLines.map(({ s }) => s.stockItemId);
      const itemMetaById = new Map<
        string,
        { itemType: string | null; unitWeight: Decimal }
      >();
      if (itemMetaIds.length > 0) {
        const metaRows = await tx.execute<{
          id: string;
          item_type: string | null;
          unit_weight: string | null;
        }>(sql`
          SELECT id::text, item_type, unit_weight::text
          FROM stock_item
          WHERE company_id = ${scope.companyId}::uuid
            AND id IN (${sql.join(
              itemMetaIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `);
        for (const r of metaRows) {
          itemMetaById.set(r.id, {
            itemType: r.item_type,
            unitWeight: new Decimal(r.unit_weight || "1"),
          });
        }
      }
      const physicalTargets = candidateStockLines.filter(({ s }) => {
        const meta = itemMetaById.get(s.stockItemId);
        return meta?.itemType !== "service";
      });
      if (physicalTargets.length > 0) {
        for (const ch of resolvedCharges) {
          const chargeAmt = new Decimal(ch.amount || "0");
          if (!ch.affectsLandedCost || chargeAmt.lte(0)) continue;
          const basis = ch.landedCostBasis ?? "value";
          const weights = physicalTargets.map(({ s, idx }) => {
            if (basis === "qty") return new Decimal(s.quantity || "0");
            if (basis === "weight") {
              const explicitW = effectiveSubmission.items[idx]?.weight;
              const unitW = explicitW
                ? new Decimal(explicitW)
                : (itemMetaById.get(s.stockItemId)?.unitWeight ??
                  new Decimal(1));
              return new Decimal(s.quantity || "0").times(unitW);
            }
            return new Decimal(s.amount || "0");
          });
          const shares = largestRemainderAllocate(chargeAmt, weights, 2);
          const allocations = physicalTargets.map((target, i) => ({
            lineKey: `${target.idx}`,
            stockItemId: target.s.stockItemId,
            itemLabel: target.s.stockItemName,
            godownId: target.s.godownId,
            amount: formatMoney(shares[i] ?? 0) as Money,
          }));
          await capitalizeLandedCostInTx(tx, scope, {
            voucherId: voucher.id,
            date: effectiveSubmission.date,
            chargeAccountId: ch.accountId,
            chargeLabel: ch.label,
            allocations,
          });
        }
      }
    }

    // Persist statutory TDS & TCS lines (including zero-tax tracked lines for cumulative FY/month aggregation)
    for (const st of [
      flowArgs.tds,
      ...(flowArgs.tdsLines ?? []),
      flowArgs.tcs,
    ]) {
      if (!st || new Decimal(st.taxAmount || "0").lte(0)) continue;
      await tx.execute(sql`
        INSERT INTO voucher_tds_tcs_line (
          company_id, voucher_id, kind, direction, section_code, statutory_ref,
          base_amount, rate, tax_amount, pan_missing, party_pan, account_id, is_rcm
        ) VALUES (
          ${scope.companyId}::uuid,
          ${voucher.id}::uuid,
          ${st.kind},
          ${st.direction},
          ${st.sectionCode},
          ${st.statutoryRef},
          ${st.baseAmount}::numeric,
          ${st.rate}::numeric,
          ${st.taxAmount}::numeric,
          ${st.panMissing},
          ${st.partyPan},
          ${st.accountId}::uuid,
          ${Boolean(st.isRcm)}
        )
      `);
    }

    for (const tz of flowArgs._trackedZeroSections ?? []) {
      await tx.execute(sql`
        INSERT INTO voucher_tds_tcs_line (
          company_id, voucher_id, kind, direction, section_code, statutory_ref,
          base_amount, rate, tax_amount, pan_missing, party_pan, account_id, is_rcm
        ) VALUES (
          ${scope.companyId}::uuid,
          ${voucher.id}::uuid,
          ${tz.kind},
          ${tz.direction},
          ${tz.sectionCode},
          ${tz.statutoryRef},
          ${tz.baseAmount}::numeric,
          '0.00'::numeric,
          '0.00'::numeric,
          ${tz.panMissing},
          ${tz.partyPan},
          ${tz.accountId}::uuid,
          ${Boolean(effectiveSubmission.isReverseCharge)}
        )
      `);
    }

    for (const used of flowArgs._usedSec197 ?? []) {
      await tx.execute(sql`
        UPDATE sec197_certificate
        SET utilized_amount = utilized_amount + ${used.coveredBase}::numeric,
            updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${used.id}::uuid
      `);
    }

    if (
      effectiveSubmission.flow.hasItems &&
      (effectiveSubmission.flow.voucherType === "sales" ||
        effectiveSubmission.flow.voucherType === "purchase" ||
        effectiveSubmission.flow.voucherType === "credit_note" ||
        effectiveSubmission.flow.voucherType === "debit_note")
    ) {
      await recordGstDocument(tx, scope, {
        voucherId: voucher.id,
        documentType: effectiveSubmission.flow.voucherType,
        date: effectiveSubmission.date,
        partyAccountId: effectiveSubmission.partyAccountId || null,
        isTaxInclusive: effectiveSubmission.taxInclusive ?? false,
        isInterState: tax.isInterState,
        supplyType:
          effectiveSubmission.supplyType ?? tax.supplyType ?? "regular",
        placeOfSupplyStateCode:
          effectiveSubmission.placeOfSupplyStateCode ?? null,
        isReverseCharge: Boolean(
          effectiveSubmission.isReverseCharge || tax.isReverseCharge,
        ),
        gstTreatment: noteGstTreatment,
        noteReasonCode,
        originalInvoiceLinks: noteLinks,
        recipientMustReverseItc: noteRecipientMustReverseItc,
        items: effectiveSubmission.items.map((item) => ({
          key: item.key,
          stockItemId: item.stockItemId,
          quantity: item.quantity,
          hsnSac: item.sacCode ?? null,
          itcEligibility: item.itcEligibility ?? null,
        })),
        tax,
      });
    }

    // v11 Phase 4: Persist resolved credit_days, due_date, due_date_source on voucher & bill_allocation
    if (
      effectiveSubmission.flow.voucherType === "sales" ||
      effectiveSubmission.flow.voucherType === "purchase"
    ) {
      let poCreditDays: number | null = null;
      if (effectiveSubmission.procurement?.purchaseOrderId) {
        const poRows = await tx.execute<{ credit_days: number | null }>(sql`
          SELECT credit_days FROM purchase_order
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${effectiveSubmission.procurement.purchaseOrderId}::uuid
          LIMIT 1
        `);
        poCreditDays = poRows[0]?.credit_days ?? null;
      }
      const partyForDue = list.find(
        (a) => a.id === effectiveSubmission.partyAccountId,
      );
      const resolvedDue = resolveCreditPeriodAndDueDate({
        billDate: effectiveSubmission.date,
        manualDueDate: effectiveSubmission.dueDate ?? null,
        billCreditDays: effectiveSubmission.creditPeriodDays ?? null,
        poCreditDays,
        partyCreditDays: partyForDue?.creditPeriodDays ?? null,
      });
      await tx.execute(sql`
        UPDATE voucher
        SET credit_days = ${resolvedDue.creditDays},
            due_date = ${resolvedDue.dueDate}::date,
            due_date_source = ${resolvedDue.source}
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${voucher.id}::uuid
      `);
      await tx.execute(sql`
        UPDATE bill_allocation
        SET credit_days = ${resolvedDue.creditDays},
            due_date = ${resolvedDue.dueDate}::date
        WHERE company_id = ${scope.companyId}::uuid
          AND voucher_id = ${voucher.id}::uuid
      `);
    }

    await syncBillWiseForPostedVoucherInTx(
      tx,
      scope.companyId,
      voucher.id,
      scope.userId,
    );

    // S-07: Auto-settle paid_full / partly_paid sales & purchases, and default Walk-in cash sales
    // to immediate settlement so Walk-in / Cash Customer doesn't carry a phantom receivable.
    let receiptVoucherId: string | null = null;
    let receiptVoucherNumber: string | null = null;
    let settledAmount = "0.00";
    const partyAcc = list.find(
      (a) => a.id === effectiveSubmission.partyAccountId,
    );
    const isWalkInParty =
      rawSubmission.partyAccountId === WALK_IN_PARTY_ID ||
      partyAcc?.name === WALK_IN_PARTY_NAME;
    const settlementMode =
      effectiveSubmission.settlement?.mode ??
      (isWalkInParty && effectiveSubmission.flow.id === "sale"
        ? "paid_full"
        : "on_credit");

    if (
      (effectiveSubmission.flow.id === "sale" ||
        effectiveSubmission.flow.id === "purchase") &&
      settlementMode !== "on_credit"
    ) {
      const partyPostingLine = posting.lines.find((l) => l.isParty);
      const partyBillTotal = partyPostingLine
        ? new Decimal(partyPostingLine.debit || "0").gt(0)
          ? new Decimal(partyPostingLine.debit)
          : new Decimal(partyPostingLine.credit || "0")
        : new Decimal(posting.total || "0");
      const invoiceTotal = partyBillTotal;
      const requestedPaid =
        settlementMode === "paid_full"
          ? invoiceTotal
          : new Decimal(effectiveSubmission.settlement?.amount || "0");
      const settleDec = Decimal.min(invoiceTotal, requestedPaid);

      if (settleDec.gt(0)) {
        const requestedCash =
          list.find(
            (a) =>
              a.id === effectiveSubmission.settlement?.cashAccountId &&
              (a.reservedKey ? CASH_KEYS.includes(a.reservedKey) : true),
          ) ??
          list.find(
            (a) =>
              a.id === effectiveSubmission.cashAccountId &&
              a.reservedKey !== null &&
              CASH_KEYS.includes(a.reservedKey),
          ) ??
          list.find((a) => a.reservedKey === "cash_in_hand") ??
          list.find(
            (a) => a.reservedKey !== null && CASH_KEYS.includes(a.reservedKey),
          );

        const settleFlow = ENTRY_FLOWS.find(
          (f) =>
            f.id ===
            (effectiveSubmission.flow.id === "sale" ? "money-in" : "money-out"),
        );

        if (requestedCash && settleFlow && partyAcc) {
          const settleAmtStr = formatMoney(settleDec);
          const raisedBillName = effectiveSubmission.reference.trim();
          const pcTotals = new Map<string, number>();
          for (const dl of derivedLines) {
            if (!dl.profitCentreId) continue;
            const absPaise = Math.max(
              moneyToPaise(dl.debit || "0"),
              moneyToPaise(dl.credit || "0"),
            );
            pcTotals.set(
              dl.profitCentreId,
              (pcTotals.get(dl.profitCentreId) ?? 0) + absPaise,
            );
          }
          let dominantSettlePcId: string | null = null;
          let maxPcPaise = -1;
          for (const [pcId, amtPaise] of pcTotals.entries()) {
            if (amtPaise > maxPcPaise) {
              maxPcPaise = amtPaise;
              dominantSettlePcId = pcId;
            }
          }
          const settleSubmission: FlowSubmission = {
            flow: settleFlow,
            partyAccountId: partyAcc.id,
            cashAccountId: requestedCash.id,
            toAccountId: requestedCash.id,
            date: effectiveSubmission.date,
            narration:
              effectiveSubmission.flow.id === "sale"
                ? `Payment received for ${voucher.voucherNumber}`
                : `Payment paid for ${voucher.voucherNumber}`,
            reference:
              effectiveSubmission.settlement?.reference ||
              voucher.voucherNumber,
            dueDate: null,
            creditPeriodDays: null,
            defaultProfitCentreId:
              dominantSettlePcId ??
              effectiveSubmission.defaultProfitCentreId ??
              null,
            items: [],
            journal: [],
            amount: settleAmtStr,
            allocations: raisedBillName
              ? [
                  {
                    billType: "against_ref",
                    billName: raisedBillName,
                    amount: settleAmtStr,
                  },
                ]
              : [
                  {
                    billType: "on_account",
                    billName: voucher.voucherNumber,
                    amount: settleAmtStr,
                  },
                ],
            stock: [],
          };
          const settlePosting = buildFlowLines(
            buildArgs(scope, settleSubmission, list, {
              lines: [],
              taxableValue: "0.00",
              cgst: "0.00",
              sgst: "0.00",
              igst: "0.00",
              cess: "0.00",
              roundOff: "0.00",
              grandTotal: settleAmtStr,
              hasUnverifiedRates: false,
              unresolved: [],
            }),
          );
          if (isBalanced(settlePosting.lines)) {
            const settleVoucher = await createAndPostVoucher(
              tx,
              toVoucherInput(
                scope,
                settleSubmission,
                settlePosting.lines,
                list,
                "post",
              ),
            );
            await syncBillWiseForPostedVoucherInTx(
              tx,
              scope.companyId,
              settleVoucher.id,
              scope.userId,
            );
            receiptVoucherId = settleVoucher.id;
            receiptVoucherNumber = settleVoucher.voucherNumber;
            settledAmount = settleAmtStr;
          }
        }
      }
    }

    return {
      voucherId: voucher.id,
      voucherNumber: voucher.voucherNumber,
      total: posting.total,
      hasUnverifiedRates: tax.hasUnverifiedRates,
      unresolved: noteLinkWarning
        ? [...tax.unresolved, noteLinkWarning]
        : tax.unresolved,
      receiptVoucherId,
      receiptVoucherNumber,
      settledAmount,
      ...(budgetEval.warnings.length > 0
        ? { budgetWarnings: budgetEval.warnings }
        : {}),
    };
  }

  return {
    async listAccounts(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        accounts(tx, scope.companyId),
      );
    },

    async listOpenBills(scope, partyAccountId) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        openBills(tx, scope.companyId, partyAccountId, scope.period.to),
      );
    },

    async createParty(scope, party) {
      const name = party.name.trim();
      if (!name) throw new Error("Enter the party's name.");
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error(
          "[ensureCompanyMasters] lazy setup failed in createParty:",
          err,
        );
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const groupKey =
            party.partyType === "debtor"
              ? "sundry_debtors"
              : "sundry_creditors";
          const groups = await tx.execute<{ id: string }>(sql`
          SELECT id FROM account_group
          WHERE company_id = ${scope.companyId} AND reserved_key = ${groupKey}
          LIMIT 1
        `);
          const groupId = groups[0]?.id;
          if (!groupId) {
            console.error(
              `[createParty] Company ${scope.companyId} missing group ${groupKey} after ensureCompanyMasters`,
            );
            throw new Error(
              "We couldn't set up your account books. Please retry — we've been notified.",
            );
          }
          const existing = await tx.execute<{ id: string }>(sql`
          SELECT id FROM account
          WHERE company_id = ${scope.companyId} AND lower(name) = lower(${name})
          LIMIT 1
        `);
          if (existing[0]) {
            throw new Error(`"${name}" is already in your books.`);
          }
          const cleanGstin = party.gstin?.trim().toUpperCase() || null;
          if (cleanGstin) {
            const dupGstin = await tx.execute<{ id: string; name: string }>(sql`
              SELECT id, name FROM account
              WHERE company_id = ${scope.companyId}
                AND is_party
                AND upper(gstin) = ${cleanGstin}
              LIMIT 1
            `);
            if (dupGstin[0]) {
              throw new Error(
                `A party with GSTIN ${cleanGstin} (${dupGstin[0].name}) already exists in this business.`,
              );
            }
          }
          const derivedPan =
            party.pan?.trim().toUpperCase() ||
            resolvePartyPan({ gstin: cleanGstin });
          const derivedState =
            party.stateCode ?? (cleanGstin ? cleanGstin.slice(0, 2) : null);
          const regType =
            party.gstRegistrationType ??
            (party.gstTaxpayerType?.toLowerCase().includes("composition")
              ? "composition"
              : null);
          const structured = parseAndMigratePartyAddressContact({
            address: party.address,
            addressLine1: party.addressLine1,
            addressLine2: party.addressLine2,
            city: party.city,
            pincode: party.pincode,
            phone: party.phone,
            email: party.email,
          });
          const ledgerKind =
            party.partyType === "creditor" ? "supplier" : "customer";
          const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO account (
            company_id, account_group_id, name, ledger_kind, is_party, party_type,
            gstin, pan, state_code, address, address_line1, address_line2, city, pincode,
            phone_extracted_review, gstin_status, gstin_verified_at,
            gst_taxpayer_type, gst_constitution, gst_registration_type,
            phone, email, credit_period_days, bill_wise_enabled
          ) VALUES (
            ${scope.companyId}, ${groupId}, ${name}, ${ledgerKind}, true, ${party.partyType},
            ${cleanGstin}, ${derivedPan}, ${derivedState},
            ${structured.cleanAddress},
            ${structured.addressLine1},
            ${structured.addressLine2},
            ${structured.city},
            ${structured.pincode},
            ${structured.phoneExtractedReview},
            ${party.gstinStatus ?? null},
            ${party.gstinStatus ? sql`${getActiveClockNow().toISOString()}::timestamptz` : sql`NULL`},
            ${party.gstTaxpayerType ?? null},
            ${party.gstConstitution ?? null},
            ${regType},
            ${structured.phone}, ${structured.email},
            ${party.creditPeriodDays ?? null}, ${party.billWiseEnabled ?? true}
          )
          RETURNING id
        `);
          return { id: inserted[0]!.id, name };
        },
      );
    },

    async computeTax(scope, submission) {
      const preparedSubmission = withoutBlankFlowLines(submission);
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const list = await accounts(tx, scope.companyId);
          const resolvedSubmission = resolveDefaultParty(
            preparedSubmission,
            list,
          );
          return computeTaxFor(tx, scope, resolvedSubmission, list);
        },
      );
    },

    async previewFlow(scope, submission) {
      const preparedSubmission = withoutBlankFlowLines(submission);
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error(
          "[ensureCompanyMasters] lazy setup failed in previewFlow:",
          err,
        );
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const list = await accounts(tx, scope.companyId);
          let resolvedSubmission = resolveDefaultParty(
            preparedSubmission,
            list,
          );
          resolvedSubmission = await inheritLinkedDocumentAnalysisInTx(
            tx,
            scope,
            resolvedSubmission,
            { accountsList: list },
          );
          const partyForPreview = list.find(
            (a) => a.id === resolvedSubmission.partyAccountId,
          );
          const statutoryCtx = await loadStatutoryContextInTx(
            tx,
            scope.companyId,
            resolvedSubmission,
            partyForPreview,
          );
          const tax = await computeTaxFor(tx, scope, resolvedSubmission, list);
          const posting = buildFlowLines(
            buildArgs(scope, resolvedSubmission, list, tax, statutoryCtx),
          );
          const derivedLines = await applyCpcDerivationInTx(
            tx,
            scope,
            resolvedSubmission,
            posting,
            "draft",
          );
          return {
            effects: posting.effect,
            lines: derivedLines,
            total: posting.total,
            tax,
          };
        },
      );
    },

    async postFlow(scope, rawSubmission, options) {
      await assertCompanyWriteAllowed(scope.companyId);
      const { submission, list } = await prepareValidatedSubmission(
        scope,
        rawSubmission,
      );
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        withAtomicIdempotencyInTx(
          tx,
          {
            companyId: scope.companyId,
            operation: "postFlow",
            idempotencyKey: options?.idempotencyKey,
          },
          async () => {
            const posted = await executePostInTx(
              tx,
              scope,
              list,
              submission,
              rawSubmission,
              {
                draftVoucherId: options?.draftVoucherId,
              },
            );
            if (options?.afterPostInTx) {
              await options.afterPostInTx(tx, posted);
            }
            return posted;
          },
        ),
      );
    },

    async amendFlow(scope, originalVoucherId, rawSubmission, options) {
      await assertCompanyWriteAllowed(scope.companyId);
      const { submission, list } = await prepareValidatedSubmission(
        scope,
        rawSubmission,
      );
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        withAtomicIdempotencyInTx(
          tx,
          {
            companyId: scope.companyId,
            operation: "amendFlow",
            idempotencyKey: options?.idempotencyKey,
          },
          async () => {
            const origRows = await tx.execute<{
              id: string;
              status: string;
              voucher_number: string;
            }>(sql`
                SELECT id::text, status, voucher_number
                FROM voucher
                WHERE id = ${originalVoucherId}::uuid
                  AND company_id = ${scope.companyId}::uuid
                FOR UPDATE
                LIMIT 1
              `);
            const orig = origRows[0];
            if (!orig) throw new Error("Voucher not found.");
            if (orig.status !== "posted") {
              throw new Error(
                `Cannot amend an entry in status '${orig.status}'.`,
              );
            }

            const reversed = await reverseVoucher(
              tx,
              scope.companyId,
              scope.userId,
              originalVoucherId,
              `Reversal for amendment of ${orig.voucher_number}`,
              { targetStatus: "amended" },
            );

            await reverseBillAllocationsInTx(
              tx,
              scope.companyId,
              originalVoucherId,
              scope.userId,
            );

            await reversePurchaseBillProcurementInTx(
              tx,
              scope.companyId,
              originalVoucherId,
              {
                userId: scope.userId,
                reversalDate: reversed.reversalVoucher.date as string,
              },
            );

            await tx.execute(sql`
            WITH released_rows AS (
              UPDATE bank_statement_row
              SET status = 'unmatched', voucher_id = NULL
              WHERE company_id = ${scope.companyId}::uuid
                AND voucher_id = ${originalVoucherId}::uuid
                AND status = 'matched'
              RETURNING id
            )
            UPDATE bank_match
            SET state = 'reversed'
            WHERE company_id = ${scope.companyId}::uuid
              AND state = 'confirmed'
              AND row_id IN (SELECT id FROM released_rows)
          `);

            await reverseVoucherStockMovementsInTx(
              tx,
              scope,
              originalVoucherId,
              reversed.reversalVoucher.id,
              reversed.reversalVoucher.date as IsoDate,
            );

            await tx.execute(sql`
            UPDATE gst_document
            SET status = 'cancelled',
                cancelled_at = COALESCE(cancelled_at, NOW()),
                cancelled_by = COALESCE(cancelled_by, ${scope.userId})
            WHERE company_id = ${scope.companyId}::uuid
              AND voucher_id = ${originalVoucherId}::uuid
              AND status <> 'cancelled'
          `);

            const amended = await executePostInTx(
              tx,
              scope,
              list,
              submission,
              rawSubmission,
              { referenceId: originalVoucherId },
            );

            await tx.execute(sql`
            UPDATE voucher AS dst
            SET
              custom_document_type_id = src.custom_document_type_id,
              custom_fields_json = src.custom_fields_json,
              voucher_type_name = COALESCE(src.voucher_type_name, dst.voucher_type_name)
            FROM voucher AS src
            WHERE src.id = ${originalVoucherId}::uuid
              AND src.company_id = ${scope.companyId}::uuid
              AND dst.id = ${amended.voucherId}::uuid
              AND dst.company_id = ${scope.companyId}::uuid
              AND (
                src.custom_document_type_id IS NOT NULL
                OR src.custom_fields_json IS NOT NULL
              )
          `);

            await recordAuditLogInTx(tx, {
              companyId: scope.companyId,
              userId: scope.userId,
              action: "AMEND_VOUCHER",
              entityType: "voucher",
              entityId: originalVoucherId,
              changes: {
                originalVoucherId,
                amendedVoucherId: amended.voucherId,
              },
            });

            if (options?.afterPostInTx) {
              await options.afterPostInTx(tx, amended);
            }

            return amended;
          },
        ),
      );
    },

    async saveFlowDraft(scope, rawSubmission, voucherId) {
      const preparedSubmission = withoutBlankFlowLines(rawSubmission);
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error(
          "[ensureCompanyMasters] lazy setup failed in saveFlowDraft:",
          err,
        );
      }
      const list = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) => accounts(tx, scope.companyId),
      );
      const resolvedPartySubmission = resolveDefaultParty(
        preparedSubmission,
        list,
      );
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const inheritedSubmission = await inheritLinkedDocumentAnalysisInTx(
            tx,
            scope,
            resolvedPartySubmission,
            { accountsList: list },
          );
          const draftStockSnapshots =
            inheritedSubmission.stock.length > 0
              ? await resolveBatchLineConversionSnapshotsInTx(
                  tx,
                  scope.companyId,
                  inheritedSubmission.stock.map((s) => ({
                    stockItemId: s.stockItemId,
                    enteredQty: s.enteredQty ?? s.quantity,
                    enteredUnitId: s.enteredUnitId ?? null,
                    enteredUnitSymbol:
                      s.enteredUnitSymbol ?? s.unitSymbol ?? null,
                    ratePerEnteredUnit: s.ratePerEnteredUnit ?? s.rate,
                    explicitFactor: s.conversionFactor ?? null,
                  })),
                )
              : [];
          const submission =
            draftStockSnapshots.length > 0
              ? {
                  ...inheritedSubmission,
                  stock: inheritedSubmission.stock.map((s, sIdx) => {
                    const snap = draftStockSnapshots[sIdx]!;
                    return {
                      ...s,
                      enteredQty: snap.enteredQty,
                      enteredUnitId: s.enteredUnitId ?? snap.enteredUnitId,
                      enteredUnitSymbol:
                        s.enteredUnitSymbol ??
                        s.unitSymbol ??
                        snap.enteredUnitSymbol,
                      conversionFactor: snap.conversionFactorToBase,
                      baseQty: snap.baseQty,
                      ratePerEnteredUnit: snap.ratePerEnteredUnit,
                    };
                  }),
                }
              : inheritedSubmission;
          const tax = await computeTaxFor(tx, scope, submission, list);
          const posting = buildFlowLines(
            buildArgs(scope, submission, list, tax),
          );
          const derivedLines = await applyCpcDerivationInTx(
            tx,
            scope,
            submission,
            posting,
            "draft",
          );
          const input = toVoucherInput(
            scope,
            submission,
            derivedLines,
            list,
            "draft",
            posting.lineMeta,
          );
          const draftCaps = await getCpcSchemaCapsInTx(tx);
          if (voucherId) {
            await updateDraftVoucher(tx, voucherId, input);
            if (
              draftCaps.hasPickupHydrationCols &&
              (submission.salesOrderId ||
                submission.deliveryNoteId ||
                submission.salesperson ||
                submission.internalOrderId)
            ) {
              await tx.execute(sql`
                UPDATE voucher
                SET sales_order_id = ${submission.salesOrderId ?? null}::uuid,
                    delivery_note_id = ${submission.deliveryNoteId ?? null}::uuid,
                    salesperson = ${submission.salesperson ?? null},
                    internal_order_id = ${submission.internalOrderId ?? null}::uuid
                WHERE id = ${voucherId}::uuid
                  AND company_id = ${scope.companyId}::uuid
              `);
            }
            await syncVoucherStockLineDatesInTx(
              tx,
              scope.companyId,
              voucherId,
              submission,
            );
            return { voucherId };
          }
          const created = await createDraftVoucher(tx, input);
          if (
            draftCaps.hasPickupHydrationCols &&
            (submission.salesOrderId ||
              submission.deliveryNoteId ||
              submission.salesperson ||
              submission.internalOrderId)
          ) {
            await tx.execute(sql`
              UPDATE voucher
              SET sales_order_id = ${submission.salesOrderId ?? null}::uuid,
                  delivery_note_id = ${submission.deliveryNoteId ?? null}::uuid,
                  salesperson = ${submission.salesperson ?? null},
                  internal_order_id = ${submission.internalOrderId ?? null}::uuid
              WHERE id = ${created.voucher.id}::uuid
                AND company_id = ${scope.companyId}::uuid
            `);
          }
          await syncVoucherStockLineDatesInTx(
            tx,
            scope.companyId,
            created.voucher.id,
            submission,
          );
          return { voucherId: created.voucher.id };
        },
      );
    },

    async postRcmGstPayment(scope, input) {
      await assertCompanyWriteAllowed(scope.companyId);
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error(
          "[ensureCompanyMasters] lazy setup failed in postRcmGstPayment:",
          err,
        );
      }

      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const list = await accounts(tx, scope.companyId);
          const rcmPayableId = findLedgerByNameOrKey(list, "RCM Payable");
          const eclId = findLedgerByNameOrKey(
            list,
            "GST Electronic Cash Ledger",
          );
          const rcmDeferredId = findLedgerByNameOrKey(
            list,
            "RCM ITC Deferred",
            "input_tax_credit",
          );
          const inCgstId = findLedgerByNameOrKey(list, "Input CGST");
          const inSgstId = findLedgerByNameOrKey(list, "Input SGST");
          const inIgstId = findLedgerByNameOrKey(list, "Input IGST");
          const inCessId =
            findLedgerByNameOrKey(list, "Input Cess") ?? inIgstId;

          if (!rcmPayableId || !eclId || !rcmDeferredId) {
            throw new Error(
              "Missing RCM Payable, GST Electronic Cash Ledger, or RCM ITC Deferred ledger. Refresh company masters.",
            );
          }

          const heads: Array<{
            headLabel: "CGST" | "SGST" | "IGST" | "Cess";
            inputAccountId: string;
            amount: string;
          }> = [];
          if (input.cgst && inCgstId)
            heads.push({
              headLabel: "CGST",
              inputAccountId: inCgstId,
              amount: input.cgst,
            });
          if (input.sgst && inSgstId)
            heads.push({
              headLabel: "SGST",
              inputAccountId: inSgstId,
              amount: input.sgst,
            });
          if (input.igst && inIgstId)
            heads.push({
              headLabel: "IGST",
              inputAccountId: inIgstId,
              amount: input.igst,
            });
          if (input.cess && inCessId)
            heads.push({
              headLabel: "Cess",
              inputAccountId: inCessId,
              amount: input.cess,
            });

          const lines = buildRcmPaymentFlowLines({
            challanNo: input.challanNo,
            challanDate: input.challanDate,
            narration: input.narration,
            rcmPayableAccountId: rcmPayableId,
            electronicCashLedgerId: eclId,
            rcmItcDeferredAccountId: rcmDeferredId,
            heads,
            recognizeItc: input.recognizeItc,
          });

          const posted = await createAndPostVoucher(tx, {
            companyId: scope.companyId,
            userId: scope.userId,
            voucherType: "journal",
            date: input.date,
            narration:
              input.narration?.trim() ||
              `GST RCM Payment Challan ${input.challanNo}`,
            referenceNo: input.challanNo,
            referenceDate: input.challanDate,
            isReverseCharge: true,
            lines,
            stockLines: [],
          });

          await tx.execute(sql`
            UPDATE voucher
            SET voucher_subtype = 'gst_payment',
                challan_no = ${input.challanNo},
                challan_date = ${input.challanDate}::date,
                rcm_source_voucher_ids = ${JSON.stringify(input.rcmSourceVoucherIds ?? [])}::jsonb
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${posted.id}::uuid
          `);

          const totalPaid = formatMoney(
            [input.cgst, input.sgst, input.igst, input.cess].reduce(
              (s, v) => s.plus(new Decimal(v || "0")),
              new Decimal(0),
            ),
          );

          return {
            voucherId: posted.id,
            voucherNumber: posted.voucherNumber,
            totalPaid,
          };
        },
      );
    },

    async getTimeline(scope, voucherId) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx.execute<{
            created_at: string;
            action: string;
            voucher_number: string | null;
            total_amount: string | null;
            linked_id: string | null;
            comment_text: string | null;
          }>(sql`
          SELECT al.created_at::text AS created_at,
                 al.action,
                 v.voucher_number,
                 v.total_amount::text,
                 al.entity_id AS linked_id,
                 al.changes->>'comment' AS comment_text
          FROM audit_log al
          LEFT JOIN voucher v ON v.id::text = al.entity_id AND al.entity_type = 'voucher'
          WHERE al.company_id = ${scope.companyId}::uuid
            AND al.entity_type = 'voucher'
            AND (al.entity_id = ${voucherId}
                 OR al.changes->>'reversalOf' = ${voucherId}
                 OR al.changes->>'originalVoucherId' = ${voucherId})
          ORDER BY al.created_at, al.id
        `);
          const events: TimelineEvent[] = rows.map((r) => ({
            at: r.created_at,
            label:
              r.action === "COMMENT_VOUCHER" && r.comment_text
                ? `Comment: ${r.comment_text}`
                : (TIMELINE_LABELS[r.action] ?? r.action),
            voucherId: r.linked_id,
            voucherNumber: r.voucher_number,
            amount:
              r.action === "COMMENT_VOUCHER" || r.total_amount === null
                ? null
                : formatMoney(D(r.total_amount)),
          }));

          // v11 Phase 5 (S7): Ensure a Posted event is always visible on posted vouchers
          const hasPostedEvent = rows.some(
            (r) =>
              r.action === "POST_VOUCHER" ||
              r.action === "CREATE_AND_POST_VOUCHER",
          );
          if (!hasPostedEvent) {
            const vRows = await tx.execute<{
              status: string;
              voucher_number: string;
              total_amount: string;
              created_at: string;
              updated_at: string;
            }>(sql`
              SELECT status, voucher_number, total_amount::text,
                     created_at::text, updated_at::text
              FROM voucher
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${voucherId}::uuid
              LIMIT 1
            `);
            const v = vRows[0];
            if (v && v.status === "posted") {
              events.push({
                at: v.updated_at || v.created_at,
                label: TIMELINE_LABELS.POST_VOUCHER!,
                voucherId,
                voucherNumber: v.voucher_number,
                amount: formatMoney(D(v.total_amount)),
              });
            }
          }

          return events;
        },
      );
    },
  };
}

const TIMELINE_LABELS: Record<string, string> = {
  CREATE_VOUCHER_DRAFT: "Saved as a draft",
  UPDATE_VOUCHER_DRAFT: "Draft updated",
  CREATE_AND_POST_VOUCHER: "Posted to your books",
  POST_VOUCHER: "Posted to your books",
  REVERSE_VOUCHER: "Cancelled by reversal",
  CANCEL_VOUCHER: "Cancelled",
  AMEND_VOUCHER: "Amended",
  COMMENT_VOUCHER: "Comment added",
};

export * from "./document-engine";
export {
  generateVoucherEffectExplanation,
  getDocTypeCapabilities,
  resolvePaperCompanyHeader,
};
export {
  recordVoucherPayment,
  recordVoucherPaymentInTx,
  type RecordVoucherPaymentInput,
  type RecordVoucherPaymentResult,
  type VoucherPaymentMode,
} from "./voucher-payment";
export {
  ENTRY_FLOWS,
  FLOW_IDS,
  type EntryFlow,
  type FlowId,
  type FlowLine,
} from "./flows";
