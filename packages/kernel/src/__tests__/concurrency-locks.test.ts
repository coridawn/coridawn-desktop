import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  billAllocationSchema,
  createAndPostVoucher,
  createDraftVoucher,
  fromSingleEntry,
  getNextVoucherNumber,
  postVoucher,
  reverseVoucher,
  voucherLineSchema,
} from "../index";

const client = createSql();
const userId = `wave1b_kernel_${randomUUID().slice(0, 8)}`;
const createdCompanyIds: string[] = [];

async function setupCompany() {
  const [co] = await client<{ id: string }[]>`
    INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
    VALUES (${`Wave1B Kernel Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
    RETURNING id
  `;
  const companyId = co!.id;
  createdCompanyIds.push(companyId);

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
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
    cashId: byName["Cash"]!,
  };
}

describe("Wave 1B: Kernel concurrency locks, custom numbering, Zod decimals & single-entry guards", () => {
  let companyId: string;
  let debtorId: string;
  let salesId: string;
  let cashId: string;

  beforeAll(async () => {
    const setup = await setupCompany();
    companyId = setup.companyId;
    debtorId = setup.debtorId;
    salesId = setup.salesId;
    cashId = setup.cashId;
  });

  afterAll(async () => {
    for (const cid of createdCompanyIds) {
      await client`DELETE FROM company WHERE id = ${cid}::uuid`.catch(
        () => undefined,
      );
    }
    await client.end({ timeout: 2 });
  });

  it("serializes concurrent reverseVoucher calls on the same posted voucher without double reversal", async () => {
    const posted = await withTenantTx(client, companyId, userId, (tx) =>
      createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-04-10",
        lines: [
          {
            accountId: debtorId,
            debit: "500.00",
            credit: "0.00",
            isParty: true,
          },
          { accountId: salesId, debit: "0.00", credit: "500.00" },
        ],
      }),
    );

    const results = await Promise.allSettled([
      withTenantTx(client, companyId, userId, (tx) =>
        reverseVoucher(tx, companyId, userId, posted.id, "Concurrent Rev 1"),
      ),
      withTenantTx(client, companyId, userId, (tx) =>
        reverseVoucher(tx, companyId, userId, posted.id, "Concurrent Rev 2"),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toMatch(
      /Only posted vouchers can be reversed/i,
    );

    const revRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx
        .select({ id: schema.voucher.id })
        .from(schema.voucher)
        .where(eq(schema.voucher.referenceId, posted.id)),
    );
    expect(revRows).toHaveLength(1);
  });

  it("honors explicit customVoucherNumber even when prefixed with SLS/ and handles cross-FY collisions in getNextVoucherNumber", async () => {
    const iso = await setupCompany();
    const isoCoId = iso.companyId;
    const customPosted = await withTenantTx(
      client,
      isoCoId,
      userId,
      async (tx) => {
        const { voucher } = await createDraftVoucher(tx, {
          companyId: isoCoId,
          userId,
          voucherType: "sales",
          voucherNumber: "SLS/CUSTOM/01",
          customVoucherNumber: true,
          date: "2026-04-12",
          lines: [
            {
              accountId: iso.debtorId,
              debit: "100.00",
              credit: "0.00",
              isParty: true,
            },
            { accountId: iso.salesId, debit: "0.00", credit: "100.00" },
          ],
        });
        return postVoucher(tx, isoCoId, userId, voucher.id);
      },
    );
    expect(customPosted.voucherNumber).toBe("SLS/CUSTOM/01");
    expect(customPosted.customVoucherNumber).toBe(true);

    // Seed an earlier FY voucher matching the default series prefix and create a new FY with no numbering_sequence row yet
    const nextNum = await withTenantTx(client, isoCoId, userId, async (tx) => {
      await tx.insert(schema.fiscalYear).values({
        companyId: isoCoId,
        name: "FY 2027-28",
        startDate: "2027-04-01",
        endDate: "2028-03-31",
        isClosed: false,
      });
      const existingSeq = await tx
        .select()
        .from(schema.numberingSequence)
        .where(
          and(
            eq(schema.numberingSequence.companyId, isoCoId),
            eq(schema.numberingSequence.voucherType, "sales"),
          ),
        )
        .limit(1);
      const prefix = existingSeq[0]?.prefix ?? "SLS/";
      const padding = existingSeq[0]?.padding ?? 4;
      const collideNumber = `${prefix}${String(1).padStart(padding, "0")}`;
      await createAndPostVoucher(tx, {
        companyId: isoCoId,
        userId,
        voucherType: "sales",
        voucherNumber: collideNumber,
        customVoucherNumber: true,
        date: "2026-04-13",
        lines: [
          {
            accountId: iso.debtorId,
            debit: "50.00",
            credit: "0.00",
            isParty: true,
          },
          { accountId: iso.salesId, debit: "0.00", credit: "50.00" },
        ],
      });
      return getNextVoucherNumber(tx, isoCoId, "sales", "2027-05-01");
    });

    expect(nextNum).toBe("SLS/0002");
    const takenAlready = await withTenantTx(client, isoCoId, userId, (tx) =>
      tx
        .select({ num: schema.voucher.voucherNumber })
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.companyId, isoCoId),
            eq(schema.voucher.status, "posted"),
            eq(schema.voucher.isCancelled, false),
          ),
        ),
    );
    expect(takenAlready.map((r) => r.num)).not.toContain(nextNum);
  });

  it("rejects non-decimal strings in Zod schemas and guards fromSingleEntry to payment/receipt/contra", () => {
    expect(() =>
      billAllocationSchema.parse({
        billType: "new_ref",
        billName: "B-1",
        amount: "Infinity",
      }),
    ).toThrow();
    expect(() =>
      voucherLineSchema.parse({
        accountId: randomUUID(),
        debit: "",
        credit: "0.00",
      }),
    ).toThrow();
    expect(() =>
      voucherLineSchema.parse({
        accountId: randomUUID(),
        debit: "0x10",
        credit: "0.00",
      }),
    ).toThrow();

    expect(() =>
      fromSingleEntry(cashId, "sales", [
        { accountId: debtorId, amount: "100.00" },
      ]),
    ).toThrow(
      /Single-entry mode is only supported for payment, receipt, and contra/i,
    );
    expect(() =>
      fromSingleEntry(cashId, "journal", [
        { accountId: debtorId, amount: "100.00" },
      ]),
    ).toThrow(
      /Single-entry mode is only supported for payment, receipt, and contra/i,
    );
  });
});
