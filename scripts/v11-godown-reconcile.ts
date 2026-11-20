#!/usr/bin/env tsx
/**
 * Legacy godown reconciliation script (v11 Phase 1.8).
 *
 * Dry-run by default: scans GRN stock movements whose godown differs from the
 * linked PO line/header delivery godown and prints every mismatch.
 * With `--apply`: creates audited corrective stock transfer movements from the
 * wrongly-used godown to the intended PO godown (never mutates posted history).
 */
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, Quantity } from "@indisoftpro/contracts";
import { transferStock } from "@indisoftpro/services/stock";

const apply = process.argv.includes("--apply");

interface MismatchRow {
  company_id: string;
  owner_user_id: string;
  grn_id: string;
  grn_number: string;
  grn_date: string;
  po_number: string;
  stock_item_id: string;
  item_name: string;
  quantity: string;
  actual_godown_id: string;
  actual_godown_name: string;
  intended_godown_id: string;
  intended_godown_name: string;
}

async function main() {
  const pg = createSql();
  try {
    const rows = (await pg`
      SELECT
        gl.company_id::text,
        c.owner_user_id,
        g.id::text AS grn_id,
        g.grn_number,
        g.grn_date::text,
        po.po_number,
        gl.stock_item_id::text,
        gl.item_name,
        gl.accepted_qty::text AS quantity,
        gl.godown_id::text AS actual_godown_id,
        ga.name AS actual_godown_name,
        COALESCE(pol.godown_id, po.delivery_godown_id)::text AS intended_godown_id,
        gi.name AS intended_godown_name
      FROM grn_line gl
      JOIN goods_receipt_note g ON g.id = gl.grn_id
      JOIN company c ON c.id = gl.company_id
      JOIN purchase_order_line pol ON pol.id = gl.purchase_order_line_id
      JOIN purchase_order po ON po.id = pol.purchase_order_id
      JOIN godown ga ON ga.id = gl.godown_id
      JOIN godown gi ON gi.id = COALESCE(pol.godown_id, po.delivery_godown_id)
      WHERE g.status <> 'cancelled'
        AND gl.stock_item_id IS NOT NULL
        AND gl.accepted_qty > 0
        AND gl.godown_id IS DISTINCT FROM COALESCE(pol.godown_id, po.delivery_godown_id)
      ORDER BY g.grn_date ASC, g.grn_number ASC
    `) as unknown as MismatchRow[];

    console.log(
      `[v11-godown-reconcile] Found ${rows.length} godown mismatch(es). Mode: ${apply ? "APPLY" : "DRY-RUN"}`,
    );

    for (const r of rows) {
      console.log(
        `  - ${r.grn_number} (${r.po_number}) | ${r.item_name} x ${r.quantity} | actual="${r.actual_godown_name}" -> intended="${r.intended_godown_name}"`,
      );
      if (!apply) continue;

      const scope = {
        companyId: r.company_id,
        userId: r.owner_user_id,
        period: {
          key: "fy" as const,
          from: "2026-04-01" as IsoDate,
          to: "2027-03-31" as IsoDate,
        },
      };
      await transferStock(scope, {
        stockItemId: r.stock_item_id,
        fromGodownId: r.actual_godown_id,
        toGodownId: r.intended_godown_id,
        quantity: r.quantity as Quantity,
        date: new Date().toISOString().slice(0, 10) as IsoDate,
        itemLabel: r.item_name,
        grnId: r.grn_id,
        referenceNote: `Stock transfer (correction) for ${r.grn_number} / ${r.po_number}`,
      });
      await withTenantTx(pg, r.company_id, r.owner_user_id, async (tx) => {
        await tx.execute(sql`
          INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
          VALUES (
            ${r.company_id}::uuid,
            ${r.owner_user_id},
            'godown_reconcile_transfer',
            'goods_receipt_note',
            ${r.grn_id}::uuid,
            ${JSON.stringify({
              grnNumber: r.grn_number,
              poNumber: r.po_number,
              itemName: r.item_name,
              quantity: r.quantity,
              fromGodown: r.actual_godown_name,
              toGodown: r.intended_godown_name,
            })}::jsonb
          )
        `);
      });
    }
  } finally {
    await pg.end();
  }
}

main().catch((err) => {
  console.error("[v11-godown-reconcile] Failed:", err);
  process.exit(1);
});
