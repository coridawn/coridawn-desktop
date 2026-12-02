import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  applyQuickFixToBatchItem,
  approveBridgeBatch,
  completeBridgeSyncJob,
  enqueueBridgeSyncJob,
  getBridgeStatusSnapshot,
  rejectBridgeBatch,
} from "../bridge/index";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const ownerSql = createSql();
const appSql = createSql(appRoleUrl());

const STOCK_OPENING_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <STOCKITEM NAME="Synthetic Positive Asset Item">
    <NAME>Synthetic Positive Asset Item</NAME>
    <GUID>stk-sign-pos-1</GUID>
    <BASEUNITS>Nos</BASEUNITS>
    <OPENINGBALANCE>10 Nos</OPENINGBALANCE>
    <OPENINGRATE>2500.00/Nos</OPENINGRATE>
    <OPENINGVALUE>-25000.00</OPENINGVALUE>
  </STOCKITEM>
  <STOCKITEM NAME="Synthetic Negative Qty Item">
    <NAME>Synthetic Negative Qty Item</NAME>
    <GUID>stk-sign-neg-2</GUID>
    <BASEUNITS>Nos</BASEUNITS>
    <OPENINGBALANCE>-5 Nos</OPENINGBALANCE>
    <OPENINGRATE>2500.00/Nos</OPENINGRATE>
    <OPENINGVALUE>-12500.00</OPENINGVALUE>
  </STOCKITEM>
  <STOCKITEM NAME="Synthetic Credit Opening Item">
    <NAME>Synthetic Credit Opening Item</NAME>
    <GUID>stk-sign-cred-3</GUID>
    <BASEUNITS>Nos</BASEUNITS>
    <OPENINGBALANCE>0 Nos</OPENINGBALANCE>
    <OPENINGRATE>0.00/Nos</OPENINGRATE>
    <OPENINGVALUE>12500.00</OPENINGVALUE>
  </STOCKITEM>
</COLLECTION></DATA></BODY></ENVELOPE>`;

describe("Bridge v2 Stock Opening Debit-Negative Sign & ICAI AS 2 Validation", () => {
  let companyId = "";
  let userId = "";

  beforeAll(async () => {
    userId = `stk_user_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Stock Sign Co ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
    `;

    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      await tx.insert(schema.fiscalYear).values({
        companyId,
        name: "FY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isClosed: false,
      });
    });
  });

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
  });

  it("validates debit-negative positive stock items cleanly with positive card amount and quarantines true negative/credit stock", async () => {
    const enq = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });

    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: enq.jobId,
      cursorAfter: 10,
      xmlBlobs: [{ entity: "stock_item", xml: STOCK_OPENING_XML }],
      sql: appSql,
    });

    // Positive asset item (10 Nos, -25000.00) = 1 valid; negative qty + credit value = 2 quarantined
    expect(staged.validItems).toBe(1);
    expect(staged.quarantinedItems).toBe(2);
    expect(staged.status).toBe("needs_fixes");

    const snap = await getBridgeStatusSnapshot(companyId, userId, appSql);
    const batch = snap.batches.find((b) => b.id === staged.batchId)!;
    const posItem = batch.items.find(
      (i) => i.sourceName === "Synthetic Positive Asset Item",
    )!;
    const negQtyItem = batch.items.find(
      (i) => i.sourceName === "Synthetic Negative Qty Item",
    )!;
    const credItem = batch.items.find(
      (i) => i.sourceName === "Synthetic Credit Opening Item",
    )!;

    expect(posItem.validationStatus).toBe("valid");
    expect(posItem.amount).toBe("25000.00");

    expect(negQtyItem.validationStatus).toBe("invalid");
    expect(negQtyItem.reasonCode).toBe("NEGATIVE_OPENING_STOCK");

    expect(credItem.validationStatus).toBe("invalid");
    expect(credItem.reasonCode).toBe("NEGATIVE_OPENING_STOCK");

    // 1-click "Set to 0" resolves both quarantined items cleanly
    await applyQuickFixToBatchItem({
      companyId,
      userId,
      role: "owner",
      itemId: negQtyItem.id,
      patch: { openingQty: "0" },
      sql: appSql,
    });
    const fix2 = await applyQuickFixToBatchItem({
      companyId,
      userId,
      role: "owner",
      itemId: credItem.id,
      patch: { openingQty: "0" },
      sql: appSql,
    });
    expect(fix2.validationStatus).toBe("valid");
    expect(fix2.batchStatus).toBe("ready_for_approval");

    await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      sql: appSql,
    });

    // Verify positive opening_value = 25000.00 committed for the debit-negative asset item
    const rows = (await withTenantTx(appSql, companyId, userId, (tx) =>
      tx.execute(drizzleSql`
        SELECT name, opening_quantity::text AS qty, opening_value::text AS val
        FROM stock_item WHERE company_id = ${companyId}::uuid
        ORDER BY name
      `),
    )) as Array<{ name: string; qty: string; val: string }>;

    const committedPos = rows.find(
      (r) => r.name === "Synthetic Positive Asset Item",
    );
    expect(committedPos?.qty).toBe("10.0000");
    expect(committedPos?.val).toBe("25000.00");

    // Sanity check reject unused helper kept imported
    expect(typeof rejectBridgeBatch).toBe("function");
  });
});
