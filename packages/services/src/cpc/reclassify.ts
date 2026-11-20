import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, Money, ReportScope } from "@indisoftpro/contracts";
import { splitAmountPaise, splitByPercentPaise } from "./split-rounding";
import {
  isCentreSelectableOnDate,
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
  type LedgerAnalysisConfig,
} from "./derivation";
import {
  assertCpcPermission,
  ensurePrimaryCategoryInTx,
  ensureUnassignedPcInTx,
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
  writeCpcAudit,
  type Tx,
} from "./masters";
import { CpcValidationError, type AnalysisMode, type ShareBasis } from "./types";

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export const reclassifyAllocationRowSchema = z.object({
  costCategoryId: z.string().uuid().optional().nullable(),
  costCentreId: z.string().uuid(),
  amountPaise: z.number().int().positive().optional().nullable(),
  amount: z.string().optional().nullable(),
  percent: z.union([z.string(), z.number()]).optional().nullable(),
  shareBasis: z.enum(["amount", "percent", "equal", "derived"]).optional(),
});

export const reclassifyVoucherLineSchema = z.object({
  voucherLineId: z.string().uuid(),
  reason: z
    .string()
    .trim()
    .min(3, "Enter a brief reason (at least 3 characters) for reclassification.")
    .max(500),
  profitCentreId: z.string().uuid().optional().nullable(),
  allocations: z.array(reclassifyAllocationRowSchema).optional(),
  templateId: z.string().uuid().optional().nullable(),
});

export type ReclassifyVoucherLineInput = z.input<
  typeof reclassifyVoucherLineSchema
>;

export interface ReclassifyVoucherLineResult {
  voucherLineId: string;
  voucherId: string;
  version: number;
  profitCentreId: string | null;
  costAllocationsCount: number;
  amountPaise: number;
}

export async function reclassifyVoucherLineAnalysisInTx(
  tx: Tx,
  scope: ReportScope,
  rawInput: ReclassifyVoucherLineInput,
): Promise<ReclassifyVoucherLineResult> {
  const input = reclassifyVoucherLineSchema.parse(rawInput);
  await assertCpcPermission(tx, scope, "analysis.reclassify");

  const lineRows = await tx.execute<{
    line_id: string;
    voucher_id: string;
    voucher_date: string;
    voucher_number: string;
    voucher_type: string;
    voucher_status: string;
    is_cancelled: boolean;
    account_id: string;
    ledger_name: string | null;
    debit: string;
    credit: string;
    profit_centre_id: string | null;
    profit_centre_source: string | null;
  }>(sql`
    SELECT
      vl.id::text AS line_id,
      v.id::text AS voucher_id,
      v.date::text AS voucher_date,
      v.voucher_number,
      v.voucher_type,
      v.status AS voucher_status,
      v.is_cancelled,
      vl.account_id::text,
      COALESCE(vl.ledger_name, a.name) AS ledger_name,
      vl.debit::text,
      vl.credit::text,
      vl.profit_centre_id::text,
      vl.profit_centre_source
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
    JOIN account a ON a.id = vl.account_id
    WHERE vl.company_id = ${scope.companyId}::uuid
      AND vl.id = ${input.voucherLineId}::uuid
    LIMIT 1
  `);
  const line = lineRows[0];
  if (!line) {
    throw new CpcValidationError("Posting line not found.", "NOT_FOUND");
  }
  if (line.is_cancelled) {
    throw new CpcValidationError("Cancelled vouchers cannot be reclassified.");
  }

  // Period lock check
  const lockRows = await tx.execute<{ locked_upto_date: string }>(sql`
    SELECT locked_upto_date::text
    FROM period_lock
    WHERE company_id = ${scope.companyId}::uuid
    ORDER BY locked_upto_date DESC
    LIMIT 1
  `);
  const lockedUpto = lockRows[0]?.locked_upto_date ?? null;
  if (lockedUpto && line.voucher_date <= lockedUpto) {
    throw new CpcValidationError(
      `Entries dated on or before ${lockedUpto} are in a locked period and cannot be reclassified until the period is unlocked.`,
      "PERIOD_LOCKED",
    );
  }

  const lineAmountPaise = new Decimal(line.debit || "0").gt(0)
    ? new Decimal(line.debit)
        .times(100)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toNumber()
    : new Decimal(line.credit || "0")
        .times(100)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toNumber();

  if (lineAmountPaise <= 0) {
    throw new CpcValidationError("Zero-amount posting lines cannot be allocated.");
  }

  const [primaryCat, unassignedPcId, ccAccess, pcAccess] = await Promise.all([
    ensurePrimaryCategoryInTx(tx, scope.companyId),
    ensureUnassignedPcInTx(tx, scope.companyId),
    getUserAllowedCentreScope(tx, scope.companyId, scope.userId, "cost_centre", "post"),
    getUserAllowedCentreScope(tx, scope.companyId, scope.userId, "profit_centre", "post"),
  ]);

  // Existing active allocations (to version and archive before state)
  const existingAllocs = await tx.execute<{
    id: string;
    cost_category_id: string | null;
    cost_centre_id: string | null;
    cost_centre_name: string | null;
    amount_paise: number;
    version: number;
  }>(sql`
    SELECT id::text, cost_category_id::text, cost_centre_id::text,
      cost_centre_name, amount_paise::int AS amount_paise, version
    FROM cost_centre_allocation
    WHERE company_id = ${scope.companyId}::uuid
      AND voucher_line_id = ${line.line_id}::uuid
      AND superseded_by IS NULL
    ORDER BY created_at ASC
  `);

  const maxVersionRows = await tx.execute<{ max_ver: number }>(sql`
    SELECT COALESCE(MAX(version), 0)::int AS max_ver
    FROM cost_centre_allocation
    WHERE company_id = ${scope.companyId}::uuid
      AND voucher_line_id = ${line.line_id}::uuid
  `);
  const nextVersion = (maxVersionRows[0]?.max_ver ?? 0) + 1;

  // Resolve requested template if templateId provided instead of raw rows
  let targetAllocRows = input.allocations;
  if (!targetAllocRows && input.templateId) {
    const tplRows = await tx.execute<{
      cost_category_id: string | null;
      rows: Array<{ costCentreId: string; percent: string }>;
    }>(sql`
      SELECT cost_category_id::text, rows
      FROM allocation_template
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.templateId}::uuid
        AND is_active = true
      LIMIT 1
    `);
    const tpl = tplRows[0];
    if (!tpl) {
      throw new CpcValidationError("Selected allocation template was not found.");
    }
    targetAllocRows = (tpl.rows ?? []).map((r) => ({
      costCategoryId: tpl.cost_category_id,
      costCentreId: r.costCentreId,
      percent: r.percent,
      shareBasis: "percent" as const,
    }));
  }

  let newCostCentreSummary: string | null = null;
  let newAllocsInserted = 0;

  if (targetAllocRows !== undefined && targetAllocRows.length > 0) {
    const ccIds = Array.from(new Set(targetAllocRows.map((a) => a.costCentreId)));
    const ccRows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
      sort_order: number;
    }>(sql`
      SELECT id::text, name, code, status, valid_from::text, valid_to::text, sort_order
      FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${sql.join(ccIds.map((id) => sql`${id}::uuid`), sql`, `)})
    `);
    const ccMap = new Map(ccRows.map((c) => [c.id, c]));

    for (const ccId of ccIds) {
      const cc = ccMap.get(ccId);
      if (!cc) {
        throw new CpcValidationError("One of the selected cost centres was not found.");
      }
      if (ccAccess.restricted && !ccAccess.allowedIds.has(ccId)) {
        throw new CpcValidationError(
          `You do not have permission to assign transactions to cost centre "${cc.name}".`,
          "FORBIDDEN",
        );
      }
      const sel = isCentreSelectableOnDate(
        {
          status: cc.status,
          validFrom: cc.valid_from,
          validTo: cc.valid_to,
        },
        line.voucher_date,
      );
      if (!sel.selectable) {
        throw new CpcValidationError(`"${cc.name}": ${sel.reason}`);
      }
    }

    // Group per category & split with largest-remainder rounding
    const grouped = new Map<string, typeof targetAllocRows>();
    for (const row of targetAllocRows) {
      const catId = row.costCategoryId || primaryCat.id;
      const arr = grouped.get(catId) ?? [];
      arr.push(row);
      grouped.set(catId, arr);
    }

    const builtRows: Array<{
      costCategoryId: string;
      costCentreId: string;
      costCentreName: string;
      amountPaise: number;
      sharePercent: string;
      shareBasis: ShareBasis;
    }> = [];

    for (const [catId, rows] of grouped.entries()) {
      const withPaise = rows.map((r) => ({
        ...r,
        resolvedPaise:
          typeof r.amountPaise === "number" && r.amountPaise > 0
            ? Math.round(r.amountPaise)
            : r.amount && !isNaN(Number(r.amount)) && Number(r.amount) > 0
              ? new Decimal(r.amount)
                  .times(100)
                  .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
                  .toNumber()
              : null,
      }));
      const explicitAmounts = withPaise.every((r) => r.resolvedPaise !== null);
      if (explicitAmounts) {
        const sum = withPaise.reduce((s, r) => s + r.resolvedPaise!, 0);
        if (sum !== lineAmountPaise) {
          throw new CpcValidationError(
            `Reclassification amounts sum to ₹${(sum / 100).toFixed(2)}, expected ₹${(lineAmountPaise / 100).toFixed(2)}.`,
          );
        }
        for (const r of withPaise) {
          const cc = ccMap.get(r.costCentreId)!;
          builtRows.push({
            costCategoryId: catId,
            costCentreId: cc.id,
            costCentreName: cc.name,
            amountPaise: r.resolvedPaise!,
            sharePercent: ((r.resolvedPaise! / lineAmountPaise) * 100).toFixed(4),
            shareBasis: r.shareBasis ?? "amount",
          });
        }
      } else {
        const allEqual = withPaise.every(
          (r) => r.percent === null || r.percent === undefined,
        );
        const split = allEqual
          ? splitAmountPaise(
              lineAmountPaise,
              withPaise.map((r) => {
                const cc = ccMap.get(r.costCentreId)!;
                return {
                  costCentreId: cc.id,
                  costCentreName: cc.name,
                  sortOrder: cc.sort_order,
                  code: cc.code,
                  weight: 1,
                };
              }),
            )
          : splitByPercentPaise(
              lineAmountPaise,
              withPaise.map((r) => {
                const cc = ccMap.get(r.costCentreId)!;
                return {
                  costCentreId: cc.id,
                  costCentreName: cc.name,
                  sortOrder: cc.sort_order,
                  code: cc.code,
                  percent: r.percent ?? 100 / withPaise.length,
                };
              }),
            );
        for (let i = 0; i < split.length; i++) {
          const s = split[i]!;
          const orig = withPaise[i]!;
          builtRows.push({
            costCategoryId: catId,
            costCentreId: s.costCentreId,
            costCentreName: s.costCentreName,
            amountPaise: s.amountPaise,
            sharePercent: s.sharePercent,
            shareBasis: orig.shareBasis ?? (allEqual ? "equal" : "percent"),
          });
        }
      }
    }

    const insertedIds: string[] = [];
    for (const row of builtRows) {
      const ins = await tx.execute<{ id: string }>(sql`
        INSERT INTO cost_centre_allocation (
          company_id, voucher_id, voucher_line_id,
          cost_category_id, cost_centre_id, cost_centre_name,
          amount, amount_paise, share_percent, share_basis,
          source, version, reclassify_reason, created_by
        ) VALUES (
          ${scope.companyId}::uuid,
          ${line.voucher_id}::uuid,
          ${line.line_id}::uuid,
          ${row.costCategoryId}::uuid,
          ${row.costCentreId}::uuid,
          ${row.costCentreName},
          ${new Decimal(row.amountPaise).div(100).toFixed(2)}::numeric,
          ${row.amountPaise},
          ${row.sharePercent}::numeric,
          ${row.shareBasis},
          'user',
          ${nextVersion},
          ${input.reason},
          ${scope.userId}
        )
        RETURNING id::text
      `);
      insertedIds.push(ins[0]!.id);
    }

    const firstNewId = insertedIds[0]!;
    if (existingAllocs.length > 0) {
      await tx.execute(sql`
        UPDATE cost_centre_allocation
        SET superseded_by = ${firstNewId}::uuid
        WHERE company_id = ${scope.companyId}::uuid
          AND id IN (${sql.join(
            existingAllocs.map((a) => sql`${a.id}::uuid`),
            sql`, `,
          )})
      `);
    }

    newAllocsInserted = builtRows.length;
    newCostCentreSummary = builtRows.map((b) => b.costCentreName).join(", ");
  }

  let nextProfitCentreId = line.profit_centre_id;
  if (input.profitCentreId !== undefined) {
    if (input.profitCentreId === null) {
      nextProfitCentreId = unassignedPcId;
    } else {
      const pcRows = await tx.execute<{
        id: string;
        name: string;
        status: string;
        valid_from: string | null;
        valid_to: string | null;
        is_system: boolean;
      }>(sql`
        SELECT id::text, name, status, valid_from::text, valid_to::text, is_system
        FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${input.profitCentreId}::uuid
        LIMIT 1
      `);
      const pc = pcRows[0];
      if (!pc) {
        throw new CpcValidationError("Selected profit centre was not found.");
      }
      if (
        !pc.is_system &&
        pcAccess.restricted &&
        !pcAccess.allowedIds.has(pc.id)
      ) {
        throw new CpcValidationError(
          `You do not have permission to assign transactions to profit centre "${pc.name}".`,
          "FORBIDDEN",
        );
      }
      const sel = isCentreSelectableOnDate(
        {
          status: pc.status,
          validFrom: pc.valid_from,
          validTo: pc.valid_to,
          isSystem: pc.is_system,
        },
        line.voucher_date,
      );
      if (!sel.selectable) {
        throw new CpcValidationError(`"${pc.name}": ${sel.reason}`);
      }
      nextProfitCentreId = pc.id;
    }
  }

  // Update metadata ONLY on voucher_line (debit and credit NEVER change)
  if (input.profitCentreId !== undefined || newCostCentreSummary !== null) {
    await tx.execute(sql`SELECT set_config('cpc.allow_line_meta_update', 'on', true)`);
    await tx.execute(sql`
      UPDATE voucher_line
      SET
        profit_centre_id = ${nextProfitCentreId ? sql`${nextProfitCentreId}::uuid` : sql`NULL`},
        profit_centre_source = ${
          input.profitCentreId !== undefined
            ? "reclassified"
            : line.profit_centre_source
        },
        cost_centre_name = ${
          newCostCentreSummary !== null
            ? newCostCentreSummary
            : sql`cost_centre_name`
        }
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${line.line_id}::uuid
    `);
  }

  await writeCpcAudit(tx, scope, {
    action: "reclassify",
    entityType: "voucher_line",
    entityId: line.line_id,
    changes: {
      voucherId: line.voucher_id,
      voucherNumber: line.voucher_number,
      reason: input.reason,
      version: nextVersion,
      before: {
        profitCentreId: line.profit_centre_id,
        allocations: existingAllocs,
      },
      after: {
        profitCentreId: nextProfitCentreId,
        allocations: targetAllocRows ?? null,
      },
    },
  });

  return {
    voucherLineId: line.line_id,
    voucherId: line.voucher_id,
    version: nextVersion,
    profitCentreId: nextProfitCentreId,
    costAllocationsCount: newAllocsInserted,
    amountPaise: lineAmountPaise,
  };
}

export async function reclassifyVoucherLineAnalysis(
  scope: ReportScope,
  rawInput: ReclassifyVoucherLineInput,
  customClient?: Sql,
): Promise<ReclassifyVoucherLineResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    reclassifyVoucherLineAnalysisInTx(tx, scope, rawInput),
  );
}

export interface NeedsAllocationItem {
  voucherId: string;
  voucherLineId: string;
  voucherNumber: string;
  voucherType: string;
  status: string;
  date: IsoDate;
  partyName: string | null;
  accountId: string;
  ledgerName: string;
  accountGroupId: string;
  accountGroupName: string;
  nature: string;
  amount: Money;
  amountPaise: number;
  side: "Dr" | "Cr";
  missingCostCentre: boolean;
  missingProfitCentre: boolean;
  effectiveCostCentreMode: AnalysisMode;
  effectiveProfitCentreMode: AnalysisMode;
  currentProfitCentreId: string | null;
  currentProfitCentreName: string | null;
  suggestedCostCentreId: string | null;
  suggestedCostCentreName: string | null;
  suggestedProfitCentreId: string | null;
  suggestedProfitCentreName: string | null;
  suggestionLabel: string | null;
}

export interface NeedsAllocationQueueResult {
  items: NeedsAllocationItem[];
  summary: {
    totalCount: number;
    missingCostCentreCount: number;
    missingProfitCentreCount: number;
    totalAmount: Money;
    totalAmountPaise: number;
  };
}

export async function getNeedsAllocationQueue(
  scope: ReportScope,
  filters?: {
    fromDate?: IsoDate;
    toDate?: IsoDate;
    voucherType?: string;
    accountGroupId?: string;
    includeDrafts?: boolean;
  },
  customClient?: Sql,
): Promise<NeedsAllocationQueueResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const settings = await getCpcSettingsInTx(tx, scope.companyId);
    if (!settings.effectiveEnabled) {
      return {
        items: [],
        summary: {
          totalCount: 0,
          missingCostCentreCount: 0,
          missingProfitCentreCount: 0,
          totalAmount: "0.00" as Money,
          totalAmountPaise: 0,
        },
      };
    }

    const rawFrom = filters?.fromDate ?? scope.period.from;
    const fromDate =
      settings.cpcApplyFromDate && rawFrom < settings.cpcApplyFromDate
        ? settings.cpcApplyFromDate
        : rawFrom;
    const toDate = filters?.toDate ?? scope.period.to;
    const unassignedPcId = await ensureUnassignedPcInTx(tx, scope.companyId);

    const groupRows = await tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
      nature: string;
      cost_centre_mode: string;
      profit_centre_mode: string;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text, nature,
        cost_centre_mode, profit_centre_mode,
        default_cost_centre_id::text, default_profit_centre_id::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const groupMap = new Map<string, AccountGroupAnalysisNode>(
      groupRows.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          parentId: g.parent_id,
          nature: g.nature,
          costCentreMode:
            g.cost_centre_mode as AccountGroupAnalysisNode["costCentreMode"],
          profitCentreMode:
            g.profit_centre_mode as AccountGroupAnalysisNode["profitCentreMode"],
          defaultCostCentreId: g.default_cost_centre_id,
          defaultProfitCentreId: g.default_profit_centre_id,
        },
      ]),
    );

    const candidateRows = await tx.execute<{
      voucher_id: string;
      voucher_line_id: string;
      voucher_number: string;
      voucher_type: string;
      voucher_status: string;
      date: string;
      party_name: string | null;
      account_id: string;
      ledger_name: string;
      account_group_id: string;
      account_group_name: string;
      nature: string;
      is_party: boolean;
      is_system: boolean;
      cost_centre_mode_override: string | null;
      profit_centre_mode_override: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
      debit: string;
      credit: string;
      profit_centre_id: string | null;
      profit_centre_name: string | null;
      alloc_count: number;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        vl.id::text AS voucher_line_id,
        v.voucher_number,
        v.voucher_type,
        v.status AS voucher_status,
        v.date::text,
        v.party_name,
        a.id::text AS account_id,
        COALESCE(vl.ledger_name, a.name) AS ledger_name,
        g.id::text AS account_group_id,
        g.name AS account_group_name,
        g.nature,
        a.is_party,
        a.is_system,
        a.cost_centre_mode_override,
        a.profit_centre_mode_override,
        a.default_cost_centre_id::text,
        a.default_profit_centre_id::text,
        vl.debit::text,
        vl.credit::text,
        vl.profit_centre_id::text,
        pc.name AS profit_centre_name,
        (
          SELECT COUNT(*)::int FROM cost_centre_allocation cca
          WHERE cca.company_id = vl.company_id
            AND cca.voucher_line_id = vl.id
            AND cca.superseded_by IS NULL
        ) AS alloc_count
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      LEFT JOIN profit_centre pc ON pc.id = vl.profit_centre_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND v.is_cancelled = false
        AND g.nature IN ('income', 'expense')
        AND ${
          filters?.includeDrafts
            ? sql`v.status IN ('posted', 'draft')`
            : sql`v.status = 'posted'`
        }
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
        ${filters?.voucherType ? sql`AND v.voucher_type = ${filters.voucherType}` : sql``}
        ${filters?.accountGroupId ? sql`AND g.id = ${filters.accountGroupId}::uuid` : sql``}
      ORDER BY v.date DESC, v.created_at DESC
      LIMIT 300
    `);

    // Historical mode lookup per accountId
    const histRows = await tx.execute<{
      account_id: string;
      cc_id: string | null;
      cc_name: string | null;
      pc_id: string | null;
      pc_name: string | null;
      cnt: number;
    }>(sql`
      SELECT
        vl.account_id::text,
        cca.cost_centre_id::text AS cc_id,
        cca.cost_centre_name AS cc_name,
        CASE WHEN pc.is_system = false THEN vl.profit_centre_id::text ELSE NULL END AS pc_id,
        CASE WHEN pc.is_system = false THEN pc.name ELSE NULL END AS pc_name,
        COUNT(*)::int AS cnt
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      LEFT JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id AND cca.superseded_by IS NULL
      LEFT JOIN profit_centre pc ON pc.id = vl.profit_centre_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND (cca.cost_centre_id IS NOT NULL OR pc.is_system = false)
      GROUP BY vl.account_id, cca.cost_centre_id, cca.cost_centre_name, pc.is_system, vl.profit_centre_id, pc.name
      ORDER BY cnt DESC
    `);
    const topHistByAccount = new Map<
      string,
      {
        ccId: string | null;
        ccName: string | null;
        pcId: string | null;
        pcName: string | null;
        cnt: number;
      }
    >();
    for (const h of histRows) {
      if (!topHistByAccount.has(h.account_id)) {
        topHistByAccount.set(h.account_id, {
          ccId: h.cc_id,
          ccName: h.cc_name,
          pcId: h.pc_id,
          pcName: h.pc_name,
          cnt: h.cnt,
        });
      }
    }

    const items: NeedsAllocationItem[] = [];
    let missingCcCount = 0;
    let missingPcCount = 0;
    let totalAmountPaise = 0;

    for (const r of candidateRows) {
      const ledgerCfg: LedgerAnalysisConfig = {
        accountId: r.account_id,
        accountName: r.ledger_name,
        accountGroupId: r.account_group_id,
        nature: r.nature,
        isParty: r.is_party,
        isSystem: r.is_system,
        costCentreModeOverride:
          (r.cost_centre_mode_override as AnalysisMode | null) ?? null,
        profitCentreModeOverride:
          (r.profit_centre_mode_override as AnalysisMode | null) ?? null,
        defaultCostCentreId: r.default_cost_centre_id,
        defaultProfitCentreId: r.default_profit_centre_id,
      };
      const eff = resolveEffectiveAnalysisMode(ledgerCfg, groupMap);

      const missingCc =
        settings.trackCostCentres &&
        eff.costCentreMode !== "none" &&
        r.alloc_count === 0;
      const missingPc =
        settings.trackProfitCentres &&
        eff.profitCentreMode !== "none" &&
        (!r.profit_centre_id || r.profit_centre_id === unassignedPcId);

      if (!missingCc && !missingPc) continue;

      const debitDec = new Decimal(r.debit || "0");
      const creditDec = new Decimal(r.credit || "0");
      const isDebit = debitDec.gt(0);
      const amountDec = isDebit ? debitDec : creditDec;
      const amountPaise = amountDec
        .times(100)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toNumber();
      if (amountPaise <= 0) continue;

      if (missingCc) missingCcCount++;
      if (missingPc) missingPcCount++;
      totalAmountPaise += amountPaise;

      const hist = topHistByAccount.get(r.account_id);
      items.push({
        voucherId: r.voucher_id,
        voucherLineId: r.voucher_line_id,
        voucherNumber: r.voucher_number,
        voucherType: r.voucher_type,
        status: r.voucher_status,
        date: r.date as IsoDate,
        partyName: r.party_name,
        accountId: r.account_id,
        ledgerName: r.ledger_name,
        accountGroupId: r.account_group_id,
        accountGroupName: r.account_group_name,
        nature: r.nature,
        amount: amountDec.toFixed(2) as Money,
        amountPaise,
        side: isDebit ? "Dr" : "Cr",
        missingCostCentre: missingCc,
        missingProfitCentre: missingPc,
        effectiveCostCentreMode: eff.costCentreMode,
        effectiveProfitCentreMode: eff.profitCentreMode,
        currentProfitCentreId: r.profit_centre_id,
        currentProfitCentreName: r.profit_centre_name,
        suggestedCostCentreId: missingCc ? (hist?.ccId ?? null) : null,
        suggestedCostCentreName: missingCc ? (hist?.ccName ?? null) : null,
        suggestedProfitCentreId: missingPc ? (hist?.pcId ?? null) : null,
        suggestedProfitCentreName: missingPc ? (hist?.pcName ?? null) : null,
        suggestionLabel: hist ? `Previously used ${hist.cnt}x on ${r.ledger_name}` : null,
      });
    }

    return {
      items,
      summary: {
        totalCount: items.length,
        missingCostCentreCount: missingCcCount,
        missingProfitCentreCount: missingPcCount,
        totalAmount: new Decimal(totalAmountPaise)
          .div(100)
          .toFixed(2) as Money,
        totalAmountPaise,
      },
    };
  });
}

export async function bulkAssignNeedsAllocation(
  scope: ReportScope,
  input: {
    items: Array<{
      voucherLineId: string;
      costCentreId?: string | null;
      profitCentreId?: string | null;
      templateId?: string | null;
    }>;
    reason?: string;
  },
  customClient?: Sql,
): Promise<{ updated: number }> {
  if (input.items.length === 0) return { updated: 0 };
  const client = customClient ?? pgClient;
  const reason =
    input.reason?.trim() || "Bulk assignment from Needs Allocation queue";

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "analysis.reclassify");
    let updated = 0;
    for (const item of input.items) {
      if (!item.costCentreId && !item.profitCentreId && !item.templateId) {
        continue;
      }
      await reclassifyVoucherLineAnalysisInTx(tx, scope, {
        voucherLineId: item.voucherLineId,
        reason,
        profitCentreId:
          item.profitCentreId !== undefined ? item.profitCentreId : undefined,
        allocations: item.costCentreId
          ? [{ costCentreId: item.costCentreId, shareBasis: "derived" }]
          : undefined,
        templateId: item.templateId ?? undefined,
      });
      updated++;
    }
    return { updated };
  });
}
