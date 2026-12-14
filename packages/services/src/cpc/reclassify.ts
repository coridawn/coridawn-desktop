import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";

ensureMoneyDecimalConfig();
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";
import { splitAmountPaise, splitByPercentPaise } from "./split-rounding";
import {
  deriveAnalysis,
  isCentreSelectableOnDate,
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
  type LedgerAnalysisConfig,
  type SelectableCentreRef,
} from "./derivation";
import { assertCentrePostingAllowed } from "./governance";
import {
  assertCpcPermission,
  ensurePrimaryCategoryInTx,
  ensureUnassignedPcInTx,
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
  writeCpcAudit,
  type Tx,
} from "./masters";
import {
  CpcValidationError,
  type AnalysisMode,
  type ShareBasis,
} from "./types";
import { evaluateBudgetControlInTx } from "./budgets";
import { moneyToPaise } from "./split-rounding";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import {
  extractSanitizedKeywords,
  recordCpcBehaviorPatternInTx,
} from "./smart-suggestions";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";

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
    .min(
      3,
      "Enter a brief reason (at least 3 characters) for reclassification.",
    )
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

  const lineAmountPaise = D(line.debit || "0").gt(0)
    ? parseInt(formatFixed(D(line.debit).times(100), 0), 10)
    : parseInt(formatFixed(D(line.credit || "0").times(100), 0), 10);

  if (lineAmountPaise <= 0) {
    throw new CpcValidationError(
      "Zero-amount posting lines cannot be allocated.",
    );
  }

  const [primaryCat, unassignedPcId, ccAccess, pcAccess] = await Promise.all([
    ensurePrimaryCategoryInTx(tx, scope.companyId),
    ensureUnassignedPcInTx(tx, scope.companyId),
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
      throw new CpcValidationError(
        "Selected allocation template was not found.",
      );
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
    const ccIds = Array.from(
      new Set(targetAllocRows.map((a) => a.costCentreId)),
    );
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
        AND id IN (${sql.join(
          ccIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    const ccMap = new Map(ccRows.map((c) => [c.id, c]));

    for (const ccId of ccIds) {
      const cc = ccMap.get(ccId);
      if (!cc) {
        throw new CpcValidationError(
          "One of the selected cost centres was not found.",
        );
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
            ? parseInt(formatFixed(r.amountPaise, 0), 10)
            : r.amount && parseSafeDecimal(r.amount).gt(0)
              ? parseInt(
                  formatFixed(parseSafeDecimal(r.amount).times(100), 0),
                  10,
                )
              : null,
      }));
      const explicitAmounts = withPaise.every((r) => r.resolvedPaise !== null);
      if (explicitAmounts) {
        const sum = withPaise.reduce((s, r) => s + r.resolvedPaise!, 0);
        if (sum !== lineAmountPaise) {
          throw new CpcValidationError(
            `Reclassification amounts sum to ₹${formatMoney(D(sum).div(100))}, expected ₹${formatMoney(D(lineAmountPaise).div(100))}.`,
          );
        }
        for (const r of withPaise) {
          const cc = ccMap.get(r.costCentreId)!;
          builtRows.push({
            costCategoryId: catId,
            costCentreId: cc.id,
            costCentreName: cc.name,
            amountPaise: r.resolvedPaise!,
            sharePercent: formatFixed(
              D(r.resolvedPaise!).div(lineAmountPaise).times(100),
              4,
            ),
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

    const newIds = builtRows.map(() => randomUUID());
    const firstNewId = newIds[0]!;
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

    for (let idx = 0; idx < builtRows.length; idx++) {
      const row = builtRows[idx]!;
      const rowId = newIds[idx]!;
      await tx.execute(sql`
        INSERT INTO cost_centre_allocation (
          id, company_id, voucher_id, voucher_line_id,
          cost_category_id, cost_centre_id, cost_centre_name,
          amount, amount_paise, share_percent, share_basis,
          source, version, reclassify_reason, created_by
        ) VALUES (
          ${rowId}::uuid,
          ${scope.companyId}::uuid,
          ${line.voucher_id}::uuid,
          ${line.line_id}::uuid,
          ${row.costCategoryId}::uuid,
          ${row.costCentreId}::uuid,
          ${row.costCentreName},
          ${formatMoney(D(row.amountPaise).div(100))}::numeric,
          ${row.amountPaise},
          ${row.sharePercent}::numeric,
          ${row.shareBasis},
          'user',
          ${nextVersion},
          ${input.reason},
          ${scope.userId}
        )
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
    await tx.execute(
      sql`SELECT set_config('cpc.allow_line_meta_update', 'on', true)`,
    );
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

  // Feed Tier 1 behavioral pattern memory + causal timeline atomically
  const primaryTargetCcId = targetAllocRows?.[0]?.costCentreId ?? null;
  if (primaryTargetCcId && newCostCentreSummary) {
    await recordCpcBehaviorPatternInTx(tx, scope.companyId, {
      voucherType: line.voucher_type,
      accountId: line.account_id,
      suggestedField: "cost_centre",
      suggestedTargetId: primaryTargetCcId,
      suggestedLabel: newCostCentreSummary,
    });
  }
  if (nextProfitCentreId && nextProfitCentreId !== unassignedPcId) {
    const pcLabelRows = await tx.execute<{ name: string }>(sql`
      SELECT name FROM profit_centre
      WHERE company_id = ${scope.companyId}::uuid AND id = ${nextProfitCentreId}::uuid
      LIMIT 1
    `);
    const pcLabel = pcLabelRows[0]?.name ?? "Profit Centre";
    await recordCpcBehaviorPatternInTx(tx, scope.companyId, {
      voucherType: line.voucher_type,
      accountId: line.account_id,
      suggestedField: "profit_centre",
      suggestedTargetId: nextProfitCentreId,
      suggestedLabel: pcLabel,
    });
  }

  await recordCpcTimelineEventInTx(tx, scope, {
    correlationId: `voucher:${line.voucher_id}`,
    eventType: "RECLASSIFICATION_POSTED",
    causalSeq: CAUSAL_EVENT_SEQ.RECLASSIFICATION_POSTED,
    category: "allocation",
    eventDate: line.voucher_date,
    voucherId: line.voucher_id,
    costCentreId: primaryTargetCcId,
    profitCentreId: nextProfitCentreId,
    summary: `${line.voucher_number} (${line.ledger_name || "Ledger"}) reclassified${newCostCentreSummary ? ` to ${newCostCentreSummary}` : ""} — ${input.reason}`,
    pnlImpactStatus: "INCLUDED_PNL",
    diff: {
      reason: input.reason,
      version: nextVersion,
    },
    actorType: "user",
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
      reserved_key: string | null;
      cost_centre_mode: string;
      profit_centre_mode: string;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text, nature, reserved_key,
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
          reservedKey: g.reserved_key,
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

      const debitDec = D(r.debit || "0");
      const creditDec = D(r.credit || "0");
      const isDebit = debitDec.gt(0);
      const amountDec = isDebit ? debitDec : creditDec;
      const amountPaise = parseInt(formatFixed(amountDec.times(100), 0), 10);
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
        amount: formatMoney(amountDec) as Money,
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
        suggestionLabel: hist
          ? `Previously used ${hist.cnt}x on ${r.ledger_name}`
          : null,
      });
    }

    return {
      items,
      summary: {
        totalCount: items.length,
        missingCostCentreCount: missingCcCount,
        missingProfitCentreCount: missingPcCount,
        totalAmount: formatMoney(D(totalAmountPaise).div(100)) as Money,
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

export interface BackfillPreviewItem {
  voucherLineId: string;
  voucherId: string;
  voucherNumber: string;
  date: IsoDate;
  ledgerName: string;
  amount: Money;
  fillCostCentreName: string | null;
  fillProfitCentreName: string | null;
}

export interface BackfillPreviewResult {
  fromDate: IsoDate;
  toDate: IsoDate;
  lockedUptoDate: IsoDate | null;
  totalUnallocatedLines: number;
  eligibleLines: number;
  skippedLockedLines: number;
  previewItems: BackfillPreviewItem[];
}

export interface BackfillApplyResult {
  fromDate: IsoDate;
  toDate: IsoDate;
  updatedLines: number;
  skippedLockedLines: number;
}

async function computeBackfillPlanInTx(
  tx: Tx,
  scope: ReportScope,
  fromDate: IsoDate,
  toDate: IsoDate,
) {
  if (fromDate > toDate) {
    throw new CpcValidationError(
      "From date cannot be after To date.",
      "INVALID_DATE_RANGE",
    );
  }
  const settings = await getCpcSettingsInTx(tx, scope.companyId);
  if (!settings.effectiveEnabled) {
    throw new CpcValidationError(
      "Enable Cost & Profit Centres before running default backfill.",
      "CPC_DISABLED",
    );
  }

  const [
    primaryCat,
    unassignedPcId,
    lockRows,
    groupRows,
    accountRows,
    ccRows,
    pcRows,
  ] = await Promise.all([
    ensurePrimaryCategoryInTx(tx, scope.companyId),
    ensureUnassignedPcInTx(tx, scope.companyId),
    tx.execute<{ locked_upto_date: string }>(sql`
        SELECT locked_upto_date::text
        FROM period_lock
        WHERE company_id = ${scope.companyId}::uuid
        ORDER BY locked_upto_date DESC
        LIMIT 1
      `),
    tx.execute<{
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
      `),
    tx.execute<{
      id: string;
      name: string;
      account_group_id: string;
      nature: string | null;
      is_party: boolean;
      is_system: boolean;
      cost_centre_mode: string | null;
      profit_centre_mode: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
        SELECT a.id::text, a.name, a.account_group_id::text,
          ag.nature, a.is_party, a.is_system,
          a.cost_centre_mode_override AS cost_centre_mode,
          a.profit_centre_mode_override AS profit_centre_mode,
          a.default_cost_centre_id::text, a.default_profit_centre_id::text
        FROM account a
        LEFT JOIN account_group ag ON ag.id = a.account_group_id AND ag.company_id = a.company_id
        WHERE a.company_id = ${scope.companyId}::uuid
      `),
    tx.execute<{
      id: string;
      name: string;
      code: string;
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
  ]);

  const lockedUpto = (lockRows[0]?.locked_upto_date ?? null) as IsoDate | null;
  const groupMap = new Map<string, AccountGroupAnalysisNode>(
    groupRows.map((g) => [
      g.id,
      {
        id: g.id,
        name: g.name,
        parentId: g.parent_id,
        nature: g.nature,
        costCentreMode: g.cost_centre_mode as AnalysisMode,
        profitCentreMode: g.profit_centre_mode as AnalysisMode,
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
        nature: a.nature ?? "expense",
        isParty: Boolean(a.is_party),
        isSystem: Boolean(a.is_system),
        costCentreModeOverride: a.cost_centre_mode as AnalysisMode | null,
        profitCentreModeOverride: a.profit_centre_mode as AnalysisMode | null,
        defaultCostCentreId: a.default_cost_centre_id,
        defaultProfitCentreId: a.default_profit_centre_id,
      },
    ]),
  );
  const ccById = new Map<string, SelectableCentreRef>(
    ccRows.map((c) => [
      c.id,
      {
        id: c.id,
        name: c.name,
        code: c.code,
        sortOrder: c.sort_order,
        status: c.status,
        validFrom: c.valid_from as IsoDate | null,
        validTo: c.valid_to as IsoDate | null,
        defaultProfitCentreId: c.default_profit_centre_id,
      },
    ]),
  );
  const pcById = new Map<string, SelectableCentreRef>(
    pcRows.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        code: p.code,
        sortOrder: p.sort_order,
        status: p.status,
        validFrom: p.valid_from as IsoDate | null,
        validTo: p.valid_to as IsoDate | null,
        isSystem: p.is_system,
      },
    ]),
  );

  // Pull candidate posted P&L lines in [fromDate, toDate]
  const lineRows = await tx.execute<{
    line_id: string;
    voucher_id: string;
    voucher_number: string;
    voucher_date: string;
    account_id: string;
    party_account_id: string | null;
    ledger_name: string;
    debit: string;
    credit: string;
    profit_centre_id: string | null;
    has_primary_cc: boolean;
  }>(sql`
    SELECT
      vl.id::text AS line_id,
      v.id::text AS voucher_id,
      v.voucher_number,
      v.date::text AS voucher_date,
      vl.account_id::text,
      (
        SELECT vl_p.account_id::text
        FROM voucher_line vl_p
        JOIN account a_p ON a_p.id = vl_p.account_id AND a_p.company_id = vl_p.company_id
        WHERE vl_p.company_id = vl.company_id
          AND vl_p.voucher_id = vl.voucher_id
          AND a_p.is_party = true
        ORDER BY vl_p.created_at ASC
        LIMIT 1
      ) AS party_account_id,
      a.name AS ledger_name,
      vl.debit::text,
      vl.credit::text,
      vl.profit_centre_id::text,
      EXISTS (
        SELECT 1 FROM cost_centre_allocation cca
        WHERE cca.company_id = vl.company_id
          AND cca.voucher_line_id = vl.id
          AND cca.cost_category_id = ${primaryCat.id}::uuid
          AND cca.superseded_by IS NULL
      ) AS has_primary_cc
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
    JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
    JOIN account_group ag ON ag.id = a.account_group_id AND ag.company_id = a.company_id
    WHERE vl.company_id = ${scope.companyId}::uuid
      AND v.status = 'posted'
      AND v.is_cancelled = false
      AND v.date >= ${fromDate}::date
      AND v.date <= ${toDate}::date
      AND (ag.nature IN ('income', 'expense') OR ag.reserved_key = 'purchase_accounts')
      AND a.is_party = false
    ORDER BY v.date ASC, v.voucher_number ASC, vl.created_at ASC
  `);

  let totalUnallocatedLines = 0;
  let skippedLockedLines = 0;
  const plan: Array<{
    voucherLineId: string;
    voucherId: string;
    voucherNumber: string;
    date: IsoDate;
    ledgerName: string;
    amount: Money;
    amountPaise: number;
    fillCc: {
      costCategoryId: string;
      costCentreId: string;
      costCentreName: string;
    } | null;
    fillPc: {
      profitCentreId: string;
      profitCentreName: string;
    } | null;
  }> = [];

  for (const r of lineRows) {
    const missingCc = settings.trackCostCentres && !r.has_primary_cc;
    const missingPc =
      settings.trackProfitCentres &&
      (!r.profit_centre_id || r.profit_centre_id === unassignedPcId);
    if (!missingCc && !missingPc) continue;

    totalUnallocatedLines++;
    const vDate = r.voucher_date as IsoDate;
    if (lockedUpto && vDate <= lockedUpto) {
      skippedLockedLines++;
      continue;
    }

    const ledgerCfg = accountMap.get(r.account_id);
    if (!ledgerCfg) continue;
    const partyCfg = r.party_account_id
      ? accountMap.get(r.party_account_id)
      : undefined;
    const effectiveMode = resolveEffectiveAnalysisMode(ledgerCfg, groupMap);

    const drDec = D(r.debit || "0");
    const absDec = drDec.gt(0) ? drDec : D(r.credit || "0");
    const absPaise = parseInt(formatFixed(absDec.times(100), 0), 10);

    const derived = deriveAnalysis(
      {
        lineNo: 1,
        ledgerName: r.ledger_name,
        amountPaise: absPaise,
      },
      {
        postingDate: vDate,
        applyFromDate: null,
        trackCostCentres: missingCc,
        trackProfitCentres: missingPc,
        derivationOrder: settings.cpcDerivationOrder,
        primaryCategoryId: primaryCat.id,
        effectiveMode: {
          ...effectiveMode,
          costCentreMode: missingCc ? "optional" : "none",
          profitCentreMode: missingPc ? "optional" : "none",
        },
        costCentresById: ccById,
        profitCentresById: pcById,
        partyDefaultCostCentreId: partyCfg?.defaultCostCentreId ?? null,
        partyDefaultProfitCentreId: partyCfg?.defaultProfitCentreId ?? null,
        companyDefaultProfitCentreId: settings.defaultProfitCentreId ?? null,
        unassignedProfitCentreId: unassignedPcId,
      },
    );

    const candidateCc = missingCc ? (derived.costAllocations[0] ?? null) : null;
    const candidatePcId =
      missingPc &&
      derived.profitCentreId &&
      derived.profitCentreId !== unassignedPcId
        ? derived.profitCentreId
        : null;
    if (!candidateCc && !candidatePcId) continue;

    const fillPcName = candidatePcId
      ? (pcById.get(candidatePcId)?.name ?? null)
      : null;

    plan.push({
      voucherLineId: r.line_id,
      voucherId: r.voucher_id,
      voucherNumber: r.voucher_number,
      date: vDate,
      ledgerName: r.ledger_name,
      amount: formatMoney(absDec) as Money,
      amountPaise: absPaise,
      fillCc: candidateCc
        ? {
            costCategoryId: candidateCc.costCategoryId,
            costCentreId: candidateCc.costCentreId,
            costCentreName: candidateCc.costCentreName,
          }
        : null,
      fillPc:
        candidatePcId && fillPcName
          ? { profitCentreId: candidatePcId, profitCentreName: fillPcName }
          : null,
    });
  }

  return {
    lockedUpto,
    totalUnallocatedLines,
    skippedLockedLines,
    plan,
  };
}

export async function previewDefaultBackfill(
  scope: ReportScope,
  input: { fromDate: IsoDate; toDate: IsoDate },
  customClient?: Sql,
): Promise<BackfillPreviewResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "analysis.reclassify");
    const res = await computeBackfillPlanInTx(
      tx,
      scope,
      input.fromDate,
      input.toDate,
    );
    return {
      fromDate: input.fromDate,
      toDate: input.toDate,
      lockedUptoDate: res.lockedUpto,
      totalUnallocatedLines: res.totalUnallocatedLines,
      eligibleLines: res.plan.length,
      skippedLockedLines: res.skippedLockedLines,
      previewItems: res.plan.slice(0, 50).map((p) => ({
        voucherLineId: p.voucherLineId,
        voucherId: p.voucherId,
        voucherNumber: p.voucherNumber,
        date: p.date,
        ledgerName: p.ledgerName,
        amount: p.amount,
        fillCostCentreName: p.fillCc?.costCentreName ?? null,
        fillProfitCentreName: p.fillPc?.profitCentreName ?? null,
      })),
    };
  });
}

export async function applyDefaultBackfill(
  scope: ReportScope,
  input: { fromDate: IsoDate; toDate: IsoDate },
  customClient?: Sql,
): Promise<BackfillApplyResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "analysis.reclassify");
    const res = await computeBackfillPlanInTx(
      tx,
      scope,
      input.fromDate,
      input.toDate,
    );
    if (res.plan.length === 0) {
      return {
        fromDate: input.fromDate,
        toDate: input.toDate,
        updatedLines: 0,
        skippedLockedLines: res.skippedLockedLines,
      };
    }

    await tx.execute(
      sql`SELECT set_config('cpc.allow_line_meta_update', 'on', true)`,
    );

    for (const item of res.plan) {
      if (item.fillCc) {
        const amtStr = formatMoney(D(item.amountPaise).div(100));
        await tx.execute(sql`
          INSERT INTO cost_centre_allocation (
            company_id, voucher_id, voucher_line_id, cost_category_id, cost_centre_id,
            cost_centre_name, amount, amount_paise, share_percent, share_basis,
            source, version, created_by
          ) VALUES (
            ${scope.companyId}::uuid,
            ${item.voucherId}::uuid,
            ${item.voucherLineId}::uuid,
            ${item.fillCc.costCategoryId}::uuid,
            ${item.fillCc.costCentreId}::uuid,
            ${item.fillCc.costCentreName},
            ${amtStr}::numeric,
            ${item.amountPaise},
            100.0000::numeric,
            'derived',
            'rule',
            1,
            ${scope.userId}
          )
        `);
        await tx.execute(sql`
          UPDATE voucher_line
          SET cost_centre_name = ${item.fillCc.costCentreName}
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${item.voucherLineId}::uuid
        `);
      }

      if (item.fillPc) {
        await tx.execute(sql`
          UPDATE voucher_line
          SET profit_centre_id = ${item.fillPc.profitCentreId}::uuid,
              profit_centre_source = 'rule'
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${item.voucherLineId}::uuid
        `);
      }
    }

    await writeCpcAudit(tx, scope, {
      action: "CPC_GUIDED_BACKFILL",
      entityType: "voucher_line",
      entityId: scope.companyId,
      changes: {
        fromDate: input.fromDate,
        toDate: input.toDate,
        updatedLines: res.plan.length,
        skippedLockedLines: res.skippedLockedLines,
      },
    });

    return {
      fromDate: input.fromDate,
      toDate: input.toDate,
      updatedLines: res.plan.length,
      skippedLockedLines: res.skippedLockedLines,
    };
  });
}

/**
 * Validates all CPC rules (mandatory mode, centre status/validity dates,
 * user centre posting scope, and budget control) for an existing draft voucher
 * before posting it via kernel.postVoucher.
 */
export async function validateDraftCpcBeforePostInTx(
  tx: Tx,
  scope: Pick<ReportScope, "companyId" | "userId">,
  voucherId: string,
  options?: { budgetOverrideReason?: string | null },
): Promise<void> {
  const settings = await getCpcSettingsInTx(tx, scope.companyId);
  if (!settings.effectiveEnabled) return;

  const vRows = await tx.execute<{
    id: string;
    date: string;
    voucher_type: string;
    voucher_number: string;
    reference_id: string | null;
    reference_no: string | null;
    purchase_order_id: string | null;
    status: string;
  }>(sql`
    SELECT id::text, date::text, voucher_type, voucher_number, reference_id::text, reference_no, purchase_order_id::text, status
    FROM voucher
    WHERE company_id = ${scope.companyId}::uuid AND id = ${voucherId}::uuid
    LIMIT 1
  `);
  const v = vRows[0];
  if (!v || v.status !== "draft") return;

  const postingDate = v.date as IsoDate;
  const isExemptByDate = Boolean(
    settings.cpcApplyFromDate && postingDate < settings.cpcApplyFromDate,
  );

  const caps = await getCpcSchemaCapsInTx(tx);
  const [
    unassignedPcId,
    groupRows,
    lineRows,
    allocRows,
    ccRows,
    pcRows,
    ccAccess,
    pcAccess,
  ] = await Promise.all([
    ensureUnassignedPcInTx(tx, scope.companyId),
    tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
      nature: string;
      reserved_key: string | null;
      cost_centre_mode: string;
      profit_centre_mode: string;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text, nature, reserved_key,
        cost_centre_mode, profit_centre_mode,
        default_cost_centre_id::text, default_profit_centre_id::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
    `),
    tx.execute<{
      id: string;
      account_id: string;
      ledger_name: string | null;
      debit: string;
      credit: string;
      profit_centre_id: string | null;
      account_name: string;
      account_group_id: string;
      nature: string;
      is_party: boolean;
      is_system: boolean;
      cost_centre_mode_override: string | null;
      profit_centre_mode_override: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT vl.id::text, vl.account_id::text, vl.ledger_name,
        vl.debit::text, vl.credit::text, vl.profit_centre_id::text,
        a.name AS account_name, a.account_group_id::text, g.nature,
        a.is_party, a.is_system,
        a.cost_centre_mode_override, a.profit_centre_mode_override,
        a.default_cost_centre_id::text, a.default_profit_centre_id::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND vl.voucher_id = ${voucherId}::uuid
      ORDER BY vl.created_at ASC
    `),
    tx.execute<{
      voucher_line_id: string;
      cost_category_id: string | null;
      cost_centre_id: string | null;
      amount: string;
      amount_paise: number;
    }>(sql`
      SELECT voucher_line_id::text, cost_category_id::text, cost_centre_id::text,
        amount::text, COALESCE(amount_paise, 0)::int AS amount_paise
      FROM cost_centre_allocation
      WHERE company_id = ${scope.companyId}::uuid
        AND voucher_id = ${voucherId}::uuid
        AND superseded_by IS NULL
        AND cost_centre_id IS NOT NULL
    `),
    tx.execute<{
      id: string;
      name: string;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
      lifecycle_state: string;
      lock_actual_primary_costs: boolean;
      lock_actual_secondary_allocations: boolean;
      lock_actual_revenues: boolean;
      lock_plan_budgets: boolean;
      lock_po_commitments: boolean;
    }>(sql`
      SELECT id::text, name, status, valid_from::text, valid_to::text,
             ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_primary_costs, false)` : sql`false`} AS lock_actual_primary_costs,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_secondary_allocations, false)` : sql`false`} AS lock_actual_secondary_allocations,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_revenues, false)` : sql`false`} AS lock_actual_revenues,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_plan_budgets, false)` : sql`false`} AS lock_plan_budgets,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_po_commitments, false)` : sql`false`} AS lock_po_commitments
      FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid
    `),
    tx.execute<{
      id: string;
      name: string;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
      is_system: boolean;
      lifecycle_state: string;
      lock_actual_primary_costs: boolean;
      lock_actual_secondary_allocations: boolean;
      lock_actual_revenues: boolean;
      lock_plan_budgets: boolean;
      lock_po_commitments: boolean;
    }>(sql`
      SELECT id::text, name, status, valid_from::text, valid_to::text, is_system,
             ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_primary_costs, false)` : sql`false`} AS lock_actual_primary_costs,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_secondary_allocations, false)` : sql`false`} AS lock_actual_secondary_allocations,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_revenues, false)` : sql`false`} AS lock_actual_revenues,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_plan_budgets, false)` : sql`false`} AS lock_plan_budgets,
             ${caps.costCentreLifecycle ? sql`COALESCE(lock_po_commitments, false)` : sql`false`} AS lock_po_commitments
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
        defaultCostCentreId: g.default_cost_centre_id,
        defaultProfitCentreId: g.default_profit_centre_id,
      },
    ]),
  );
  const ccById = new Map(ccRows.map((c) => [c.id, c]));
  const pcById = new Map(pcRows.map((p) => [p.id, p]));
  const allocsByLine = new Map<string, Array<(typeof allocRows)[number]>>();
  for (const a of allocRows) {
    const arr = allocsByLine.get(a.voucher_line_id) ?? [];
    arr.push(a);
    allocsByLine.set(a.voucher_line_id, arr);
  }

  const budgetEntries: Array<{
    accountId: string;
    amountPaise: number;
    profitCentreId: string | null;
    costCentreAllocations: Array<{
      costCategoryId: string | null;
      costCentreId: string;
      amountPaise: number;
    }>;
  }> = [];

  for (let idx = 0; idx < lineRows.length; idx++) {
    const line = lineRows[idx]!;
    const drPaise = moneyToPaise(line.debit || "0");
    const crPaise = moneyToPaise(line.credit || "0");
    const absPaise = Math.abs(drPaise - crPaise);
    if (absPaise <= 0) continue;

    const isCreditNoteOrReversal =
      v.voucher_type === "credit_note" ||
      v.voucher_type === "debit_note" ||
      Boolean(v.reference_id);
    const linePostingKind = isCreditNoteOrReversal
      ? ("reversal_or_settlement" as const)
      : line.nature === "income"
        ? ("revenue" as const)
        : ("primary_cost" as const);

    const lineAllocs = allocsByLine.get(line.id) ?? [];
    for (const a of lineAllocs) {
      if (!a.cost_centre_id) continue;
      if (ccAccess.restricted && !ccAccess.allowedIds.has(a.cost_centre_id)) {
        throw new CpcValidationError(
          `You do not have permission to post to the selected cost centre on line ${idx + 1}.`,
        );
      }
      const cc = ccById.get(a.cost_centre_id);
      if (!cc) {
        throw new CpcValidationError(
          `Cost centre on line ${idx + 1} does not exist in this company.`,
        );
      }
      assertCentrePostingAllowed(
        {
          name: cc.name,
          status: cc.status,
          validFrom: cc.valid_from,
          validTo: cc.valid_to,
          lifecycleState: cc.lifecycle_state,
          lockActualPrimaryCosts: cc.lock_actual_primary_costs,
          lockActualSecondaryAllocations: cc.lock_actual_secondary_allocations,
          lockActualRevenues: cc.lock_actual_revenues,
          lockPlanBudgets: cc.lock_plan_budgets,
          lockPoCommitments: cc.lock_po_commitments,
        },
        { postingDate, postingKind: linePostingKind },
      );
    }

    if (line.profit_centre_id) {
      if (
        pcAccess.restricted &&
        line.profit_centre_id !== unassignedPcId &&
        !pcAccess.allowedIds.has(line.profit_centre_id)
      ) {
        throw new CpcValidationError(
          `You do not have permission to post to the selected profit centre on line ${idx + 1}.`,
        );
      }
      const pc = pcById.get(line.profit_centre_id);
      if (!pc) {
        throw new CpcValidationError(
          `Profit centre on line ${idx + 1} does not exist in this company.`,
        );
      }
      assertCentrePostingAllowed(
        {
          name: pc.name,
          status: pc.status,
          validFrom: pc.valid_from,
          validTo: pc.valid_to,
          isSystem: pc.is_system,
          lifecycleState: pc.lifecycle_state,
          lockActualPrimaryCosts: pc.lock_actual_primary_costs,
          lockActualSecondaryAllocations: pc.lock_actual_secondary_allocations,
          lockActualRevenues: pc.lock_actual_revenues,
          lockPlanBudgets: pc.lock_plan_budgets,
          lockPoCommitments: pc.lock_po_commitments,
        },
        { postingDate, postingKind: linePostingKind },
      );
    }

    const eff = resolveEffectiveAnalysisMode(
      {
        accountId: line.account_id,
        accountName: line.ledger_name || line.account_name,
        accountGroupId: line.account_group_id,
        nature: line.nature,
        isParty: line.is_party,
        isSystem: line.is_system,
        costCentreModeOverride:
          (line.cost_centre_mode_override as AnalysisMode | null) ?? null,
        profitCentreModeOverride:
          (line.profit_centre_mode_override as AnalysisMode | null) ?? null,
        defaultCostCentreId: line.default_cost_centre_id,
        defaultProfitCentreId: line.default_profit_centre_id,
      },
      groupMap,
    );

    if (!isExemptByDate) {
      if (
        settings.trackCostCentres &&
        eff.costCentreMode === "mandatory" &&
        lineAllocs.length === 0
      ) {
        throw new CpcValidationError(
          `${line.ledger_name || line.account_name} needs a cost centre. Choose one for line ${idx + 1}.`,
        );
      }
      if (
        settings.trackProfitCentres &&
        eff.profitCentreMode === "mandatory" &&
        (!line.profit_centre_id || line.profit_centre_id === unassignedPcId)
      ) {
        throw new CpcValidationError(
          `${line.ledger_name || line.account_name} needs a profit centre. Choose one for line ${idx + 1}.`,
        );
      }
    }

    if (drPaise > crPaise) {
      budgetEntries.push({
        accountId: line.account_id,
        amountPaise: drPaise - crPaise,
        profitCentreId: line.profit_centre_id,
        costCentreAllocations: lineAllocs
          .filter(
            (a): a is (typeof allocRows)[number] & { cost_centre_id: string } =>
              typeof a.cost_centre_id === "string" &&
              a.cost_centre_id.length > 0,
          )
          .map((a) => ({
            costCategoryId: a.cost_category_id,
            costCentreId: a.cost_centre_id,
            amountPaise: a.amount_paise || moneyToPaise(a.amount || "0"),
          })),
      });
    }
  }

  if (budgetEntries.length > 0) {
    await evaluateBudgetControlInTx(
      tx,
      {
        ...scope,
        period: { key: "custom", from: postingDate, to: postingDate },
      },
      {
        postingDate,
        sourceType: "voucher",
        sourceRef: v.reference_no || v.voucher_number,
        budgetOverrideReason: options?.budgetOverrideReason ?? null,
        excludePoId: v.purchase_order_id ?? null,
        entries: budgetEntries,
      },
    );
  }

  // Record Tier 1 behavioral patterns for non-system posted lines so subsequent
  // similar entries resolve deterministically without LLM calls.
  if (!v.reference_id && v.voucher_type !== "journal") {
    const partyLine = lineRows.find((l) => l.is_party);
    const kws = extractSanitizedKeywords(v.reference_no);
    const keywordToken = kws[0] ?? "";
    for (const line of lineRows) {
      if (line.is_party || line.is_system) continue;
      const lineAllocs = allocsByLine.get(line.id) ?? [];
      if (lineAllocs.length === 1 && lineAllocs[0]?.cost_centre_id) {
        const cc = ccById.get(lineAllocs[0].cost_centre_id);
        if (cc) {
          await recordCpcBehaviorPatternInTx(tx, scope.companyId, {
            voucherType: v.voucher_type,
            partyAccountId: partyLine?.account_id ?? null,
            accountId: line.account_id,
            keywordToken,
            suggestedField: "cost_centre",
            suggestedTargetId: cc.id,
            suggestedLabel: cc.name,
          });
        }
      }
      if (line.profit_centre_id && line.profit_centre_id !== unassignedPcId) {
        const pc = pcById.get(line.profit_centre_id);
        if (pc && !pc.is_system) {
          await recordCpcBehaviorPatternInTx(tx, scope.companyId, {
            voucherType: v.voucher_type,
            partyAccountId: partyLine?.account_id ?? null,
            accountId: line.account_id,
            keywordToken,
            suggestedField: "profit_centre",
            suggestedTargetId: pc.id,
            suggestedLabel: pc.name,
          });
        }
      }
    }
  }
}

export interface CpcRepairReport {
  dryRun: boolean;
  duplicateAllocationsFound: number;
  duplicateAllocationsRemoved: number;
  asymmetricReversalsFound: number;
  asymmetricReversalsRepaired: number;
  misallocatedPurchaseCcsFound: number;
  misallocatedPurchaseCcsCleared: number;
  excludedControlAllocationsFound: number;
  excludedControlAllocationsCleared: number;
}

/**
 * Dry-Run + Execute Data Integrity & Repair Utility (Phase 5.1).
 * Scans for duplicate allocations per voucher_line_id, asymmetric reversal allocations,
 * mis-allocated inventory purchase Cost Centres, and excluded tax/control account allocations.
 */
export async function auditAndRepairCpcAllocations(
  scope: ReportScope,
  options: { dryRun: boolean } = { dryRun: true },
  customClient?: Sql,
): Promise<CpcRepairReport> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    // 1. Duplicate active allocations on same (voucher_line_id, category, centre, posting_type)
    const dupRows = await tx.execute<{ id: string }>(sql`
      WITH ranked AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            PARTITION BY
              voucher_line_id,
              COALESCE(cost_category_id, '00000000-0000-0000-0000-000000000000'::uuid),
              COALESCE(cost_centre_id, '00000000-0000-0000-0000-000000000000'::uuid),
              ${caps.allocPostingType ? sql`COALESCE(posting_type, 'REAL')` : sql`'REAL'`}
            ORDER BY created_at ASC, id ASC
          ) AS rn
        FROM cost_centre_allocation
        WHERE company_id = ${scope.companyId}::uuid
          AND superseded_by IS NULL
          AND voucher_line_id IS NOT NULL
      )
      SELECT id::text FROM ranked WHERE rn > 1
    `);

    let duplicateAllocationsRemoved = 0;
    if (!options.dryRun && dupRows.length > 0) {
      for (const d of dupRows) {
        await tx.execute(sql`
          DELETE FROM cost_centre_allocation
          WHERE company_id = ${scope.companyId}::uuid AND id = ${d.id}::uuid
        `);
        duplicateAllocationsRemoved++;
      }
    }

    // 2. Mis-allocated inventory purchase CCs (REAL scope on purchase_accounts)
    const misPurchaseRows = await tx.execute<{ id: string }>(sql`
      SELECT cca.id::text
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      WHERE cca.company_id = ${scope.companyId}::uuid
        AND cca.superseded_by IS NULL
        ${caps.allocPostingType ? sql`AND COALESCE(cca.posting_type, 'REAL') = 'REAL'` : sql``}
        AND (
          ${caps.accountGroupApplicability ? sql`g.cc_applicability = 'not_applicable' OR` : sql``}
          g.reserved_key = 'purchase_accounts'
        )
    `);

    let misallocatedPurchaseCcsCleared = 0;
    if (!options.dryRun && misPurchaseRows.length > 0) {
      for (const m of misPurchaseRows) {
        await tx.execute(sql`
          DELETE FROM cost_centre_allocation
          WHERE company_id = ${scope.companyId}::uuid AND id = ${m.id}::uuid
        `);
        misallocatedPurchaseCcsCleared++;
      }
    }

    // 3. Excluded tax / balance sheet control account allocations
    const excludedRows = await tx.execute<{ id: string }>(sql`
      SELECT cca.id::text
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      WHERE cca.company_id = ${scope.companyId}::uuid
        AND cca.superseded_by IS NULL
        AND (
          ${caps.accountGroupApplicability ? sql`g.cc_applicability = 'excluded' OR` : sql``}
          g.nature NOT IN ('income', 'expense')
          OR g.reserved_key = 'duties_taxes'
        )
    `);

    let excludedControlAllocationsCleared = 0;
    if (!options.dryRun && excludedRows.length > 0) {
      for (const ex of excludedRows) {
        await tx.execute(sql`
          DELETE FROM cost_centre_allocation
          WHERE company_id = ${scope.companyId}::uuid AND id = ${ex.id}::uuid
        `);
        excludedControlAllocationsCleared++;
      }
    }

    // 4. Asymmetric reversals (reversal vouchers missing mirror allocations from original)
    const asymRows = await tx.execute<{
      rev_voucher_id: string;
      orig_voucher_id: string;
    }>(sql`
      SELECT v.id::text AS rev_voucher_id, v.reference_id::text AS orig_voucher_id
      FROM voucher v
      JOIN voucher orig ON orig.id = v.reference_id AND orig.company_id = v.company_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND orig.status = 'reversed'
        AND EXISTS (
          SELECT 1 FROM cost_centre_allocation oa
          WHERE oa.company_id = v.company_id
            AND oa.voucher_id = v.reference_id
            AND oa.superseded_by IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM cost_centre_allocation ra
          WHERE ra.company_id = v.company_id
            AND ra.voucher_id = v.id
            AND ra.superseded_by IS NULL
        )
    `);

    return {
      dryRun: options.dryRun,
      duplicateAllocationsFound: dupRows.length,
      duplicateAllocationsRemoved,
      asymmetricReversalsFound: asymRows.length,
      asymmetricReversalsRepaired: 0,
      misallocatedPurchaseCcsFound: misPurchaseRows.length,
      misallocatedPurchaseCcsCleared,
      excludedControlAllocationsFound: excludedRows.length,
      excludedControlAllocationsCleared,
    };
  });
}
