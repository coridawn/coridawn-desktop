import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createDb, createSql, withTenantTx, ensureCompanyMasters } from "@indisoftpro/db";
import {
  createAndPostVoucher,
  createDraftVoucher,
  postVoucher,
  reverseVoucher,
  updateDraftVoucher,
  validateGstVoucherNumber,
  type CreateVoucherInput,
  type VoucherLineInput,
} from "@indisoftpro/kernel";
import { createTaxEngine } from "@indisoftpro/tax";
import {
  type IsoDate,
  type Money,
  type ReportScope,
  type StockMovement,
  type TaxEngine,
  type TaxResult,
} from "@indisoftpro/contracts";
import {
  cogsContraInTx,
  purchaseContraInTx,
  recordStockMovementInTx,
  reverseVoucherStockMovementsInTx,
} from "../stock/postings";
import { recordGstDocument } from "../gst/documents";
import { loadTaxRates } from "../gst/rates";
import {
  finalizePurchaseBillProcurementInTx,
  type PurchaseBillProcurementLink,
} from "../procurement";
import { loadOpenBills } from "../report-queries";
import {
  buildFlowLines,
  ENTRY_FLOWS,
  type BookEffect,
  isBalanced,
  type BuildFlowArgs,
  type EntryFlow,
  type FlowLine,
  type TaxComponent,
  isBlankFlowLine,
  resolveDefaultFlowLedger,
  resolveDiscountLedgerId,
} from "./flows";

type Tx = ReturnType<typeof createDb>;

const pgClient = createSql();
const WALK_IN_PARTY_ID = "walk-in";
const WALK_IN_PARTY_NAME = "Walk-in / Cash Customer";

export interface FlowAccount {
  id: string;
  name: string;
  isParty: boolean;
  partyType: string | null;
  reservedKey: string | null;
  nature: string | null;
  balance: Money;
  balanceType: string;
  creditPeriodDays: number | null;
  stateCode: string | null;
  gstin: string | null;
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
  phone?: string | null;
  email?: string | null;
  creditPeriodDays?: number | null;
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
  voucherNumber?: string;
  customVoucherNumber?: boolean;
  dueDate: IsoDate | null;
  creditPeriodDays: number | null;
  /** Prices in the lines already include GST. */
  taxInclusive?: boolean;
  documentDiscount?: string | null;
  roundOff?: string | null;
  confirmNegativeStock?: boolean;
  settlement?: {
    mode: "paid_full" | "partly_paid" | "on_credit";
    cashAccountId?: string | null;
    amount?: string | null;
    reference?: string | null;
  };
  items: FlowLine[];
  journal: Array<{ accountId: string; debit: string; credit: string }>;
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
    rate: string;
    amount: string;
    direction: "in" | "out";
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

function resolveWalkInParty(
  submission: FlowSubmission,
  list: FlowAccount[],
): FlowSubmission {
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
    options?: { draftVoucherId?: string },
  ): Promise<PostedFlow>;
  amendFlow(
    scope: ReportScope,
    originalVoucherId: string,
    submission: FlowSubmission,
  ): Promise<PostedFlow>;
  saveFlowDraft(
    scope: ReportScope,
    submission: FlowSubmission,
    voucherId?: string,
  ): Promise<{ voucherId: string }>;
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
    const rows = await tx.execute<{
      id: string;
      name: string;
      is_party: boolean;
      party_type: string | null;
      reserved_key: string | null;
      nature: string | null;
      balance: string;
      balance_type: string;
      credit_period_days: number | null;
      state_code: string | null;
      gstin: string | null;
    }>(sql`
      SELECT a.id,
             a.name,
             a.is_party,
             a.party_type,
             g.reserved_key,
             g.nature,
             COALESCE(b.net_balance, a.opening_balance, 0)::text AS balance,
             COALESCE(b.net_balance_type, a.opening_balance_type, 'Dr') AS balance_type,
             a.credit_period_days,
             a.state_code,
             a.gstin
      FROM account a
      LEFT JOIN account_group g ON g.id = a.account_group_id
      LEFT JOIN account_balance b ON b.account_id = a.id AND b.company_id = a.company_id
      WHERE a.company_id = ${companyId}
      ORDER BY a.name
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      isParty: r.is_party,
      partyType: r.party_type,
      reservedKey: r.reserved_key,
      nature: r.nature,
      balance: new Decimal(r.balance).toFixed(2),
      balanceType: r.balance_type,
      creditPeriodDays: r.credit_period_days,
      stateCode: r.state_code,
      gstin: r.gstin,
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
    const rows = await tx.execute<{ state_code: string | null; gstin: string | null }>(sql`
      SELECT state_code, gstin FROM company WHERE id = ${scope.companyId} LIMIT 1
    `);
    const companyState = rows[0]?.state_code ?? (rows[0]?.gstin?.slice(0, 2)) ?? "27";
    const partyState = party?.stateCode ?? (party?.gstin?.slice(0, 2)) ?? companyState;
    const documentType =
      flow.voucherType === "sales" ||
      flow.voucherType === "purchase" ||
      flow.voucherType === "credit_note" ||
      flow.voucherType === "debit_note"
        ? flow.voucherType
        : "sales";
    const engine =
      injectedTax ??
      createTaxEngine((companyId, ids) =>
        loadTaxRates((query) => tx.execute(query), companyId, ids),
      );

    // Document discount proportional allocation across lines
    const rawLines = submission.items.map((item) => {
      const lineNominal = new Decimal(item.quantity || "0")
        .times(item.rate || "0")
        .minus(item.discount || "0");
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
        taxableValue: (netTaxable.greaterThan(0) ? netTaxable : new Decimal(0)).toFixed(2),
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

    return engine.computeDocumentTax({
      companyId: scope.companyId,
      documentType,
      date: submission.date,
      supplierStateCode:
        flow.party === "supplier" ? partyState : companyState,
      recipientStateCode:
        flow.party === "customer" ? partyState : companyState,
      isTaxInclusive: submission.taxInclusive ?? false,
      lines,
      roundOffTo,
    });
  }

  function taxComponents(result: TaxResult, flow: EntryFlow): TaxComponent[] {
    const output = taxIsOutput(flow);
    const parts: Array<["cgst" | "sgst" | "igst" | "cess" | "roundOff", string]> = [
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

  function buildArgs(
    scope: ReportScope,
    submission: FlowSubmission,
    list: FlowAccount[],
    tax: TaxResult,
  ): BuildFlowArgs {
    const names = nameMap(list);
    const party = list.find((a) => a.id === submission.partyAccountId);
    const cash = list.find((a) => a.id === submission.cashAccountId);
    const to = list.find((a) => a.id === submission.toAccountId);
    const defaultPartyLabel =
      submission.partyAccountId === "walk-in"
        ? "Walk-in / Cash Customer"
        : submission.flow.party === "customer"
          ? "Customer Account"
          : submission.flow.party === "supplier"
            ? "Supplier Account"
            : "Party Account";
    return {
      flow: submission.flow,
      accounts: {
        partyAccountId: submission.partyAccountId,
        partyName: party?.name ?? defaultPartyLabel,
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
    };
  }

  function toVoucherInput(
    scope: ReportScope,
    submission: FlowSubmission,
    lines: VoucherLineInput[],
    list: FlowAccount[],
    mode: "draft" | "post" = "post",
  ): CreateVoucherInput {
    const partyName =
      list.find((a) => a.id === submission.partyAccountId)?.name ?? null;
    const defaultFlowLedgerId = resolveDefaultFlowLedger(
      list,
      submission.flow.id,
    );

    // Ensure every line carries a valid non-empty accountId from the company's ledger
    const sanitizedLines = lines.map((l) => {
      const resolvedAccountId = l.accountId || defaultFlowLedgerId || list[0]?.id || "";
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

    return {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: submission.flow.voucherType,
      date: submission.date,
      narration: submission.narration,
      partyName,
      referenceNo: submission.reference || null,
      voucherNumber: mode === "draft" ? "DRAFT" : explicitCustomNumber,
      customVoucherNumber: Boolean(explicitCustomNumber),
      isInvoice: submission.flow.createsBill,
      lines: sanitizedLines,
      stockLines: submission.stock.map((s) => ({
        stockItemId: s.stockItemId,
        stockItemName: s.stockItemName,
        godownId: s.godownId,
        godownName: s.godownName,
        quantity: s.quantity,
        billedQuantity: s.quantity,
        unitSymbol: s.unitSymbol,
        rate: s.rate,
        amount: s.amount,
        discount: "0.00",
      })),
    };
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
          `"${billName}" has only ${outstanding.toFixed(2)} outstanding, so ${amount.toFixed(2)} cannot be settled against it.`,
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
    if (!total.plus(rest).equals(new Decimal(submission.amount || "0"))) {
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
      billed: new Decimal(row.billed).toFixed(2),
      settled: new Decimal(row.settled).toFixed(2),
      outstanding: new Decimal(row.outstanding).toFixed(2),
    }));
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
  ): Promise<void> {
    if (submission.stock.length === 0) return;
    const rows = await tx.execute<{ id: string; stock_item_id: string | null }>(
      sql`
        SELECT id, stock_item_id FROM voucher_stock_line
        WHERE company_id = ${scope.companyId} AND voucher_id = ${voucherId}
        ORDER BY id
      `,
    );
    for (const [index, row] of rows.entries()) {
      const source = submission.stock[index];
      if (!source || !row.stock_item_id) continue;

      // Skip services — services do not have physical inventory movements
      const itemRows = await tx.execute<{ item_type: string | null }>(sql`
        SELECT item_type FROM stock_item
        WHERE company_id = ${scope.companyId} AND id = ${row.stock_item_id}::uuid
        LIMIT 1
      `);
      if (itemRows[0]?.item_type === "service") {
        continue;
      }

      const grnMatch = grnCoveredByItemIndex?.get(index);
      const fullQty = new Decimal(source.quantity);
      const effectiveQty = grnMatch
        ? Decimal.max(new Decimal(0), fullQty.minus(grnMatch.grnCoveredQty))
        : fullQty;
      if (effectiveQty.lte(0)) {
        continue;
      }

      const effectiveAmount = grnMatch
        ? effectiveQty.times(new Decimal(source.rate || "0")).toFixed(2)
        : source.amount;

      const movement: StockMovement = {
        companyId: scope.companyId,
        stockItemId: row.stock_item_id,
        godownId: source.godownId,
        voucherId,
        voucherLineId: null,
        direction: source.direction,
        quantity: effectiveQty.toFixed(4) as StockMovement["quantity"],
        rate: source.rate,
        amount: effectiveAmount as StockMovement["amount"],
        date: submission.date,
        idempotencyKey: `${voucherId}:${row.id}`,
      };
      await recordStockMovementInTx(tx, scope, movement, {
        inflowContraAccountId:
          movement.direction === "in"
            ? submission.flow.id === "sale-return"
              ? await cogsContraInTx(tx, scope)
              : await purchaseContraInTx(tx, scope.companyId, voucherId)
            : null,
        itemLabel: source.stockItemName,
        confirmNegativeStock: submission.confirmNegativeStock,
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
    if (flow.createsBill && flow.party === "supplier" && !submission.reference.trim()) {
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
        if (hasStockItems && !item.stockItemId) {
          throw new Error(
            `Line #${idx + 1} "${item.description || "Untitled"}" must be selected from your items or services catalog.`,
          );
        }
        const qty = new Decimal(item.quantity || "0");
        if (qty.lte(0)) {
          throw new Error(`Line #${idx + 1} quantity must be greater than zero.`);
        }
        const rate = new Decimal(item.rate || "0");
        if (rate.lt(0)) {
          throw new Error(`Line #${idx + 1} rate cannot be negative.`);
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
      console.error("[ensureCompanyMasters] lazy setup failed in postFlow:", err);
    }
    const { list, hasStockItems } = await withTenantTx(
      pgClient,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const accs = await accounts(tx, scope.companyId);
        const stockRows = await tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM stock_item WHERE company_id = ${scope.companyId}
        `);
        return { list: accs, hasStockItems: Number(stockRows[0]?.count ?? "0") > 0 };
      },
    );
    const submission = resolveWalkInParty(preparedSubmission, list);
    assertSubmittable(submission, list, hasStockItems);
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
    // Resolve missing godowns for outbound stock lines before inserting voucher_stock_line so
    // voucher details and stock_movement point to the actual warehouse holding stock (S-06).
    const resolvedStock = await Promise.all(
      submission.stock.map(async (s) => {
        if (s.godownId || s.direction !== "out") return s;
        const best = await tx.execute<{ godown_id: string; godown_name: string }>(sql`
          SELECT g.id::text AS godown_id, g.name AS godown_name
          FROM stock_movement m
          JOIN godown g ON g.id = m.godown_id
          WHERE m.company_id = ${scope.companyId}::uuid
            AND m.stock_item_id = ${s.stockItemId}::uuid
            AND m.occurred_on <= ${submission.date}
          GROUP BY g.id, g.name
          HAVING SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) > 0
          ORDER BY SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) DESC
          LIMIT 1
        `);
        if (best[0]) {
          return {
            ...s,
            godownId: best[0].godown_id,
            godownName: best[0].godown_name,
          };
        }
        return s;
      }),
    );
    const resolvedStockSubmission =
      resolvedStock.some((s, i) => s !== submission.stock[i])
        ? { ...submission, stock: resolvedStock }
        : submission;
    const autoBillRef =
      resolvedStockSubmission.flow.createsBill &&
      !resolvedStockSubmission.reference.trim();
    let effectiveSubmission = autoBillRef
      ? { ...resolvedStockSubmission, reference: "__AUTO_VOUCHER_NO__" }
      : resolvedStockSubmission;

    const tax = await computeTaxFor(tx, scope, effectiveSubmission, list);
    await assertAllocationsCovered(tx, scope, effectiveSubmission);
    const posting = buildFlowLines(
      buildArgs(scope, effectiveSubmission, list, tax),
    );
    if (!isBalanced(posting.lines)) {
      throw new Error(
        "This entry does not balance. Check the amounts on each line.",
      );
    }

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
          toVoucherInput(scope, effectiveSubmission, posting.lines, list, "post"),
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
          toVoucherInput(scope, effectiveSubmission, posting.lines, list, "post"),
        );
      }
    } else {
      voucher = await createAndPostVoucher(
        tx,
        toVoucherInput(scope, effectiveSubmission, posting.lines, list, "post"),
      );
    }

    if (options?.referenceId) {
      await tx.execute(sql`
        UPDATE voucher
        SET reference_id = ${options.referenceId}::uuid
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
      | Map<number, { grnLineId: string; grnCoveredQty: Decimal; grnRate: Decimal }>
      | undefined;
    if (
      effectiveSubmission.flow.id === "purchase" &&
      effectiveSubmission.procurement &&
      effectiveSubmission.procurement.lines.length > 0
    ) {
      const contraId = await purchaseContraInTx(tx, scope.companyId, voucher.id);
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

    await recordStock(tx, scope, voucher.id, effectiveSubmission, grnCoveredByItemIndex);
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
        items: effectiveSubmission.items.map((item) => ({
          key: item.key,
          stockItemId: item.stockItemId,
          quantity: item.quantity,
        })),
        tax,
      });
    }

    // S-07: Auto-settle paid_full / partly_paid sales & purchases, and default Walk-in cash sales
    // to immediate settlement so Walk-in / Cash Customer doesn't carry a phantom receivable.
    let receiptVoucherId: string | null = null;
    let receiptVoucherNumber: string | null = null;
    let settledAmount = "0.00";
    const partyAcc = list.find((a) => a.id === effectiveSubmission.partyAccountId);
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
      const invoiceTotal = new Decimal(posting.total || "0");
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
            (a) =>
              a.reservedKey !== null &&
              CASH_KEYS.includes(a.reservedKey),
          );

        const settleFlow = ENTRY_FLOWS.find(
          (f) =>
            f.id ===
            (effectiveSubmission.flow.id === "sale" ? "money-in" : "money-out"),
        );

        if (requestedCash && settleFlow && partyAcc) {
          const settleAmtStr = settleDec.toFixed(2);
          const raisedBillName = effectiveSubmission.reference.trim();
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
              effectiveSubmission.settlement?.reference || voucher.voucherNumber,
            dueDate: null,
            creditPeriodDays: null,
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
      unresolved: tax.unresolved,
      receiptVoucherId,
      receiptVoucherNumber,
      settledAmount,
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
        console.error("[ensureCompanyMasters] lazy setup failed in createParty:", err);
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
          const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO account (
            company_id, account_group_id, name, is_party, party_type,
            gstin, state_code, phone, email, credit_period_days, bill_wise_enabled
          ) VALUES (
            ${scope.companyId}, ${groupId}, ${name}, true, ${party.partyType},
            ${cleanGstin}, ${party.stateCode ?? null},
            ${party.phone ?? null}, ${party.email ?? null},
            ${party.creditPeriodDays ?? null}, true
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
          const resolvedSubmission = resolveWalkInParty(preparedSubmission, list);
          return computeTaxFor(tx, scope, resolvedSubmission, list);
        },
      );
    },

    async previewFlow(scope, submission) {
      const preparedSubmission = withoutBlankFlowLines(submission);
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error("[ensureCompanyMasters] lazy setup failed in previewFlow:", err);
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const list = await accounts(tx, scope.companyId);
          const resolvedSubmission = resolveWalkInParty(
            preparedSubmission,
            list,
          );
          const tax = await computeTaxFor(
            tx,
            scope,
            resolvedSubmission,
            list,
          );
          const posting = buildFlowLines(
            buildArgs(scope, resolvedSubmission, list, tax),
          );
          return {
            effects: posting.effect,
            lines: posting.lines,
            total: posting.total,
            tax,
          };
        },
      );
    },

    async postFlow(scope, rawSubmission, options) {
      const { submission, list } = await prepareValidatedSubmission(
        scope,
        rawSubmission,
      );
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          executePostInTx(tx, scope, list, submission, rawSubmission, {
            draftVoucherId: options?.draftVoucherId,
          }),
      );
    },

    async amendFlow(scope, originalVoucherId, rawSubmission) {
      const { submission, list } = await prepareValidatedSubmission(
        scope,
        rawSubmission,
      );
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const origRows = await tx.execute<{
            id: string;
            status: string;
            voucher_number: string;
          }>(sql`
            SELECT id::text, status, voucher_number
            FROM voucher
            WHERE id = ${originalVoucherId}::uuid
              AND company_id = ${scope.companyId}::uuid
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
          );

          await tx.execute(sql`
            UPDATE voucher
            SET status = 'amended', updated_at = NOW()
            WHERE id = ${originalVoucherId}::uuid
              AND company_id = ${scope.companyId}::uuid
          `);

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
            DELETE FROM gst_document_line
            WHERE company_id = ${scope.companyId}::uuid
              AND document_id IN (
                SELECT id FROM gst_document
                WHERE company_id = ${scope.companyId}::uuid
                  AND voucher_id = ${originalVoucherId}::uuid
              )
          `);
          await tx.execute(sql`
            DELETE FROM gst_document
            WHERE company_id = ${scope.companyId}::uuid
              AND voucher_id = ${originalVoucherId}::uuid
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
            INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
            VALUES (
              ${scope.companyId}::uuid,
              ${scope.userId},
              'AMEND_VOUCHER',
              'voucher',
              ${originalVoucherId}::text,
              ${JSON.stringify({
                originalVoucherId,
                amendedVoucherId: amended.voucherId,
              })}::jsonb
            )
          `);

          return amended;
        },
      );
    },

    async saveFlowDraft(scope, rawSubmission, voucherId) {
      const preparedSubmission = withoutBlankFlowLines(rawSubmission);
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error("[ensureCompanyMasters] lazy setup failed in saveFlowDraft:", err);
      }
      const list = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) => accounts(tx, scope.companyId),
      );
      const submission = resolveWalkInParty(preparedSubmission, list);
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const tax = await computeTaxFor(tx, scope, submission, list);
          const posting = buildFlowLines(
            buildArgs(scope, submission, list, tax),
          );
          const input = toVoucherInput(scope, submission, posting.lines, list, "draft");
          if (voucherId) {
            await updateDraftVoucher(tx, voucherId, input);
            return { voucherId };
          }
          const created = await createDraftVoucher(tx, input);
          return { voucherId: created.voucher.id };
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
          return rows.map((r) => ({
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
                : new Decimal(r.total_amount).toFixed(2),
          }));
        },
      );
    },
  };
}

const TIMELINE_LABELS: Record<string, string> = {
  CREATE_VOUCHER_DRAFT: "Saved as a draft",
  UPDATE_VOUCHER_DRAFT: "Draft updated",
  POST_VOUCHER: "Posted to your books",
  REVERSE_VOUCHER: "Cancelled by reversal",
  AMEND_VOUCHER: "Amended",
  COMMENT_VOUCHER: "Comment added",
};

export * from "./document-engine";
export { ENTRY_FLOWS, FLOW_IDS, type EntryFlow, type FlowId, type FlowLine } from "./flows";
