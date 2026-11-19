import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import { amendVoucher, reverseVoucher } from "@indisoftpro/kernel";
import { createPartyService } from "../parties/index";
import { createReportQueries } from "../report-queries";
import {
  computeAuditEntryHash,
  verifyAuditChain,
  type AuditLogEntry,
} from "../security/audit-chain";
import { createStockMasters } from "../stock/masters";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import { createTransactionService } from "../transactions/index";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const owner = createSql();
const appRole = createSql(appRoleUrl());
const txService = createTransactionService();
const partyService = createPartyService();
const stockMasters = createStockMasters();
const reports = createReportQueries();

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyA = "";
let companyB = "";
let scopeA: ReportScope;
let scopeB: ReportScope;
let partyAId = "";
let itemAId = "";
let voucherAId = "";

function flowOf(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((x) => x.id === id);
  if (!f) throw new Error(`Missing ENTRY_FLOW ${id}`);
  return f;
}

describe("WS8: Multi-Tenant IDOR Defense, PostgreSQL RLS & Tamper-Evident Audit Chain", () => {
  beforeAll(async () => {
    const userA = `ws8_user_a_${randomUUID().slice(0, 8)}`;
    const userB = `ws8_user_b_${randomUUID().slice(0, 8)}`;

    const [coA] = await owner<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`WS8 Tenant Alpha ${randomUUID().slice(0, 6)}`}, ${userA}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    const [coB] = await owner<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`WS8 Tenant Beta ${randomUUID().slice(0, 6)}`}, ${userB}, '29', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;
    scopeA = { companyId: companyA, userId: userA, period };
    scopeB = { companyId: companyB, userId: userB, period };

    await withTenantTx(owner, companyA, userA, (tx) =>
      seedCompanyMasters({ tx, companyId: companyA }),
    );
    await withTenantTx(owner, companyB, userB, (tx) =>
      seedCompanyMasters({ tx, companyId: companyB }),
    );

    const createdPartyA = await txService.createParty(scopeA, {
      name: "Alpha Secret Buyer Pvt Ltd",
      partyType: "debtor",
      stateCode: "27",
    });
    partyAId = createdPartyA.id;

    const unitsA = await stockMasters.listUnits(scopeA);
    const unitA =
      unitsA[0] ??
      (await stockMasters.createUnit(scopeA, { name: "Nos", isSimple: true }));
    const createdItemA = await stockMasters.createItem(scopeA, {
      name: "Alpha Proprietary Pump",
      unitId: unitA.id,
    });
    itemAId = createdItemA.id;

    const accountsA = await txService.listAccounts(scopeA);
    const salesAcc = accountsA.find((a) => a.name === "Sales Account")!;
    const cashAcc = accountsA.find((a) => a.name === "Cash")!;

    const postedA = await txService.postFlow(scopeA, {
      flow: flowOf("sale"),
      partyAccountId: partyAId,
      cashAccountId: cashAcc.id,
      toAccountId: cashAcc.id,
      date: "2026-04-12",
      narration: "Confidential Tenant A Sale",
      reference: "ALPHA-CONF-01",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "a1",
          accountId: salesAcc.id,
          description: "Alpha Proprietary Pump",
          quantity: "2",
          rate: "1500.00",
          discount: "0.00",
          stockItemId: itemAId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    voucherAId = postedA.voucherId;
  });

  afterAll(async () => {
    if (companyA) await owner`DELETE FROM company WHERE id = ${companyA}::uuid`;
    if (companyB) await owner`DELETE FROM company WHERE id = ${companyB}::uuid`;
    await appRole.end({ timeout: 5 });
    await owner.end({ timeout: 5 });
  });

  it("blocks Company B service reads against Company A parties, stock items, reports, and timelines", async () => {
    const profileAttempt = await partyService.getParty(scopeB, partyAId);
    expect(profileAttempt.party).toBeNull();
    expect(profileAttempt.entries).toHaveLength(0);

    const partyListB = await partyService.listParties(scopeB);
    expect(partyListB.find((p) => p.id === partyAId)).toBeUndefined();

    const itemAttempt = await stockMasters.getItem(scopeB, itemAId);
    expect(itemAttempt).toBeNull();

    const itemListB = await stockMasters.listItems(scopeB);
    expect(itemListB.find((i) => i.id === itemAId)).toBeUndefined();

    const timelineAttempt = await txService.getTimeline(scopeB, voucherAId);
    expect(timelineAttempt).toHaveLength(0);

    const tbB = await reports.getTrialBalance(scopeB, period.to);
    expect(
      tbB.rows.find((r) => r.accountName === "Alpha Secret Buyer Pvt Ltd"),
    ).toBeUndefined();
  });

  it("enforces NOBYPASSRLS isolation and blocks cross-tenant voucher reversal/amendment", async () => {
    const visibleToB = await withTenantTx(
      appRole,
      companyB,
      scopeB.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
        SELECT id::text AS id FROM voucher WHERE id = ${voucherAId}::uuid
      `),
    );
    expect(visibleToB).toHaveLength(0);

    const auditVisibleToB = await withTenantTx(
      appRole,
      companyB,
      scopeB.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
        SELECT id::text AS id FROM audit_log WHERE entity_id = ${voucherAId}
      `),
    );
    expect(auditVisibleToB).toHaveLength(0);

    await expect(
      withTenantTx(appRole, companyB, scopeB.userId, (tx) =>
        reverseVoucher(
          tx,
          companyB,
          scopeB.userId,
          voucherAId,
          "Cross-tenant attack",
        ),
      ),
    ).rejects.toThrow();

    await expect(
      withTenantTx(appRole, companyB, scopeB.userId, (tx) =>
        amendVoucher(
          tx,
          companyB,
          scopeB.userId,
          voucherAId,
          "Cross-tenant amend",
          {
            narration: "Hijacked",
            lines: [],
          },
        ),
      ),
    ).rejects.toThrow();
  });

  it("builds and verifies hash-chained audit entries and pinpoints mid-chain tampering", () => {
    const genesis = "GENESIS_HASH_00000000000000000000000000000000";
    const build = (
      id: string,
      prev: string,
      action: string,
      changes: Record<string, unknown>,
    ): AuditLogEntry => {
      const payload = {
        id,
        companyId: companyA,
        userId: scopeA.userId,
        action,
        entityType: "voucher",
        entityId: voucherAId,
        timestamp: "2026-04-12T10:00:00Z",
        changes,
      };
      return {
        ...payload,
        previousHash: prev,
        currentHash: computeAuditEntryHash(prev, payload),
      };
    };

    const e1 = build("log_a1", genesis, "CREATE_VOUCHER_DRAFT", {
      total: "3000.00",
    });
    const e2 = build("log_a2", e1.currentHash, "POST_VOUCHER", {
      voucherNumber: "INV/26-27/0001",
    });
    const e3 = build("log_a3", e2.currentHash, "COMMENT_VOUCHER", {
      comment: "Approved",
    });

    expect(verifyAuditChain([e1, e2, e3]).valid).toBe(true);

    // Mutate middle link
    e2.changes["voucherNumber"] = "INV/26-27/9999";
    const tampered = verifyAuditChain([e1, e2, e3]);
    expect(tampered.valid).toBe(false);
    expect(tampered.tamperedIndex).toBe(1);
  });
});
