import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";
import type { ReportScope } from "@coridawn/contracts";
import { sql } from "drizzle-orm";

const client = createSql();
const service = createTransactionService();
const stamp = Date.now().toString(36);
const userId = `usr_phase_a_${stamp}`;
const period = { from: "2026-04-01", to: "2027-03-31" };

let companyId: string;
let scope: ReportScope;

beforeAll(async () => {
  // 1. Create a brand new company with ZERO manual seeding (raw company insert)
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
    VALUES (${`Bharat Masters Corp ${stamp}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
});

describe("Phase A: Masters & Seeds Auto-Provisioning and Idempotency", () => {
  it("creates customer 'Bharat Abc Pvt Ltd' on a raw unseeded company without 'Seed the masters first' error", async () => {
    // Before creating party, verify company currently has 0 groups in DB
    const initialGroups = await client<{ count: string }[]>`
      SELECT count(*)::text AS count FROM account_group WHERE company_id = ${companyId}::uuid
    `;
    expect(Number(initialGroups[0]?.count ?? "0")).toBe(0);

    // Call createParty directly - lazy ensureCompanyMasters should kick in silently
    const party = await service.createParty(scope, {
      name: "Bharat Abc Pvt Ltd",
      gstin: "27ABCDE1234F1Z0",
      partyType: "debtor",
      stateCode: "27",
    });

    expect(party.id).toBeDefined();
    expect(party.name).toBe("Bharat Abc Pvt Ltd");

    // Verify sundry_debtors group and Walk-in customer now exist
    const groups = await client<{ reserved_key: string }[]>`
      SELECT reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
    `;
    const keys = new Set(groups.map((g) => g.reserved_key));
    expect(keys.has("sundry_debtors")).toBe(true);
    expect(keys.has("sales_accounts")).toBe(true);
    expect(keys.has("duties_taxes")).toBe(true);

    const partyAccount = await client<
      { id: string; name: string; party_type: string }[]
    >`
      SELECT id, name, party_type FROM account WHERE id = ${party.id}::uuid
    `;
    expect(partyAccount[0]?.name).toBe("Bharat Abc Pvt Ltd");
    expect(partyAccount[0]?.party_type).toBe("debtor");
  });

  it("running ensureCompanyMasters twice produces exactly 0 duplicate groups, ledgers, units, and tax rates", async () => {
    // Run 1st explicit ensureCompanyMasters
    await ensureCompanyMasters(companyId);

    const counts1 = await withTenantTx(
      client,
      companyId,
      userId,
      async (tx) => {
        const g = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM account_group WHERE company_id = ${companyId}::uuid`,
        );
        const a = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM account WHERE company_id = ${companyId}::uuid`,
        );
        const u = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM unit WHERE company_id = ${companyId}::uuid`,
        );
        const t = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM tax_rate WHERE company_id = ${companyId}::uuid`,
        );
        return {
          groups: Number(g[0]!.count),
          accounts: Number(a[0]!.count),
          units: Number(u[0]!.count),
          taxRates: Number(t[0]!.count),
        };
      },
    );

    expect(counts1.groups).toBe(30); // 15 primary + 15 sub-groups
    expect(counts1.units).toBe(11); // 11 standard units (Nos, Pcs, Kg, Gm, Ltr, Mtr, Box, Dozen, Hrs, Day, Month)
    expect(counts1.taxRates).toBe(9); // 9 standard GST slabs (including 40%)
    // 54 PREDEFINED_LEDGERS_SEED + Walk-in / Cash Customer + 1 customer created in previous test = 56 accounts
    expect(counts1.accounts).toBe(56);

    // Run 2nd explicit ensureCompanyMasters
    await ensureCompanyMasters(companyId);

    const counts2 = await withTenantTx(
      client,
      companyId,
      userId,
      async (tx) => {
        const g = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM account_group WHERE company_id = ${companyId}::uuid`,
        );
        const a = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM account WHERE company_id = ${companyId}::uuid`,
        );
        const u = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM unit WHERE company_id = ${companyId}::uuid`,
        );
        const t = await tx.execute<{ count: string }>(
          sql`SELECT count(*)::text AS count FROM tax_rate WHERE company_id = ${companyId}::uuid`,
        );
        return {
          groups: Number(g[0]!.count),
          accounts: Number(a[0]!.count),
          units: Number(u[0]!.count),
          taxRates: Number(t[0]!.count),
        };
      },
    );

    // Counts must be IDENTICAL - zero duplicates allowed
    expect(counts2.groups).toBe(counts1.groups);
    expect(counts2.accounts).toBe(counts1.accounts);
    expect(counts2.units).toBe(counts1.units);
    expect(counts2.taxRates).toBe(counts1.taxRates);
  });

  it("verifies Walk-in Cash Customer and standard ledgers are seeded and queryable", async () => {
    const accounts = await client<
      { name: string; is_party: boolean; is_system: boolean }[]
    >`
      SELECT name, is_party, is_system FROM account WHERE company_id = ${companyId}::uuid ORDER BY name
    `;
    const names = new Set(accounts.map((a) => a.name));

    expect(names.has("Walk-in / Cash Customer")).toBe(true);
    expect(names.has("Proprietor Capital")).toBe(true);

    const ownerAccount = accounts.find((a) => a.name === "Proprietor Capital");
    expect(ownerAccount).toEqual({
      name: "Proprietor Capital",
      is_party: false,
      is_system: false,
    });
    expect(names.has("Sales Account")).toBe(true);
    expect(names.has("Sales Return")).toBe(true);
    expect(names.has("Purchase Account")).toBe(true);
    expect(names.has("Round Off")).toBe(true);
    expect(names.has("Cash")).toBe(true);
    expect(names.has("Output CGST")).toBe(true);
    expect(names.has("Output SGST")).toBe(true);
    expect(names.has("Output IGST")).toBe(true);
    expect(names.has("Input CGST")).toBe(true);
    expect(names.has("Input SGST")).toBe(true);
    expect(names.has("Input IGST")).toBe(true);
    expect(names.has("TDS Receivable")).toBe(true);
    expect(names.has("TCS Payable")).toBe(true);
    expect(names.has("Freight Charges")).toBe(true);
    expect(names.has("Discount Allowed")).toBe(true);
  });

  it("posts a complete sales invoice to 'Bharat Abc Pvt Ltd' without errors", async () => {
    const list = await service.listAccounts(scope);
    const accountByName = Object.fromEntries(list.map((a) => [a.name, a.id]));

    const customerId = accountByName["Bharat Abc Pvt Ltd"]!;
    const salesAccountId = accountByName["Sales Account"]!;

    const rates = await client<{ id: string; rate: string }[]>`
      SELECT id, rate::text FROM tax_rate WHERE company_id = ${companyId}::uuid AND rate = 18.00 LIMIT 1
    `;
    const rate18Id = rates[0]?.id ?? null;

    const posted = await service.postFlow(scope, {
      flow: ENTRY_FLOWS.find((f) => f.id === "sale")!,
      date: "2026-05-10",
      partyAccountId: customerId,
      reference: "INV/26-27/0001",
      narration: "Invoice to Bharat Abc Pvt Ltd",
      items: [
        {
          key: "line-1",
          accountId: salesAccountId,
          description: "Industrial Valves",
          quantity: "5",
          rate: "2000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: rate18Id,
        },
      ],
      charges: [],
      allocations: [],
      journal: [],
      stock: [],
      roundOff: "0.00",
      taxInclusive: false,
      amount: "11800.00",
    });

    expect(posted.voucherId).toBeDefined();
    expect(posted.voucherNumber).toBeDefined();
    expect(Number(posted.total)).toBeGreaterThan(0);

    // Verify voucher lines in kernel
    const lines = await client<
      { ledger_name: string; debit: string; credit: string }[]
    >`
      SELECT vl.debit::text, vl.credit::text, a.name AS ledger_name
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
      ORDER BY vl.id
    `;

    expect(lines.length).toBeGreaterThanOrEqual(2);
    const totalDebit = lines.reduce((acc, l) => acc + Number(l.debit), 0);
    const totalCredit = lines.reduce((acc, l) => acc + Number(l.credit), 0);
    expect(totalDebit).toBeCloseTo(totalCredit, 2);
  });

  it("D-05: rejects creating another party with the same GSTIN in the same company", async () => {
    await expect(
      service.createParty(scope, {
        name: "Duplicate GSTIN Party",
        gstin: "27ABCDE1234F1Z0",
        partyType: "creditor",
        stateCode: "27",
      }),
    ).rejects.toThrow(/gstin/i);
  });
});
