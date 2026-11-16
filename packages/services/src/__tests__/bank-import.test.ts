import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createDraftVoucher, postVoucher } from "@indisoftpro/kernel";
import { createBankService } from "../bank/index";

const client = createSql();
const stamp = Date.now();
const userId = "bank_tester";
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
const bank = createBankService();

let companyId: string;
let scope: ReportScope;
let accountId: string;
let id: Record<string, string>;
let saleId = "";
let purchaseId = "";

async function postInvoice(
  number: string,
  type: "sales" | "purchase",
  amount: string,
) {
  return withTenantTx(client, companyId, userId, async (tx) => {
    const created = await createDraftVoucher(tx, {
      companyId,
      userId,
      voucherType: type,
      voucherNumber: number,
      date: "2026-04-05",
      partyName: type === "sales" ? "Acme Corp" : "Zenith Suppliers",
      lines:
        type === "sales"
          ? [
              {
                accountId: id["Acme Corp"]!,
                debit: amount,
                credit: "0.00",
                isParty: true,
              },
              {
                accountId: id["Sales Account"]!,
                debit: "0.00",
                credit: amount,
              },
            ]
          : [
              {
                accountId: id["Purchase Account"]!,
                debit: amount,
                credit: "0.00",
              },
              {
                accountId: id["Zenith Suppliers"]!,
                debit: "0.00",
                credit: amount,
                isParty: true,
              },
            ],
    });
    await postVoucher(tx, companyId, userId, created.voucher.id);
    return created.voucher.id;
  });
}

const CSV = `Date,Description,Reference,Debit,Credit,Balance
05/04/2026,NEFT ACME CORP INV-100,INV-100,,1000.00,41000.00
06/04/2026,UPI ZENITH SUPPLIERS,PUR-200,500.00,,40500.00
05/04/2026,NEFT ACME CORP INV-100,INV-100,,1000.00,41000.00
31/02/2026,Broken date row,,10.00,,40500.00`;

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Bank ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };
  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });
  await withTenantTx(client, companyId, userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type)
      VALUES (${companyId},
              (SELECT id FROM account_group WHERE company_id = ${companyId}
                AND reserved_key = 'sundry_debtors'), 'Acme Corp', true, 'debtor'),
             (${companyId},
              (SELECT id FROM account_group WHERE company_id = ${companyId}
                AND reserved_key = 'sundry_creditors'), 'Zenith Suppliers', true, 'creditor')
    `);
  });
  const accounts = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ id: string; name: string }>(sql`
      SELECT id, name FROM account WHERE company_id = ${companyId}
    `),
  );
  id = Object.fromEntries(
    accounts.map((account) => [account.name, account.id]),
  );

  saleId = await postInvoice("INV-100", "sales", "1000.00");
  purchaseId = await postInvoice("PUR-200", "purchase", "500.00");

  const account = await bank.createAccount(scope, {
    name: "HDFC Current",
    bankName: "HDFC",
    ledgerAccountId: id["Cash"]!,
  });
  accountId = account.id;
});

describe("bank statement import", () => {
  it("skips duplicate lines, reports bad rows, and suggests real invoices", async () => {
    const file = { name: "april.csv", data: CSV };
    const preview = await bank.preview(scope, accountId, file);
    expect(preview.rows).toHaveLength(2);
    expect(preview.problems).toHaveLength(1);
    expect(preview.problems[0]!.line).toBe(5);

    const imported = await bank.importStatement(
      scope,
      accountId,
      file,
      preview.mapping,
    );
    expect(imported.inserted).toBe(2);
    expect(imported.skipped).toBe(0);

    const again = await bank.importStatement(
      scope,
      accountId,
      file,
      preview.mapping,
    );
    expect(again.inserted).toBe(0);
    expect(again.skipped).toBe(2);

    const rows = await bank.listRows(scope, accountId);
    const credit = rows.find((row) => row.reference === "INV-100")!;
    const debit = rows.find((row) => row.reference === "PUR-200")!;

    const saleSuggestion = (await bank.suggest(scope, credit.id))[0]!;
    expect(saleSuggestion.voucherId).toBe(saleId);
    expect(saleSuggestion.voucherType).toBe("sales");
    expect(saleSuggestion.reason).toMatch(/Same amount/);
    const billSuggestion = (await bank.suggest(scope, debit.id))[0]!;
    expect(billSuggestion.voucherId).toBe(purchaseId);
    expect(billSuggestion.voucherType).toBe("purchase");

    const matched = await bank.confirmMatch(
      scope,
      credit.id,
      saleSuggestion.voucherId,
    );
    expect(matched.voucherId).toBeTruthy();
    await bank.confirmMatch(scope, debit.id, billSuggestion.voucherId);

    const after = await bank.listRows(scope, accountId);
    expect(after.every((row) => row.status === "matched")).toBe(true);

    const drafts = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ type: string; debit: string; credit: string }>(sql`
        SELECT v.voucher_type AS type, l.debit::text, l.credit::text
        FROM voucher v JOIN voucher_line l ON l.voucher_id = v.id
        WHERE v.id = ${matched.voucherId}::uuid AND l.account_id = ${id["Cash"]}::uuid
      `),
    );
    expect(drafts[0]).toMatchObject({
      type: "receipt",
      debit: "1000.00",
      credit: "0.00",
    });
  });

  it("learns a category rule and ties the account out", async () => {
    const rows = await bank.listRows(scope, accountId);
    const upi = rows.find((row) => row.description.includes("UPI"))!;
    expect(await bank.categorySuggestion(scope, upi.id)).toBeNull();
    await bank.teachRule(scope, "UPI", id["Purchase Account"]!);
    const suggestion = await bank.categorySuggestion(scope, upi.id);
    expect(suggestion).toMatchObject({
      accountId: id["Purchase Account"],
      accountName: "Purchase Account",
    });

    const [recon] = await bank.reconciliation(scope);
    expect(recon).toMatchObject({ accountId, matched: 2, unmatched: 0 });
    expect(recon!.difference).not.toBeNull();
  });

  it("WS-D1: parses OFX bank statement files and imports credit/debit rows cleanly", async () => {
    const sampleOfx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260418000000<TRNAMT>2500.00<FITID>OFX-9001<NAME>NEFT RECEIPT<MEMO>From Customer</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260419000000<TRNAMT>-750.50<FITID>OFX-9002<NAME>BANK CHARGES</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

    const preview = await bank.preview(scope, accountId, {
      name: "april-statement.ofx",
      data: sampleOfx,
    });
    expect(preview.problems).toEqual([]);
    expect(preview.rows).toHaveLength(2);
    expect(preview.rows[0]).toMatchObject({
      date: "2026-04-18",
      credit: "2500.00",
      debit: "0.00",
      reference: "OFX-9001",
    });
    expect(preview.rows[1]).toMatchObject({
      date: "2026-04-19",
      debit: "750.50",
      credit: "0.00",
      reference: "OFX-9002",
    });
  });
});
