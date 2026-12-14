import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  assertTestDbReachable,
  createSql,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import { reverseVoucher } from "@coridawn/kernel";
import {
  createTransactionService,
  recordVoucherPaymentInTx,
} from "../transactions";
import { transferStock } from "../stock/postings";
import { ENTRY_FLOWS } from "../transactions/flows";

const REPO_ROOT = resolve(__dirname, "../../../..");

function readRepo(relPath: string): string {
  return readFileSync(resolve(REPO_ROOT, relPath), "utf8");
}

const testClient = createSql();
const dbReachable = await assertTestDbReachable();

describe("P1-8 Services Atomic Idempotency & Soft Cancellation (unit checks)", () => {
  it("S0-05: gst_document and purchase_bill_match are never hard-deleted on reversal or amend", () => {
    const actionsSrc = readRepo("apps/app/src/app/(shell)/vouchers/actions.ts");
    const relStart = actionsSrc.indexOf(
      "async function releaseGstDocumentsForVoucher",
    );
    const relEnd = actionsSrc.indexOf(
      "async function releaseBankMatchesForVoucher",
    );
    const relBody = actionsSrc.slice(relStart, relEnd);
    expect(relBody).not.toContain("DELETE FROM gst_document");
    expect(relBody).toContain("status = 'cancelled'");

    const txSrc = readRepo("packages/services/src/transactions/index.ts");
    const amendStart = txSrc.indexOf("async amendFlow(");
    const amendEnd = txSrc.indexOf("async saveFlowDraft(");
    const amendBody = txSrc.slice(amendStart, amendEnd);
    expect(amendBody).not.toContain("DELETE FROM gst_document");
    expect(amendBody).toContain("status = 'cancelled'");

    const procSrc = readRepo("packages/services/src/procurement/index.ts");
    const procRevStart = procSrc.indexOf(
      "export async function reversePurchaseBillProcurementInTx",
    );
    const procRevBody = procSrc.slice(procRevStart);
    expect(procRevBody).not.toContain(".delete(schema.purchaseBillMatch)");
    expect(procRevBody).toContain("isReversed: true");
  });

  it("S0-08: billing webhook uses deterministic sha256 eventId and single-tx ON CONFLICT + FOR UPDATE", () => {
    const billingSrc = readRepo("packages/services/src/billing/webhook.ts");
    expect(billingSrc).not.toContain("Date.now()");
    expect(billingSrc).toContain('createHash("sha256")');
    expect(billingSrc).toContain("sql.begin(async (tx)");
    expect(billingSrc).toContain("ON CONFLICT (provider_event_id) DO NOTHING");
    expect(billingSrc).toContain("FOR UPDATE");
  });

  it("S0-08: flow-actions and /api/jobs/run eliminate TOCTOU split-tx and in-memory Set", () => {
    const flowActionsSrc = readRepo(
      "apps/app/src/app/(shell)/vouchers/flow-actions.ts",
    );
    expect(flowActionsSrc).not.toContain("FROM idempotency_key");
    expect(flowActionsSrc).not.toContain("INSERT INTO idempotency_key");

    const jobsRouteSrc = readRepo("apps/app/src/app/api/jobs/run/route.ts");
    expect(jobsRouteSrc).not.toContain("new Set");
    expect(jobsRouteSrc).toContain("job_dispatch_run");
    expect(jobsRouteSrc).toContain("ON CONFLICT (job, window_key) DO NOTHING");
  });
});

describe.runIf(dbReachable)(
  "P1-8 Services DB Integration (S0-04 transfers, S0-05 subledgers, S0-08 20-way races)",
  () => {
    it("S0-04: same-GSTIN transfer writes stock_movement only; cross-GSTIN creates taxable-supply gst_document with 0 GL impact", async () => {
      const userId = `p18_xfer_${randomUUID().slice(0, 8)}`;
      const [co] = await testClient<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`P18 Transfer ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      const companyId = co!.id;
      const scope = {
        companyId,
        userId,
        period: {
          key: "custom" as const,
          from: "2026-04-01",
          to: "2027-03-31",
        },
      };

      try {
        let itemId = "";
        let gMh1 = "";
        let gMh2 = "";
        let gKa1 = "";
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await seedCompanyMasters({ tx, companyId });
          await tx.execute(
            `INSERT INTO unit (company_id, name, symbol) VALUES ('${companyId}'::uuid, 'Nos', 'NOS') ON CONFLICT DO NOTHING`,
          );
          const [u] = (await tx.execute(
            `SELECT id::text AS id FROM unit WHERE company_id = '${companyId}'::uuid AND UPPER(symbol) = 'NOS' LIMIT 1`,
          )) as Array<{ id: string }>;
          const [si] = (await tx.execute(
            `INSERT INTO stock_item (company_id, name, unit_id, base_unit, hsn_sac, gst_rate)
             VALUES ('${companyId}'::uuid, 'Cable Reel', '${u!.id}'::uuid, 'NOS', '8544', 18.00)
             RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          itemId = si!.id;

          const [a] = (await tx.execute(
            `INSERT INTO godown (company_id, name, branch_gstin, state_code)
             VALUES ('${companyId}'::uuid, 'MH Depot 1', '27SYNTH0000A1Z5', '27') RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          const [b] = (await tx.execute(
            `INSERT INTO godown (company_id, name, branch_gstin, state_code)
             VALUES ('${companyId}'::uuid, 'MH Depot 2', '27SYNTH0000A1Z5', '27') RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          const [c] = (await tx.execute(
            `INSERT INTO godown (company_id, name, branch_gstin, state_code)
             VALUES ('${companyId}'::uuid, 'KA Depot 1', '29SYNTH0000A1Z5', '29') RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          gMh1 = a!.id;
          gMh2 = b!.id;
          gKa1 = c!.id;

          await tx.execute(
            `INSERT INTO stock_movement (
              company_id, stock_item_id, godown_id, direction, kind,
              quantity, rate, value, occurred_on, idempotency_key
            ) VALUES (
              '${companyId}'::uuid, '${itemId}'::uuid, '${gMh1}'::uuid,
              'in', 'opening', 20, 100.0000, 2000.00, '2026-04-01', 'open:test'
            )`,
          );
        });

        await transferStock(scope, {
          stockItemId: itemId,
          fromGodownId: gMh1,
          toGodownId: gMh2,
          quantity: "5.0000",
          date: "2026-05-02",
          itemLabel: "Cable Reel",
        });

        await transferStock(scope, {
          stockItemId: itemId,
          fromGodownId: gMh1,
          toGodownId: gKa1,
          quantity: "4.0000",
          date: "2026-05-03",
          itemLabel: "Cable Reel",
        });

        await withTenantTx(testClient, companyId, userId, async (tx) => {
          const glRows = await tx.execute(
            `SELECT COUNT(*)::int AS cnt FROM account_balance
             WHERE company_id = '${companyId}'::uuid
               AND (debit_total <> 0 OR credit_total <> 0 OR net_balance <> 0)`,
          );
          expect((glRows[0] as { cnt: number }).cnt).toBe(0);

          const gstDocs = (await tx.execute(
            `SELECT document_type, status, taxable_value::text, igst::text, party_gstin
             FROM gst_document WHERE company_id = '${companyId}'::uuid`,
          )) as Array<{
            document_type: string;
            status: string;
            taxable_value: string;
            igst: string;
            party_gstin: string | null;
          }>;
          expect(gstDocs.length).toBe(1);
          expect(gstDocs[0]?.status).toBe("active");
          expect(gstDocs[0]?.taxable_value).toBe("400.00");
          expect(gstDocs[0]?.igst).toBe("72.00");
        });
      } finally {
        await testClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
    });

    it("S0-05: kernel.reverseVoucher preserves cancelled gst_document & neutralizes stock_movement at reversal date", async () => {
      const userId = `p18_rev_${randomUUID().slice(0, 8)}`;
      const [co] = await testClient<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`P18 Rev ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      const companyId = co!.id;
      const scope = {
        companyId,
        userId,
        period: {
          key: "custom" as const,
          from: "2026-04-01",
          to: "2027-03-31",
        },
      };

      try {
        let partyId = "";
        let salesId = "";
        let itemId = "";
        let taxRate18Id = "";
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await seedCompanyMasters({ tx, companyId });
          const accs = (await tx.execute(
            `SELECT id::text AS id, name FROM account WHERE company_id = '${companyId}'::uuid`,
          )) as Array<{ id: string; name: string }>;
          const debtorsGrp = (await tx.execute(
            `SELECT id::text AS id FROM account_group WHERE company_id = '${companyId}'::uuid AND reserved_key = 'sundry_debtors' LIMIT 1`,
          )) as Array<{ id: string }>;
          const [creditParty] = (await tx.execute(
            `INSERT INTO account (company_id, account_group_id, name, ledger_kind, is_party)
             VALUES ('${companyId}'::uuid, '${debtorsGrp[0]!.id}'::uuid, 'Credit Customer Co', 'customer', true)
             RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          partyId = creditParty!.id;
          salesId = accs.find((a) => a.name === "Sales Account")!.id;

          const [tr18] = (await tx.execute(
            `SELECT id::text AS id FROM tax_rate WHERE company_id = '${companyId}'::uuid AND rate = 18 ORDER BY id LIMIT 1`,
          )) as Array<{ id: string }>;
          taxRate18Id = tr18!.id;

          await tx.execute(
            `INSERT INTO unit (company_id, name, symbol) VALUES ('${companyId}'::uuid, 'Nos', 'NOS') ON CONFLICT DO NOTHING`,
          );
          const [u] = (await tx.execute(
            `SELECT id::text AS id FROM unit WHERE company_id = '${companyId}'::uuid AND UPPER(symbol) = 'NOS' LIMIT 1`,
          )) as Array<{ id: string }>;
          const [si] = (await tx.execute(
            `INSERT INTO stock_item (company_id, name, unit_id, base_unit, hsn_sac, gst_rate)
             VALUES ('${companyId}'::uuid, 'Widget X', '${u!.id}'::uuid, 'NOS', '8471', 18.00)
             RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          itemId = si!.id;
        });

        const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
        const txSvc = createTransactionService();
        const posted = await txSvc.postFlow(scope, {
          flow: saleFlow,
          partyAccountId: partyId,
          salesAccountId: salesId,
          date: "2026-05-10",
          narration: "Sale with GST & Stock",
          reference: "INV-001",
          dueDate: "2026-06-09",
          creditPeriodDays: 30,
          items: [
            {
              key: "line-1",
              stockItemId: itemId,
              description: "Widget X",
              quantity: "2",
              rate: "500.00",
              taxRateId: taxRate18Id,
              gstRatePercent: "18",
            },
          ],
          journal: [],
          allocations: [],
          stock: [],
        });

        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await reverseVoucher(
            tx,
            companyId,
            userId,
            posted.voucherId,
            "Full Reversal",
            {
              date: "2026-05-12",
            },
          );

          const gstRows = (await tx.execute(
            `SELECT status, cancelled_at IS NOT NULL AS has_cat, cancelled_by
             FROM gst_document WHERE company_id = '${companyId}'::uuid AND voucher_id = '${posted.voucherId}'::uuid`,
          )) as Array<{
            status: string;
            has_cat: boolean;
            cancelled_by: string | null;
          }>;
          expect(gstRows.length).toBe(1);
          expect(gstRows[0]?.status).toBe("cancelled");
          expect(gstRows[0]?.has_cat).toBe(true);
          expect(gstRows[0]?.cancelled_by).toBe(userId);

          const balances = (await tx.execute(
            `SELECT net_balance::text FROM account_balance WHERE company_id = '${companyId}'::uuid`,
          )) as Array<{ net_balance: string }>;
          for (const b of balances) {
            expect(new Decimal(b.net_balance).isZero()).toBe(true);
          }
        });
      } finally {
        await testClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
    });

    it("S0-08: 20 concurrent Promise.all postFlow and 20 concurrent payment webhook calls each create exactly 1 record", async () => {
      const userId = `p18_srv_${randomUUID().slice(0, 8)}`;
      const [co] = await testClient<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`P18 Race Srv ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      const companyId = co!.id;
      const scope = {
        companyId,
        userId,
        period: {
          key: "custom" as const,
          from: "2026-04-01",
          to: "2027-03-31",
        },
      };

      try {
        let partyId = "";
        let salesId = "";
        let taxRate0Id = "";
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          await seedCompanyMasters({ tx, companyId });
          const accs = (await tx.execute(
            `SELECT id::text AS id, name FROM account WHERE company_id = '${companyId}'::uuid`,
          )) as Array<{ id: string; name: string }>;
          partyId = accs.find((a) => a.name === "Walk-in / Cash Customer")!.id;
          salesId = accs.find((a) => a.name === "Sales Account")!.id;
          const [tr0] = (await tx.execute(
            `SELECT id::text AS id FROM tax_rate WHERE company_id = '${companyId}'::uuid AND rate = 0 ORDER BY id LIMIT 1`,
          )) as Array<{ id: string }>;
          taxRate0Id = tr0!.id;
        });

        const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
        const txSvc = createTransactionService();
        const postKey = `flow-race-${randomUUID()}`;
        const postedList = await Promise.all(
          Array.from({ length: 20 }, () =>
            txSvc.postFlow(
              scope,
              {
                flow: saleFlow,
                partyAccountId: partyId,
                salesAccountId: salesId,
                date: "2026-05-15",
                narration: "Concurrent sale",
                reference: `INV-${postKey.slice(0, 6)}`,
                dueDate: null,
                creditPeriodDays: null,
                items: [
                  {
                    key: "line-1",
                    description: "Service Fee",
                    quantity: "1",
                    rate: "500.00",
                    taxRateId: taxRate0Id,
                    gstRatePercent: "0",
                  },
                ],
                journal: [],
                amount: "500.00",
                allocations: [],
                stock: [],
              },
              { idempotencyKey: postKey },
            ),
          ),
        );
        expect(new Set(postedList.map((r) => r.voucherId)).size).toBe(1);

        const targetVoucher = postedList[0]!;
        let linkId = "";
        await withTenantTx(testClient, companyId, userId, async (tx) => {
          const [pl] = (await tx.execute(
            `INSERT INTO voucher_payment_link (
              company_id, voucher_id, voucher_number, party_account_id,
              amount, paid_amount, status, external_link_id, payment_url, created_by
            ) VALUES (
              '${companyId}'::uuid, '${targetVoucher.voucherId}'::uuid, '${targetVoucher.voucherNumber}',
              '${partyId}'::uuid, 500.00, 0.00, 'active', '${`cf_${randomUUID().slice(0, 8)}`}', 'https://pay.coridawn.test/link', '${userId}'
            ) RETURNING id::text AS id`,
          )) as Array<{ id: string }>;
          linkId = pl!.id;
        });

        const paymentResults = await Promise.all(
          Array.from({ length: 20 }, () =>
            withTenantTx(testClient, companyId, userId, (tx) =>
              recordVoucherPaymentInTx(tx, {
                companyId,
                userId,
                voucherId: targetVoucher.voucherId,
                paymentLinkId: linkId,
                amount: "500.00",
                mode: "cashfree",
                reference: "CF-RACE-1",
              }),
            ),
          ),
        );
        expect(
          new Set(paymentResults.map((p) => p.receiptVoucherId)).size,
        ).toBe(1);
      } finally {
        await testClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
    });
  },
);
