import { pathToFileURL } from "node:url";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  ACCOUNT_GROUPS_SEED,
  createDb,
  createSql,
  withTenantTx,
} from "../packages/db/src/index";
import {
  createAndPostVoucher,
  currentIstIsoDate,
} from "../packages/kernel/src/index";

type DbClient = ReturnType<typeof createSql>;
type Tx = ReturnType<typeof createDb>;

export interface BackfillOptions {
  apply: boolean;
  includeLocked: boolean;
  enablePerpetual?: boolean;
  companyId?: string;
  userId?: string;
}

export interface BackfillTenantReport {
  companyId: string;
  legalName: string;
  inventoryAccountingMode: "perpetual" | "periodic";
  createdOpeningMovements: number;
  ledgerChecks: Array<{
    accountId: string;
    accountName: string;
    subledgerBefore: string;
    glBefore: string;
    diffBefore: string;
    adjustmentAmount: string;
    contraAccountName: string;
    diffAfter: string;
    status:
      | "balanced"
      | "planned"
      | "applied"
      | "skipped_periodic"
      | "blocked_locked";
    reason?: string;
  }>;
}

export interface BackfillSummary {
  dryRun: boolean;
  includeLocked: boolean;
  tenantsProcessed: number;
  blockedTenants: string[];
  reports: BackfillTenantReport[];
}

function money(val: Decimal): string {
  return val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

async function ensureGroupInTx(
  tx: Tx,
  companyId: string,
  reservedKey: string,
): Promise<string> {
  const existing = await tx.execute<{ id: string }>(sql`
    SELECT id::text AS id FROM account_group
    WHERE company_id = ${companyId}::uuid AND reserved_key = ${reservedKey}
    LIMIT 1
  `);
  if (existing[0]?.id) return existing[0].id;
  const seed = ACCOUNT_GROUPS_SEED.find((g) => g.reservedKey === reservedKey);
  if (!seed) {
    throw new Error(`Missing system group seed for ${reservedKey}`);
  }
  const parentId = seed.parentReservedKey
    ? await ensureGroupInTx(tx, companyId, seed.parentReservedKey)
    : null;
  const created = await tx.execute<{ id: string }>(sql`
    INSERT INTO account_group (
      company_id, name, nature, normal_balance, parent_id,
      is_system, is_primary, reserved_key, sort_order
    ) VALUES (
      ${companyId}::uuid, ${seed.name}, ${seed.nature}, ${seed.normalBalance},
      ${parentId ? sql`${parentId}::uuid` : sql`NULL`},
      true, ${seed.isPrimary}, ${seed.reservedKey}, ${seed.sortOrder}
    )
    ON CONFLICT (company_id, reserved_key)
      WHERE reserved_key IS NOT NULL
      DO NOTHING
    RETURNING id::text AS id
  `);
  if (created[0]?.id) return created[0].id;
  const again = await tx.execute<{ id: string }>(sql`
    SELECT id::text AS id FROM account_group
    WHERE company_id = ${companyId}::uuid AND reserved_key = ${reservedKey}
    LIMIT 1
  `);
  return again[0]!.id;
}

async function findOrCreateAccountInTx(
  tx: Tx,
  companyId: string,
  name: string,
  reservedGroupKey: string,
): Promise<string> {
  const found = await tx.execute<{ id: string }>(sql`
    SELECT id::text AS id FROM account
    WHERE company_id = ${companyId}::uuid AND LOWER(name) = LOWER(${name})
    LIMIT 1
  `);
  if (found[0]?.id) return found[0].id;
  const grpId = await ensureGroupInTx(tx, companyId, reservedGroupKey);
  const created = await tx.execute<{ id: string }>(sql`
    INSERT INTO account (company_id, account_group_id, name, is_system, is_predefined)
    VALUES (${companyId}::uuid, ${grpId}::uuid, ${name}, true, false)
    RETURNING id::text AS id
  `);
  return created[0]!.id;
}

/**
 * Computes and optionally applies the idempotent stock sub-ledger -> GL backfill
 * across one or all tenants (DEC-02, D1, I4):
 * 1) Backfills missing `stock_movement (kind='opening')` from `stock_opening` / `stock_item`.
 * 2) Ties each mapped `stock_in_hand` ledger in `v_stock_gl_recon` using `"Stock opening"`
 *    or `"Opening Stock Revaluation Difference"` when an imported Stock-in-Hand GL opening exists.
 * 3) Refuses locked periods unless `includeLocked = true`.
 */
export async function runStockGlBackfill(
  client: DbClient,
  options: BackfillOptions,
): Promise<BackfillSummary> {
  const userId = options.userId ?? "backfill-stock-gl";
  const companies = options.companyId
    ? await client<
        { id: string; legal_name: string; books_begin_date: string | null }[]
      >`
        SELECT id::text AS id, legal_name, books_begin_date::text AS books_begin_date
        FROM company
        WHERE id = ${options.companyId}::uuid
        ORDER BY created_at ASC
      `
    : await client<
        { id: string; legal_name: string; books_begin_date: string | null }[]
      >`
        SELECT id::text AS id, legal_name, books_begin_date::text AS books_begin_date
        FROM company
        ORDER BY created_at ASC
      `;

  const reports: BackfillTenantReport[] = [];
  const blockedTenants: string[] = [];

  for (const co of companies) {
    const tenantReport = await withTenantTx(
      client,
      co.id,
      userId,
      async (tx): Promise<BackfillTenantReport> => {
        const cfgRows = await tx.execute<{
          inventory_accounting_mode: string | null;
        }>(sql`
          SELECT COALESCE(inventory_accounting_mode, 'perpetual') AS inventory_accounting_mode
          FROM stock_config
          WHERE company_id = ${co.id}::uuid
          LIMIT 1
        `);
        const mode: "perpetual" | "periodic" =
          cfgRows[0]?.inventory_accounting_mode === "periodic"
            ? "periodic"
            : "perpetual";
        const effectiveMode: "perpetual" | "periodic" =
          mode === "periodic" && options.enablePerpetual ? "perpetual" : mode;

        const postingDate = co.books_begin_date ?? currentIstIsoDate();

        // Step 1: Identify items with opening stock in stock_opening / stock_item missing kind='opening' movement
        const defaultStockAccRows = await tx.execute<{ id: string }>(sql`
          SELECT a.id::text AS id
          FROM account a
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE a.company_id = ${co.id}::uuid
            AND ag.reserved_key = 'stock_in_hand'
          ORDER BY a.is_system DESC, a.created_at ASC
          LIMIT 1
        `);
        const defaultStockAccountId = defaultStockAccRows[0]?.id ?? null;

        const missingOpenings = await tx.execute<{
          stock_item_id: string;
          godown_id: string | null;
          stock_account_id: string | null;
          qty: string;
          rate: string;
          value: string;
          occurred_on: string;
          idem_suffix: string;
        }>(sql`
          SELECT
            so.stock_item_id::text AS stock_item_id,
            so.godown_id::text AS godown_id,
            COALESCE(si.stock_account_id, sg.stock_account_id)::text AS stock_account_id,
            so.quantity::text AS qty,
            so.rate::text AS rate,
            so.value::text AS value,
            COALESCE(si.opening_date, ${postingDate}::date)::text AS occurred_on,
            COALESCE(so.godown_id::text, 'primary') || ':' || COALESCE(LOWER(so.batch_name), 'nobatch') || ':' || so.id::text AS idem_suffix
          FROM stock_opening so
          JOIN stock_item si ON si.id = so.stock_item_id AND si.company_id = so.company_id
          LEFT JOIN stock_group sg ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
          WHERE so.company_id = ${co.id}::uuid
            AND so.quantity > 0
            AND NOT EXISTS (
              SELECT 1 FROM stock_movement m
              WHERE m.company_id = so.company_id
                AND m.stock_item_id = so.stock_item_id
                AND m.kind = 'opening'
                AND COALESCE(m.godown_id::text, '') = COALESCE(so.godown_id::text, '')
            )
          UNION ALL
          SELECT
            si.id::text AS stock_item_id,
            si.default_godown_id::text AS godown_id,
            COALESCE(si.stock_account_id, sg.stock_account_id)::text AS stock_account_id,
            si.opening_quantity::text AS qty,
            COALESCE(si.opening_rate, 0)::text AS rate,
            COALESCE(si.opening_value, 0)::text AS value,
            COALESCE(si.opening_date, ${postingDate}::date)::text AS occurred_on,
            'item-master' AS idem_suffix
          FROM stock_item si
          LEFT JOIN stock_group sg ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
          WHERE si.company_id = ${co.id}::uuid
            AND si.opening_quantity > 0
            AND NOT EXISTS (
              SELECT 1 FROM stock_opening so
              WHERE so.company_id = si.company_id AND so.stock_item_id = si.id
            )
            AND NOT EXISTS (
              SELECT 1 FROM stock_movement m
              WHERE m.company_id = si.company_id
                AND m.stock_item_id = si.id
                AND m.kind = 'opening'
            )
        `);

        const pendingByAccount = new Map<string, Decimal>();
        if (!options.apply || effectiveMode === "periodic") {
          for (const mo of missingOpenings) {
            const valDec = new Decimal(mo.value || "0");
            const qtyDec = new Decimal(mo.qty || "0");
            const rateDec = new Decimal(mo.rate || "0");
            const effVal = valDec.gt(0) ? valDec : qtyDec.times(rateDec);
            const acctId = mo.stock_account_id ?? defaultStockAccountId;
            if (acctId && !effVal.isZero()) {
              pendingByAccount.set(
                acctId,
                (pendingByAccount.get(acctId) ?? new Decimal(0)).plus(effVal),
              );
            }
          }
        }

        let createdOpeningMovements = 0;
        if (options.apply && effectiveMode === "perpetual") {
          for (const mo of missingOpenings) {
            const valDec = new Decimal(mo.value || "0");
            const qtyDec = new Decimal(mo.qty || "0");
            const rateDec = new Decimal(mo.rate || "0");
            const effVal = valDec.gt(0) ? valDec : qtyDec.times(rateDec);
            const effRate = rateDec.gt(0)
              ? rateDec
              : qtyDec.gt(0)
                ? effVal.div(qtyDec)
                : new Decimal(0);
            const idem = `backfill-open:${co.id}:${mo.stock_item_id}:${mo.idem_suffix}`;
            const ins = await tx.execute<{ id: string }>(sql`
              INSERT INTO stock_movement (
                company_id, stock_item_id, godown_id, direction, kind,
                quantity, rate, value, occurred_on, voucher_id,
                reference_note, idempotency_key
              ) VALUES (
                ${co.id}::uuid, ${mo.stock_item_id}::uuid,
                ${mo.godown_id ? sql`${mo.godown_id}::uuid` : sql`NULL`},
                'in', 'opening', ${qtyDec.toFixed(4)}::numeric,
                ${effRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6)}::numeric,
                ${money(effVal)}::numeric,
                ${mo.occurred_on}::date, NULL,
                'Backfilled opening stock movement',
                ${idem}
              )
              ON CONFLICT (company_id, idempotency_key) DO NOTHING
              RETURNING id::text AS id
            `);
            if (ins[0]?.id) {
              createdOpeningMovements += 1;
              await tx.execute(sql`
                INSERT INTO stock_valuation_event (
                  company_id, stock_item_id, godown_id, movement_id,
                  occurred_on, seq_order, event_kind, direction,
                  quantity, unit_cost, value, running_qty, running_value,
                  cost_variance, replay_generation, idempotency_key
                ) VALUES (
                  ${co.id}::uuid, ${mo.stock_item_id}::uuid,
                  ${mo.godown_id ? sql`${mo.godown_id}::uuid` : sql`NULL`},
                  ${ins[0].id}::uuid, ${mo.occurred_on}::date, 0,
                  'opening', 'in', ${qtyDec.toFixed(4)}::numeric,
                  ${effRate.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6)}::numeric,
                  ${money(effVal)}::numeric, ${qtyDec.toFixed(4)}::numeric,
                  ${money(effVal)}::numeric, 0, 1, ${`evt:${idem}`}
                )
                ON CONFLICT (company_id, idempotency_key) DO NOTHING
              `);
            }
          }
        } else {
          createdOpeningMovements = missingOpenings.length;
        }

        // Step 2: Check period locks before GL adjustment
        const locks = await tx.execute<{ locked_upto_date: string }>(sql`
          SELECT locked_upto_date::text AS locked_upto_date
          FROM period_lock
          WHERE company_id = ${co.id}::uuid
          ORDER BY locked_upto_date DESC
          LIMIT 1
        `);
        const lockedUpto = locks[0]?.locked_upto_date ?? null;
        const isLockedForDate = Boolean(
          lockedUpto && postingDate <= lockedUpto,
        );

        if (
          mode === "periodic" &&
          options.enablePerpetual &&
          options.apply &&
          (!isLockedForDate || options.includeLocked)
        ) {
          await tx.execute(sql`
            INSERT INTO stock_config (company_id, inventory_accounting_mode)
            VALUES (${co.id}::uuid, 'perpetual')
            ON CONFLICT (company_id) DO UPDATE
              SET inventory_accounting_mode = 'perpetual',
                  updated_at = NOW()
          `);
        }

        // Read per-ledger subledger vs GL reconciliation (v_stock_gl_recon)
        const reconRows = await tx.execute<{
          stock_account_id: string;
          account_name: string;
          subledger_value: string;
          gl_balance: string;
          difference: string;
          opening_balance: string | null;
          opening_balance_type: string | null;
        }>(sql`
          SELECT r.stock_account_id::text, r.account_name,
                 r.subledger_value::text, r.gl_balance::text, r.diff::text AS difference,
                 a.opening_balance::text, a.opening_balance_type
          FROM v_stock_gl_recon r
          JOIN account a ON a.id = r.stock_account_id AND a.company_id = r.company_id
          WHERE r.company_id = ${co.id}::uuid
          ORDER BY r.account_name ASC
        `);

        const ledgerChecks: BackfillTenantReport["ledgerChecks"] = [];
        for (const r of reconRows) {
          const pendingVal = !options.apply
            ? (pendingByAccount.get(r.stock_account_id) ?? new Decimal(0))
            : new Decimal(0);
          const subDec = new Decimal(r.subledger_value || "0").plus(pendingVal);
          const glDec = new Decimal(r.gl_balance || "0");
          const diffDec = subDec
            .minus(glDec)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          const obRaw = new Decimal(r.opening_balance ?? "0");
          const obSigned =
            r.opening_balance_type === "Cr" ? obRaw.neg() : obRaw;
          const usesRevalContra = !obSigned.isZero();
          const contraName = usesRevalContra
            ? "Opening Stock Revaluation Difference"
            : "Stock opening";

          if (diffDec.isZero()) {
            ledgerChecks.push({
              accountId: r.stock_account_id,
              accountName: r.account_name,
              subledgerBefore: money(subDec),
              glBefore: money(glDec),
              diffBefore: "0.00",
              adjustmentAmount: "0.00",
              contraAccountName: contraName,
              diffAfter: "0.00",
              status: "balanced",
            });
            continue;
          }

          if (effectiveMode === "periodic") {
            ledgerChecks.push({
              accountId: r.stock_account_id,
              accountName: r.account_name,
              subledgerBefore: money(subDec),
              glBefore: money(glDec),
              diffBefore: money(diffDec),
              adjustmentAmount: "0.00",
              contraAccountName: contraName,
              diffAfter: money(diffDec),
              status: "skipped_periodic",
              reason:
                "Company uses periodic inventory accounting mode (pass --enable-perpetual to opt in)",
            });
            continue;
          }

          if (isLockedForDate && !options.includeLocked) {
            if (!blockedTenants.includes(co.id)) {
              blockedTenants.push(co.id);
            }
            ledgerChecks.push({
              accountId: r.stock_account_id,
              accountName: r.account_name,
              subledgerBefore: money(subDec),
              glBefore: money(glDec),
              diffBefore: money(diffDec),
              adjustmentAmount: money(diffDec.abs()),
              contraAccountName: contraName,
              diffAfter: money(diffDec),
              status: "blocked_locked",
              reason: `PERIOD_LOCKED: ${postingDate} <= ${lockedUpto} (re-run with --include-locked)`,
            });
            continue;
          }

          if (!options.apply) {
            ledgerChecks.push({
              accountId: r.stock_account_id,
              accountName: r.account_name,
              subledgerBefore: money(subDec),
              glBefore: money(glDec),
              diffBefore: money(diffDec),
              adjustmentAmount: money(diffDec.abs()),
              contraAccountName: contraName,
              diffAfter: "0.00",
              status: "planned",
            });
            continue;
          }

          const contraId = usesRevalContra
            ? await findOrCreateAccountInTx(
                tx,
                co.id,
                "Opening Stock Revaluation Difference",
                "reserves_surplus",
              )
            : await findOrCreateAccountInTx(
                tx,
                co.id,
                "Stock opening",
                "capital_account",
              );

          const adjAbs = money(diffDec.abs());
          const drAcc = diffDec.gt(0) ? r.stock_account_id : contraId;
          const crAcc = diffDec.gt(0) ? contraId : r.stock_account_id;
          const narration = usesRevalContra
            ? `Backfill Stock-in-hand difference (${r.account_name} vs imported GL opening)`
            : `Backfill Opening Stock to GL (${r.account_name})`;

          // When overriding a locked period explicitly via --include-locked, post using an unlocked backfill date OR post inside lifted lock check
          let targetDate = postingDate;
          if (isLockedForDate && options.includeLocked && lockedUpto) {
            const d = new Date(`${lockedUpto}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() + 1);
            targetDate = d.toISOString().slice(0, 10);
          }

          await createAndPostVoucher(tx, {
            companyId: co.id,
            userId,
            voucherType: "journal",
            date: targetDate,
            narration,
            isInvoice: false,
            lines: [
              { accountId: drAcc, debit: adjAbs, credit: "0.00", narration },
              { accountId: crAcc, debit: "0.00", credit: adjAbs, narration },
            ],
          });

          const afterRow = await tx.execute<{ difference: string }>(sql`
            SELECT diff::text AS difference
            FROM v_stock_gl_recon
            WHERE company_id = ${co.id}::uuid
              AND stock_account_id = ${r.stock_account_id}::uuid
            LIMIT 1
          `);
          ledgerChecks.push({
            accountId: r.stock_account_id,
            accountName: r.account_name,
            subledgerBefore: money(subDec),
            glBefore: money(glDec),
            diffBefore: money(diffDec),
            adjustmentAmount: adjAbs,
            contraAccountName: contraName,
            diffAfter: afterRow[0]?.difference ?? "0.00",
            status: "applied",
          });
        }

        return {
          companyId: co.id,
          legalName: co.legal_name,
          inventoryAccountingMode: effectiveMode,
          createdOpeningMovements,
          ledgerChecks,
        };
      },
    );

    reports.push(tenantReport);
  }

  return {
    dryRun: !options.apply,
    includeLocked: options.includeLocked,
    tenantsProcessed: reports.length,
    blockedTenants,
    reports,
  };
}

function parseCliArgs(argv: string[]): BackfillOptions {
  const apply = argv.includes("--apply");
  const dryRunExplicit = argv.includes("--dry-run");
  const includeLocked = argv.includes("--include-locked");
  const enablePerpetual = argv.includes("--enable-perpetual");
  const tenantIdx = argv.indexOf("--tenant");
  const companyIdx = argv.indexOf("--company-id");
  const companyId =
    tenantIdx >= 0 && argv[tenantIdx + 1]
      ? argv[tenantIdx + 1]
      : companyIdx >= 0 && argv[companyIdx + 1]
        ? argv[companyIdx + 1]
        : undefined;
  return {
    apply: apply && !dryRunExplicit,
    includeLocked,
    enablePerpetual,
    companyId,
  };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const client = createSql();
  try {
    const summary = await runStockGlBackfill(client, opts);
    console.log(JSON.stringify(summary, null, 2));
    if (summary.blockedTenants.length > 0) {
      console.error(
        `Refused locked period(s) for ${summary.blockedTenants.length} tenant(s). Re-run with --include-locked to override.`,
      );
      process.exitCode = 2;
    }
  } finally {
    await client.end({ timeout: 2 });
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  try {
    (process as { loadEnvFile?: () => void }).loadEnvFile?.();
  } catch {
    // .env is optional when environment variables are already set
  }
  main().catch((err) => {
    console.error("backfill:stock-gl failed:", err);
    process.exit(1);
  });
}
