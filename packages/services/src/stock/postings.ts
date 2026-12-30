import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  formatQty,
  formatRate6,
  round2,
  convertUnitRatio,
} from "@coridawn/contracts/money";
import {
  ACCOUNT_GROUPS_SEED,
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";
import { createAndPostVoucher, currentIstIsoDate } from "@coridawn/kernel";
import { recordGstDocument } from "../gst/documents";
import type {
  IsoDate,
  Money,
  Quantity,
  ReportScope,
  StockMovement,
  StockEngine,
} from "@coridawn/contracts";
import { levelAtInTx } from "./valuation";
import { createStockValuation } from "./valuation";
import { splitAmountPaise } from "../cpc/split-rounding";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";

export interface StockJournalCostAllocInput {
  costCategoryId?: string | null;
  costCentreId: string;
  costCentreName: string;
  sharePercent?: string | null;
  amount?: string | null;
  postingType?: "REAL" | "STATISTICAL";
  source?: "user" | "rule" | "default" | "suggestion";
}

function scaleCostAllocationsToAmount(
  allocs: ReadonlyArray<StockJournalCostAllocInput> | undefined,
  targetAmount: string,
  profitCentreId?: string | null,
) {
  if (!allocs || allocs.length === 0) return [];
  const targetPaise = parseInt(
    D(targetAmount || "0")
      .times(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toString(),
    10,
  );
  if (targetPaise <= 0) return [];

  const weights = allocs.map((a, idx) => {
    const w =
      a.sharePercent && D(a.sharePercent).gt(0)
        ? D(a.sharePercent)
        : a.amount && D(a.amount).gt(0)
          ? D(a.amount)
          : D(1);
    return {
      costCentreId: a.costCentreId,
      costCentreName: a.costCentreName,
      weight: w.toString(),
      sortOrder: idx,
    };
  });
  const splitResults = splitAmountPaise(targetPaise, weights);
  return allocs.map((a, idx) => {
    const res = splitResults[idx]!;
    return {
      costCategoryId: a.costCategoryId ?? null,
      costCentreId: a.costCentreId,
      costCentreName: a.costCentreName,
      amount: res.amount,
      amountPaise: res.amountPaise,
      sharePercent: res.sharePercent,
      shareBasis: "derived" as const,
      source: a.source ?? ("rule" as const),
      postingType: a.postingType ?? ("REAL" as const),
      profitCentreId: profitCentreId ?? null,
    };
  });
}

ensureMoneyDecimalConfig();

const pgClient = createSql();

type Tx = ReturnType<typeof createDb>;

/** Ledger accounts the perpetual stock posting needs, created on first use. */
const STOCK_LEDGERS = [
  {
    key: "stock_account_id",
    name: "Stock-in-hand",
    group: "stock_in_hand",
  },
  {
    key: "cogs_account_id",
    name: "Cost of goods sold",
    group: "direct_expenses",
  },
  {
    key: "opening_account_id",
    name: "Stock opening",
    group: "capital_account",
  },
  {
    key: "difference_account_id",
    name: "Stock differences",
    group: "indirect_expenses",
  },
  {
    key: "ppv_account_id",
    name: "Purchase Price Variance",
    group: "direct_expenses",
  },
  {
    key: "grir_account_id",
    name: "GRN Accrual",
    group: "current_liabilities",
  },
] as const;

function money(value: Decimal): Money {
  return formatMoney(value) as Money;
}

function rate6(value: Decimal): string {
  return formatRate6(value);
}

export type UnknownCostPolicy =
  "provisional" | "block" | "last_purchase_cost" | "standard_cost";

interface Provisioned {
  stockAccountId: string;
  cogsAccountId: string;
  openingAccountId: string;
  differenceAccountId: string;
  ppvAccountId: string;
  grirAccountId: string;
  inventoryAccountingMode: "perpetual" | "periodic";
  negativeStock: "block" | "warn" | "allow";
  unknownCostPolicy: UnknownCostPolicy;
}

export interface ItemLedgers {
  stockAccountId: string;
  cogsAccountId: string;
  adjustmentAccountId: string;
  ppvAccountId: string;
  grirAccountId: string;
}

type Row = {
  company_id: string;
  stock_account_id: string | null;
  cogs_account_id: string | null;
  opening_account_id: string | null;
  difference_account_id: string | null;
  ppv_account_id: string | null;
  grir_account_id: string | null;
  inventory_accounting_mode: string | null;
  negative_stock: "block" | "warn" | "allow";
  unknown_cost_policy?: string | null;
};

async function ensureAccountGroup(
  tx: Tx,
  companyId: string,
  reservedKey: string,
  ancestors = new Set<string>(),
): Promise<string> {
  const existing = await tx.execute<{ id: string }>(sql`
    SELECT id FROM account_group
    WHERE company_id = ${companyId}::uuid AND reserved_key = ${reservedKey}
    LIMIT 1
  `);
  if (existing[0]) return existing[0].id;

  const seed = ACCOUNT_GROUPS_SEED.find(
    (group) => group.reservedKey === reservedKey,
  );
  if (!seed) {
    throw new Error(
      `The ${reservedKey} account group has no system definition.`,
    );
  }
  if (ancestors.has(reservedKey)) {
    throw new Error(`The ${reservedKey} account group has a circular parent.`);
  }

  const nextAncestors = new Set(ancestors).add(reservedKey);
  const parentId = seed.parentReservedKey
    ? await ensureAccountGroup(
        tx,
        companyId,
        seed.parentReservedKey,
        nextAncestors,
      )
    : null;

  const matching = await tx.execute<{ id: string }>(sql`
    SELECT id FROM account_group
    WHERE company_id = ${companyId}::uuid
      AND name = ${seed.name}
      AND is_predefined = true
      AND reserved_key IS NULL
    ORDER BY created_at
    LIMIT 1
  `);
  if (matching[0]) {
    const claimed = await tx.execute<{ id: string }>(sql`
      UPDATE account_group
      SET reserved_key = ${seed.reservedKey}
      WHERE company_id = ${companyId}::uuid
        AND id = ${matching[0].id}::uuid
        AND reserved_key IS NULL
      RETURNING id
    `);
    if (claimed[0]) return claimed[0].id;

    const winner = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group
      WHERE company_id = ${companyId}::uuid
        AND reserved_key = ${seed.reservedKey}
      LIMIT 1
    `);
    if (winner[0]) return winner[0].id;
  }

  const created = await tx.execute<{ id: string }>(sql`
    INSERT INTO account_group (
      company_id, name, nature, normal_balance, parent_id,
      is_predefined, is_primary, reserved_key, sort_order
    )
    VALUES (
      ${companyId}::uuid, ${seed.name}, ${seed.nature}, ${seed.normalBalance},
      ${parentId ? sql`${parentId}::uuid` : sql`NULL`},
      true, ${seed.isPrimary}, ${seed.reservedKey}, ${seed.sortOrder}
    )
    ON CONFLICT (company_id, reserved_key)
      WHERE reserved_key IS NOT NULL
      DO NOTHING
    RETURNING id
  `);
  if (created[0]) return created[0].id;

  const winner = await tx.execute<{ id: string }>(sql`
    SELECT id FROM account_group
    WHERE company_id = ${companyId}::uuid
      AND reserved_key = ${seed.reservedKey}
    LIMIT 1
  `);
  if (!winner[0]) {
    throw new Error(
      `The ${seed.reservedKey} account group could not be created.`,
    );
  }
  return winner[0].id;
}

async function provision(tx: Tx, scope: ReportScope): Promise<Provisioned> {
  const existing = await tx.execute<Row>(sql`
    SELECT company_id, stock_account_id, cogs_account_id, opening_account_id,
           difference_account_id, ppv_account_id, grir_account_id,
           COALESCE(inventory_accounting_mode, 'perpetual') AS inventory_accounting_mode,
           negative_stock, unknown_cost_policy
    FROM stock_config
    WHERE company_id = ${scope.companyId}::uuid
    LIMIT 1
  `);
  const found = existing[0];
  const mode: "perpetual" | "periodic" =
    found?.inventory_accounting_mode === "periodic" ? "periodic" : "perpetual";
  if (
    found?.stock_account_id &&
    found.cogs_account_id &&
    found.opening_account_id &&
    found.difference_account_id &&
    found.ppv_account_id &&
    found.grir_account_id
  ) {
    const unknownCostPolicy: UnknownCostPolicy =
      found.unknown_cost_policy === "block" ||
      found.unknown_cost_policy === "last_purchase_cost" ||
      found.unknown_cost_policy === "standard_cost" ||
      found.unknown_cost_policy === "provisional"
        ? found.unknown_cost_policy
        : "provisional";
    return {
      stockAccountId: found.stock_account_id,
      cogsAccountId: found.cogs_account_id,
      openingAccountId: found.opening_account_id,
      differenceAccountId: found.difference_account_id,
      ppvAccountId: found.ppv_account_id,
      grirAccountId: found.grir_account_id,
      inventoryAccountingMode: mode,
      negativeStock: found.negative_stock,
      unknownCostPolicy,
    };
  }

  const ids: Partial<Record<(typeof STOCK_LEDGERS)[number]["key"], string>> =
    {};
  if (found?.stock_account_id) ids.stock_account_id = found.stock_account_id;
  if (found?.cogs_account_id) ids.cogs_account_id = found.cogs_account_id;
  if (found?.opening_account_id)
    ids.opening_account_id = found.opening_account_id;
  if (found?.difference_account_id)
    ids.difference_account_id = found.difference_account_id;
  if (found?.ppv_account_id) ids.ppv_account_id = found.ppv_account_id;
  if (found?.grir_account_id) ids.grir_account_id = found.grir_account_id;

  for (const ledger of STOCK_LEDGERS) {
    if (ids[ledger.key]) continue;
    const groupId = await ensureAccountGroup(tx, scope.companyId, ledger.group);
    const named = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account
      WHERE company_id = ${scope.companyId}::uuid AND LOWER(name) = LOWER(${ledger.name})
      LIMIT 1
    `);
    if (named[0]) {
      ids[ledger.key] = named[0].id;
      continue;
    }
    const created = await tx.execute<{ id: string }>(sql`
      INSERT INTO account (company_id, account_group_id, name, is_system, is_predefined)
      VALUES (${scope.companyId}::uuid, ${groupId}::uuid, ${ledger.name},
              true, false)
      RETURNING id
    `);
    const row = created[0];
    if (!row) throw new Error(`${ledger.name} could not be created.`);
    ids[ledger.key] = row.id;
  }

  const stockAccountId = ids.stock_account_id;
  const cogsAccountId = ids.cogs_account_id;
  const openingAccountId = ids.opening_account_id;
  const differenceAccountId = ids.difference_account_id;
  const ppvAccountId = ids.ppv_account_id;
  const grirAccountId = ids.grir_account_id;
  if (
    !stockAccountId ||
    !cogsAccountId ||
    !openingAccountId ||
    !differenceAccountId ||
    !ppvAccountId ||
    !grirAccountId
  ) {
    throw new Error("The stock ledgers could not be provisioned.");
  }

  await tx.execute(sql`
    INSERT INTO stock_config (company_id, stock_account_id, cogs_account_id,
                              opening_account_id, difference_account_id,
                              ppv_account_id, grir_account_id)
    VALUES (${scope.companyId}::uuid, ${stockAccountId}::uuid,
            ${cogsAccountId}::uuid, ${openingAccountId}::uuid,
            ${differenceAccountId}::uuid, ${ppvAccountId}::uuid,
            ${grirAccountId}::uuid)
    ON CONFLICT (company_id) DO UPDATE
      SET stock_account_id = EXCLUDED.stock_account_id,
          cogs_account_id = EXCLUDED.cogs_account_id,
          opening_account_id = EXCLUDED.opening_account_id,
          difference_account_id = EXCLUDED.difference_account_id,
          ppv_account_id = COALESCE(stock_config.ppv_account_id, EXCLUDED.ppv_account_id),
          grir_account_id = COALESCE(stock_config.grir_account_id, EXCLUDED.grir_account_id),
          updated_at = NOW()
  `);

  const rawPolicyRow = await tx.execute<{
    unknown_cost_policy?: string | null;
  }>(sql`
    SELECT unknown_cost_policy FROM stock_config
    WHERE company_id = ${scope.companyId}::uuid
    LIMIT 1
  `);
  const rawUnknownPolicy = rawPolicyRow[0]?.unknown_cost_policy;
  const unknownCostPolicy: UnknownCostPolicy =
    rawUnknownPolicy === "block" ||
    rawUnknownPolicy === "last_purchase_cost" ||
    rawUnknownPolicy === "standard_cost" ||
    rawUnknownPolicy === "provisional"
      ? rawUnknownPolicy
      : "provisional";

  return {
    stockAccountId,
    cogsAccountId,
    openingAccountId,
    differenceAccountId,
    ppvAccountId,
    grirAccountId,
    inventoryAccountingMode: mode,
    negativeStock: found?.negative_stock ?? "warn",
    unknownCostPolicy,
  };
}

/**
 * Resolves effective GL ledgers for a stock item in order:
 * stock_item overrides -> stock_group overrides -> company stock_config defaults.
 */
export async function resolveItemLedgersInTx(
  tx: Tx,
  scope: ReportScope,
  stockItemId: string,
  config?: Provisioned,
): Promise<ItemLedgers> {
  const base = config ?? (await provision(tx, scope));
  const rows = await tx.execute<{
    stock_account_id: string | null;
    cogs_account_id: string | null;
    adjustment_account_id: string | null;
    ppv_account_id: string | null;
    grir_account_id: string | null;
  }>(sql`
    SELECT COALESCE(si.stock_account_id, si.asset_account_id, sg.stock_account_id)::text AS stock_account_id,
           COALESCE(si.cogs_account_id, sg.cogs_account_id)::text AS cogs_account_id,
           COALESCE(si.adjustment_account_id, sg.adjustment_account_id)::text AS adjustment_account_id,
           COALESCE(si.ppv_account_id, sg.ppv_account_id)::text AS ppv_account_id,
           COALESCE(si.grir_account_id, sg.grir_account_id)::text AS grir_account_id
    FROM stock_item si
    LEFT JOIN stock_group sg
      ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
    WHERE si.company_id = ${scope.companyId}::uuid
      AND si.id = ${stockItemId}::uuid
    LIMIT 1
  `);
  const row = rows[0];
  return {
    stockAccountId: row?.stock_account_id ?? base.stockAccountId,
    cogsAccountId: row?.cogs_account_id ?? base.cogsAccountId,
    adjustmentAccountId: row?.adjustment_account_id ?? base.differenceAccountId,
    ppvAccountId: row?.ppv_account_id ?? base.ppvAccountId,
    grirAccountId: row?.grir_account_id ?? base.grirAccountId,
  };
}

async function resolveOpeningContraAccountInTx(
  tx: Tx,
  scope: ReportScope,
  stockAccountId: string,
  config: Provisioned,
): Promise<{
  contraAccountId: string;
  hasImportedGlOpening: boolean;
  glOpeningBalance: Decimal;
}> {
  const accRows = await tx.execute<{
    opening_balance: string | null;
    opening_balance_type: string | null;
  }>(sql`
    SELECT opening_balance::text, opening_balance_type
    FROM account
    WHERE company_id = ${scope.companyId}::uuid
      AND id = ${stockAccountId}::uuid
    LIMIT 1
  `);
  const ob = new Decimal(accRows[0]?.opening_balance ?? "0");
  const signedOb = accRows[0]?.opening_balance_type === "Cr" ? ob.neg() : ob;
  if (signedOb.isZero()) {
    return {
      contraAccountId: config.openingAccountId,
      hasImportedGlOpening: false,
      glOpeningBalance: new Decimal(0),
    };
  }
  const grpId = await ensureAccountGroup(
    tx,
    scope.companyId,
    "reserves_surplus",
  );
  const revalRows = await tx.execute<{ id: string }>(sql`
    SELECT id::text AS id
    FROM account
    WHERE company_id = ${scope.companyId}::uuid
      AND LOWER(name) = 'opening stock revaluation difference'
    LIMIT 1
  `);
  if (revalRows[0]?.id) {
    return {
      contraAccountId: revalRows[0].id,
      hasImportedGlOpening: true,
      glOpeningBalance: signedOb,
    };
  }
  const created = await tx.execute<{ id: string }>(sql`
    INSERT INTO account (company_id, account_group_id, name, is_system, is_predefined)
    VALUES (${scope.companyId}::uuid, ${grpId}::uuid,
            'Opening Stock Revaluation Difference', true, false)
    RETURNING id::text AS id
  `);
  return {
    contraAccountId: created[0]?.id ?? config.openingAccountId,
    hasImportedGlOpening: true,
    glOpeningBalance: signedOb,
  };
}

/** Every stock ledger effect is an ordinary journal posted through the kernel. */
export async function postStockJournal(
  tx: Tx,
  scope: ReportScope,
  date: IsoDate,
  debitAccountId: string,
  creditAccountId: string,
  amount: Money,
  narration: string,
  options?: {
    profitCentreId?: string | null;
    profitCentreSource?: "user" | "rule" | "default" | "suggestion" | null;
    costCentreAllocations?: StockJournalCostAllocInput[];
    assignCreditLineAnalysis?: boolean;
    referenceId?: string | null;
    voucherSubtype?: string | null;
    godownId?: string | null;
    internalOrderId?: string | null;
  },
): Promise<string> {
  if (new Decimal(amount).isZero()) return "";
  const scaledAllocs = scaleCostAllocationsToAmount(
    options?.costCentreAllocations,
    amount,
    options?.profitCentreId ?? null,
  );
  const voucher = await createAndPostVoucher(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    voucherType: "journal",
    date,
    narration,
    isInvoice: false,
    referenceId: options?.referenceId ?? null,
    voucherSubtype: options?.voucherSubtype ?? null,
    defaultProfitCentreId: options?.profitCentreId ?? null,
    lines: [
      {
        accountId: debitAccountId,
        debit: amount,
        credit: "0.00",
        narration,
        godownId: options?.godownId ?? null,
        internalOrderId: options?.internalOrderId ?? null,
        profitCentreId: options?.assignCreditLineAnalysis
          ? null
          : (options?.profitCentreId ?? null),
        profitCentreSource: options?.assignCreditLineAnalysis
          ? null
          : (options?.profitCentreSource ?? null),
        costCentreAllocations: options?.assignCreditLineAnalysis
          ? []
          : scaledAllocs,
      },
      {
        accountId: creditAccountId,
        debit: "0.00",
        credit: amount,
        narration,
        godownId: options?.godownId ?? null,
        internalOrderId: options?.internalOrderId ?? null,
        profitCentreId: options?.assignCreditLineAnalysis
          ? (options?.profitCentreId ?? null)
          : null,
        profitCentreSource: options?.assignCreditLineAnalysis
          ? (options?.profitCentreSource ?? null)
          : null,
        costCentreAllocations: options?.assignCreditLineAnalysis
          ? scaledAllocs
          : [],
      },
    ],
  });
  if (options?.referenceId || options?.voucherSubtype) {
    await tx.execute(sql`
      UPDATE voucher
      SET reference_id = COALESCE(${options.referenceId ?? null}::uuid, reference_id),
          source_voucher_id = COALESCE(
            (SELECT src.id FROM voucher src WHERE src.id = ${options.referenceId ?? null}::uuid AND src.company_id = ${scope.companyId}::uuid),
            source_voucher_id
          ),
          voucher_subtype = COALESCE(${options.voucherSubtype ?? null}, voucher_subtype)
      WHERE id = ${voucher.id}::uuid AND company_id = ${scope.companyId}::uuid
    `);
  }
  return voucher.voucherNumber;
}

interface MovementSeed {
  stockItemId: string;
  godownId: string | null;
  direction: "in" | "out";
  kind: "document" | "opening" | "transfer" | "count";
  quantity: Quantity;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  /** Rate the movement is recorded at; issues are re-priced by the caller. */
  rate: string;
  value: Money;
  occurredOn: IsoDate;
  voucherId: string | null;
  deliveryNoteId?: string | null;
  batchName?: string | null;
  serialNumber?: string | null;
  manufacturingDate?: IsoDate | null;
  expiryDate?: IsoDate | null;
  idempotencyKey: string;
  purchaseOrderId?: string | null;
  grnId?: string | null;
  referenceNote?: string | null;
  isProvisionalCost?: boolean;
  provisionalCostSource?: string | null;
  isInterGstinTransfer?: boolean;
  taxableTransfer?: boolean;
  sourceGstin?: string | null;
  destGstin?: string | null;
}

async function insertValuationEventInTx(
  tx: Tx,
  companyId: string,
  event: {
    stockItemId: string;
    godownId: string | null;
    movementId: string | null;
    occurredOn: IsoDate;
    seqOrder: number;
    eventKind:
      | "opening"
      | "document"
      | "transfer"
      | "count"
      | "reval"
      | "negative_variance";
    direction: "in" | "out";
    quantity: string;
    unitCost: string;
    value: Money;
    runningQty: string;
    runningValue: Money;
    costVariance?: Money;
    layerRef?: string | null;
    replayGeneration?: number;
    idempotencyKey: string;
  },
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO stock_valuation_event (
      company_id, stock_item_id, godown_id, movement_id, occurred_on,
      seq_order, event_kind, direction, quantity, unit_cost, value,
      running_qty, running_value, cost_variance, layer_ref,
      replay_generation, idempotency_key
    ) VALUES (
      ${companyId}::uuid,
      ${event.stockItemId}::uuid,
      ${event.godownId ? sql`${event.godownId}::uuid` : sql`NULL`},
      ${event.movementId ? sql`${event.movementId}::uuid` : sql`NULL`},
      ${event.occurredOn}::date,
      ${event.seqOrder},
      ${event.eventKind},
      ${event.direction},
      ${event.quantity}::numeric,
      ${event.unitCost}::numeric,
      ${event.value}::numeric,
      ${event.runningQty}::numeric,
      ${event.runningValue}::numeric,
      ${event.costVariance ?? "0.00"}::numeric,
      ${event.layerRef ?? null},
      ${event.replayGeneration ?? 1},
      ${event.idempotencyKey}
    )
    ON CONFLICT (company_id, idempotency_key) DO UPDATE
      SET running_qty = EXCLUDED.running_qty,
          running_value = EXCLUDED.running_value,
          cost_variance = EXCLUDED.cost_variance,
          unit_cost = EXCLUDED.unit_cost,
          seq_order = EXCLUDED.seq_order,
          replay_generation = EXCLUDED.replay_generation
  `);
}

async function insertMovement(
  tx: Tx,
  companyId: string,
  seed: MovementSeed,
): Promise<boolean> {
  const convFactor =
    seed.conversionFactor && D(seed.conversionFactor).gt(0)
      ? seed.conversionFactor
      : "1.000000";
  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO stock_movement (company_id, stock_item_id, godown_id, direction,
                                kind, quantity, entered_qty, entered_unit_id,
                                entered_unit_symbol, conversion_factor, base_qty,
                                rate_per_entered_unit, rate, value, occurred_on,
                                voucher_id, purchase_order_id, grn_id,
                                delivery_note_id, batch_name, serial_number,
                                manufacturing_date, expiry_date,
                                reference_note, is_provisional_cost,
                                provisional_cost_source, is_inter_gstin_transfer,
                                taxable_transfer, source_gstin, dest_gstin,
                                idempotency_key)
    VALUES (${companyId}::uuid, ${seed.stockItemId}::uuid,
            ${seed.godownId ? sql`${seed.godownId}::uuid` : sql`NULL`},
            ${seed.direction}, ${seed.kind}, ${seed.quantity}::numeric,
            ${seed.enteredQty ? sql`${seed.enteredQty}::numeric` : sql`${seed.quantity}::numeric`},
            ${seed.enteredUnitId ? sql`${seed.enteredUnitId}::uuid` : sql`NULL`},
            ${seed.enteredUnitSymbol ?? null},
            ${convFactor}::numeric,
            ${seed.baseQty ? sql`${seed.baseQty}::numeric` : sql`${seed.quantity}::numeric`},
            ${seed.ratePerEnteredUnit ? sql`${seed.ratePerEnteredUnit}::numeric` : sql`${seed.rate}::numeric`},
            ${seed.rate}::numeric, ${seed.value}::numeric, ${seed.occurredOn},
            ${seed.voucherId ? sql`${seed.voucherId}::uuid` : sql`NULL`},
            ${seed.purchaseOrderId ? sql`${seed.purchaseOrderId}::uuid` : sql`NULL`},
            ${seed.grnId ? sql`${seed.grnId}::uuid` : sql`NULL`},
            ${seed.deliveryNoteId ? sql`${seed.deliveryNoteId}::uuid` : sql`NULL`},
            ${seed.batchName ?? null},
            ${seed.serialNumber ?? null},
            ${seed.manufacturingDate ? sql`${seed.manufacturingDate}::date` : sql`NULL`},
            ${seed.expiryDate ? sql`${seed.expiryDate}::date` : sql`NULL`},
            ${seed.referenceNote ?? null},
            ${Boolean(seed.isProvisionalCost)},
            ${seed.provisionalCostSource ?? null},
            ${Boolean(seed.isInterGstinTransfer)},
            ${Boolean(seed.taxableTransfer)},
            ${seed.sourceGstin ?? null},
            ${seed.destGstin ?? null},
            ${seed.idempotencyKey})
    ON CONFLICT (company_id, idempotency_key) DO NOTHING
    RETURNING id::text AS id
  `);
  const row = inserted[0];
  if (!row) return false;
  const eventKind = seed.idempotencyKey.startsWith("reval:")
    ? "reval"
    : seed.idempotencyKey.startsWith("negvar:")
      ? "negative_variance"
      : seed.kind;
  await insertValuationEventInTx(tx, companyId, {
    stockItemId: seed.stockItemId,
    godownId: seed.godownId,
    movementId: row.id,
    occurredOn: seed.occurredOn,
    seqOrder: 0,
    eventKind,
    direction: seed.direction,
    quantity: seed.quantity,
    unitCost: seed.rate,
    value: seed.value,
    runningQty: "0.0000",
    runningValue: "0.00",
    idempotencyKey: `evt:${seed.idempotencyKey}`,
  });
  return true;
}

export async function assertGodownAllowsDirectPostingInTx(
  tx: Tx,
  companyId: string,
  godownId: string | null | undefined,
): Promise<void> {
  if (!godownId) return;
  const rows = await tx.execute<{
    id: string;
    name: string;
    allow_direct_stock: boolean;
    is_active: boolean;
  }>(sql`
    SELECT id::text, name,
           COALESCE(allow_direct_stock, true) AS allow_direct_stock,
           COALESCE(is_active, true) AS is_active
    FROM godown
    WHERE company_id = ${companyId}::uuid
      AND id = ${godownId}::uuid
    LIMIT 1
  `);
  const gd = rows[0];
  if (!gd) {
    throw new Error("Selected godown does not belong to this company.");
  }
  if (!gd.is_active) {
    throw new Error(
      `Godown "${gd.name}" is inactive/archived and cannot accept stock movements.`,
    );
  }
  if (!gd.allow_direct_stock) {
    throw new Error(
      `Godown "${gd.name}" is a container/grouping godown (allow_direct_stock = false). Select a child sub-godown instead.`,
    );
  }
}

async function resolveBestOutboundGodownId(
  tx: Tx,
  companyId: string,
  stockItemId: string,
  requestedGodownId: string | null,
  occurredOn: IsoDate,
): Promise<string | null> {
  if (requestedGodownId) return requestedGodownId;
  const candidates = await tx.execute<{
    godown_id: string | null;
    net_qty: string;
  }>(sql`
    SELECT m.godown_id::text,
           SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END)::text AS net_qty
    FROM stock_movement m
    JOIN godown g ON g.id = m.godown_id AND g.company_id = m.company_id
    WHERE m.company_id = ${companyId}::uuid
      AND m.stock_item_id = ${stockItemId}::uuid
      AND m.occurred_on <= ${occurredOn}
      AND m.godown_id IS NOT NULL
      AND COALESCE(g.allow_direct_stock, true) = true
      AND COALESCE(g.is_active, true) = true
      AND COALESCE(g.include_in_available_stock, true) = true
    GROUP BY m.godown_id
    HAVING SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) > 0
    ORDER BY SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) DESC
    LIMIT 1
  `);
  if (candidates[0]?.godown_id) return candidates[0].godown_id;

  const mainGodowns = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM godown
    WHERE company_id = ${companyId}::uuid
      AND COALESCE(allow_direct_stock, true) = true
      AND COALESCE(is_active, true) = true
    ORDER BY COALESCE(is_default, false) DESC,
             CASE WHEN lower(name) LIKE '%main%' THEN 0 ELSE 1 END,
             created_at ASC
    LIMIT 1
  `);
  return mainGodowns[0]?.id ?? null;
}

async function computeLayerCostInTx(
  tx: Tx,
  companyId: string,
  stockItemId: string,
  godownId: string | null,
  occurredOn: IsoDate,
  issueQty: Decimal,
  fallbackRate: Decimal,
  mode: "fifo" | "fefo",
): Promise<{ rate: Decimal; totalValue: Decimal }> {
  const godownClause =
    godownId === null
      ? sql`AND godown_id IS NULL`
      : sql`AND godown_id = ${godownId}::uuid`;
  const orderClause =
    mode === "fefo"
      ? sql`ORDER BY expiry_date ASC NULLS LAST, occurred_on ASC, created_at ASC, id ASC`
      : sql`ORDER BY occurred_on ASC, created_at ASC, id ASC`;
  const rows = await tx.execute<{
    direction: "in" | "out";
    quantity: string;
    value: string;
    expiry_date: string | null;
  }>(sql`
    SELECT direction, quantity::text, value::text, expiry_date::text
    FROM stock_movement
    WHERE company_id = ${companyId}::uuid
      AND stock_item_id = ${stockItemId}::uuid
      AND occurred_on <= ${occurredOn}
      ${godownClause}
    ${orderClause}
  `);

  const layers: Array<{
    remainingQty: Decimal;
    unitRate: Decimal;
    remainingVal: Decimal;
    expiryDate: string | null;
  }> = [];

  for (const r of rows) {
    const q = D(r.quantity || "0");
    const v = D(r.value || "0");
    if (r.direction === "in") {
      if (q.gt(0)) {
        layers.push({
          remainingQty: q,
          unitRate: v.div(q),
          remainingVal: v,
          expiryDate: r.expiry_date,
        });
      } else if (!v.isZero() && layers.length > 0) {
        const openQty = layers.reduce((s, l) => s.plus(l.remainingQty), D(0));
        if (openQty.gt(0)) {
          for (const layer of layers) {
            if (layer.remainingQty.lte(0)) continue;
            const addVal = v.times(layer.remainingQty).div(openQty);
            layer.remainingVal = layer.remainingVal.plus(addVal);
            layer.unitRate = layer.remainingVal.div(layer.remainingQty);
          }
        }
      }
    } else {
      let rem = q;
      for (const layer of layers) {
        if (rem.lte(0)) break;
        if (layer.remainingQty.lte(0)) continue;
        const take = Decimal.min(rem, layer.remainingQty);
        if (take.equals(layer.remainingQty)) {
          layer.remainingQty = D(0);
          layer.remainingVal = D(0);
        } else {
          const takenVal = round2(
            layer.remainingVal.times(take).div(layer.remainingQty),
          );
          layer.remainingQty = layer.remainingQty.minus(take);
          layer.remainingVal = layer.remainingVal.minus(takenVal);
        }
        rem = rem.minus(take);
      }
    }
  }

  let remToIssue = issueQty;
  let totalVal = D(0);
  for (const layer of layers) {
    if (remToIssue.lte(0)) break;
    if (layer.remainingQty.lte(0)) continue;
    const take = Decimal.min(remToIssue, layer.remainingQty);
    const takeVal = take.equals(layer.remainingQty)
      ? layer.remainingVal
      : round2(layer.remainingVal.times(take).div(layer.remainingQty));
    totalVal = totalVal.plus(takeVal);
    remToIssue = remToIssue.minus(take);
  }
  if (remToIssue.gt(0)) {
    const lastRate =
      [...layers].reverse().find((l) => l.unitRate.gt(0))?.unitRate ??
      fallbackRate;
    totalVal = totalVal.plus(remToIssue.times(lastRate));
  }
  const roundedTotal = round2(totalVal);
  const avgRate = issueQty.gt(0) ? roundedTotal.div(issueQty) : fallbackRate;
  return { rate: avgRate, totalValue: roundedTotal };
}

/**
 * Cost of an issue: respects `weighted_average`, `fifo`, and `fefo`, enforces
 * exact exhaustion on WAvg full issue (ending value = 0.00), and honors
 * tenant `unknown_cost_policy` when cost is missing.
 */
export async function issueRate(
  tx: Tx,
  companyId: string,
  stockItemId: string,
  godownId: string | null,
  occurredOn: IsoDate,
  requestedQty?: Decimal,
  unknownCostPolicy: UnknownCostPolicy = "provisional",
): Promise<{
  rate: Decimal;
  quantity: Decimal;
  totalValue?: Decimal;
  allowNegativeStock: boolean;
  isProvisionalCost?: boolean;
  provisionalCostSource?: string | null;
}> {
  const itemMeta = await tx.execute<{
    valuation_method: string | null;
    allow_negative_stock: boolean | null;
    standard_cost: string | null;
    opening_rate: string | null;
  }>(sql`
    SELECT valuation_method, allow_negative_stock,
           standard_cost::text, opening_rate::text
    FROM stock_item
    WHERE company_id = ${companyId}::uuid AND id = ${stockItemId}::uuid
    LIMIT 1
  `);
  const valuationMethod = itemMeta[0]?.valuation_method ?? "weighted_average";
  const allowNegativeStock = Boolean(itemMeta[0]?.allow_negative_stock);
  const openingRateDec = D(itemMeta[0]?.opening_rate ?? "0");
  const standardCostDec = D(itemMeta[0]?.standard_cost ?? "0");
  const itemFallbackRate = openingRateDec.gt(0)
    ? openingRateDec
    : standardCostDec;

  const level = await levelAtInTx(
    tx,
    companyId,
    stockItemId,
    godownId,
    occurredOn,
  );

  if (valuationMethod === "fifo" || valuationMethod === "fefo") {
    const qtyForCost = requestedQty && requestedQty.gt(0) ? requestedQty : D(1);
    if (level.quantity.gt(0)) {
      const layered = await computeLayerCostInTx(
        tx,
        companyId,
        stockItemId,
        godownId,
        occurredOn,
        qtyForCost,
        itemFallbackRate,
        valuationMethod,
      );
      return {
        rate: layered.rate,
        totalValue: requestedQty ? layered.totalValue : undefined,
        quantity: level.quantity,
        allowNegativeStock,
      };
    }
    const companyRows = await tx.execute<{ qty: string; val: string }>(sql`
      SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity
                               ELSE -quantity END), 0)::text AS qty,
             COALESCE(SUM(CASE WHEN direction = 'in' THEN value
                               ELSE -value END), 0)::text AS val
      FROM stock_movement
      WHERE company_id = ${companyId}::uuid
        AND stock_item_id = ${stockItemId}::uuid
        AND occurred_on <= ${occurredOn}
    `);
    const companyQty = D(companyRows[0]?.qty ?? "0");
    const companyVal = D(companyRows[0]?.val ?? "0");
    const fallback =
      companyQty.gt(0) && companyVal.gt(0)
        ? companyVal.div(companyQty)
        : itemFallbackRate;
    return {
      rate: fallback,
      totalValue: requestedQty
        ? round2(fallback.times(requestedQty))
        : undefined,
      quantity: level.quantity,
      allowNegativeStock,
      isProvisionalCost: fallback.gt(0) && companyQty.lte(0),
      provisionalCostSource:
        fallback.gt(0) && companyQty.lte(0) ? unknownCostPolicy : null,
    };
  }

  if (level.quantity.gt(0) && D(level.value).gte(0)) {
    const derivedRate = level.value.div(level.quantity);
    let exactTotal: Decimal | undefined;
    if (requestedQty) {
      exactTotal = requestedQty.equals(level.quantity)
        ? round2(level.value)
        : round2(level.value.times(requestedQty).div(level.quantity));
    }
    return {
      rate: derivedRate,
      totalValue: exactTotal,
      quantity: level.quantity,
      allowNegativeStock,
    };
  }
  const companyRows = await tx.execute<{ qty: string; val: string }>(sql`
    SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity
                             ELSE -quantity END), 0)::text AS qty,
           COALESCE(SUM(CASE WHEN direction = 'in' THEN value
                             ELSE -value END), 0)::text AS val
    FROM stock_movement
    WHERE company_id = ${companyId}::uuid
      AND stock_item_id = ${stockItemId}::uuid
      AND occurred_on <= ${occurredOn}
  `);
  const companyQty = D(companyRows[0]?.qty ?? "0");
  const companyVal = D(companyRows[0]?.val ?? "0");
  if (companyQty.gt(0) && companyVal.gt(0)) {
    return {
      rate: companyVal.div(companyQty),
      quantity: level.quantity,
      allowNegativeStock,
    };
  }
  let fallback = itemFallbackRate;
  let provisionalSource: string | null = null;
  if (
    unknownCostPolicy === "provisional" ||
    unknownCostPolicy === "last_purchase_cost"
  ) {
    const lastPur = await tx.execute<{ rate: string }>(sql`
      SELECT rate::text FROM stock_movement
      WHERE company_id = ${companyId}::uuid
        AND stock_item_id = ${stockItemId}::uuid
        AND direction = 'in'
        AND rate > 0
      ORDER BY occurred_on DESC, created_at DESC
      LIMIT 1
    `);
    const lastRate = D(lastPur[0]?.rate ?? "0");
    if (lastRate.gt(0)) {
      fallback = lastRate;
      provisionalSource = "last_purchase_cost";
    } else if (unknownCostPolicy === "provisional" && standardCostDec.gt(0)) {
      fallback = standardCostDec;
      provisionalSource = "standard_cost";
    } else if (unknownCostPolicy === "provisional") {
      provisionalSource = openingRateDec.gt(0)
        ? "opening_rate"
        : "provisional_zero";
    }
  } else if (unknownCostPolicy === "standard_cost" && standardCostDec.gt(0)) {
    fallback = standardCostDec;
    provisionalSource = "standard_cost";
  }
  return {
    rate: fallback,
    quantity: level.quantity,
    allowNegativeStock,
    isProvisionalCost: provisionalSource !== null,
    provisionalCostSource: provisionalSource,
  };
}

export interface ValuationReplayInputRow {
  id: string;
  godownId: string | null;
  direction: "in" | "out";
  kind: "document" | "opening" | "transfer" | "count";
  quantity: string;
  value: string;
  occurredOn: string;
  idempotencyKey: string;
}

export interface ValuationReplayAdjustment {
  movementId: string;
  godownId: string | null;
  occurredOn: IsoDate;
  seq: number;
  direction: "in" | "out";
  value: Money;
  reason: "reval" | "negative_variance";
  idempotencyKey: string;
}

export interface ValuationReplayEventSnapshot {
  movementId: string;
  godownId: string | null;
  occurredOn: IsoDate;
  seqOrder: number;
  eventKind: "opening" | "document" | "transfer" | "count";
  direction: "in" | "out";
  quantity: string;
  unitCost: string;
  value: Money;
  runningQty: string;
  runningValue: Money;
  costVariance: Money;
  idempotencyKey: string;
}

export interface ValuationReplayResult {
  adjustments: ValuationReplayAdjustment[];
  events: ValuationReplayEventSnapshot[];
  finalQtyByGodown: Record<string, string>;
  finalValueByGodown: Record<string, Money>;
  totalQty: string;
  totalValue: Money;
}

/**
 * Pure deterministic valuation replay over chronologically ordered stock movements.
 * Handles FIFO and weighted-average pools, landed-cost value-only rows, immutable
 * reversal counter-movements (rev:/amend-rev:), and negative-stock arrival variances.
 */
export function computeValuationStreamReplay(
  rows: ValuationReplayInputRow[],
  options: {
    valuationMethod: "weighted_average" | "fifo";
    fallbackRate: string;
    fromDate?: IsoDate;
  },
): ValuationReplayResult {
  const isFifo = options.valuationMethod === "fifo";
  const fallbackRate = new Decimal(options.fallbackRate || "0");
  const fromDate = options.fromDate ?? ("0000-01-01" as IsoDate);

  const priorRevalNet = new Map<string, Decimal>();
  const priorRevalCount = new Map<string, number>();
  const priorNegVar = new Map<string, Decimal>();

  for (const r of rows) {
    if (r.idempotencyKey.startsWith("reval:")) {
      const parts = r.idempotencyKey.split(":");
      const targetId = parts[1];
      if (!targetId) continue;
      priorRevalCount.set(targetId, (priorRevalCount.get(targetId) ?? 0) + 1);
      const signed =
        r.direction === "out"
          ? new Decimal(r.value || "0")
          : new Decimal(r.value || "0").neg();
      priorRevalNet.set(
        targetId,
        (priorRevalNet.get(targetId) ?? new Decimal(0)).plus(signed),
      );
      continue;
    }
    if (r.idempotencyKey.startsWith("negvar:")) {
      const targetId = r.idempotencyKey.slice("negvar:".length);
      if (!targetId) continue;
      const signed =
        r.direction === "out"
          ? new Decimal(r.value || "0")
          : new Decimal(r.value || "0").neg();
      priorNegVar.set(
        targetId,
        (priorNegVar.get(targetId) ?? new Decimal(0)).plus(signed),
      );
    }
  }

  type PoolState = {
    qty: Decimal;
    val: Decimal;
    lastRate: Decimal;
    deficitQty: Decimal;
    deficitTempVal: Decimal;
    layers: Array<{
      remainingQty: Decimal;
      remainingVal: Decimal;
      unitRate: Decimal;
    }>;
  };
  const stateByGodown = new Map<string, PoolState>();
  const getPool = (gid: string | null): PoolState => {
    const key = gid ?? "__null__";
    let pool = stateByGodown.get(key);
    if (!pool) {
      pool = {
        qty: new Decimal(0),
        val: new Decimal(0),
        lastRate: fallbackRate,
        deficitQty: new Decimal(0),
        deficitTempVal: new Decimal(0),
        layers: [],
      };
      stateByGodown.set(key, pool);
    }
    return pool;
  };

  const adjustments: ValuationReplayAdjustment[] = [];
  const events: ValuationReplayEventSnapshot[] = [];
  let seq = 0;

  for (const r of rows) {
    if (
      r.idempotencyKey.startsWith("reval:") ||
      r.idempotencyKey.startsWith("negvar:")
    ) {
      continue;
    }
    seq += 1;
    const pool = getPool(r.godownId);
    const q = new Decimal(r.quantity || "0");
    const v = new Decimal(r.value || "0");
    const isReversal =
      r.idempotencyKey.startsWith("rev:") ||
      r.idempotencyKey.startsWith("amend-rev:");

    if (r.direction === "in") {
      let costVariance = new Decimal(0);
      if (!isReversal && q.gt(0) && pool.deficitQty.gt(0)) {
        const covered = Decimal.min(q, pool.deficitQty);
        const actualRate = v.div(q);
        const expectedCoveredVal = actualRate
          .times(covered)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const tempCoveredVal = pool.deficitTempVal
          .times(covered)
          .div(pool.deficitQty)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const totalNegVar = expectedCoveredVal
          .minus(tempCoveredVal)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const bookedNegVar = priorNegVar.get(r.id) ?? new Decimal(0);
        const varDelta = totalNegVar
          .minus(bookedNegVar)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

        pool.deficitQty = pool.deficitQty.minus(covered);
        pool.deficitTempVal = pool.deficitTempVal.minus(tempCoveredVal);
        pool.qty = pool.qty.plus(q);
        pool.val = pool.val.plus(v).minus(totalNegVar);
        pool.lastRate = actualRate;

        const surplusQty = q.minus(covered);
        if (surplusQty.gt(0)) {
          const surplusVal = actualRate
            .times(surplusQty)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          pool.layers.push({
            remainingQty: surplusQty,
            remainingVal: surplusVal,
            unitRate: actualRate,
          });
        }

        if (r.occurredOn >= fromDate && varDelta.abs().gte("0.01")) {
          adjustments.push({
            movementId: r.id,
            godownId: r.godownId,
            occurredOn: r.occurredOn as IsoDate,
            seq: 1,
            direction: varDelta.gt(0) ? "out" : "in",
            value: money(varDelta.abs()),
            reason: "negative_variance",
            idempotencyKey: `negvar:${r.id}`,
          });
        }
        costVariance = totalNegVar;
      } else {
        pool.qty = pool.qty.plus(q);
        pool.val = pool.val.plus(v);
        if (q.gt(0)) {
          const unitRate = v.div(q);
          pool.lastRate = unitRate;
          pool.layers.push({
            remainingQty: q,
            remainingVal: v,
            unitRate,
          });
        } else if (!v.isZero() && pool.layers.length > 0) {
          const openQty = pool.layers.reduce(
            (s, l) => s.plus(l.remainingQty),
            new Decimal(0),
          );
          if (openQty.gt(0)) {
            for (const layer of pool.layers) {
              if (layer.remainingQty.lte(0)) continue;
              const addVal = v.times(layer.remainingQty).div(openQty);
              layer.remainingVal = layer.remainingVal.plus(addVal);
              layer.unitRate = layer.remainingVal.div(layer.remainingQty);
            }
          }
        }
      }

      events.push({
        movementId: r.id,
        godownId: r.godownId,
        occurredOn: r.occurredOn as IsoDate,
        seqOrder: seq,
        eventKind: r.kind,
        direction: "in",
        quantity: formatQty(q),
        unitCost: q.gt(0) ? rate6(v.div(q)) : "0.000000",
        value: money(v),
        runningQty: formatQty(pool.qty),
        runningValue: money(pool.val),
        costVariance: money(costVariance),
        idempotencyKey: r.idempotencyKey,
      });
      continue;
    }

    if (q.lte(0)) {
      pool.val = pool.val.minus(v);
      events.push({
        movementId: r.id,
        godownId: r.godownId,
        occurredOn: r.occurredOn as IsoDate,
        seqOrder: seq,
        eventKind: r.kind,
        direction: "out",
        quantity: formatQty(q),
        unitCost: "0.000000",
        value: money(v),
        runningQty: formatQty(pool.qty),
        runningValue: money(pool.val),
        costVariance: "0.00",
        idempotencyKey: r.idempotencyKey,
      });
      continue;
    }

    // Reversal counter-movements keep their exact original cost (I10)
    if (isReversal) {
      let rem = q;
      for (let i = pool.layers.length - 1; i >= 0 && rem.gt(0); i -= 1) {
        const layer = pool.layers[i]!;
        if (layer.remainingQty.lte(0)) continue;
        const take = Decimal.min(rem, layer.remainingQty);
        const takeVal = take.equals(layer.remainingQty)
          ? layer.remainingVal
          : layer.remainingVal.times(take).div(layer.remainingQty);
        layer.remainingQty = layer.remainingQty.minus(take);
        layer.remainingVal = layer.remainingVal.minus(takeVal);
        rem = rem.minus(take);
      }
      pool.layers = pool.layers.filter((l) => l.remainingQty.gt(0));
      pool.qty = pool.qty.minus(q);
      pool.val = pool.val.minus(v);
      const latestActiveLayer = [...pool.layers]
        .reverse()
        .find((l) => l.unitRate.gt(0));
      if (latestActiveLayer) {
        pool.lastRate = latestActiveLayer.unitRate;
      } else if (pool.qty.gt(0) && pool.val.gt(0)) {
        pool.lastRate = pool.val.div(pool.qty);
      } else {
        pool.lastRate = fallbackRate;
      }
      events.push({
        movementId: r.id,
        godownId: r.godownId,
        occurredOn: r.occurredOn as IsoDate,
        seqOrder: seq,
        eventKind: r.kind,
        direction: "out",
        quantity: formatQty(q),
        unitCost: rate6(v.div(q)),
        value: money(v),
        runningQty: formatQty(pool.qty),
        runningValue: money(pool.val),
        costVariance: "0.00",
        idempotencyKey: r.idempotencyKey,
      });
      continue;
    }

    let expectedOutVal: Decimal;
    let addedDeficitQty = new Decimal(0);
    let addedDeficitTempVal = new Decimal(0);

    if (isFifo) {
      let rem = q;
      let valSum = new Decimal(0);
      for (const layer of pool.layers) {
        if (rem.lte(0)) break;
        if (layer.remainingQty.lte(0)) continue;
        const take = Decimal.min(rem, layer.remainingQty);
        const takeVal = take.equals(layer.remainingQty)
          ? layer.remainingVal
          : layer.remainingVal.times(take).div(layer.remainingQty);
        valSum = valSum.plus(takeVal);
        layer.remainingQty = layer.remainingQty.minus(take);
        layer.remainingVal = layer.remainingVal.minus(takeVal);
        rem = rem.minus(take);
      }
      if (rem.gt(0)) {
        const lastRate =
          [...pool.layers]
            .reverse()
            .find((l) => l.remainingQty.gt(0) && l.unitRate.gt(0))?.unitRate ??
          (pool.lastRate.gt(0) ? pool.lastRate : fallbackRate);
        const shortfallVal = rem.times(lastRate);
        valSum = valSum.plus(shortfallVal);
        addedDeficitQty = rem;
        addedDeficitTempVal = new Decimal(money(shortfallVal));
      }
      expectedOutVal = new Decimal(money(valSum));
    } else {
      const unitCost =
        pool.qty.gt(0) && pool.val.gte(0)
          ? pool.val.div(pool.qty)
          : pool.lastRate.gt(0)
            ? pool.lastRate
            : fallbackRate;
      if (pool.qty.gt(0)) {
        pool.lastRate = unitCost;
      }
      expectedOutVal = new Decimal(money(unitCost.times(q)));
      if (pool.qty.lt(q)) {
        const shortQty = pool.qty.gt(0) ? q.minus(pool.qty) : q;
        addedDeficitQty = shortQty;
        addedDeficitTempVal = new Decimal(money(unitCost.times(shortQty)));
      }
    }

    const effectiveRecorded = v.plus(priorRevalNet.get(r.id) ?? new Decimal(0));
    const diff = expectedOutVal
      .minus(effectiveRecorded)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    let finalOutVal = effectiveRecorded;
    if (r.occurredOn >= fromDate && diff.abs().gte("0.01")) {
      const nextSeq = (priorRevalCount.get(r.id) ?? 0) + 1;
      adjustments.push({
        movementId: r.id,
        godownId: r.godownId,
        occurredOn: r.occurredOn as IsoDate,
        seq: nextSeq,
        direction: diff.gt(0) ? "out" : "in",
        value: money(diff.abs()),
        reason: "reval",
        idempotencyKey: `reval:${r.id}:${nextSeq}`,
      });
      finalOutVal = expectedOutVal;
      if (addedDeficitQty.gt(0)) {
        addedDeficitTempVal = new Decimal(
          money(expectedOutVal.times(addedDeficitQty).div(q)),
        );
      }
    } else if (addedDeficitQty.gt(0)) {
      addedDeficitTempVal = new Decimal(
        money(effectiveRecorded.times(addedDeficitQty).div(q)),
      );
    }

    if (addedDeficitQty.gt(0)) {
      pool.deficitQty = pool.deficitQty.plus(addedDeficitQty);
      pool.deficitTempVal = pool.deficitTempVal.plus(addedDeficitTempVal);
    }

    pool.qty = pool.qty.minus(q);
    pool.val = pool.val.minus(finalOutVal);

    events.push({
      movementId: r.id,
      godownId: r.godownId,
      occurredOn: r.occurredOn as IsoDate,
      seqOrder: seq,
      eventKind: r.kind,
      direction: "out",
      quantity: formatQty(q),
      unitCost: rate6(finalOutVal.div(q)),
      value: money(finalOutVal),
      runningQty: formatQty(pool.qty),
      runningValue: money(pool.val),
      costVariance:
        r.occurredOn >= fromDate && diff.abs().gte("0.01")
          ? money(diff)
          : "0.00",
      idempotencyKey: r.idempotencyKey,
    });
  }

  const finalQtyByGodown: Record<string, string> = {};
  const finalValueByGodown: Record<string, Money> = {};
  let totalQty = new Decimal(0);
  let totalValue = new Decimal(0);

  for (const [k, pool] of stateByGodown.entries()) {
    finalQtyByGodown[k] = formatQty(pool.qty);
    finalValueByGodown[k] = money(pool.val);
    totalQty = totalQty.plus(pool.qty);
    totalValue = totalValue.plus(pool.val);
  }

  return {
    adjustments,
    events,
    finalQtyByGodown,
    finalValueByGodown,
    totalQty: formatQty(totalQty),
    totalValue: money(totalValue),
  };
}

/**
 * Append-only perpetual inventory revaluation from `fromDate` onward whenever
 * a backdated entry alters subsequent outbound COGS or clears a negative-stock deficit.
 */
export async function revalueStockFromDateInTx(
  tx: Tx,
  scope: ReportScope,
  stockItemId: string,
  fromDate: IsoDate,
): Promise<number> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${scope.companyId} || ':stock:' || ${stockItemId}))`,
  );

  const config = await provision(tx, scope);
  const ledgers = await resolveItemLedgersInTx(tx, scope, stockItemId, config);
  if (!ledgers.stockAccountId || !ledgers.cogsAccountId) return 0;

  const [itemMeta] = await tx.execute<{
    name: string;
    valuation_method: string | null;
    standard_cost: string | null;
    opening_rate: string | null;
  }>(sql`
    SELECT name, valuation_method, standard_cost::text, opening_rate::text
    FROM stock_item
    WHERE company_id = ${scope.companyId}::uuid
      AND id = ${stockItemId}::uuid
    LIMIT 1
  `);
  if (!itemMeta) return 0;

  const fallbackRate = itemMeta.opening_rate ?? itemMeta.standard_cost ?? "0";

  const rows = await tx.execute<{
    id: string;
    godown_id: string | null;
    direction: "in" | "out";
    kind: "document" | "opening" | "transfer" | "count";
    quantity: string;
    value: string;
    occurred_on: string;
    idempotency_key: string;
  }>(sql`
    SELECT id::text, godown_id::text, direction, kind, quantity::text,
           value::text, occurred_on::text, idempotency_key
    FROM stock_movement
    WHERE company_id = ${scope.companyId}::uuid
      AND stock_item_id = ${stockItemId}::uuid
    ORDER BY occurred_on ASC, created_at ASC, id ASC
  `);

  const [genRow] = await tx.execute<{ next_gen: string }>(sql`
    SELECT COALESCE(MAX(replay_generation), 0) + 1 AS next_gen
    FROM stock_valuation_event
    WHERE company_id = ${scope.companyId}::uuid
      AND stock_item_id = ${stockItemId}::uuid
  `);
  const replayGen = Number.parseInt(genRow?.next_gen ?? "1", 10) || 1;

  const replay = computeValuationStreamReplay(
    rows.map((r) => ({
      id: r.id,
      godownId: r.godown_id,
      direction: r.direction,
      kind: r.kind,
      quantity: r.quantity,
      value: r.value,
      occurredOn: r.occurred_on,
      idempotencyKey: r.idempotency_key,
    })),
    {
      valuationMethod:
        itemMeta.valuation_method === "fifo" ? "fifo" : "weighted_average",
      fallbackRate,
      fromDate,
    },
  );

  let adjustedCount = 0;
  const todayIst = currentIstIsoDate();
  for (const adj of replay.adjustments) {
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId,
      godownId: adj.godownId,
      direction: adj.direction,
      kind: "count",
      quantity: "0.0000" as Quantity,
      rate: "0.000000",
      value: adj.value,
      occurredOn: adj.occurredOn,
      voucherId: null,
      referenceNote:
        adj.reason === "negative_variance"
          ? `Negative-stock arrival cost variance (${adj.occurredOn})`
          : `Backdated revaluation from ${fromDate}`,
      idempotencyKey: adj.idempotencyKey,
    });
    if (inserted) {
      if (config.inventoryAccountingMode === "perpetual") {
        const journalDate = (
          adj.occurredOn > todayIst ? todayIst : adj.occurredOn
        ) as IsoDate;
        await postStockJournal(
          tx,
          scope,
          journalDate,
          adj.direction === "out"
            ? ledgers.cogsAccountId
            : ledgers.stockAccountId,
          adj.direction === "out"
            ? ledgers.stockAccountId
            : ledgers.cogsAccountId,
          adj.value,
          adj.reason === "negative_variance"
            ? `Negative stock arrival variance — ${itemMeta.name}`
            : `Stock revaluation adjustment — ${itemMeta.name}`,
        );
      }
      adjustedCount += 1;
    }
  }

  for (const evt of replay.events) {
    await insertValuationEventInTx(tx, scope.companyId, {
      stockItemId,
      godownId: evt.godownId,
      movementId: evt.movementId,
      occurredOn: evt.occurredOn,
      seqOrder: evt.seqOrder,
      eventKind: evt.eventKind,
      direction: evt.direction,
      quantity: evt.quantity,
      unitCost: evt.unitCost,
      value: evt.value,
      runningQty: evt.runningQty,
      runningValue: evt.runningValue,
      costVariance: evt.costVariance,
      replayGeneration: replayGen,
      idempotencyKey: `evt:${evt.idempotencyKey}`,
    });
  }

  return adjustedCount;
}

/**
 * Records one movement and its ledger effect inside the caller's transaction.
 * The document path (a sale or a purchase being posted) uses this so the
 * movement, the journal and the voucher commit or roll back together.
 */
export async function recordStockMovementInTx(
  tx: Tx,
  scope: ReportScope,
  movement: StockMovement,
  options?: {
    inflowContraAccountId?: string | null;
    outflowContraAccountId?: string | null;
    outflowLabel?: string;
    itemLabel?: string;
    confirmNegativeStock?: boolean;
    overrideCostRate?: string | null;
    cogsAnalysis?: {
      profitCentreId?: string | null;
      profitCentreSource?: "user" | "rule" | "default" | "suggestion" | null;
      costCentreAllocations?: StockJournalCostAllocInput[];
      internalOrderId?: string | null;
    };
  },
): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${scope.companyId} || ':stock:' || ${movement.stockItemId}))`,
  );

  // Guard: service and non-stock items NEVER create physical inventory or perpetual stock/COGS movements.
  const typeRows = await tx.execute<{ item_type: string | null }>(sql`
    SELECT item_type FROM stock_item
    WHERE company_id = ${scope.companyId}::uuid AND id = ${movement.stockItemId}::uuid
    LIMIT 1
  `);
  const resolvedType = typeRows[0]?.item_type?.trim().toLowerCase() ?? "stock";
  if (
    resolvedType === "service" ||
    resolvedType === "non-stock" ||
    resolvedType === "non_stock"
  ) {
    return;
  }

  const config = await provision(tx, scope);
  const ledgers = await resolveItemLedgersInTx(
    tx,
    scope,
    movement.stockItemId,
    config,
  );
  if (
    movement.manufacturingDate &&
    movement.expiryDate &&
    movement.expiryDate < movement.manufacturingDate
  ) {
    throw new Error(
      `Expiry date (${movement.expiryDate}) cannot be earlier than manufacturing date (${movement.manufacturingDate}).`,
    );
  }
  const quantity = new Decimal(movement.quantity);
  const label = options?.itemLabel ?? "item";

  if (movement.direction === "out") {
    const effectiveGodownId = await resolveBestOutboundGodownId(
      tx,
      scope.companyId,
      movement.stockItemId,
      movement.godownId,
      movement.date,
    );
    await assertGodownAllowsDirectPostingInTx(
      tx,
      scope.companyId,
      effectiveGodownId,
    );
    const {
      rate: issuedRate,
      quantity: available,
      totalValue,
      allowNegativeStock,
      isProvisionalCost,
      provisionalCostSource,
    } = await issueRate(
      tx,
      scope.companyId,
      movement.stockItemId,
      effectiveGodownId,
      movement.date,
      quantity,
      config.unknownCostPolicy,
    );
    const hasOverrideRate =
      options?.overrideCostRate && D(options.overrideCostRate).gt(0);
    const rate = hasOverrideRate ? D(options.overrideCostRate!) : issuedRate;
    if (
      config.negativeStock === "block" &&
      available.lt(quantity) &&
      !options?.confirmNegativeStock &&
      !allowNegativeStock
    ) {
      throw new Error(
        `Only ${formatQty(available)} in stock and negative stock is blocked for this company.`,
      );
    }
    if (rate.lte(0) && !totalValue && config.unknownCostPolicy === "block") {
      throw new Error(
        `Stock issue cost for "${label}" cannot be determined (unknown_cost_policy = 'block'). Record an opening balance, purchase, or standard cost first.`,
      );
    }
    const value =
      !hasOverrideRate && totalValue
        ? money(totalValue)
        : money(rate.times(quantity));
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId: movement.stockItemId,
      godownId: effectiveGodownId,
      direction: "out",
      kind: "document",
      quantity: movement.quantity,
      enteredQty: movement.enteredQty ?? movement.quantity,
      enteredUnitId: movement.enteredUnitId ?? null,
      enteredUnitSymbol: movement.enteredUnitSymbol ?? null,
      conversionFactor: movement.conversionFactor ?? "1.000000",
      baseQty: movement.baseQty ?? movement.quantity,
      ratePerEnteredUnit: movement.ratePerEnteredUnit ?? formatRate6(rate),
      rate: formatRate6(rate),
      value,
      occurredOn: movement.date,
      voucherId: movement.voucherId,
      deliveryNoteId: movement.deliveryNoteId ?? null,
      batchName: movement.batchName ?? null,
      serialNumber: movement.serialNumber ?? null,
      manufacturingDate: movement.manufacturingDate ?? null,
      expiryDate: movement.expiryDate ?? null,
      isProvisionalCost: Boolean(isProvisionalCost),
      provisionalCostSource: provisionalCostSource ?? null,
      idempotencyKey: movement.idempotencyKey,
    });
    if (!inserted) return;
    if (config.inventoryAccountingMode === "perpetual") {
      const outflowDebitAccountId =
        options?.outflowContraAccountId || ledgers.cogsAccountId;
      const outflowNarration = options?.outflowContraAccountId
        ? (options.outflowLabel ?? `Purchase return — ${label}`)
        : `Cost of goods sold — ${label}`;
      await postStockJournal(
        tx,
        scope,
        movement.date,
        outflowDebitAccountId,
        ledgers.stockAccountId,
        value,
        outflowNarration,
        {
          ...options?.cogsAnalysis,
          godownId: effectiveGodownId,
          referenceId: movement.voucherId,
          voucherSubtype: "stock_perpetual_journal",
        },
      );
    }

    if (
      !movement.idempotencyKey.startsWith("amend-rev:") &&
      !movement.idempotencyKey.startsWith("reval:")
    ) {
      const [laterOut] = await tx.execute<{ has_later: boolean }>(sql`
        SELECT EXISTS (
          SELECT 1 FROM stock_movement
          WHERE company_id = ${scope.companyId}::uuid
            AND stock_item_id = ${movement.stockItemId}::uuid
            AND direction = 'out'
            AND quantity > 0
            AND occurred_on > ${movement.date}::date
            AND NOT idempotency_key LIKE 'reval:%'
        ) AS has_later
      `);
      if (laterOut?.has_later) {
        await revalueStockFromDateInTx(
          tx,
          scope,
          movement.stockItemId,
          movement.date,
        );
      }
    }
    return;
  }

  await assertGodownAllowsDirectPostingInTx(
    tx,
    scope.companyId,
    movement.godownId,
  );
  const value = money(D(movement.amount));
  const rate = quantity.isZero() ? D(0) : D(value).div(quantity);

  const [priorBalance] = await tx.execute<{ qty: string }>(sql`
    SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END), 0)::text AS qty
    FROM stock_movement
    WHERE company_id = ${scope.companyId}::uuid
      AND stock_item_id = ${movement.stockItemId}::uuid
      AND occurred_on <= ${movement.date}::date
  `);
  const wasNegative = D(priorBalance?.qty ?? "0").lt(0);
  const inserted = await insertMovement(tx, scope.companyId, {
    stockItemId: movement.stockItemId,
    godownId: movement.godownId,
    direction: "in",
    kind: "document",
    quantity: movement.quantity,
    enteredQty: movement.enteredQty ?? movement.quantity,
    enteredUnitId: movement.enteredUnitId ?? null,
    enteredUnitSymbol: movement.enteredUnitSymbol ?? null,
    conversionFactor: movement.conversionFactor ?? "1.000000",
    baseQty: movement.baseQty ?? movement.quantity,
    ratePerEnteredUnit: movement.ratePerEnteredUnit ?? formatRate6(rate),
    rate: formatRate6(rate),
    value,
    occurredOn: movement.date,
    voucherId: movement.voucherId,
    deliveryNoteId: movement.deliveryNoteId ?? null,
    batchName: movement.batchName ?? null,
    serialNumber: movement.serialNumber ?? null,
    manufacturingDate: movement.manufacturingDate ?? null,
    expiryDate: movement.expiryDate ?? null,
    idempotencyKey: movement.idempotencyKey,
  });
  if (!inserted) return;
  if (config.inventoryAccountingMode === "perpetual") {
    const contra = options?.inflowContraAccountId;
    if (!contra) {
      throw new Error(
        "This inbound stock movement has no contra account, so its stock cost cannot be posted.",
      );
    }
    await postStockJournal(
      tx,
      scope,
      movement.date,
      ledgers.stockAccountId,
      contra,
      value,
      `Stock received — ${label}`,
      {
        referenceId: movement.voucherId,
        voucherSubtype: "stock_perpetual_journal",
      },
    );
  }

  // Revalue if backdated before later outbound movements, clearing prior negative stock,
  // OR settling earlier provisional-cost issues upon first priced receipt (DEC-13)
  if (!movement.idempotencyKey.startsWith("amend-rev:")) {
    const [laterOut] = await tx.execute<{ has_later: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1 FROM stock_movement
        WHERE company_id = ${scope.companyId}::uuid
          AND stock_item_id = ${movement.stockItemId}::uuid
          AND direction = 'out'
          AND quantity > 0
          AND occurred_on > ${movement.date}::date
          AND NOT idempotency_key LIKE 'reval:%'
      ) AS has_later
    `);
    const [priorProv] = await tx.execute<{ earliest_date: string | null }>(sql`
      SELECT MIN(occurred_on)::text AS earliest_date
      FROM stock_movement
      WHERE company_id = ${scope.companyId}::uuid
        AND stock_item_id = ${movement.stockItemId}::uuid
        AND direction = 'out'
        AND is_provisional_cost = true
        AND occurred_on <= ${movement.date}::date
    `);
    const replayFrom = priorProv?.earliest_date
      ? priorProv.earliest_date < movement.date
        ? (priorProv.earliest_date as IsoDate)
        : movement.date
      : movement.date;
    if (
      wasNegative ||
      laterOut?.has_later ||
      Boolean(priorProv?.earliest_date)
    ) {
      await revalueStockFromDateInTx(
        tx,
        scope,
        movement.stockItemId,
        replayFrom,
      );
    }
  }
}

/**
 * Capitalizes landed-cost charges (freight, packing, handling) into perpetual inventory valuation:
 * inserts value-only (qty = 0) inward stock_movement rows and posts Dr Stock-in-hand / Cr Charge Expense.
 */
export async function capitalizeLandedCostInTx(
  tx: Tx,
  scope: ReportScope,
  input: {
    voucherId: string;
    date: IsoDate;
    chargeAccountId: string;
    chargeLabel: string;
    allocations: Array<{
      lineKey: string;
      stockItemId: string;
      itemLabel: string;
      godownId: string | null;
      amount: Money;
    }>;
  },
): Promise<void> {
  const config = await provision(tx, scope);
  if (!config.stockAccountId) return;

  let totalCapitalized = new Decimal(0);
  for (const alloc of input.allocations) {
    const amt = new Decimal(alloc.amount || "0");
    if (amt.lte(0)) continue;
    const valStr = money(amt);
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId: alloc.stockItemId,
      godownId: alloc.godownId,
      direction: "in",
      kind: "document",
      quantity: "0.0000" as Quantity,
      rate: "0.000000",
      value: valStr,
      occurredOn: input.date,
      voucherId: input.voucherId,
      referenceNote: `Landed cost — ${input.chargeLabel}`,
      idempotencyKey: `${input.voucherId}:lc:${input.chargeAccountId}:${alloc.lineKey}`,
    });
    if (inserted) {
      totalCapitalized = totalCapitalized.plus(amt);
    }
  }

  if (totalCapitalized.gt(0)) {
    if (config.inventoryAccountingMode === "perpetual") {
      await postStockJournal(
        tx,
        scope,
        input.date,
        config.stockAccountId,
        input.chargeAccountId,
        money(totalCapitalized),
        `Landed cost capitalized — ${input.chargeLabel}`,
      );
    }
    const uniqueItems = Array.from(
      new Set(input.allocations.map((a) => a.stockItemId)),
    );
    for (const itemId of uniqueItems) {
      const [laterOut] = await tx.execute<{ has_later: boolean }>(sql`
        SELECT EXISTS (
          SELECT 1 FROM stock_movement
          WHERE company_id = ${scope.companyId}::uuid
            AND stock_item_id = ${itemId}::uuid
            AND direction = 'out'
            AND quantity > 0
            AND occurred_on >= ${input.date}::date
            AND NOT idempotency_key LIKE 'reval:%'
        ) AS has_later
      `);
      if (laterOut?.has_later) {
        await revalueStockFromDateInTx(tx, scope, itemId, input.date);
      }
    }
  }
}

/**
 * Resolves the purchase account the cost is transferred out of: the voucher line
 * that sits under a purchase-account group.
 */
export async function purchaseContraInTx(
  tx: Tx,
  companyId: string,
  voucherId: string,
): Promise<string | null> {
  const rows = await tx.execute<{ account_id: string }>(sql`
    SELECT vl.account_id
    FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
    WHERE vl.company_id = ${companyId}::uuid
      AND vl.voucher_id = ${voucherId}::uuid
      AND g.reserved_key = 'purchase_accounts'
    ORDER BY GREATEST(vl.debit, vl.credit) DESC
    LIMIT 1
  `);
  return rows[0]?.account_id ?? null;
}

export async function cogsContraInTx(
  tx: Tx,
  scope: ReportScope,
): Promise<string> {
  return (await provision(tx, scope)).cogsAccountId;
}

/** Opening stock on the item master: a movement plus its ledger effect. */
export async function postOpeningStock(
  scope: ReportScope,
  input: {
    stockItemId: string;
    godownId: string | null;
    quantity: Quantity;
    rate: string;
    date: IsoDate;
    itemLabel: string;
    purchaseOrderId?: string | null;
    grnId?: string | null;
    referenceNote?: string | null;
  },
): Promise<void> {
  if (new Decimal(input.quantity).lte(0)) return;
  const value = money(new Decimal(input.quantity).times(input.rate));
  const rateStr = rate6(new Decimal(input.rate || "0"));
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const typeRows = await tx.execute<{ item_type: string | null }>(sql`
      SELECT item_type FROM stock_item
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.stockItemId}::uuid
      LIMIT 1
    `);
    const resolvedType =
      typeRows[0]?.item_type?.trim().toLowerCase() ?? "stock";
    if (resolvedType !== "stock") {
      throw new Error(
        "Opening stock can only be posted for physical stock items (not service or non-stock items).",
      );
    }
    const config = await provision(tx, scope);
    const ledgers = await resolveItemLedgersInTx(
      tx,
      scope,
      input.stockItemId,
      config,
    );
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.godownId,
      direction: "in",
      kind: "opening",
      quantity: input.quantity,
      rate: rateStr,
      value,
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      idempotencyKey: `opening:${input.stockItemId}:${input.godownId ?? "primary"}`,
    });
    if (!inserted || config.inventoryAccountingMode !== "perpetual") return;
    await postStockJournal(
      tx,
      scope,
      input.date,
      ledgers.stockAccountId,
      config.openingAccountId,
      value,
      `Opening stock — ${input.itemLabel}`,
    );
  });
}

export interface GodownOpeningBalanceInput {
  branchGstinId?: string | null;
  branchLabel?: string | null;
  godownId: string | null;
  unitId?: string | null;
  batchName?: string | null;
  manufacturingDate?: IsoDate | null;
  expiryDate?: IsoDate | null;
  quantity: string;
  rate?: string;
}

export interface GodownOpeningBalanceRow {
  branchGstinId?: string | null;
  branchLabel?: string | null;
  godownId: string | null;
  godownName: string | null;
  batchName?: string | null;
  manufacturingDate?: IsoDate | null;
  expiryDate?: IsoDate | null;
  quantity: Quantity;
  rate: string;
  value: Money;
  occurredOn: IsoDate;
}

/**
 * Resolves whether a company is in multi-godown mode (explicit flag OR >1 godown).
 * Returns the list of company godowns so callers can validate or auto-assign sole godown.
 */
export async function resolveCompanyGodownPolicy(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  companyId: string,
): Promise<{
  isMultiGodown: boolean;
  godowns: Array<{
    id: string;
    name: string;
    allowDirectStock: boolean;
    isActive: boolean;
    isDefault: boolean;
    parentName?: string | null;
    branchGstinId?: string | null;
    branchGstin?: string | null;
  }>;
}> {
  const [coRows, gdRows] = await Promise.all([
    tx.execute<{ multi_godown_enabled: boolean }>(sql`
      SELECT multi_godown_enabled FROM company WHERE id = ${companyId}::uuid LIMIT 1
    `),
    tx.execute<{
      id: string;
      name: string;
      allow_direct_stock: boolean;
      is_active: boolean;
      is_default: boolean;
      parent_name: string | null;
      branch_gstin_id: string | null;
      branch_gstin: string | null;
    }>(sql`
      SELECT g.id::text, g.name,
             COALESCE(g.allow_direct_stock, true) AS allow_direct_stock,
             COALESCE(g.is_active, true) AS is_active,
             COALESCE(g.is_default, false) AS is_default,
             COALESCE(pg.name, g.parent_name) AS parent_name,
             g.branch_gstin_id::text AS branch_gstin_id,
             g.branch_gstin
      FROM godown g
      LEFT JOIN godown pg ON pg.id = g.parent_id AND pg.company_id = g.company_id
      WHERE g.company_id = ${companyId}::uuid
      ORDER BY COALESCE(g.is_default, false) DESC, g.created_at ASC, g.name ASC
    `),
  ]);
  const flag = Boolean(coRows[0]?.multi_godown_enabled);
  return {
    isMultiGodown: flag || gdRows.length > 1,
    godowns: gdRows.map((g) => ({
      id: g.id,
      name: g.name,
      allowDirectStock: g.allow_direct_stock,
      isActive: g.is_active,
      isDefault: g.is_default,
      parentName: g.parent_name,
      branchGstinId: g.branch_gstin_id,
      branchGstin: g.branch_gstin,
    })),
  };
}

/**
 * Persists or updates godown/branch/batch-wise opening stock for an item atomically:
 * - Enforces mandatory godown per row in multi-godown companies (zero silent defaults)
 * - Auto-assigns sole godown in single-godown companies
 * - Enforces batch number & expiry date rules (`expiryDate >= manufacturingDate`)
 * - Checks locked/closed FY and negative-stock running balance per godown
 * - Keeps Stock-in-hand / Opening Balance Equity balanced and writes audit log
 */
export async function syncOpeningStockByGodownInTx(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  scope: ReportScope,
  input: {
    stockItemId: string;
    itemLabel: string;
    defaultRate: string;
    date: IsoDate;
    rows: GodownOpeningBalanceInput[];
    purchaseOrderId?: string | null;
    grnId?: string | null;
    strictBatchExpiry?: boolean;
  },
): Promise<{ totalQuantity: Quantity; totalValue: Money }> {
  const [policy, itemMetaRows, itemConvRows] = await Promise.all([
    resolveCompanyGodownPolicy(tx, scope.companyId),
    tx.execute<{
      item_type: string | null;
      unit_id: string | null;
      is_batch_wise: boolean;
      track_expiry: boolean;
      default_godown_id: string | null;
    }>(sql`
        SELECT item_type,
               unit_id::text AS unit_id,
               COALESCE(is_batch_wise, false) AS is_batch_wise,
               COALESCE(track_expiry, false) AS track_expiry,
               default_godown_id::text AS default_godown_id
        FROM stock_item
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${input.stockItemId}::uuid
        LIMIT 1
      `),
    tx.execute<{
      alt_unit_id: string;
      factor: string;
      numerator: number | null;
      denominator: number | null;
    }>(sql`
        SELECT alt_unit_id::text, factor::text, numerator, denominator
        FROM item_unit_conversion
        WHERE company_id = ${scope.companyId}::uuid
          AND item_id = ${input.stockItemId}::uuid
      `),
  ]);
  const itemFlags = itemMetaRows[0] ?? {
    item_type: "stock",
    unit_id: null,
    is_batch_wise: false,
    track_expiry: false,
    default_godown_id: null,
  };
  const isNonTrackedItem =
    (itemFlags.item_type?.trim().toLowerCase() ?? "stock") !== "stock";
  const ratioByUnitId = new Map(
    itemConvRows.map((c) => [
      c.alt_unit_id,
      c.numerator && c.denominator && c.numerator > 0 && c.denominator > 0
        ? { num: D(c.numerator), den: D(c.denominator), factor: D(c.factor) }
        : { num: D(c.factor), den: D(1), factor: D(c.factor) },
    ]),
  );
  const requireBatch = itemFlags.is_batch_wise || itemFlags.track_expiry;
  const requireExpiry = itemFlags.track_expiry;

  const validGodownIds = new Set(policy.godowns.map((g) => g.id));
  const godownMap = new Map(policy.godowns.map((g) => [g.id, g]));
  const godownNameMap = new Map(policy.godowns.map((g) => [g.id, g.name]));

  // Check period lock / closed FY on opening date
  const locks = await tx.execute<{ locked_upto_date: string }>(sql`
      SELECT locked_upto_date::text FROM period_lock
      WHERE company_id = ${scope.companyId}::uuid
    `);
  for (const l of locks) {
    if (input.date <= l.locked_upto_date) {
      throw new Error(
        `Opening stock cannot be edited because period up to ${l.locked_upto_date} is locked.`,
      );
    }
  }

  // Normalize & validate rows
  const seenGodownBatches = new Set<string>();
  const normalized: Array<{
    branchGstinId: string | null;
    branchLabel: string | null;
    godownId: string | null;
    batchName: string | null;
    manufacturingDate: IsoDate | null;
    expiryDate: IsoDate | null;
    quantity: Decimal;
    rate: Decimal;
    value: Decimal;
  }> = [];

  for (const raw of input.rows) {
    const enteredQty = new Decimal((raw.quantity ?? "").trim() || "0");
    if (enteredQty.isNegative()) {
      throw new Error("Opening stock quantity cannot be negative.");
    }
    if (enteredQty.isZero()) continue;
    if (isNonTrackedItem) {
      throw new Error(
        "Service and non-stock items cannot hold opening stock allocations.",
      );
    }

    let convRatio = { num: D(1), den: D(1), factor: D(1) };
    const rawUnitId = raw.unitId?.trim() || null;
    if (rawUnitId && itemFlags.unit_id && rawUnitId !== itemFlags.unit_id) {
      const matched = ratioByUnitId.get(rawUnitId);
      if (!matched || !matched.factor.isFinite() || matched.factor.lte(0)) {
        throw new Error(
          "Opening stock allocation unit is not configured as the item's Base Unit or Alternate Unit.",
        );
      }
      convRatio = matched;
    }
    const converted = convertUnitRatio(
      enteredQty,
      convRatio.num,
      convRatio.den,
    );
    const qty = D(formatQty(converted.converted));

    let resolvedGodownId = raw.godownId?.trim() || null;
    if (policy.isMultiGodown) {
      if (!resolvedGodownId) {
        throw new Error(
          "Select a godown for every opening stock row with quantity > 0.",
        );
      }
      if (!validGodownIds.has(resolvedGodownId)) {
        throw new Error("Selected godown does not belong to this company.");
      }
      await assertGodownAllowsDirectPostingInTx(
        tx,
        scope.companyId,
        resolvedGodownId,
      );
    } else if (resolvedGodownId) {
      await assertGodownAllowsDirectPostingInTx(
        tx,
        scope.companyId,
        resolvedGodownId,
      );
    } else if (policy.godowns.length > 0) {
      const defaultDirect = policy.godowns.find(
        (g) => g.isActive && g.allowDirectStock,
      );
      if (defaultDirect) {
        resolvedGodownId = defaultDirect.id;
      }
    }

    const godownMeta = resolvedGodownId
      ? godownMap.get(resolvedGodownId)
      : undefined;
    const batchName = raw.batchName?.trim() || null;
    const manufacturingDate = (raw.manufacturingDate?.trim() ||
      null) as IsoDate | null;
    const expiryDate = (raw.expiryDate?.trim() || null) as IsoDate | null;

    if (manufacturingDate && expiryDate && expiryDate < manufacturingDate) {
      throw new Error(
        `Batch "${batchName ?? "opening"}" expiry date (${expiryDate}) cannot be earlier than manufacturing date (${manufacturingDate}).`,
      );
    }
    if (input.strictBatchExpiry && requireBatch && !batchName) {
      throw new Error(
        "Batch number is required for opening stock when batch tracking is enabled.",
      );
    }
    if (input.strictBatchExpiry && requireExpiry && !expiryDate) {
      throw new Error(
        "Expiry date is required for opening stock when expiry tracking is enabled.",
      );
    }

    const batchKey = `${resolvedGodownId ?? "__primary__"}::${(batchName ?? "").toLowerCase()}`;
    if (seenGodownBatches.has(batchKey)) {
      const gLabel = godownNameMap.get(resolvedGodownId ?? "") ?? "Primary";
      throw new Error(
        batchName
          ? `Duplicate batch "${batchName}" in godown "${gLabel}".`
          : `Duplicate godown "${gLabel}" in opening stock rows.`,
      );
    }
    seenGodownBatches.add(batchKey);

    const enteredRate = D((raw.rate ?? "").trim() || input.defaultRate || "0");
    if (enteredRate.isNegative()) {
      throw new Error("Opening stock rate cannot be negative.");
    }
    const value = round2(enteredQty.times(enteredRate));
    const baseRate = convRatio.num.equals(convRatio.den)
      ? enteredRate
      : value.div(qty);
    const branchGstinId =
      raw.branchGstinId?.trim() || godownMeta?.branchGstinId || null;
    const branchLabel =
      raw.branchLabel?.trim() ||
      godownMeta?.branchGstin ||
      godownMeta?.parentName ||
      null;

    normalized.push({
      branchGstinId,
      branchLabel,
      godownId: resolvedGodownId,
      batchName,
      manufacturingDate,
      expiryDate,
      quantity: qty,
      rate: baseRate,
      value,
    });
  }

  // Read existing opening movements for before-snapshot & delta check
  const existingRows = await tx.execute<{
    id: string;
    godown_id: string | null;
    batch_name: string | null;
    manufacturing_date: string | null;
    expiry_date: string | null;
    occurred_on: string;
    quantity: string;
    rate: string;
    value: string;
  }>(sql`
      SELECT id::text, godown_id::text, batch_name,
             manufacturing_date::text, expiry_date::text,
             occurred_on::text, quantity::text, rate::text, value::text
      FROM stock_movement
      WHERE company_id = ${scope.companyId}::uuid
        AND stock_item_id = ${input.stockItemId}::uuid
        AND kind = 'opening'
      ORDER BY id ASC
    `);

  const fingerprintExisting = existingRows
    .map((r) =>
      [
        r.godown_id ?? "",
        (r.batch_name ?? "").toLowerCase(),
        r.manufacturing_date ?? "",
        r.expiry_date ?? "",
        r.occurred_on ?? "",
        formatQty(D(r.quantity || "0")),
        formatMoney(D(r.value || "0")),
      ].join("|"),
    )
    .sort()
    .join(";");
  const fingerprintNext = normalized
    .map((r) =>
      [
        r.godownId ?? "",
        (r.batchName ?? "").toLowerCase(),
        r.manufacturingDate ?? "",
        r.expiryDate ?? "",
        input.date,
        formatQty(r.quantity),
        formatMoney(r.value),
      ].join("|"),
    )
    .sort()
    .join(";");

  const nextTotalQtyPre = normalized.reduce((s, r) => s.plus(r.quantity), D(0));
  const nextTotalValPre = normalized.reduce((s, r) => s.plus(r.value), D(0));
  if (
    existingRows.length === normalized.length &&
    fingerprintExisting === fingerprintNext
  ) {
    return {
      totalQuantity: formatQty(nextTotalQtyPre) as Quantity,
      totalValue: money(nextTotalValPre),
    };
  }

  const existingByGodown = new Map<
    string,
    { quantity: Decimal; value: Decimal }
  >();
  let prevTotalValue = new Decimal(0);
  for (const ex of existingRows) {
    const k = ex.godown_id ?? "__primary__";
    const cur = existingByGodown.get(k) ?? {
      quantity: new Decimal(0),
      value: new Decimal(0),
    };
    cur.quantity = cur.quantity.plus(ex.quantity);
    cur.value = cur.value.plus(ex.value);
    existingByGodown.set(k, cur);
    prevTotalValue = prevTotalValue.plus(ex.value);
  }

  const nextByGodown = new Map<string, Decimal>();
  for (const row of normalized) {
    const k = row.godownId ?? "__primary__";
    nextByGodown.set(
      k,
      (nextByGodown.get(k) ?? new Decimal(0)).plus(row.quantity),
    );
  }

  // Negative stock running-balance guard per godown when reducing/removing opening stock
  const config = await provision(tx, scope);
  if (config.negativeStock === "block") {
    const affectedKeys = new Set([
      ...existingByGodown.keys(),
      ...nextByGodown.keys(),
    ]);
    for (const k of affectedKeys) {
      const oldQty = existingByGodown.get(k)?.quantity ?? new Decimal(0);
      const newQty = nextByGodown.get(k) ?? new Decimal(0);
      if (newQty.gte(oldQty)) continue;

      const godownClause =
        k === "__primary__"
          ? sql`AND m.godown_id IS NULL`
          : sql`AND m.godown_id = ${k}::uuid`;
      const nonOpening = await tx.execute<{
        occurred_on: string;
        direction: "in" | "out";
        quantity: string;
        ref_label: string | null;
      }>(sql`
          SELECT m.occurred_on::text, m.direction, m.quantity::text,
                 COALESCE(v.voucher_number, g.grn_number, m.kind) AS ref_label
          FROM stock_movement m
          LEFT JOIN voucher v ON v.id = m.voucher_id
          LEFT JOIN goods_receipt_note g ON g.id = m.grn_id
          WHERE m.company_id = ${scope.companyId}::uuid
            AND m.stock_item_id = ${input.stockItemId}::uuid
            AND m.kind <> 'opening'
            ${godownClause}
          ORDER BY m.occurred_on ASC, m.id ASC
        `);

      let running = newQty;
      for (const m of nonOpening) {
        running =
          m.direction === "in"
            ? running.plus(m.quantity)
            : running.minus(m.quantity);
        if (running.isNegative()) {
          const gName = godownNameMap.get(k) ?? "Primary";
          throw new Error(
            `Cannot reduce opening stock in ${gName}: balance would go negative on ${m.occurred_on} (document ${m.ref_label ?? "entry"}).`,
          );
        }
      }
    }
  }

  // Replace opening stock_movement rows via append-only counter-movements (DEC-16)
  const priorOpenMoves = await tx.execute<{
    id: string;
    godown_id: string | null;
    direction: "in" | "out";
    quantity: string;
    rate: string;
    value: string;
    occurred_on: string;
    batch_name: string | null;
    manufacturing_date: string | null;
    expiry_date: string | null;
  }>(sql`
      SELECT id::text, godown_id::text, direction, quantity::text,
             rate::text, value::text, occurred_on::text, batch_name,
             manufacturing_date::text, expiry_date::text
      FROM stock_movement
      WHERE company_id = ${scope.companyId}::uuid
        AND stock_item_id = ${input.stockItemId}::uuid
        AND kind = 'opening'
      ORDER BY created_at ASC, id ASC
    `);
  const revSuffix =
    priorOpenMoves.length > 0 ? `:r${priorOpenMoves.length}` : "";
  for (const oldMove of priorOpenMoves) {
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: oldMove.godown_id,
      direction: oldMove.direction === "in" ? "out" : "in",
      kind: "opening",
      quantity: oldMove.quantity as Quantity,
      rate: oldMove.rate,
      value: oldMove.value as Money,
      occurredOn: oldMove.occurred_on as IsoDate,
      voucherId: null,
      batchName: oldMove.batch_name,
      manufacturingDate: (oldMove.manufacturing_date as IsoDate | null) ?? null,
      expiryDate: (oldMove.expiry_date as IsoDate | null) ?? null,
      referenceNote: "Opening stock revision counter-movement",
      idempotencyKey: `opening-rev:${oldMove.id}:${priorOpenMoves.length}`,
    });
  }
  await tx.execute(sql`
      DELETE FROM stock_opening
      WHERE company_id = ${scope.companyId}::uuid
        AND stock_item_id = ${input.stockItemId}::uuid
    `);

  let totalQty = new Decimal(0);
  let totalValue = new Decimal(0);
  for (let idx = 0; idx < normalized.length; idx += 1) {
    const row = normalized[idx]!;
    totalQty = totalQty.plus(row.quantity);
    totalValue = totalValue.plus(row.value);
    const gName = row.godownId
      ? (godownNameMap.get(row.godownId) ?? null)
      : null;
    await tx.execute(sql`
        INSERT INTO stock_opening (
          company_id, stock_item_id, branch_gstin_id, branch_label,
          godown_id, godown_name, batch_name,
          quantity, rate, value, manufacturing_date, expiry_date
        ) VALUES (
          ${scope.companyId}::uuid,
          ${input.stockItemId}::uuid,
          ${row.branchGstinId ? sql`${row.branchGstinId}::uuid` : sql`NULL`},
          ${row.branchLabel},
          ${row.godownId ? sql`${row.godownId}::uuid` : sql`NULL`},
          ${gName},
          ${row.batchName},
          ${formatQty(row.quantity)}::numeric,
          ${formatRate6(row.rate)}::numeric,
          ${formatMoney(row.value)}::numeric,
          ${row.manufacturingDate ? sql`${row.manufacturingDate}::date` : sql`NULL`},
          ${row.expiryDate ? sql`${row.expiryDate}::date` : sql`NULL`}
        )
      `);
    const batchSuffix = row.batchName ? `:${row.batchName.toLowerCase()}` : "";
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: row.godownId,
      direction: "in",
      kind: "opening",
      quantity: formatQty(row.quantity) as Quantity,
      rate: formatRate6(row.rate),
      value: money(row.value),
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      batchName: row.batchName,
      manufacturingDate: row.manufacturingDate,
      expiryDate: row.expiryDate,
      referenceNote: row.batchName
        ? `Opening stock · Batch ${row.batchName}`
        : "Opening stock",
      idempotencyKey: `opening:${input.stockItemId}:${row.godownId ?? "primary"}${batchSuffix}:${idx}${revSuffix}`,
    });
  }

  const weightedRate = totalQty.gt(0)
    ? formatRate6(totalValue.div(totalQty))
    : "0.000000";
  const firstGodownId =
    normalized.find((r) => Boolean(r.godownId))?.godownId ?? null;

  // Sync stock_item.opening_quantity, opening_rate, opening_value, opening_date & bump version
  await tx.execute(sql`
      UPDATE stock_item
      SET opening_quantity = ${formatQty(totalQty)}::numeric,
          opening_rate = ${weightedRate}::numeric,
          opening_value = ${money(totalValue)}::numeric,
          opening_date = ${normalized.length > 0 ? sql`${input.date}::date` : sql`opening_date`},
          default_godown_id = COALESCE(default_godown_id, ${firstGodownId ? sql`${firstGodownId}::uuid` : sql`NULL`}),
          version = version + 1,
          updated_at = now()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.stockItemId}::uuid
    `);

  // Post net Stock-in-hand / Opening Balance Equity delta so Trial Balance stays balanced (DEC-02)
  if (config.inventoryAccountingMode === "perpetual") {
    const ledgers = await resolveItemLedgersInTx(
      tx,
      scope,
      input.stockItemId,
      config,
    );
    const { contraAccountId } = await resolveOpeningContraAccountInTx(
      tx,
      scope,
      ledgers.stockAccountId,
      config,
    );
    const valueDelta = totalValue.minus(prevTotalValue);
    if (valueDelta.gt(0)) {
      await postStockJournal(
        tx,
        scope,
        input.date,
        ledgers.stockAccountId,
        contraAccountId,
        money(valueDelta),
        `Opening stock — ${input.itemLabel}`,
      );
    } else if (valueDelta.lt(0)) {
      await postStockJournal(
        tx,
        scope,
        input.date,
        contraAccountId,
        ledgers.stockAccountId,
        money(valueDelta.abs()),
        `Opening stock adjustment — ${input.itemLabel}`,
      );
    }
  }

  // Audit entry with before/after
  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action: "update_opening_stock",
    entityType: "stock_item",
    entityId: input.stockItemId,
    changes: {
      before: existingRows.map((r) => ({
        godownId: r.godown_id,
        batchName: r.batch_name,
        quantity: r.quantity,
        value: r.value,
      })),
      after: normalized.map((r) => ({
        godownId: r.godownId,
        batchName: r.batchName,
        quantity: formatQty(r.quantity),
        value: formatMoney(r.value),
      })),
    },
  });

  return {
    totalQuantity: formatQty(totalQty) as Quantity,
    totalValue: money(totalValue),
  };
}

/**
 * Persists or updates godown/branch/batch-wise opening stock for an item atomically.
 */
export async function syncOpeningStockByGodown(
  scope: ReportScope,
  input: {
    stockItemId: string;
    itemLabel: string;
    defaultRate: string;
    date: IsoDate;
    rows: GodownOpeningBalanceInput[];
    purchaseOrderId?: string | null;
    grnId?: string | null;
    strictBatchExpiry?: boolean;
  },
): Promise<{ totalQuantity: Quantity; totalValue: Money }> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    syncOpeningStockByGodownInTx(tx, scope, input),
  );
}

export function isCrossGstinTransfer(
  sourceGstin: string | null | undefined,
  destGstin: string | null | undefined,
): boolean {
  const s = sourceGstin?.trim().toUpperCase() || null;
  const d = destGstin?.trim().toUpperCase() || null;
  return Boolean(s && d && s !== d);
}

/** Move stock between godowns. Same-GSTIN moves conserve value without GST; cross-GSTIN moves flag taxable supply. */
export async function transferStock(
  scope: ReportScope,
  input: {
    stockItemId: string;
    fromGodownId: string;
    toGodownId: string;
    quantity: Quantity;
    date: IsoDate;
    itemLabel: string;
    purchaseOrderId?: string | null;
    grnId?: string | null;
    referenceNote?: string | null;
  },
): Promise<{
  movedValue: Money;
  crossGstinTaxable: boolean;
  sourceGstin: string | null;
  destGstin: string | null;
}> {
  const quantity = new Decimal(input.quantity);
  if (quantity.lte(0)) throw new Error("Enter the quantity to move.");
  if (input.fromGodownId === input.toGodownId) {
    throw new Error("Pick two different godowns.");
  }
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const typeRows = await tx.execute<{ item_type: string | null }>(sql`
      SELECT item_type FROM stock_item
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.stockItemId}::uuid
      LIMIT 1
    `);
    if ((typeRows[0]?.item_type?.trim().toLowerCase() ?? "stock") !== "stock") {
      throw new Error(
        "Stock transfers are only allowed for physical stock items.",
      );
    }
    await assertGodownAllowsDirectPostingInTx(
      tx,
      scope.companyId,
      input.fromGodownId,
    );
    await assertGodownAllowsDirectPostingInTx(
      tx,
      scope.companyId,
      input.toGodownId,
    );
    const gstinRows = await tx.execute<{
      id: string;
      name: string;
      state_code: string | null;
      gstin: string | null;
      company_gstin: string | null;
    }>(sql`
      SELECT g.id::text AS id,
             g.name,
             g.state_code,
             COALESCE(g.gstin, g.branch_gstin) AS gstin,
             c.gstin AS company_gstin
      FROM godown g
      JOIN company c ON c.id = g.company_id
      WHERE g.company_id = ${scope.companyId}::uuid
        AND g.id IN (${input.fromGodownId}::uuid, ${input.toGodownId}::uuid)
    `);
    const fromMeta = gstinRows.find((r) => r.id === input.fromGodownId);
    const toMeta = gstinRows.find((r) => r.id === input.toGodownId);
    const sourceGstin = fromMeta?.gstin || fromMeta?.company_gstin || null;
    const destGstin = toMeta?.gstin || toMeta?.company_gstin || null;
    const crossGstinTaxable = isCrossGstinTransfer(sourceGstin, destGstin);

    const { rate, quantity: available } = await issueRate(
      tx,
      scope.companyId,
      input.stockItemId,
      input.fromGodownId,
      input.date,
    );
    const config = await provision(tx, scope);
    if (config.negativeStock === "block" && available.lt(quantity)) {
      throw new Error(
        `Only ${formatQty(available)} in that godown and negative stock is blocked.`,
      );
    }
    const value = money(rate.times(quantity));
    const fromGodown = fromMeta;
    const toGodown = toMeta;
    const fromGstin = sourceGstin?.trim().toUpperCase() || null;
    const toGstin = destGstin?.trim().toUpperCase() || null;

    let transferVoucherId: string | null = null;
    if (crossGstinTaxable && new Decimal(value).gt(0)) {
      const [itemMeta] = await tx.execute<{
        hsn_sac: string | null;
        gst_rate: string | null;
        taxability: string | null;
      }>(sql`
        SELECT hsn_sac, gst_rate::text AS gst_rate, taxability
        FROM stock_item
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${input.stockItemId}::uuid
        LIMIT 1
      `);
      const fromState =
        fromGodown?.state_code?.trim() || fromGstin!.slice(0, 2);
      const toState = toGodown?.state_code?.trim() || toGstin!.slice(0, 2);
      const isInterState = fromState !== toState;
      const ratePct =
        itemMeta?.taxability === "exempt" ||
        itemMeta?.taxability === "nil_rated"
          ? new Decimal(0)
          : new Decimal(itemMeta?.gst_rate ?? "0");
      const taxableDec = new Decimal(value);
      const totalTax = taxableDec
        .times(ratePct)
        .div(100)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const igst = isInterState ? money(totalTax) : ("0.00" as Money);
      const cgst = !isInterState
        ? money(totalTax.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP))
        : ("0.00" as Money);
      const sgst = !isInterState
        ? money(totalTax.minus(cgst))
        : ("0.00" as Money);
      const grandTotal = money(taxableDec.plus(igst).plus(cgst).plus(sgst));

      const transferVoucher = await createAndPostVoucher(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        voucherType: "stock_journal",
        date: input.date,
        narration:
          input.referenceNote ??
          `Cross-GSTIN branch stock transfer (${fromGstin} -> ${toGstin}) — ${input.itemLabel}`,
        partyName: toGodown?.name ?? toGstin,
        partyGstin: toGstin,
        placeOfSupply: toState,
        isInvoice: true,
        lines: [],
        stockLines: [
          {
            stockItemId: input.stockItemId,
            stockItemName: input.itemLabel,
            quantity: input.quantity,
            rate: formatRate6(rate),
            amount: value,
            hsnSac: itemMeta?.hsn_sac ?? null,
            gstRate: itemMeta?.gst_rate ?? undefined,
            isDeemedPositive: false,
          },
        ],
      });
      transferVoucherId = transferVoucher.id;

      await recordGstDocument(tx, scope, {
        voucherId: transferVoucher.id,
        documentType: "sales",
        date: input.date,
        partyAccountId: null,
        partyNameOverride: toGodown?.name ?? toGstin,
        partyGstinOverride: toGstin,
        partyStateCodeOverride: toState,
        isTaxInclusive: false,
        isInterState,
        supplyType: "regular",
        placeOfSupplyStateCode: toState,
        isReverseCharge: false,
        items: [
          {
            key: "1",
            stockItemId: input.stockItemId,
            quantity: input.quantity,
            hsnSac: itemMeta?.hsn_sac ?? null,
          },
        ],
        tax: {
          lines: [
            {
              lineId: "1",
              taxableValue: value,
              cgst,
              sgst,
              igst,
              cess: "0.00",
              total: grandTotal,
              taxRateId: null,
              ratePercent: formatMoney(ratePct),
              rateVerified: itemMeta?.gst_rate != null,
            },
          ],
          taxableValue: value,
          cgst,
          sgst,
          igst,
          cess: "0.00",
          roundOff: "0.00",
          grandTotal,
          hasUnverifiedRates: itemMeta?.gst_rate == null,
          unresolved: [],
          isInterState,
          supplyType: "regular",
          isReverseCharge: false,
        },
      });
    }

    const key = `transfer:${randomUUID()}`;

    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.fromGodownId,
      direction: "out",
      kind: "transfer",
      quantity: input.quantity,
      rate: formatRate6(rate),
      value,
      occurredOn: input.date,
      voucherId: transferVoucherId,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      isInterGstinTransfer: crossGstinTaxable,
      taxableTransfer: crossGstinTaxable,
      sourceGstin,
      destGstin,
      idempotencyKey: `${key}:out`,
    });
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.toGodownId,
      direction: "in",
      kind: "transfer",
      quantity: input.quantity,
      rate: formatRate6(rate),
      value,
      occurredOn: input.date,
      voucherId: transferVoucherId,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      isInterGstinTransfer: crossGstinTaxable,
      taxableTransfer: crossGstinTaxable,
      sourceGstin,
      destGstin,
      idempotencyKey: `${key}:in`,
    });
    return { movedValue: value, crossGstinTaxable, sourceGstin, destGstin };
  });
}

/**
 * "Count stock": the difference between the counted quantity and the booked
 * quantity is posted as a movement, and the value of that difference moves
 * between stock-in-hand and the stock-differences account.
 */
export async function postStockCount(
  scope: ReportScope,
  input: {
    stockItemId: string;
    godownId: string | null;
    countedQuantity: Quantity;
    date: IsoDate;
    itemLabel: string;
    purchaseOrderId?: string | null;
    grnId?: string | null;
    referenceNote?: string | null;
  },
): Promise<{ booked: Quantity; difference: Quantity; postedValue: Money }> {
  const counted = new Decimal(input.countedQuantity);
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const typeRows = await tx.execute<{ item_type: string | null }>(sql`
      SELECT item_type FROM stock_item
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.stockItemId}::uuid
      LIMIT 1
    `);
    if ((typeRows[0]?.item_type?.trim().toLowerCase() ?? "stock") !== "stock") {
      throw new Error(
        "Stock counts are only allowed for physical stock items.",
      );
    }
    await assertGodownAllowsDirectPostingInTx(
      tx,
      scope.companyId,
      input.godownId,
    );
    const level = await levelAtInTx(
      tx,
      scope.companyId,
      input.stockItemId,
      input.godownId,
      input.date,
    );
    const difference = counted.minus(level.quantity);
    if (difference.isZero()) {
      return {
        booked: formatQty(level.quantity) as Quantity,
        difference: "0.0000" as Quantity,
        postedValue: "0.00" as Money,
      };
    }
    const config = await provision(tx, scope);
    const ledgers = await resolveItemLedgersInTx(
      tx,
      scope,
      input.stockItemId,
      config,
    );
    const rate = level.quantity.gt(0) ? level.value.div(level.quantity) : D(0);
    const value = money(rate.times(difference.abs()));
    const key = `count:${input.stockItemId}:${input.godownId ?? "primary"}:${input.date}:${randomUUID().slice(0, 8)}`;
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.godownId,
      direction: difference.gt(0) ? "in" : "out",
      kind: "count",
      quantity: formatQty(difference.abs()) as Quantity,
      rate: formatRate6(rate),
      value,
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      idempotencyKey: key,
    });
    if (config.inventoryAccountingMode === "perpetual") {
      if (difference.gt(0)) {
        await postStockJournal(
          tx,
          scope,
          input.date,
          ledgers.stockAccountId,
          ledgers.adjustmentAccountId,
          value,
          `Stock found on count — ${input.itemLabel}`,
        );
      } else {
        await postStockJournal(
          tx,
          scope,
          input.date,
          ledgers.adjustmentAccountId,
          ledgers.stockAccountId,
          value,
          `Stock short on count — ${input.itemLabel}`,
        );
      }
    }
    return {
      booked: formatQty(level.quantity) as Quantity,
      difference: formatQty(difference) as Quantity,
      postedValue: value,
    };
  });
}

/**
 * The contract implementation. Movements recorded from outside the entry
 * posting open their own tenant transaction; the entry path calls
 * `recordStockMovementInTx` so it shares the voucher's transaction.
 */
export function createStockEngine(): StockEngine {
  const valuation = createStockValuation();
  return {
    async recordMovement(movement) {
      const scope: ReportScope = {
        companyId: movement.companyId,
        userId: "stock-engine",
        period: { key: "custom", from: movement.date, to: movement.date },
      };
      await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        recordStockMovementInTx(tx, scope, movement),
      );
    },
    async getLevels(query) {
      return valuation.getLevels(
        {
          companyId: query.companyId,
          userId: "stock-engine",
          period: {
            key: "custom",
            from: (query.asOf ?? "1900-01-01") as IsoDate,
            to: (query.asOf ?? "1900-01-01") as IsoDate,
          },
        },
        {
          asOf: query.asOf,
          stockItemIds: query.stockItemIds,
          godownId: query.godownId,
          splitByGodown: query.godownId !== undefined,
        },
      );
    },
  };
}

export { provision as ensureStockAccounts };

/**
 * Compensates all stock_movement rows created by an original voucher when it is amended,
 * and posts matching inverse perpetual stock journals so inventory valuation and Stock-in-hand
 * remain reconciled to the paisa.
 */
export async function reverseVoucherStockMovementsInTx(
  tx: Tx,
  scope: ReportScope,
  originalVoucherId: string,
  reversalVoucherId: string,
  occurredOn: IsoDate,
): Promise<void> {
  const existing = await tx.execute<{
    id: string;
    stock_item_id: string;
    stock_item_name: string | null;
    godown_id: string | null;
    direction: "in" | "out";
    quantity: string;
    rate: string;
    value: string;
    idempotency_key: string;
  }>(sql`
    SELECT m.id::text, m.stock_item_id::text, i.name AS stock_item_name,
           m.godown_id::text, m.direction, m.quantity::text,
           m.rate::text, m.value::text, m.idempotency_key
    FROM stock_movement m
    LEFT JOIN stock_item i ON i.id = m.stock_item_id
    WHERE m.company_id = ${scope.companyId}::uuid
      AND m.voucher_id = ${originalVoucherId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM stock_movement ex
        WHERE ex.company_id = m.company_id
          AND (
            ex.idempotency_key = 'rev:' || m.id::text
            OR ex.idempotency_key = 'amend-rev:' || m.id::text
          )
      )
    ORDER BY m.created_at ASC
  `);
  if (existing.length === 0) return;

  const config = await provision(tx, scope);
  const purchaseContra = await purchaseContraInTx(
    tx,
    scope.companyId,
    originalVoucherId,
  );

  const usedOrigCogsVoucherIds = new Set<string>();
  for (const row of existing) {
    const revDirection: "in" | "out" = row.direction === "in" ? "out" : "in";
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId: row.stock_item_id,
      godownId: row.godown_id,
      direction: revDirection,
      kind: "document",
      quantity: row.quantity as Quantity,
      rate: row.rate,
      value: row.value as Money,
      occurredOn,
      voucherId: reversalVoucherId,
      idempotencyKey: `amend-rev:${row.id}`,
    });
    if (!inserted || new Decimal(row.value || "0").isZero()) continue;
    // Purchase price variance journals are reversed alongside procurement clearing journals
    if (row.idempotency_key.startsWith("bill-rate-adj:")) continue;

    const itemLedgers = await resolveItemLedgersInTx(
      tx,
      scope,
      row.stock_item_id,
      config,
    );
    const label = row.stock_item_name ?? "item";
    if (row.direction === "out") {
      // Look up original COGS journal for this exact movement line so reversal mirrors exact PC & CC splits
      const origCogsLines = await tx.execute<{
        voucher_id: string;
        voucher_line_id: string;
        profit_centre_id: string | null;
        profit_centre_source: string | null;
        narration: string | null;
        debit: string;
      }>(sql`
        SELECT v.id::text AS voucher_id,
               vl.id::text AS voucher_line_id,
               vl.profit_centre_id::text AS profit_centre_id,
               vl.profit_centre_source,
               v.narration,
               vl.debit::text AS debit
        FROM voucher v
        JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.reference_id = ${originalVoucherId}::uuid
          AND v.voucher_subtype = 'stock_perpetual_journal'
          AND vl.account_id = ${itemLedgers.cogsAccountId}::uuid
          AND vl.debit > 0
        ORDER BY v.created_at ASC, vl.created_at ASC
      `);
      const expectedCogsNarration = `Cost of goods sold — ${label}`;
      const origCogs =
        origCogsLines.find(
          (c) =>
            !usedOrigCogsVoucherIds.has(c.voucher_id) &&
            c.narration === expectedCogsNarration &&
            D(c.debit || "0").eq(D(row.value || "0")),
        ) ??
        origCogsLines.find(
          (c) =>
            !usedOrigCogsVoucherIds.has(c.voucher_id) &&
            c.narration === expectedCogsNarration,
        ) ??
        origCogsLines.find((c) => !usedOrigCogsVoucherIds.has(c.voucher_id)) ??
        origCogsLines[0];
      if (origCogs?.voucher_id) {
        usedOrigCogsVoucherIds.add(origCogs.voucher_id);
      }
      const stockCaps = origCogs ? await getCpcSchemaCapsInTx(tx) : null;
      const origCcAllocs = origCogs
        ? await tx.execute<{
            cost_category_id: string | null;
            cost_centre_id: string;
            cost_centre_name: string | null;
            share_percent: string | null;
            amount: string;
            posting_type: string | null;
          }>(sql`
            SELECT cost_category_id::text,
                   cost_centre_id::text,
                   cost_centre_name,
                   share_percent::text,
                   amount::text,
                   ${stockCaps?.allocPostingType ? sql`posting_type` : sql`'REAL'`} AS posting_type
            FROM cost_centre_allocation
            WHERE company_id = ${scope.companyId}::uuid
              AND voucher_line_id = ${origCogs.voucher_line_id}::uuid
              AND superseded_by IS NULL
          `)
        : [];
      await postStockJournal(
        tx,
        scope,
        occurredOn,
        itemLedgers.stockAccountId,
        itemLedgers.cogsAccountId,
        row.value as Money,
        `Reversal COGS for amended entry — ${label}`,
        {
          profitCentreId: origCogs?.profit_centre_id ?? null,
          profitCentreSource:
            (origCogs?.profit_centre_source as
              "user" | "rule" | "default" | "suggestion" | null) ?? null,
          costCentreAllocations: origCcAllocs.map((a) => ({
            costCategoryId: a.cost_category_id,
            costCentreId: a.cost_centre_id,
            costCentreName: a.cost_centre_name ?? "Cost Centre",
            sharePercent: a.share_percent,
            amount: a.amount,
            postingType:
              a.posting_type === "STATISTICAL" ? "STATISTICAL" : "REAL",
            source: "rule",
          })),
          assignCreditLineAnalysis: true,
          godownId: row.godown_id,
          referenceId: reversalVoucherId,
          voucherSubtype: "stock_perpetual_journal_reversal",
        },
      );
    } else {
      const contra = purchaseContra ?? itemLedgers.cogsAccountId;
      await postStockJournal(
        tx,
        scope,
        occurredOn,
        contra,
        itemLedgers.stockAccountId,
        row.value as Money,
        `Reversal stock receipt for amended entry — ${label}`,
        {
          godownId: row.godown_id,
          referenceId: reversalVoucherId,
          voucherSubtype: "stock_perpetual_journal_reversal",
        },
      );
    }
  }
}
