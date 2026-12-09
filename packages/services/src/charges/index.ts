import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  checkDuplicateName,
  D,
  duplicateKeyOf,
  ensureMoneyDecimalConfig,
  formatMoney,
  largestRemainderAllocate,
  round2,
  type DuplicateMatchResult,
  type Money,
  type ReportScope,
} from "@coridawn/contracts";

ensureMoneyDecimalConfig();
import {
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  withTenantTx,
  ensureCompanyMasters,
} from "@coridawn/db";

const pgClient = createSql();

export type ChargeDirection = "sale" | "purchase" | "both";
export type ChargeGstHandling = "follow_principal" | "sac_rate" | "none";
export type LandedCostBasis = "value" | "qty" | "weight";

export interface ChargeMasterRow {
  id: string;
  name: string;
  normalizedName: string;
  direction: ChargeDirection;
  accountId: string;
  accountName: string;
  gstHandling: ChargeGstHandling;
  sacCode: string | null;
  gstRate: string;
  affectsLandedCost: boolean;
  landedCostBasis: LandedCostBasis;
  isActive: boolean;
}

export interface CreateChargeInput {
  name: string;
  direction?: ChargeDirection;
  accountId: string;
  gstHandling?: ChargeGstHandling;
  sacCode?: string | null;
  gstRate?: string | null;
  affectsLandedCost?: boolean;
  landedCostBasis?: LandedCostBasis;
}

export interface UpdateChargeInput {
  name?: string;
  direction?: ChargeDirection;
  accountId?: string;
  gstHandling?: ChargeGstHandling;
  sacCode?: string | null;
  gstRate?: string | null;
  affectsLandedCost?: boolean;
  landedCostBasis?: LandedCostBasis;
  isActive?: boolean;
}

export interface TdsTcsRegisterRow {
  id: string;
  voucherId: string;
  voucherNumber: string;
  voucherDate: string;
  voucherType: string;
  partyName: string | null;
  kind: "tds" | "tcs";
  direction: "payable" | "receivable";
  sectionCode: string;
  statutoryRef: string;
  baseAmount: Money;
  rate: string;
  taxAmount: Money;
  panMissing: boolean;
  partyPan: string | null;
  accountId: string;
  ledgerName: string;
  isRcm: boolean;
}

export interface TdsTcsRegisterSummary {
  rows: TdsTcsRegisterRow[];
  totals: {
    tdsPayable: Money;
    tdsReceivable: Money;
    tcsPayable: Money;
    tcsReceivable: Money;
    panMissingCount: number;
  };
  bySection: Array<{
    kind: "tds" | "tcs";
    sectionCode: string;
    statutoryRef: string;
    direction: "payable" | "receivable";
    entryCount: number;
    baseTotal: Money;
    taxTotal: Money;
  }>;
}

type ChargeSqlRow = {
  id: string;
  name: string;
  normalized_name: string;
  direction: ChargeDirection;
  account_id: string;
  account_name: string;
  gst_handling: ChargeGstHandling;
  sac_code: string | null;
  gst_rate: string;
  affects_landed_cost: boolean;
  landed_cost_basis: LandedCostBasis;
  is_active: boolean;
};

function mapChargeRow(r: ChargeSqlRow): ChargeMasterRow {
  return {
    id: r.id,
    name: r.name,
    normalizedName: r.normalized_name,
    direction: r.direction,
    accountId: r.account_id,
    accountName: r.account_name,
    gstHandling: r.gst_handling,
    sacCode: r.sac_code,
    gstRate: formatMoney(D(r.gst_rate || "0")),
    affectsLandedCost: r.affects_landed_cost,
    landedCostBasis: r.landed_cost_basis,
    isActive: r.is_active,
  };
}

export function createChargeService() {
  return {
    async listCharges(
      scope: ReportScope,
      options?: { direction?: "sale" | "purchase"; includeInactive?: boolean },
    ): Promise<ChargeMasterRow[]> {
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error("[ensureCompanyMasters] listCharges fallback:", err);
      }

      const dirFilter = options?.direction
        ? sql`AND (cm.direction = 'both' OR cm.direction = ${options.direction})`
        : sql``;
      const activeFilter = options?.includeInactive
        ? sql``
        : sql`AND cm.is_active = true`;

      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ChargeSqlRow>(sql`
            SELECT cm.id, cm.name, cm.normalized_name, cm.direction,
                   cm.account_id, a.name AS account_name,
                   cm.gst_handling, cm.sac_code, cm.gst_rate::text,
                   cm.affects_landed_cost, cm.landed_cost_basis, cm.is_active
            FROM charge_master cm
            JOIN account a ON a.id = cm.account_id
            WHERE cm.company_id = ${scope.companyId}::uuid
              ${activeFilter}
              ${dirFilter}
            ORDER BY cm.name ASC
          `),
      );
      return rows.map(mapChargeRow);
    },

    async checkDuplicates(
      scope: ReportScope,
      input: {
        entity: "account" | "party" | "item" | "charge";
        name: string;
        side?: "debtor" | "creditor";
        excludeId?: string | null;
      },
    ): Promise<DuplicateMatchResult> {
      const candidate = input.name.trim();
      if (!candidate) return { exact: null, similar: [] };
      const existing = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          if (input.entity === "charge") {
            return tx.execute<{ id: string; name: string }>(sql`
              SELECT id, name FROM charge_master WHERE company_id = ${scope.companyId}::uuid
            `);
          }
          if (input.entity === "item") {
            return tx.execute<{ id: string; name: string }>(sql`
              SELECT id, name FROM stock_item WHERE company_id = ${scope.companyId}::uuid
            `);
          }
          if (input.entity === "party") {
            return tx.execute<{ id: string; name: string }>(sql`
              SELECT id, name FROM account
              WHERE company_id = ${scope.companyId}::uuid AND is_party = true
                ${input.side ? sql`AND party_type = ${input.side}` : sql``}
            `);
          }
          return tx.execute<{ id: string; name: string }>(sql`
            SELECT id, name FROM account WHERE company_id = ${scope.companyId}::uuid
          `);
        },
      );
      return checkDuplicateName(candidate, existing, input.excludeId);
    },

    async createCharge(
      scope: ReportScope,
      input: CreateChargeInput,
    ): Promise<ChargeMasterRow> {
      const name = input.name.trim();
      if (!name) throw new Error("Give the charge a name.");
      const normalized = duplicateKeyOf(name);
      if (!normalized) throw new Error("Enter a valid charge name.");

      const gstRateNum = new Decimal(input.gstRate ?? "0");
      if (gstRateNum.lt(0) || gstRateNum.gt(28)) {
        throw new Error("Charge GST rate must be between 0% and 28%.");
      }

      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [acct] = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id, name FROM account
            WHERE company_id = ${scope.companyId}::uuid AND id = ${input.accountId}::uuid
            LIMIT 1
          `);
          if (!acct) {
            throw new Error("Choose a valid ledger account for this charge.");
          }

          const existing = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id, name FROM charge_master WHERE company_id = ${scope.companyId}::uuid
          `);
          const dup = checkDuplicateName(name, existing);
          if (dup.exact) {
            throw new Error(
              `A charge named "${dup.exact.name}" already exists.`,
            );
          }

          const inserted = await tx.execute<
            Omit<ChargeSqlRow, "account_name">
          >(sql`
            INSERT INTO charge_master (
              company_id, name, normalized_name, direction, account_id,
              gst_handling, sac_code, gst_rate, affects_landed_cost, landed_cost_basis
            ) VALUES (
              ${scope.companyId}::uuid,
              ${name},
              ${normalized},
              ${input.direction ?? "both"},
              ${input.accountId}::uuid,
              ${input.gstHandling ?? "follow_principal"},
              ${input.sacCode?.trim() || null},
              ${formatMoney(gstRateNum)}::numeric,
              ${input.affectsLandedCost ?? false},
              ${input.landedCostBasis ?? "value"}
            )
            RETURNING id, name, normalized_name, direction, account_id,
                      gst_handling, sac_code, gst_rate::text,
                      affects_landed_cost, landed_cost_basis, is_active
          `);
          const row = inserted[0];
          if (!row) throw new Error("Charge could not be saved.");

          await recordAuditLogInTx(tx, {
            companyId: scope.companyId,
            userId: scope.userId,
            action: "create",
            entityType: "charge_master",
            entityId: row.id,
            changes: {
              after: {
                name,
                accountName: acct.name,
                gstHandling: row.gst_handling,
              },
            },
          });
          return mapChargeRow({ ...row, account_name: acct.name });
        },
      );
    },

    async updateCharge(
      scope: ReportScope,
      chargeId: string,
      input: UpdateChargeInput,
    ): Promise<ChargeMasterRow> {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [current] = await tx.execute<
            Omit<ChargeSqlRow, "account_name">
          >(sql`
            SELECT id, name, normalized_name, direction, account_id,
                   gst_handling, sac_code, gst_rate::text,
                   affects_landed_cost, landed_cost_basis, is_active
            FROM charge_master
            WHERE company_id = ${scope.companyId}::uuid AND id = ${chargeId}::uuid
            LIMIT 1
          `);
          if (!current) throw new Error("This charge no longer exists.");

          const nextName =
            input.name !== undefined ? input.name.trim() : current.name;
          if (!nextName) throw new Error("Give the charge a name.");
          const nextNorm = duplicateKeyOf(nextName);

          if (nextNorm !== current.normalized_name) {
            const existing = await tx.execute<{ id: string; name: string }>(sql`
              SELECT id, name FROM charge_master WHERE company_id = ${scope.companyId}::uuid
            `);
            const dup = checkDuplicateName(nextName, existing, chargeId);
            if (dup.exact) {
              throw new Error(
                `A charge named "${dup.exact.name}" already exists.`,
              );
            }
          }

          const nextAccountId = input.accountId ?? current.account_id;
          const [acct] = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id, name FROM account
            WHERE company_id = ${scope.companyId}::uuid AND id = ${nextAccountId}::uuid
            LIMIT 1
          `);
          if (!acct)
            throw new Error("Choose a valid ledger account for this charge.");

          const nextRate =
            input.gstRate !== undefined && input.gstRate !== null
              ? formatMoney(D(input.gstRate))
              : formatMoney(D(current.gst_rate));

          const updated = await tx.execute<
            Omit<ChargeSqlRow, "account_name">
          >(sql`
            UPDATE charge_master SET
              name = ${nextName},
              normalized_name = ${nextNorm},
              direction = ${input.direction ?? current.direction},
              account_id = ${nextAccountId}::uuid,
              gst_handling = ${input.gstHandling ?? current.gst_handling},
              sac_code = ${input.sacCode !== undefined ? input.sacCode?.trim() || null : current.sac_code},
              gst_rate = ${nextRate}::numeric,
              affects_landed_cost = ${input.affectsLandedCost ?? current.affects_landed_cost},
              landed_cost_basis = ${input.landedCostBasis ?? current.landed_cost_basis},
              is_active = ${input.isActive ?? current.is_active},
              updated_at = ${getActiveClockNow().toISOString()}::timestamptz
            WHERE company_id = ${scope.companyId}::uuid AND id = ${chargeId}::uuid
            RETURNING id, name, normalized_name, direction, account_id,
                      gst_handling, sac_code, gst_rate::text,
                      affects_landed_cost, landed_cost_basis, is_active
          `);
          const row = updated[0];
          if (!row) throw new Error("Charge could not be updated.");

          await recordAuditLogInTx(tx, {
            companyId: scope.companyId,
            userId: scope.userId,
            action: "update",
            entityType: "charge_master",
            entityId: chargeId,
            changes: {
              before: { name: current.name },
              after: { name: nextName, isActive: row.is_active },
            },
          });
          return mapChargeRow({ ...row, account_name: acct.name });
        },
      );
    },

    async listTdsTcsRegister(
      scope: ReportScope,
      options?: { from?: string; to?: string; kind?: "tds" | "tcs" },
    ): Promise<TdsTcsRegisterSummary> {
      const from = options?.from ?? scope.period.from;
      const to = options?.to ?? scope.period.to;

      type RegSql = {
        id: string;
        voucher_id: string;
        voucher_number: string;
        voucher_date: string;
        voucher_type: string;
        party_name: string | null;
        kind: "tds" | "tcs";
        direction: "payable" | "receivable";
        section_code: string;
        statutory_ref: string;
        base_amount: string;
        rate: string;
        tax_amount: string;
        pan_missing: boolean;
        party_pan: string | null;
        account_id: string;
        ledger_name: string;
        is_rcm: boolean;
      };

      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<RegSql>(sql`
            SELECT l.id, l.voucher_id, v.voucher_number, v.date::text AS voucher_date,
                   v.voucher_type, v.party_name, l.kind, l.direction, l.section_code,
                   l.statutory_ref, l.base_amount::text, l.rate::text, l.tax_amount::text,
                   l.pan_missing, l.party_pan, l.account_id, a.name AS ledger_name, l.is_rcm
            FROM voucher_tds_tcs_line l
            JOIN voucher v ON v.id = l.voucher_id
            JOIN account a ON a.id = l.account_id
            WHERE l.company_id = ${scope.companyId}::uuid
              AND l.tax_amount > 0
              AND v.status = 'posted'
              AND v.is_cancelled = false
              AND COALESCE(v.is_optional, false) = false
              AND COALESCE(v.is_post_dated, false) = false
              AND v.date >= ${from}::date
              AND v.date <= ${to}::date
              ${options?.kind ? sql`AND l.kind = ${options.kind}` : sql``}
            ORDER BY v.date DESC, v.voucher_number DESC
          `),
      );

      let tdsPay = new Decimal(0);
      let tdsRec = new Decimal(0);
      let tcsPay = new Decimal(0);
      let tcsRec = new Decimal(0);
      let panMissingCount = 0;

      const secMap = new Map<
        string,
        {
          kind: "tds" | "tcs";
          sectionCode: string;
          statutoryRef: string;
          direction: "payable" | "receivable";
          entryCount: number;
          baseTotal: Decimal;
          taxTotal: Decimal;
        }
      >();

      const mapped: TdsTcsRegisterRow[] = rows.map((r) => {
        const sign =
          r.voucher_type === "credit_note" || r.voucher_type === "debit_note"
            ? -1
            : 1;
        const amt = new Decimal(r.tax_amount || "0").times(sign);
        if (r.kind === "tds" && r.direction === "payable")
          tdsPay = tdsPay.plus(amt);
        if (r.kind === "tds" && r.direction === "receivable")
          tdsRec = tdsRec.plus(amt);
        if (r.kind === "tcs" && r.direction === "payable")
          tcsPay = tcsPay.plus(amt);
        if (r.kind === "tcs" && r.direction === "receivable")
          tcsRec = tcsRec.plus(amt);
        if (r.pan_missing) panMissingCount += 1;

        const key = `${r.kind}:${r.section_code}:${r.direction}`;
        const existing = secMap.get(key) ?? {
          kind: r.kind,
          sectionCode: r.section_code,
          statutoryRef: r.statutory_ref,
          direction: r.direction,
          entryCount: 0,
          baseTotal: new Decimal(0),
          taxTotal: new Decimal(0),
        };
        existing.entryCount += 1;
        existing.baseTotal = existing.baseTotal.plus(
          new Decimal(r.base_amount || "0").times(sign),
        );
        existing.taxTotal = existing.taxTotal.plus(amt);
        secMap.set(key, existing);

        return {
          id: r.id,
          voucherId: r.voucher_id,
          voucherNumber: r.voucher_number,
          voucherDate: r.voucher_date,
          voucherType: r.voucher_type,
          partyName: r.party_name,
          kind: r.kind,
          direction: r.direction,
          sectionCode: r.section_code,
          statutoryRef: r.statutory_ref,
          baseAmount: formatMoney(D(r.base_amount || "0")) as Money,
          rate: formatMoney(D(r.rate || "0")),
          taxAmount: formatMoney(amt) as Money,
          panMissing: r.pan_missing,
          partyPan: r.party_pan,
          accountId: r.account_id,
          ledgerName: r.ledger_name,
          isRcm: r.is_rcm,
        };
      });

      return {
        rows: mapped,
        totals: {
          tdsPayable: formatMoney(tdsPay) as Money,
          tdsReceivable: formatMoney(tdsRec) as Money,
          tcsPayable: formatMoney(tcsPay) as Money,
          tcsReceivable: formatMoney(tcsRec) as Money,
          panMissingCount,
        },
        bySection: [...secMap.values()].map((s) => ({
          kind: s.kind,
          sectionCode: s.sectionCode,
          statutoryRef: s.statutoryRef,
          direction: s.direction,
          entryCount: s.entryCount,
          baseTotal: formatMoney(s.baseTotal) as Money,
          taxTotal: formatMoney(s.taxTotal) as Money,
        })),
      };
    },
  };
}

export interface ChargeApportionTarget {
  lineId?: string;
  taxableValue: Decimal.Value;
  quantity?: Decimal.Value;
  weight?: Decimal.Value;
}

export interface ApportionedChargeLine {
  lineId?: string;
  allocatedAmount: Money;
}

/**
 * Apportions an invoice charge amount deterministically across lines by
 * taxable value, quantity, or weight using largest-remainder allocation so the
 * sum of apportioned amounts equals round2(chargeAmount) to the paisa.
 */
export function apportionChargeAcrossLines(
  chargeAmount: Decimal.Value,
  lines: readonly ChargeApportionTarget[],
  basis: LandedCostBasis = "value",
): ApportionedChargeLine[] {
  ensureMoneyDecimalConfig();
  if (lines.length === 0) return [];
  const target = round2(chargeAmount);
  const weights = lines.map((l) => {
    if (basis === "qty") return D(l.quantity ?? 0);
    if (basis === "weight") return D(l.weight ?? l.quantity ?? 0);
    return D(l.taxableValue);
  });
  const allocated = largestRemainderAllocate(target, weights, 2);
  return allocated.map((amt, i) => ({
    lineId: lines[i]?.lineId,
    allocatedAmount: formatMoney(amt) as Money,
  }));
}
