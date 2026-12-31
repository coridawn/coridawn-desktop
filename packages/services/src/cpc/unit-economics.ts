import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { createSql, withTenantTx } from "@coridawn/db";
import { isCogsVoucherLine } from "./classification";
import { ensureUnassignedPcInTx, getUserAllowedCentreScope } from "./masters";
import type {
  ProfitCentreUnitEconomicsRow,
  UnitEconomicsReport,
} from "./types";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export interface UnitEconomicsOptions {
  fromDate?: IsoDate;
  toDate?: IsoDate;
  profitCentreId?: string | null;
}

/**
 * Computes SKU / Stock-Item unit economics and perpetual closing inventory
 * valuation grouped by Profit Centre, using Decimal.js precision 40.
 */
export async function getProfitCentreUnitEconomics(
  scope: ReportScope,
  opts: UnitEconomicsOptions = {},
  customClient?: Sql,
): Promise<UnitEconomicsReport> {
  const client = customClient ?? pgClient;
  const fromDate = (opts.fromDate ?? scope.period.from) as IsoDate;
  const toDate = (opts.toDate ?? scope.period.to) as IsoDate;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [unassignedPcId, pcScope, pcRows, groupRows, itemRows] =
      await Promise.all([
        ensureUnassignedPcInTx(tx, scope.companyId),
        getUserAllowedCentreScope(
          tx,
          scope.companyId,
          scope.userId,
          "profit_centre",
          "view",
        ),
        tx.execute<{ id: string; name: string; is_system: boolean }>(sql`
          SELECT id::text, name, is_system
          FROM profit_centre
          WHERE company_id = ${scope.companyId}::uuid
        `),
        tx.execute<{
          id: string;
          parent_id: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, parent_id::text, default_profit_centre_id::text
          FROM stock_group
          WHERE company_id = ${scope.companyId}::uuid
        `),
        tx.execute<{
          id: string;
          name: string;
          sku: string | null;
          hsn_sac: string | null;
          base_unit: string | null;
          stock_group_id: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, name, sku, hsn_sac, base_unit, stock_group_id::text,
            default_profit_centre_id::text
          FROM stock_item
          WHERE company_id = ${scope.companyId}::uuid
        `),
      ]);

    const pcNameById = new Map(pcRows.map((p) => [p.id, p.name]));
    const pcSystemById = new Map(pcRows.map((p) => [p.id, p.is_system]));
    const sgMap = new Map(groupRows.map((g) => [g.id, g]));
    const itemMap = new Map(itemRows.map((i) => [i.id, i]));

    const resolveGroupPc = (groupId: string | null): string | null => {
      let cur = groupId;
      const visited = new Set<string>();
      while (cur && !visited.has(cur)) {
        visited.add(cur);
        const g = sgMap.get(cur);
        if (!g) break;
        if (g.default_profit_centre_id) return g.default_profit_centre_id;
        cur = g.parent_id;
      }
      return null;
    };

    // 1. Sales & Return voucher stock lines in period (voucher_stock_line)
    const vslRows = await tx.execute<{
      voucher_id: string;
      voucher_type: string;
      stock_item_id: string | null;
      stock_item_name: string;
      quantity: string;
      amount: string;
      discount: string;
      unit_symbol: string | null;
      hsn_sac: string | null;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.voucher_type,
        vsl.stock_item_id::text,
        vsl.stock_item_name,
        vsl.quantity::text,
        vsl.amount::text,
        COALESCE(vsl.discount, 0)::text AS discount,
        vsl.unit_symbol,
        vsl.hsn_sac
      FROM voucher_stock_line vsl
      JOIN voucher v ON v.id = vsl.voucher_id AND v.company_id = vsl.company_id
      WHERE vsl.company_id = ${scope.companyId}::uuid
        AND v.voucher_type IN ('sales', 'credit_note')
        AND v.status IN ('posted', 'reversed', 'amended')
        AND (v.is_cancelled = false OR v.status = 'reversed')
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
    `);

    // Also inspect GL ledger lines for those vouchers + any linked COGS perpetual journals
    const glLineRows = await tx.execute<{
      voucher_id: string;
      voucher_type: string;
      voucher_subtype: string | null;
      reference_id: string | null;
      ledger_name: string | null;
      nature: string;
      reserved_key: string | null;
      debit: string;
      credit: string;
      profit_centre_id: string | null;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.voucher_type,
        v.voucher_subtype,
        v.reference_id::text,
        COALESCE(vl.ledger_name, a.name) AS ledger_name,
        ag.nature,
        ag.reserved_key,
        vl.debit::text,
        vl.credit::text,
        vl.profit_centre_id::text
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
      JOIN account_group ag ON ag.id = a.account_group_id AND ag.company_id = a.company_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND v.status IN ('posted', 'reversed', 'amended')
        AND (v.is_cancelled = false OR v.status = 'reversed')
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
        AND ag.nature IN ('income', 'expense')
    `);

    // Outbound / sales stock movements in period (used for COGS cost & fallback qty if no vsl)
    const movementRows = await tx.execute<{
      voucher_id: string | null;
      voucher_type: string | null;
      stock_item_id: string;
      direction: string;
      kind: string;
      quantity: string;
      value: string;
    }>(sql`
      SELECT
        sm.voucher_id::text,
        v.voucher_type,
        sm.stock_item_id::text,
        sm.direction,
        sm.kind,
        sm.quantity::text,
        sm.value::text
      FROM stock_movement sm
      LEFT JOIN voucher v ON v.id = sm.voucher_id AND v.company_id = sm.company_id
      WHERE sm.company_id = ${scope.companyId}::uuid
        AND sm.occurred_on >= ${fromDate}::date
        AND sm.occurred_on <= ${toDate}::date
        AND (v.id IS NULL OR (v.status IN ('posted', 'reversed', 'amended') AND (v.is_cancelled = false OR v.status = 'reversed')))
    `);

    // Closing Stock valuation events up to toDate (latest running balance per item+godown)
    const valRows = await tx.execute<{
      stock_item_id: string;
      godown_id: string | null;
      running_qty: string;
      running_value: string;
    }>(sql`
      SELECT DISTINCT ON (sve.stock_item_id, sve.godown_id)
        sve.stock_item_id::text,
        sve.godown_id::text,
        sve.running_qty::text,
        sve.running_value::text
      FROM stock_valuation_event sve
      WHERE sve.company_id = ${scope.companyId}::uuid
        AND sve.occurred_on <= ${toDate}::date
      ORDER BY sve.stock_item_id, sve.godown_id, sve.occurred_on DESC, sve.seq_order DESC
    `);

    // Fallback movement + opening balances if an item has no valuation events
    const [openingRows, allMovTillEnd] = await Promise.all([
      tx.execute<{
        stock_item_id: string;
        quantity: string;
        value: string;
      }>(sql`
        SELECT stock_item_id::text, COALESCE(SUM(quantity), 0)::text AS quantity,
          COALESCE(SUM(value), 0)::text AS value
        FROM stock_opening
        WHERE company_id = ${scope.companyId}::uuid
        GROUP BY stock_item_id
      `),
      tx.execute<{
        stock_item_id: string;
        direction: string;
        quantity: string;
        value: string;
      }>(sql`
        SELECT sm.stock_item_id::text, sm.direction, sm.quantity::text, sm.value::text
        FROM stock_movement sm
        LEFT JOIN voucher v ON v.id = sm.voucher_id AND v.company_id = sm.company_id
        WHERE sm.company_id = ${scope.companyId}::uuid
          AND sm.occurred_on <= ${toDate}::date
          AND (v.id IS NULL OR (v.status IN ('posted', 'reversed', 'amended') AND (v.is_cancelled = false OR v.status = 'reversed')))
      `),
    ]);

    const closingByItem = new Map<string, { qty: Decimal; value: Decimal }>();
    const itemsWithValEvents = new Set<string>();
    for (const vr of valRows) {
      itemsWithValEvents.add(vr.stock_item_id);
      const prev = closingByItem.get(vr.stock_item_id) ?? {
        qty: D(0),
        value: D(0),
      };
      prev.qty = prev.qty.plus(parseSafeDecimal(vr.running_qty));
      prev.value = prev.value.plus(parseSafeDecimal(vr.running_value));
      closingByItem.set(vr.stock_item_id, prev);
    }

    // Fallback from stock_opening + stock_movement for items without stock_valuation_event
    const fallbackClosing = new Map<string, { qty: Decimal; value: Decimal }>();
    for (const op of openingRows) {
      fallbackClosing.set(op.stock_item_id, {
        qty: parseSafeDecimal(op.quantity),
        value: parseSafeDecimal(op.value),
      });
    }
    for (const mv of allMovTillEnd) {
      if (itemsWithValEvents.has(mv.stock_item_id)) continue;
      const cur = fallbackClosing.get(mv.stock_item_id) ?? {
        qty: D(0),
        value: D(0),
      };
      const q = parseSafeDecimal(mv.quantity);
      const v = parseSafeDecimal(mv.value);
      if (mv.direction === "in") {
        cur.qty = cur.qty.plus(q);
        cur.value = cur.value.plus(v);
      } else {
        cur.qty = cur.qty.minus(q);
        cur.value = cur.value.minus(v);
      }
      fallbackClosing.set(mv.stock_item_id, cur);
    }
    for (const [itemId, bal] of fallbackClosing.entries()) {
      if (!itemsWithValEvents.has(itemId)) {
        closingByItem.set(itemId, bal);
      }
    }

    // Map voucher -> primary PC & Revenue & linked COGS from ledger postings
    const voucherIncomeById = new Map<string, Decimal>();
    const voucherPcById = new Map<string, string>();
    const cogsByRefVoucherId = new Map<string, Decimal>();
    const directCogsVoucherPc = new Map<string, string>();

    for (const gl of glLineRows) {
      const pc =
        gl.profit_centre_id && !pcSystemById.get(gl.profit_centre_id)
          ? gl.profit_centre_id
          : null;
      if (gl.nature === "income") {
        const netRev = parseSafeDecimal(gl.credit).minus(
          parseSafeDecimal(gl.debit),
        );
        voucherIncomeById.set(
          gl.voucher_id,
          (voucherIncomeById.get(gl.voucher_id) ?? D(0)).plus(netRev),
        );
        if (pc && !voucherPcById.has(gl.voucher_id)) {
          voucherPcById.set(gl.voucher_id, pc);
        }
      } else if (
        isCogsVoucherLine({
          reservedKey: gl.reserved_key,
          nature: gl.nature,
          ledgerName: gl.ledger_name,
          voucherSubtype: gl.voucher_subtype,
        })
      ) {
        const netCogs = parseSafeDecimal(gl.debit).minus(
          parseSafeDecimal(gl.credit),
        );
        const targetId = gl.reference_id ?? gl.voucher_id;
        cogsByRefVoucherId.set(
          targetId,
          (cogsByRefVoucherId.get(targetId) ?? D(0)).plus(netCogs),
        );
        if (pc && !directCogsVoucherPc.has(targetId)) {
          directCogsVoucherPc.set(targetId, pc);
        }
      }
    }

    // Build item-level cost & fallback qty per voucher from stock_movement
    const movByVoucherItem = new Map<
      string,
      { qty: Decimal; value: Decimal }
    >();
    const movVouchersByItem = new Set<string>();
    for (const mv of movementRows) {
      if (!mv.voucher_id) continue;
      if (
        mv.voucher_type !== "sales" &&
        mv.voucher_type !== "credit_note" &&
        mv.kind !== "sale" &&
        mv.kind !== "sales_return"
      ) {
        continue;
      }
      movVouchersByItem.add(mv.voucher_id);
      const sign = mv.direction === "out" ? 1 : -1;
      const k = `${mv.voucher_id}::${mv.stock_item_id}`;
      const cur = movByVoucherItem.get(k) ?? { qty: D(0), value: D(0) };
      cur.qty = cur.qty.plus(parseSafeDecimal(mv.quantity).times(sign));
      cur.value = cur.value.plus(parseSafeDecimal(mv.value).times(sign));
      movByVoucherItem.set(k, cur);
    }

    // Aggregate per (profitCentreId, stockItemKey)
    type AggBucket = {
      profitCentreId: string;
      stockItemId: string | null;
      itemName: string;
      sku: string | null;
      hsnCode: string | null;
      uom: string | null;
      netQtySold: Decimal;
      netRevenue: Decimal;
      netCogs: Decimal;
    };
    const aggs = new Map<string, AggBucket>();
    const vslVouchers = new Set<string>();

    // Group vsl rows by voucher first so single/multi-item vouchers allocate GL revenue & COGS cleanly
    const vslByVoucher = new Map<string, Array<(typeof vslRows)[number]>>();
    for (const r of vslRows) {
      vslVouchers.add(r.voucher_id);
      const arr = vslByVoucher.get(r.voucher_id) ?? [];
      arr.push(r);
      vslByVoucher.set(r.voucher_id, arr);
    }

    const resolveItemPc = (
      itemId: string | null,
      voucherId: string,
    ): string => {
      const vPc =
        voucherPcById.get(voucherId) ?? directCogsVoucherPc.get(voucherId);
      if (vPc) return vPc;
      const it = itemId ? itemMap.get(itemId) : undefined;
      if (it?.default_profit_centre_id) return it.default_profit_centre_id;
      const gPc = resolveGroupPc(it?.stock_group_id ?? null);
      if (gPc) return gPc;
      return unassignedPcId;
    };

    for (const [voucherId, lines] of vslByVoucher.entries()) {
      const firstType = lines[0]?.voucher_type ?? "sales";
      const isReturn = firstType === "credit_note";
      const sign = isReturn ? -1 : 1;

      const lineNets = lines.map((l) =>
        Decimal.max(
          0,
          parseSafeDecimal(l.amount).minus(parseSafeDecimal(l.discount)),
        ),
      );
      const sumLineNet = lineNets.reduce((a, b) => a.plus(b), D(0));
      const glVoucherRev = voucherIncomeById.get(voucherId);
      const glVoucherCogs = cogsByRefVoucherId.get(voucherId);

      for (let idx = 0; idx < lines.length; idx++) {
        const l = lines[idx]!;
        const pcId = resolveItemPc(l.stock_item_id, voucherId);
        const itemKey = l.stock_item_id ?? `name:${l.stock_item_name}`;
        const key = `${pcId}::${itemKey}`;
        const it = l.stock_item_id ? itemMap.get(l.stock_item_id) : undefined;
        const b = aggs.get(key) ?? {
          profitCentreId: pcId,
          stockItemId: l.stock_item_id,
          itemName: it?.name ?? l.stock_item_name,
          sku: it?.sku ?? null,
          hsnCode: it?.hsn_sac ?? l.hsn_sac ?? null,
          uom: it?.base_unit ?? l.unit_symbol ?? null,
          netQtySold: D(0),
          netRevenue: D(0),
          netCogs: D(0),
        };

        const qty = parseSafeDecimal(l.quantity).times(sign);
        b.netQtySold = b.netQtySold.plus(qty);

        // Revenue: use voucher GL income apportioned by line net amount if available
        let lineRev = lineNets[idx]!.times(sign);
        if (glVoucherRev !== undefined && sumLineNet.gt(0)) {
          lineRev = glVoucherRev.times(lineNets[idx]!.div(sumLineNet));
        } else if (glVoucherRev !== undefined && lines.length === 1) {
          lineRev = glVoucherRev;
        }
        b.netRevenue = b.netRevenue.plus(lineRev);

        // COGS: prefer exact item stock_movement value if present, else apportion GL COGS
        const mvVal = l.stock_item_id
          ? movByVoucherItem.get(`${voucherId}::${l.stock_item_id}`)
          : undefined;
        let lineCogs = mvVal ? mvVal.value : D(0);
        if (
          (!mvVal || lineCogs.eq(0)) &&
          glVoucherCogs !== undefined &&
          !glVoucherCogs.eq(0)
        ) {
          if (lines.length === 1) lineCogs = glVoucherCogs;
          else if (sumLineNet.gt(0)) {
            lineCogs = glVoucherCogs.times(lineNets[idx]!.div(sumLineNet));
          }
        }
        b.netCogs = b.netCogs.plus(lineCogs);
        aggs.set(key, b);
      }
    }

    // Fallback: handle sales vouchers that posted stock_movement + GL lines directly without voucher_stock_line
    for (const [k, mv] of movByVoucherItem.entries()) {
      const [voucherId, stockItemId] = k.split("::");
      if (!voucherId || !stockItemId || vslVouchers.has(voucherId)) continue;
      const pcId = resolveItemPc(stockItemId, voucherId);
      const it = itemMap.get(stockItemId);
      const key = `${pcId}::${stockItemId}`;
      const b = aggs.get(key) ?? {
        profitCentreId: pcId,
        stockItemId,
        itemName: it?.name ?? "Stock Item",
        sku: it?.sku ?? null,
        hsnCode: it?.hsn_sac ?? null,
        uom: it?.base_unit ?? null,
        netQtySold: D(0),
        netRevenue: D(0),
        netCogs: D(0),
      };
      b.netQtySold = b.netQtySold.plus(mv.qty);
      b.netRevenue = b.netRevenue.plus(
        voucherIncomeById.get(voucherId) ?? D(0),
      );
      b.netCogs = b.netCogs.plus(cogsByRefVoucherId.get(voucherId) ?? mv.value);
      aggs.set(key, b);
    }

    // Build rows applying Profit Centre scope + filter
    const rows: ProfitCentreUnitEconomicsRow[] = [];
    let totQty = D(0);
    let totRev = D(0);
    let totCogs = D(0);
    let totClosingQty = D(0);
    let totClosingVal = D(0);
    const countedClosingItems = new Set<string>();

    for (const b of aggs.values()) {
      if (pcScope.restricted && !pcScope.allowedIds.has(b.profitCentreId)) {
        continue;
      }
      if (opts.profitCentreId && b.profitCentreId !== opts.profitCentreId) {
        continue;
      }
      const gp = b.netRevenue.minus(b.netCogs);
      const hasQty = !b.netQtySold.eq(0);
      const asp = hasQty ? b.netRevenue.div(b.netQtySold) : D(0);
      const avgCost = hasQty ? b.netCogs.div(b.netQtySold) : D(0);
      const gpPerUnit = hasQty ? gp.div(b.netQtySold) : D(0);
      const marginPct = !b.netRevenue.eq(0)
        ? `${formatFixed(gp.div(b.netRevenue).times(100), 2)}%`
        : "0.00%";

      const closing = b.stockItemId
        ? closingByItem.get(b.stockItemId)
        : undefined;
      const closingQty = closing?.qty ?? D(0);
      const closingVal = closing?.value ?? D(0);
      const gmroi = closingVal.gt(0)
        ? formatFixed(gp.div(closingVal), 2)
        : null;

      totQty = totQty.plus(b.netQtySold);
      totRev = totRev.plus(b.netRevenue);
      totCogs = totCogs.plus(b.netCogs);
      if (b.stockItemId && !countedClosingItems.has(b.stockItemId)) {
        countedClosingItems.add(b.stockItemId);
        totClosingQty = totClosingQty.plus(closingQty);
        totClosingVal = totClosingVal.plus(closingVal);
      }

      rows.push({
        profitCentreId: b.profitCentreId,
        profitCentreName:
          pcNameById.get(b.profitCentreId) ?? "Unallocated (No Profit Centre)",
        stockItemId: b.stockItemId,
        itemName: b.itemName,
        sku: b.sku,
        hsnCode: b.hsnCode,
        uom: b.uom,
        netQtySold: formatFixed(b.netQtySold, 2),
        netRevenue: formatFixed(b.netRevenue, 2),
        avgSellingPrice: formatFixed(asp, 2),
        netCogs: formatFixed(b.netCogs, 2),
        avgCostPerUnit: formatFixed(avgCost, 2),
        grossProfit: formatFixed(gp, 2),
        grossProfitPerUnit: formatFixed(gpPerUnit, 2),
        grossMarginPct: marginPct,
        closingStockQty: formatFixed(closingQty, 2),
        closingStockValue: formatFixed(closingVal, 2),
        gmroi,
      });
    }

    rows.sort((a, b) => D(b.grossProfit).minus(D(a.grossProfit)).toNumber());

    const totGp = totRev.minus(totCogs);
    const totMarginPct = !totRev.eq(0)
      ? `${formatFixed(totGp.div(totRev).times(100), 2)}%`
      : "0.00%";

    return {
      fromDate,
      toDate,
      profitCentreId: opts.profitCentreId ?? null,
      profitCentreName: opts.profitCentreId
        ? (pcNameById.get(opts.profitCentreId) ?? null)
        : null,
      totals: {
        netQtySold: formatFixed(totQty, 2),
        netRevenue: formatFixed(totRev, 2),
        netCogs: formatFixed(totCogs, 2),
        grossProfit: formatFixed(totGp, 2),
        grossMarginPct: totMarginPct,
        closingStockQty: formatFixed(totClosingQty, 2),
        closingStockValue: formatFixed(totClosingVal, 2),
      },
      rows,
    };
  });
}
