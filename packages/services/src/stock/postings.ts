import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  ACCOUNT_GROUPS_SEED,
  createDb,
  createSql,
  withTenantTx,
} from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import type {
  IsoDate,
  Money,
  Quantity,
  ReportScope,
  StockMovement,
  StockEngine,
} from "@indisoftpro/contracts";
import { levelAtInTx } from "./valuation";
import { createStockValuation } from "./valuation";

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
] as const;

function money(value: Decimal): Money {
  return value.toFixed(2) as Money;
}

interface Provisioned {
  stockAccountId: string;
  cogsAccountId: string;
  openingAccountId: string;
  differenceAccountId: string;
  negativeStock: "block" | "warn" | "allow";
}

type Row = {
  company_id: string;
  stock_account_id: string | null;
  cogs_account_id: string | null;
  opening_account_id: string | null;
  difference_account_id: string | null;
  negative_stock: "block" | "warn" | "allow";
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
           difference_account_id, negative_stock
    FROM stock_config
    WHERE company_id = ${scope.companyId}::uuid
    LIMIT 1
  `);
  const found = existing[0];
  if (
    found?.stock_account_id &&
    found.cogs_account_id &&
    found.opening_account_id &&
    found.difference_account_id
  ) {
    return {
      stockAccountId: found.stock_account_id,
      cogsAccountId: found.cogs_account_id,
      openingAccountId: found.opening_account_id,
      differenceAccountId: found.difference_account_id,
      negativeStock: found.negative_stock,
    };
  }

  const ids: Partial<Record<(typeof STOCK_LEDGERS)[number]["key"], string>> =
    {};
  for (const ledger of STOCK_LEDGERS) {
    const groupId = await ensureAccountGroup(tx, scope.companyId, ledger.group);
    const named = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account
      WHERE company_id = ${scope.companyId}::uuid AND name = ${ledger.name}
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
  if (
    !stockAccountId ||
    !cogsAccountId ||
    !openingAccountId ||
    !differenceAccountId
  ) {
    throw new Error("The stock ledgers could not be provisioned.");
  }

  await tx.execute(sql`
    INSERT INTO stock_config (company_id, stock_account_id, cogs_account_id,
                              opening_account_id, difference_account_id)
    VALUES (${scope.companyId}::uuid, ${stockAccountId}::uuid,
            ${cogsAccountId}::uuid, ${openingAccountId}::uuid,
            ${differenceAccountId}::uuid)
    ON CONFLICT (company_id) DO UPDATE
      SET stock_account_id = EXCLUDED.stock_account_id,
          cogs_account_id = EXCLUDED.cogs_account_id,
          opening_account_id = EXCLUDED.opening_account_id,
          difference_account_id = EXCLUDED.difference_account_id,
          updated_at = NOW()
  `);

  return {
    stockAccountId,
    cogsAccountId,
    openingAccountId,
    differenceAccountId,
    negativeStock: found?.negative_stock ?? "warn",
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
): Promise<string> {
  if (new Decimal(amount).isZero()) return "";
  const voucher = await createAndPostVoucher(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    voucherType: "journal",
    date,
    narration,
    isInvoice: false,
    lines: [
      { accountId: debitAccountId, debit: amount, credit: "0.00", narration },
      { accountId: creditAccountId, debit: "0.00", credit: amount, narration },
    ],
  });
  return voucher.voucherNumber;
}

interface MovementSeed {
  stockItemId: string;
  godownId: string | null;
  direction: "in" | "out";
  kind: "document" | "opening" | "transfer" | "count";
  quantity: Quantity;
  /** Rate the movement is recorded at; issues are re-priced by the caller. */
  rate: string;
  value: Money;
  occurredOn: IsoDate;
  voucherId: string | null;
  idempotencyKey: string;
  purchaseOrderId?: string | null;
  grnId?: string | null;
  referenceNote?: string | null;
}

async function insertMovement(
  tx: Tx,
  companyId: string,
  seed: MovementSeed,
): Promise<boolean> {
  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO stock_movement (company_id, stock_item_id, godown_id, direction,
                                kind, quantity, rate, value, occurred_on,
                                voucher_id, purchase_order_id, grn_id, reference_note,
                                idempotency_key)
    VALUES (${companyId}::uuid, ${seed.stockItemId}::uuid,
            ${seed.godownId ? sql`${seed.godownId}::uuid` : sql`NULL`},
            ${seed.direction}, ${seed.kind}, ${seed.quantity}::numeric,
            ${seed.rate}::numeric, ${seed.value}::numeric, ${seed.occurredOn},
            ${seed.voucherId ? sql`${seed.voucherId}::uuid` : sql`NULL`},
            ${seed.purchaseOrderId ? sql`${seed.purchaseOrderId}::uuid` : sql`NULL`},
            ${seed.grnId ? sql`${seed.grnId}::uuid` : sql`NULL`},
            ${seed.referenceNote ?? null},
            ${seed.idempotencyKey})
    ON CONFLICT (company_id, idempotency_key) DO NOTHING
    RETURNING id
  `);
  return inserted.length > 0;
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
    WHERE m.company_id = ${companyId}::uuid
      AND m.stock_item_id = ${stockItemId}::uuid
      AND m.occurred_on <= ${occurredOn}
      AND m.godown_id IS NOT NULL
    GROUP BY m.godown_id
    HAVING SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) > 0
    ORDER BY SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) DESC
    LIMIT 1
  `);
  if (candidates[0]?.godown_id) return candidates[0].godown_id;

  const mainGodowns = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM godown
    WHERE company_id = ${companyId}::uuid
    ORDER BY CASE WHEN lower(name) LIKE '%main%' THEN 0 ELSE 1 END, created_at ASC
    LIMIT 1
  `);
  return mainGodowns[0]?.id ?? null;
}

/**
 * Cost of an issue: the weighted-average rate of the godown being drawn from.
 * Falls back to company-wide moving weighted average, then opening/standard cost.
 */
async function issueRate(
  tx: Tx,
  companyId: string,
  stockItemId: string,
  godownId: string | null,
  occurredOn: IsoDate,
): Promise<{ rate: Decimal; quantity: Decimal }> {
  const level = await levelAtInTx(
    tx,
    companyId,
    stockItemId,
    godownId,
    occurredOn,
  );
  if (level.quantity.gt(0) && new Decimal(level.value).gte(0)) {
    return { rate: level.value.div(level.quantity), quantity: level.quantity };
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
  const companyQty = new Decimal(companyRows[0]?.qty ?? "0");
  const companyVal = new Decimal(companyRows[0]?.val ?? "0");
  if (companyQty.gt(0) && companyVal.gt(0)) {
    return {
      rate: companyVal.div(companyQty),
      quantity: level.quantity,
    };
  }
  const item = await tx.execute<{
    standard_cost: string | null;
    opening_rate: string | null;
  }>(sql`
    SELECT standard_cost::text, opening_rate::text FROM stock_item
    WHERE company_id = ${companyId}::uuid AND id = ${stockItemId}::uuid
    LIMIT 1
  `);
  return {
    rate: new Decimal(item[0]?.opening_rate ?? item[0]?.standard_cost ?? "0"),
    quantity: level.quantity,
  };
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
    itemLabel?: string;
    confirmNegativeStock?: boolean;
  },
): Promise<void> {
  const config = await provision(tx, scope);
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
    const { rate, quantity: available } = await issueRate(
      tx,
      scope.companyId,
      movement.stockItemId,
      effectiveGodownId,
      movement.date,
    );
    if (
      config.negativeStock === "block" &&
      available.lt(quantity) &&
      !options?.confirmNegativeStock
    ) {
      throw new Error(
        `Only ${available.toFixed(4)} in stock and negative stock is blocked for this company.`,
      );
    }
    const value = money(rate.times(quantity));
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId: movement.stockItemId,
      godownId: effectiveGodownId,
      direction: "out",
      kind: "document",
      quantity: movement.quantity,
      rate: rate.toFixed(4),
      value,
      occurredOn: movement.date,
      voucherId: movement.voucherId,
      idempotencyKey: movement.idempotencyKey,
    });
    if (!inserted) return;
    await postStockJournal(
      tx,
      scope,
      movement.date,
      config.cogsAccountId,
      config.stockAccountId,
      value,
      `Cost of goods sold — ${label}`,
    );
    return;
  }

  const value = money(new Decimal(movement.amount));
  const rate = quantity.isZero()
    ? new Decimal(0)
    : new Decimal(value).div(quantity);
  const inserted = await insertMovement(tx, scope.companyId, {
    stockItemId: movement.stockItemId,
    godownId: movement.godownId,
    direction: "in",
    kind: "document",
    quantity: movement.quantity,
    rate: rate.toFixed(4),
    value,
    occurredOn: movement.date,
    voucherId: movement.voucherId,
    idempotencyKey: movement.idempotencyKey,
  });
  if (!inserted) return;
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
    config.stockAccountId,
    contra,
    value,
    `Stock received — ${label}`,
  );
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
      rate: "0.0000",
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
    ORDER BY vl.debit DESC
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
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const config = await provision(tx, scope);
    const inserted = await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.godownId,
      direction: "in",
      kind: "opening",
      quantity: input.quantity,
      rate: input.rate,
      value,
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      idempotencyKey: `opening:${input.stockItemId}:${input.godownId ?? "primary"}`,
    });
    if (!inserted) return;
    await postStockJournal(
      tx,
      scope,
      input.date,
      config.stockAccountId,
      config.openingAccountId,
      value,
      `Opening stock — ${input.itemLabel}`,
    );
  });
}

/** Move stock between godowns. Value is conserved, so no ledger effect. */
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
): Promise<{ movedValue: Money }> {
  const quantity = new Decimal(input.quantity);
  if (quantity.lte(0)) throw new Error("Enter the quantity to move.");
  if (input.fromGodownId === input.toGodownId) {
    throw new Error("Pick two different godowns.");
  }
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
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
        `Only ${available.toFixed(4)} in that godown and negative stock is blocked.`,
      );
    }
    const value = money(rate.times(quantity));
    const key = `transfer:${randomUUID()}`;
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.fromGodownId,
      direction: "out",
      kind: "transfer",
      quantity: input.quantity,
      rate: rate.toFixed(4),
      value,
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      idempotencyKey: `${key}:out`,
    });
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.toGodownId,
      direction: "in",
      kind: "transfer",
      quantity: input.quantity,
      rate: rate.toFixed(4),
      value,
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      idempotencyKey: `${key}:in`,
    });
    return { movedValue: value };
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
        booked: level.quantity.toFixed(4) as Quantity,
        difference: "0.0000" as Quantity,
        postedValue: "0.00" as Money,
      };
    }
    const config = await provision(tx, scope);
    const rate = level.quantity.gt(0)
      ? level.value.div(level.quantity)
      : new Decimal(0);
    const value = money(rate.times(difference.abs()));
    const key = `count:${input.stockItemId}:${input.godownId ?? "primary"}:${input.date}:${randomUUID().slice(0, 8)}`;
    await insertMovement(tx, scope.companyId, {
      stockItemId: input.stockItemId,
      godownId: input.godownId,
      direction: difference.gt(0) ? "in" : "out",
      kind: "count",
      quantity: difference.abs().toFixed(4) as Quantity,
      rate: rate.toFixed(4),
      value,
      occurredOn: input.date,
      voucherId: null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      grnId: input.grnId ?? null,
      referenceNote: input.referenceNote ?? null,
      idempotencyKey: key,
    });
    if (difference.gt(0)) {
      await postStockJournal(
        tx,
        scope,
        input.date,
        config.stockAccountId,
        config.differenceAccountId,
        value,
        `Stock found on count — ${input.itemLabel}`,
      );
    } else {
      await postStockJournal(
        tx,
        scope,
        input.date,
        config.differenceAccountId,
        config.stockAccountId,
        value,
        `Stock short on count — ${input.itemLabel}`,
      );
    }
    return {
      booked: level.quantity.toFixed(4) as Quantity,
      difference: difference.toFixed(4) as Quantity,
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
  }>(sql`
    SELECT m.id::text, m.stock_item_id::text, i.name AS stock_item_name,
           m.godown_id::text, m.direction, m.quantity::text,
           m.rate::text, m.value::text
    FROM stock_movement m
    LEFT JOIN stock_item i ON i.id = m.stock_item_id
    WHERE m.company_id = ${scope.companyId}::uuid
      AND m.voucher_id = ${originalVoucherId}::uuid
    ORDER BY m.created_at ASC
  `);
  if (existing.length === 0) return;

  const config = await provision(tx, scope);
  const purchaseContra = await purchaseContraInTx(
    tx,
    scope.companyId,
    originalVoucherId,
  );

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

    const label = row.stock_item_name ?? "item";
    if (row.direction === "out") {
      await postStockJournal(
        tx,
        scope,
        occurredOn,
        config.stockAccountId,
        config.cogsAccountId,
        row.value as Money,
        `Reversal COGS for amended entry — ${label}`,
      );
    } else {
      const contra = purchaseContra ?? config.cogsAccountId;
      await postStockJournal(
        tx,
        scope,
        occurredOn,
        contra,
        config.stockAccountId,
        row.value as Money,
        `Reversal stock receipt for amended entry — ${label}`,
      );
    }
  }
}
