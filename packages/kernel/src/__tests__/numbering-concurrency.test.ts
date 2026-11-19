import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@indisoftpro/db";
import {
  createAndPostVoucher,
  createDraftVoucher,
  postVoucher,
  validateGstVoucherNumber,
} from "../index";

const client = createSql();
const userId = "v7_numbering_tester";
const createdCompanyIds: string[] = [];

async function setupCompany() {
  const [co] = await client<{ id: string }[]>`
    INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
    VALUES (${`V7 Numbering Test Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
    RETURNING id
  `;
  const companyId = co!.id;
  createdCompanyIds.push(companyId);

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
    // Configure FY invoice prefix matching Studio ("INV/26-27/")
    await tx
      .update(schema.numberingSequence)
      .set({ prefix: "INV/26-27/", padding: 4 })
      .where(eq(schema.numberingSequence.companyId, companyId));
  });

  const rows = await withTenantTx(client, companyId, userId, async (tx) =>
    tx.execute<{ id: string; name: string }>(sql`
      SELECT id::text AS id, name FROM account WHERE company_id = ${companyId}::uuid
    `),
  );
  const byName = Object.fromEntries(rows.map((r) => [r.name, r.id]));
  return {
    companyId,
    debtorId: byName["Walk-in / Cash Customer"]!,
    salesId: byName["Sales Account"]!,
  };
}

describe("S-01 Gapless unique invoice numbering", () => {
  let companyId: string;
  let debtorId: string;
  let salesId: string;

  beforeAll(async () => {
    const setup = await setupCompany();
    companyId = setup.companyId;
    debtorId = setup.debtorId;
    salesId = setup.salesId;
  });

  afterAll(async () => {
    for (const cid of createdCompanyIds) {
      await client`DELETE FROM company WHERE id = ${cid}::uuid`;
    }
    await client.end({ timeout: 5 });
  });

  it("validates GST Rule 46 invoice number rules (max 16 chars, A-Z 0-9 / -)", () => {
    expect(validateGstVoucherNumber("INV/26-27/0001")).toBe(true);
    expect(validateGstVoucherNumber("SLS/0020")).toBe(true);
    expect(validateGstVoucherNumber("A-1/2026")).toBe(true);
    expect(validateGstVoucherNumber("DRAFT")).toBe(false);
    expect(validateGstVoucherNumber("INV/26-27/0001234")).toBe(false); // 17 chars > 16
    expect(validateGstVoucherNumber("INV 001")).toBe(false);
    expect(validateGstVoucherNumber("INV@001")).toBe(false);
  });

  it("allocates 20 unique consecutive GST-compliant numbers across 20 parallel posts", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        withTenantTx(client, companyId, userId, async (tx) => {
          const posted = await createAndPostVoucher(tx, {
            companyId,
            userId,
            voucherType: "sales",
            date: "2026-05-10",
            narration: `Concurrent invoice #${i + 1}`,
            partyName: "Walk-in / Cash Customer",
            isInvoice: true,
            lines: [
              {
                accountId: debtorId,
                debit: "100.00",
                credit: "0.00",
                isParty: true,
              },
              { accountId: salesId, debit: "0.00", credit: "100.00" },
            ],
          });
          return posted.voucherNumber;
        }),
      ),
    );

    expect(new Set(results).size).toBe(20);
    const sorted = [...results].sort();
    for (let i = 0; i < 20; i++) {
      const expected = `INV/26-27/${String(i + 1).padStart(4, "0")}`;
      expect(sorted[i]).toBe(expected);
      expect(validateGstVoucherNumber(sorted[i]!)).toBe(true);
      expect(sorted[i]!.length).toBeLessThanOrEqual(16);
    }
  });

  it("stores drafts as DRAFT and rejects duplicate posted numbers via unique index", async () => {
    const draftRes = await withTenantTx(client, companyId, userId, async (tx) =>
      createDraftVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-05-11",
        narration: "Draft invoice",
        isInvoice: true,
        lines: [
          {
            accountId: debtorId,
            debit: "50.00",
            credit: "0.00",
            isParty: true,
          },
          { accountId: salesId, debit: "0.00", credit: "50.00" },
        ],
      }),
    );
    expect(draftRes.voucher.voucherNumber).toBe("DRAFT");

    // Attempt to post a voucher forcing an already-used number INV/26-27/0001
    await expect(
      withTenantTx(client, companyId, userId, async (tx) => {
        const dup = await createDraftVoucher(tx, {
          companyId,
          userId,
          voucherType: "sales",
          voucherNumber: "INV/26-27/0001",
          customVoucherNumber: true,
          date: "2026-05-12",
          lines: [
            {
              accountId: debtorId,
              debit: "75.00",
              credit: "0.00",
              isParty: true,
            },
            { accountId: salesId, debit: "0.00", credit: "75.00" },
          ],
        });
        return postVoucher(tx, companyId, userId, dup.voucher.id);
      }),
    ).rejects.toThrow(/already in use|unique/i);

    // Also verify partial unique index rejects direct duplicate INSERT in SQL
    await expect(
      client`
        INSERT INTO voucher (company_id, voucher_type, voucher_number, date, status, is_cancelled, created_by, total_amount)
        VALUES (${companyId}::uuid, 'sales', 'INV/26-27/0001', '2026-05-12', 'posted', false, ${userId}, '10.00')
      `,
    ).rejects.toThrow(/uq_voucher_company_type_number_posted|unique/i);
  });
});
