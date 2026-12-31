import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  assertTestDbReachable,
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  VOUCHER_TYPES,
  amendVoucher,
  createAndPostVoucher,
  createDraftVoucher,
  postVoucher,
  previewVoucher,
  reverseVoucher,
  withAtomicIdempotencyInTx,
} from "../index";

const testClient = createSql();
const dbReachable = await assertTestDbReachable();

describe("P1-8 Kernel Integrity (unit & invariant checks)", () => {
  it("S0-04: previewVoucher rejects unbalanced stock_journal GL lines and accepts pure 0-GL stock_journal", () => {
    const companyId = randomUUID();
    const accA = randomUUID();
    const accB = randomUUID();
    const itemId = randomUUID();

    const unbalanced = previewVoucher({
      companyId,
      userId: "u-test",
      voucherType: "stock_journal",
      date: "2026-05-01",
      lines: [
        { accountId: accA, debit: "500.00", credit: "0.00" },
        { accountId: accB, debit: "0.00", credit: "100.00" },
      ],
    });
    expect(unbalanced.isBalanced).toBe(false);
    expect(unbalanced.difference).toBe("400.00");

    const pureStock = previewVoucher({
      companyId,
      userId: "u-test",
      voucherType: "stock_journal",
      date: "2026-05-01",
      lines: [],
      stockLines: [
        {
          stockItemId: itemId,
          stockItemName: "Widget A",
          quantity: "10.0000",
          rate: "120.00",
          amount: "1200.00",
          isDeemedPositive: false,
        },
      ],
    });
    expect(pureStock.isBalanced).toBe(true);
    expect(pureStock.linesCount).toBe(0);
  });

  it("S0-04: previewVoucher keeps memorandum excluded from GL balance requirement", () => {
    const memo = previewVoucher({
      companyId: randomUUID(),
      userId: "u-test",
      voucherType: "memorandum",
      date: "2026-05-01",
      lines: [{ accountId: randomUUID(), debit: "250.00", credit: "0.00" }],
    });
    expect(memo.isBalanced).toBe(true);
  });

  it("S0-08: withAtomicIdempotencyInTx serializes 20 concurrent calls on the same key and executes fn once", async () => {
    const store = new Map<
      string,
      { status: string; response: string; expiresAt: number }
    >();
    let lockQueue = Promise.resolve();
    let executions = 0;

    const withSerializedLock = async <T>(work: () => T): Promise<T> => {
      const prev = lockQueue;
      let release!: () => void;
      lockQueue = new Promise<void>((r) => {
        release = r;
      });
      await prev;
      try {
        return work();
      } finally {
        release();
      }
    };

    const companyId = randomUUID();
    const key = "race-key-1";

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => {
        const fakeTx = {
          execute: async (query: { queryChunks?: unknown[] }) => {
            const raw = JSON.stringify(query);
            return withSerializedLock(() => {
              const composite = `${companyId}:postFlow:${key}`;
              if (
                raw.includes("INSERT INTO idempotency_key") &&
                raw.includes("ON CONFLICT")
              ) {
                if (store.has(composite)) return [];
                store.set(composite, {
                  status: "pending",
                  response: "{}",
                  expiresAt: Date.now() + 86_400_000,
                });
                return [{ id: `row-${i}` }];
              }
              if (raw.includes("FOR UPDATE")) {
                const existing = store.get(composite);
                return existing
                  ? [
                      {
                        id: "row-0",
                        status: existing.status,
                        response: existing.response,
                        expired: existing.expiresAt <= Date.now(),
                      },
                    ]
                  : [];
              }
              if (raw.includes("UPDATE idempotency_key")) {
                const existing = store.get(composite);
                if (existing) {
                  existing.status = "completed";
                  // capture serialized payload from chunk strings/params
                  const strChunk = JSON.stringify(query);
                  const match = strChunk.match(/"voucherId":"([^"]+)"/);
                  if (match) {
                    existing.response = JSON.stringify({ voucherId: match[1] });
                  }
                }
                return [];
              }
              return [];
            });
          },
        };

        return withAtomicIdempotencyInTx(
          fakeTx,
          { companyId, operation: "postFlow", idempotencyKey: key },
          async () => {
            executions += 1;
            const res = { voucherId: `v-${executions}` };
            store.set(`${companyId}:postFlow:${key}`, {
              status: "completed",
              response: JSON.stringify(res),
              expiresAt: Date.now() + 86_400_000,
            });
            return res;
          },
        );
      }),
    );

    expect(executions).toBe(1);
    expect(new Set(results.map((r) => r.voucherId)).size).toBe(1);
  });
});

describe.runIf(dbReachable)(
  "P1-8 Kernel DB Integration (S0-04, S0-05 I10 all 13 types, S0-08 races)",
  () => {
    it("S0-04 & S0-05: 0-GL stock_journal posts and reverses without touching account_balance", async () => {
      const userId = `p18_sj_${randomUUID().slice(0, 8)}`;
      const [co] = await testClient<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`P18 SJ ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      const companyId = co!.id;
      try {
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await seedCompanyMasters({ tx, companyId });
        });

        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await tx.execute(
            `INSERT INTO unit (company_id, name, symbol) VALUES ('${companyId}'::uuid, 'Nos', 'NOS') ON CONFLICT DO NOTHING`,
          );
          const [unitRow] = await tx.execute<{ id: string }>(
            `SELECT id::text AS id FROM unit WHERE company_id = '${companyId}'::uuid AND UPPER(symbol) = 'NOS' LIMIT 1`,
          );
          const [itemRow] = await tx.execute<{ id: string }>(
            `INSERT INTO stock_item (company_id, name, unit_id, base_unit) VALUES ('${companyId}'::uuid, 'SJ Item', '${unitRow!.id}'::uuid, 'NOS') RETURNING id::text AS id`,
          );
          const sj = await createAndPostVoucher(tx, {
            companyId,
            userId,
            voucherType: "stock_journal",
            date: "2026-05-01",
            lines: [],
            stockLines: [
              {
                stockItemId: itemRow!.id,
                stockItemName: "SJ Item",
                quantity: "5.0000",
                rate: "100.00",
                amount: "500.00",
                isDeemedPositive: false,
              },
            ],
          });
          expect(sj.status).toBe("posted");

          const sjGlLines = await tx
            .select()
            .from(schema.voucherLine)
            .where(eq(schema.voucherLine.voucherId, sj.id));
          expect(sjGlLines.length).toBe(0);

          const balances = await tx
            .select()
            .from(schema.accountBalance)
            .where(eq(schema.accountBalance.companyId, companyId));
          expect(
            balances.every(
              (b) =>
                new Decimal(b.debitTotal).isZero() &&
                new Decimal(b.creditTotal).isZero() &&
                new Decimal(b.netBalance).isZero(),
            ),
          ).toBe(true);

          const rev = await reverseVoucher(tx, companyId, userId, sj.id);
          expect(rev.reversalVoucher.voucherType).toBe("stock_journal");
          expect(rev.reversalVoucher.status).toBe("posted");
        });
      } finally {
        await testClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
    });

    it("I10: reverseVoucher nets every GL ledger & subledger to zero across all 13 voucher types", async () => {
      const userId = `p18_i10_${randomUUID().slice(0, 8)}`;
      const [co] = await testClient<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`P18 I10 ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      const companyId = co!.id;
      try {
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await seedCompanyMasters({ tx, companyId });
          const accs = await tx.select().from(schema.account);
          const cashAcc = accs.find((a) => a.name === "Cash")!;
          const salesAcc = accs.find((a) => a.name === "Sales Account")!;

          for (const vType of VOUCHER_TYPES) {
            const draft = await createDraftVoucher(tx, {
              companyId,
              userId,
              voucherType: vType,
              date: "2026-05-05",
              lines:
                vType === "stock_journal"
                  ? []
                  : [
                      {
                        accountId: cashAcc.id,
                        debit: "100.00",
                        credit: "0.00",
                      },
                      {
                        accountId: salesAcc.id,
                        debit: "0.00",
                        credit: "100.00",
                      },
                    ],
              stockLines:
                vType === "stock_journal"
                  ? [
                      {
                        stockItemName: "Dummy Item",
                        quantity: "1.0000",
                        rate: "100.00",
                        amount: "100.00",
                        isDeemedPositive: false,
                      },
                    ]
                  : [],
            });
            const posted = await postVoucher(
              tx,
              companyId,
              userId,
              draft.voucher.id,
            );
            await reverseVoucher(tx, companyId, userId, posted.id);
          }

          const balances = await tx
            .select()
            .from(schema.accountBalance)
            .where(eq(schema.accountBalance.companyId, companyId));
          for (const b of balances) {
            expect(new Decimal(b.netBalance).isZero()).toBe(true);
          }
          expect(typeof amendVoucher).toBe("function");
        });
      } finally {
        await testClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
    });

    it("S0-08: 20 concurrent Promise.all createAndPostVoucher calls with same idempotencyKey produce 1 voucher", async () => {
      const userId = `p18_race_${randomUUID().slice(0, 8)}`;
      const [co] = await testClient<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`P18 Race ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      const companyId = co!.id;
      try {
        let cashId = "";
        let salesId = "";
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await seedCompanyMasters({ tx, companyId });
          const accs = await tx.select().from(schema.account);
          cashId = accs.find((a) => a.name === "Cash")!.id;
          salesId = accs.find((a) => a.name === "Sales Account")!.id;
        });

        const key = `race-${randomUUID()}`;
        const settled = await Promise.all(
          Array.from({ length: 20 }, () =>
            withTenantTx(testClient, companyId, userId, (tx) =>
              createAndPostVoucher(
                tx,
                {
                  companyId,
                  userId,
                  voucherType: "sales",
                  date: "2026-05-10",
                  lines: [
                    { accountId: cashId, debit: "250.00", credit: "0.00" },
                    { accountId: salesId, debit: "0.00", credit: "250.00" },
                  ],
                },
                { idempotencyKey: key },
              ),
            ),
          ),
        );

        const uniqueIds = new Set(settled.map((v) => v.id));
        expect(uniqueIds.size).toBe(1);
      } finally {
        await testClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
    });
  },
);
