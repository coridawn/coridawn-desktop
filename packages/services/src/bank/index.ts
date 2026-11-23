import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@indisoftpro/db";
import { createDraftVoucher } from "@indisoftpro/kernel";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  type BankMapping,
  type ParsedTable,
  type PreviewResult,
  guessMapping,
  parseStatementText,
  previewStatement,
} from "./csv";

export * from "./csv";

type Tx = ReturnType<typeof createDb>;

const pgClient = createSql();

export interface BankAccountRow extends Record<string, unknown> {
  id: string;
  name: string;
  bankName: string | null;
  accountLast4: string | null;
  ifsc: string | null;
  ledgerAccountId: string | null;
  ledgerAccountName: string | null;
  openingBalance: string;
  openingOn?: string | null;
  rowCount: number;
  unmatched: number;
}

export interface BankRow extends Record<string, unknown> {
  id: string;
  txnDate: string;
  description: string;
  reference: string | null;
  debit: string;
  credit: string;
  balance: string | null;
  status: "unmatched" | "matched" | "ignored";
  voucherId: string | null;
  voucherNumber: string | null;
  categoryAccountId: string | null;
  categoryName: string | null;
}

export interface MatchSuggestion {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  date: string;
  partyName: string | null;
  amount: string;
  outstanding: string;
  score: number;
  reason: string;
}

export interface BankReconciliation {
  accountId: string;
  accountName: string;
  ledgerName: string | null;
  bookBalance: string;
  statementBalance: string | null;
  difference: string | null;
  matched: number;
  unmatched: number;
  ignored: number;
}

export interface ImportResult {
  inserted: number;
  skipped: number;
  problems: PreviewResult["problems"];
  mapping: BankMapping;
}

export interface BankAccountInput {
  name: string;
  bankName?: string | null;
  accountLast4?: string | null;
  ifsc?: string | null;
  ledgerAccountId: string;
  openingBalance?: string;
  openingOn?: string | null;
}

export interface BankService {
  listAccounts(scope: ReportScope): Promise<BankAccountRow[]>;
  createAccount(
    scope: ReportScope,
    input: BankAccountInput,
  ): Promise<{ id: string }>;
  updateAccount(
    scope: ReportScope,
    accountId: string,
    input: Partial<BankAccountInput>,
  ): Promise<BankAccountRow>;
  deleteAccount(
    scope: ReportScope,
    accountId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;
  getMapping(
    scope: ReportScope,
    accountId: string,
  ): Promise<BankMapping | null>;
  preview(
    scope: ReportScope,
    accountId: string,
    file: { name: string; data: string | Buffer },
    override?: BankMapping,
  ): Promise<PreviewResult & { mapping: BankMapping }>;
  importStatement(
    scope: ReportScope,
    accountId: string,
    file: { name: string; data: string | Buffer },
    mapping: BankMapping,
  ): Promise<ImportResult>;
  listRows(scope: ReportScope, accountId?: string): Promise<BankRow[]>;
  suggest(scope: ReportScope, rowId: string): Promise<MatchSuggestion[]>;
  confirmMatch(
    scope: ReportScope,
    rowId: string,
    voucherId: string,
  ): Promise<{ voucherId: string; voucherNumber: string }>;
  rejectMatch(
    scope: ReportScope,
    rowId: string,
    voucherId: string,
  ): Promise<void>;
  ignoreRow(scope: ReportScope, rowId: string): Promise<void>;
  categorySuggestion(
    scope: ReportScope,
    rowId: string,
  ): Promise<{ accountId: string; accountName: string } | null>;
  teachRule(
    scope: ReportScope,
    pattern: string,
    accountId: string,
  ): Promise<{ id: string }>;
  setCategory(
    scope: ReportScope,
    rowId: string,
    accountId: string,
  ): Promise<void>;
  reconciliation(scope: ReportScope): Promise<BankReconciliation[]>;
}

async function table(file: {
  name: string;
  data: string | Buffer;
}): Promise<ParsedTable> {
  const isBinary =
    typeof file.data !== "string" &&
    file.data.subarray(0, 2).toString("latin1") === "PK";
  if (isBinary) {
    const { default: readXlsx } = await import("read-excel-file/node");
    const rows = (await readXlsx(file.data as Buffer)) as unknown as Array<
      Array<string | number | Date | null>
    >;
    const cell = (value: string | number | Date | null): string => {
      if (value === null || value === undefined) return "";
      if (value instanceof Date) return value.toISOString().slice(0, 10);
      return String(value);
    };
    const first = rows[0] ?? [];
    return {
      headers: first.map(cell).map((h) => h.trim()),
      rows: rows.slice(1).map((row) => row.map(cell)),
      delimiter: ",",
    };
  }
  if (/\.(xlsx|xls)$/i.test(file.name)) {
    throw new Error(
      "Open the spreadsheet and save it as CSV, or upload the .xlsx file itself.",
    );
  }
  return parseStatementText(String(file.data));
}

async function audit(
  tx: Tx,
  scope: ReportScope,
  action: "create" | "update" | "delete",
  entityType: string,
  entityId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action,
    entityType,
    entityId,
    changes,
  });
}

export function createBankService(): BankService {
  async function listAccounts(scope: ReportScope): Promise<BankAccountRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<BankAccountRow>(sql`
        SELECT b.id, b.name, b.bank_name AS "bankName",
               b.account_last4 AS "accountLast4", b.ifsc,
               b.ledger_account_id::text AS "ledgerAccountId",
               a.name AS "ledgerAccountName",
               b.opening_balance::text AS "openingBalance",
               b.opening_on::text AS "openingOn",
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id) AS "rowCount",
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id AND r.status = 'unmatched') AS unmatched
        FROM bank_account b LEFT JOIN account a ON a.id = b.ledger_account_id
        WHERE b.company_id = ${scope.companyId}::uuid
        ORDER BY b.name
      `),
    );
  }

  async function createAccount(
    scope: ReportScope,
    input: BankAccountInput,
  ): Promise<{ id: string }> {
    if (!input.name.trim()) throw new Error("Give the account a name.");
    if (!input.ledgerAccountId) throw new Error("Choose the bank ledger.");
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO bank_account (company_id, name, bank_name, account_last4, ifsc,
                                  ledger_account_id, opening_balance, opening_on)
        VALUES (${scope.companyId}::uuid, ${input.name}, ${input.bankName ?? null},
                ${input.accountLast4 ?? null}, ${input.ifsc ?? null},
                ${input.ledgerAccountId}::uuid,
                ${input.openingBalance ?? "0.00"}::numeric,
                ${input.openingOn ?? null}::date)
        RETURNING id
      `);
      const id = rows[0]?.id;
      if (!id) throw new Error("The bank account could not be saved.");
      await audit(tx, scope, "create", "bank_account", id, {
        after: { name: input.name },
      });
      return { id };
    });
  }

  async function updateAccount(
    scope: ReportScope,
    accountId: string,
    input: Partial<BankAccountInput>,
  ): Promise<BankAccountRow> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const [locked] = await tx.execute<{
        id: string;
        name: string;
        bank_name: string | null;
        account_last4: string | null;
        ifsc: string | null;
        ledger_account_id: string | null;
        opening_balance: string;
        opening_on: string | null;
      }>(sql`
        SELECT id::text, name, bank_name, account_last4, ifsc,
               ledger_account_id::text, opening_balance::text, opening_on::text
        FROM bank_account
        WHERE id = ${accountId}::uuid AND company_id = ${scope.companyId}::uuid
        FOR UPDATE
      `);
      if (!locked) throw new Error("That bank account was not found.");

      const nextName =
        input.name !== undefined ? input.name.trim() : locked.name;
      if (!nextName) throw new Error("Give the account a name.");
      const nextLedgerId =
        input.ledgerAccountId !== undefined
          ? input.ledgerAccountId
          : locked.ledger_account_id;
      if (!nextLedgerId) throw new Error("Choose the bank ledger.");

      const nextIfsc =
        input.ifsc === undefined
          ? locked.ifsc
          : input.ifsc?.trim().toUpperCase() || null;
      if (nextIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(nextIfsc)) {
        throw new Error("Enter a valid 11-character IFSC code.");
      }

      const nextLast4 =
        input.accountLast4 === undefined
          ? locked.account_last4
          : input.accountLast4?.trim().slice(-4) || null;
      const nextOpeningBal =
        input.openingBalance === undefined
          ? locked.opening_balance
          : new Decimal(input.openingBalance || "0").toFixed(2);
      const nextOpeningOn =
        input.openingOn === undefined ? locked.opening_on : input.openingOn;

      await tx.execute(sql`
        UPDATE bank_account
        SET name = ${nextName},
            bank_name = ${input.bankName === undefined ? locked.bank_name : input.bankName?.trim() || null},
            account_last4 = ${nextLast4},
            ifsc = ${nextIfsc},
            ledger_account_id = ${nextLedgerId}::uuid,
            opening_balance = ${nextOpeningBal}::numeric,
            opening_on = ${nextOpeningOn ? sql`${nextOpeningOn}::date` : sql`NULL`},
            updated_at = NOW()
        WHERE id = ${accountId}::uuid AND company_id = ${scope.companyId}::uuid
      `);

      await audit(tx, scope, "update", "bank_account", accountId, {
        before: { name: locked.name },
        after: { name: nextName },
      });

      const updated = await tx.execute<BankAccountRow>(sql`
        SELECT b.id, b.name, b.bank_name AS "bankName",
               b.account_last4 AS "accountLast4", b.ifsc,
               b.ledger_account_id::text AS "ledgerAccountId",
               a.name AS "ledgerAccountName",
               b.opening_balance::text AS "openingBalance",
               b.opening_on::text AS "openingOn",
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id) AS "rowCount",
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id AND r.status = 'unmatched') AS unmatched
        FROM bank_account b LEFT JOIN account a ON a.id = b.ledger_account_id
        WHERE b.company_id = ${scope.companyId}::uuid AND b.id = ${accountId}::uuid
        LIMIT 1
      `);
      if (!updated[0]) throw new Error("The bank account could not be loaded.");
      return updated[0];
    });
  }

  async function deleteAccount(
    scope: ReportScope,
    accountId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const [locked] = await tx.execute<{
        id: string;
        name: string;
        ledger_account_id: string | null;
      }>(sql`
        SELECT id::text, name, ledger_account_id::text
        FROM bank_account
        WHERE id = ${accountId}::uuid AND company_id = ${scope.companyId}::uuid
        FOR UPDATE
      `);
      if (!locked) return { blocked: false };

      const [usage] = await tx.execute<{
        has_statements: boolean;
        has_vouchers: boolean;
      }>(sql`
        SELECT
          EXISTS (
            SELECT 1 FROM bank_statement_row
            WHERE company_id = ${scope.companyId}::uuid
              AND bank_account_id = ${accountId}::uuid
          ) AS has_statements,
          ${
            locked.ledger_account_id
              ? sql`EXISTS (
                  SELECT 1 FROM voucher_line vl
                  JOIN voucher v ON v.id = vl.voucher_id
                  WHERE vl.company_id = ${scope.companyId}::uuid
                    AND vl.account_id = ${locked.ledger_account_id}::uuid
                    AND NOT v.is_cancelled
                )`
              : sql`false`
          } AS has_vouchers
      `);

      if (usage?.has_statements || usage?.has_vouchers) {
        return {
          blocked: true,
          reason:
            "Imported statements or active vouchers reference this bank account.",
        };
      }

      await tx.execute(sql`
        DELETE FROM bank_account
        WHERE id = ${accountId}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      await audit(tx, scope, "delete", "bank_account", accountId, {
        before: { name: locked.name },
      });
      return { blocked: false };
    });
  }

  async function getMapping(
    scope: ReportScope,
    accountId: string,
  ): Promise<BankMapping | null> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{ mapping: BankMapping }>(sql`
        SELECT mapping FROM bank_column_mapping
        WHERE bank_account_id = ${accountId}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      return rows[0]?.mapping ?? null;
    });
  }

  async function preview(
    scope: ReportScope,
    accountId: string,
    file: { name: string; data: string | Buffer },
    override?: BankMapping,
  ): Promise<PreviewResult & { mapping: BankMapping }> {
    await assertAccount(scope, accountId);
    const parsed = await table(file);
    const saved = await getMapping(scope, accountId);
    const guessed = {
      ...guessMapping(parsed.headers),
      ...(saved ?? {}),
      ...(override ?? {}),
    };
    if (!guessed.date) throw new Error("Pick the date column.");
    const mapping = guessed as BankMapping;
    return { ...previewStatement(parsed, mapping), mapping };
  }

  async function assertAccount(
    scope: ReportScope,
    accountId: string,
  ): Promise<void> {
    const exists = await withTenantTx(
      pgClient,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const rows = await tx.execute<{ n: string }>(sql`
        SELECT COUNT(*)::text AS n FROM bank_account
        WHERE id = ${accountId}::uuid AND company_id = ${scope.companyId}::uuid
      `);
        return Number(rows[0]?.n ?? 0);
      },
    );
    if (exists === 0) throw new Error("That bank account was not found.");
  }

  async function importStatement(
    scope: ReportScope,
    accountId: string,
    file: { name: string; data: string | Buffer },
    mapping: BankMapping,
  ): Promise<ImportResult> {
    await assertAccount(scope, accountId);
    const parsed = await table(file);
    const result = previewStatement(parsed, mapping);
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        INSERT INTO bank_column_mapping (bank_account_id, company_id, mapping)
        VALUES (${accountId}::uuid, ${scope.companyId}::uuid, ${JSON.stringify(mapping)}::jsonb)
        ON CONFLICT (bank_account_id)
        DO UPDATE SET mapping = EXCLUDED.mapping, updated_at = NOW()
      `);
      let inserted = 0;
      let skipped = 0;
      for (const row of result.rows) {
        const created = await tx.execute<{ id: string }>(sql`
          INSERT INTO bank_statement_row (company_id, bank_account_id, txn_date,
            description, reference, debit, credit, balance, row_hash)
          VALUES (${scope.companyId}::uuid, ${accountId}::uuid, ${row.date}::date,
                  ${row.description}, ${row.reference || null}, ${row.debit}::numeric,
                  ${row.credit}::numeric,
                  ${row.balance ? row.balance : null}::numeric, ${row.rowHash})
          ON CONFLICT (company_id, bank_account_id, row_hash) DO NOTHING
          RETURNING id
        `);
        if (created[0]) inserted += 1;
        else skipped += 1;
      }
      if (inserted > 0) {
        await tx.execute(sql`
          INSERT INTO notification (company_id, kind, category, severity, title, body, link, dedupe_key)
          VALUES (${scope.companyId}::uuid, 'bank_import', 'banking', 'info',
                  ${`Imported ${inserted} statement line${inserted === 1 ? "" : "s"}`},
                  ${`${skipped} already present. ${result.problems.length} row(s) need attention.`},
                  '/banking', ${`bank_import:${accountId}:${Date.now()}`})
          ON CONFLICT (company_id, dedupe_key) DO NOTHING
        `);
      }
      await audit(tx, scope, "create", "bank_statement_row", accountId, {
        after: { inserted, skipped, fileName: file.name },
      });
      return { inserted, skipped, problems: result.problems, mapping };
    });
  }

  async function listRows(
    scope: ReportScope,
    accountId?: string,
  ): Promise<BankRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<BankRow>(sql`
        SELECT r.id, r.txn_date::text AS "txnDate", r.description, r.reference,
               r.debit::text, r.credit::text, r.balance::text, r.status,
               r.voucher_id::text AS "voucherId", v.voucher_number AS "voucherNumber",
               r.category_account_id::text AS "categoryAccountId", a.name AS "categoryName"
        FROM bank_statement_row r
          LEFT JOIN voucher v ON v.id = r.voucher_id
          LEFT JOIN account a ON a.id = r.category_account_id
        WHERE r.company_id = ${scope.companyId}::uuid
          ${accountId ? sql`AND r.bank_account_id = ${accountId}::uuid` : sql``}
        ORDER BY r.txn_date DESC, r.imported_at DESC LIMIT 300
      `),
    );
  }

  async function suggest(
    scope: ReportScope,
    rowId: string,
  ): Promise<MatchSuggestion[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        id: string;
        txnDate: string;
        description: string;
        reference: string | null;
        debit: string;
        credit: string;
        status: string;
      }>(sql`
        SELECT id, txn_date::text AS "txnDate", description, reference,
               debit::text, credit::text, status
        FROM bank_statement_row
        WHERE id = ${rowId}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      const row = rows[0];
      if (!row) throw new Error("That statement line was not found.");
      const moneyIn = new Decimal(row.credit).greaterThan(0);
      const amount = moneyIn ? row.credit : row.debit;
      const type = moneyIn ? "sales" : "purchase";

      const candidates = await tx.execute<{
        voucherId: string;
        voucherNumber: string;
        voucherType: string;
        date: string;
        partyName: string | null;
        amount: string;
        paid: string;
      }>(sql`
        SELECT v.id AS "voucherId", v.voucher_number AS "voucherNumber",
               v.voucher_type AS "voucherType", v.date::text AS date,
               v.party_name AS "partyName", v.total_amount::text AS amount,
               COALESCE((SELECT SUM(b.amount) FROM bill_allocation b
                 WHERE b.company_id = v.company_id AND b.bill_name = v.voucher_number
                   AND b.bill_type = 'against_ref'), 0)::text AS paid
        FROM voucher v
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.status = 'posted' AND v.voucher_type = ${type}
          AND v.total_amount = ${amount}::numeric
          AND v.date BETWEEN ${row.txnDate}::date - INTERVAL '14 days'
                         AND ${row.txnDate}::date + INTERVAL '14 days'
        ORDER BY ABS(v.date - ${row.txnDate}::date), v.date DESC
        LIMIT 5
      `);

      const notes = `${row.description} ${row.reference ?? ""}`.toLowerCase();
      return candidates.map((candidate) => {
        const outstanding = Decimal.max(
          new Decimal(candidate.amount).minus(candidate.paid),
          0,
        ).toFixed(2);
        let score = 70;
        const reasons = ["Same amount", "Within two weeks"];
        if (notes.includes(candidate.voucherNumber.toLowerCase())) {
          score += 20;
          reasons.push("Reference matches the invoice");
        }
        if (
          candidate.partyName &&
          notes.includes(candidate.partyName.toLowerCase())
        ) {
          score += 10;
          reasons.push("Party name appears in the note");
        }
        return {
          voucherId: candidate.voucherId,
          voucherNumber: candidate.voucherNumber,
          voucherType: candidate.voucherType,
          date: candidate.date,
          partyName: candidate.partyName,
          amount: candidate.amount,
          outstanding,
          score: Math.min(score, 100),
          reason: reasons.join(" · "),
        };
      });
    });
  }

  async function confirmMatch(
    scope: ReportScope,
    rowId: string,
    voucherId: string,
  ): Promise<{ voucherId: string; voucherNumber: string }> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        id: string;
        txnDate: string;
        description: string;
        debit: string;
        credit: string;
        status: string;
        bankAccountId: string;
        ledgerAccountId: string | null;
      }>(sql`
        SELECT r.id, r.txn_date::text AS "txnDate", r.description, r.debit::text,
               r.credit::text, r.status, r.bank_account_id::text AS "bankAccountId",
               b.ledger_account_id::text AS "ledgerAccountId"
        FROM bank_statement_row r JOIN bank_account b ON b.id = r.bank_account_id
        WHERE r.id = ${rowId}::uuid AND r.company_id = ${scope.companyId}::uuid
        FOR UPDATE
      `);
      const row = rows[0];
      if (!row) throw new Error("That statement line was not found.");
      if (row.status === "matched")
        throw new Error("That line is already matched.");
      if (!row.ledgerAccountId) {
        throw new Error(
          "Set the ledger for this bank account before matching.",
        );
      }
      const moneyIn = new Decimal(row.credit).greaterThan(0);
      const amount = new Decimal(moneyIn ? row.credit : row.debit).toFixed(2);

      const invoiceRows = await tx.execute<{
        id: string;
        voucherNumber: string;
        partyAccountId: string | null;
        partyName: string | null;
        total: string;
        voucherType: string;
        date: string;
      }>(sql`
        SELECT v.id, v.voucher_number AS "voucherNumber", v.party_name AS "partyName",
               v.total_amount::text AS total, v.voucher_type AS "voucherType",
               v.date::text AS date,
               (SELECT l.account_id::text FROM voucher_line l
                 WHERE l.voucher_id = v.id AND l.is_party LIMIT 1) AS "partyAccountId"
        FROM voucher v
        WHERE v.id = ${voucherId}::uuid AND v.company_id = ${scope.companyId}::uuid
          AND v.status = 'posted'
      `);
      const invoice = invoiceRows[0];
      if (!invoice) throw new Error("That entry was not found.");
      if (invoice.voucherType !== (moneyIn ? "sales" : "purchase")) {
        throw new Error("Pick an invoice that matches the money direction.");
      }
      if (!invoice.partyAccountId)
        throw new Error("That entry has no party to settle.");

      const partyLine = {
        accountId: invoice.partyAccountId,
        debit: moneyIn ? "0.00" : amount,
        credit: moneyIn ? amount : "0.00",
        narration: `Bank match ${row.txnDate}`,
        isParty: true,
        billAllocations: [
          {
            billType: "against_ref" as const,
            billName: invoice.voucherNumber,
            amount,
          },
        ],
      };
      const bankLine = {
        accountId: row.ledgerAccountId,
        debit: moneyIn ? amount : "0.00",
        credit: moneyIn ? "0.00" : amount,
        narration: row.description.slice(0, 200),
      };
      const draft = await createDraftVoucher(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        voucherType: moneyIn ? "receipt" : "payment",
        date: row.txnDate,
        narration: `Matched from bank: ${row.description.slice(0, 120)}`,
        partyName: invoice.partyName,
        referenceNo: invoice.voucherNumber,
        lines: [partyLine, bankLine],
      });

      await tx.execute(sql`
        UPDATE bank_statement_row SET status = 'matched', voucher_id = ${draft.voucher.id}::uuid
        WHERE id = ${row.id}::uuid
      `);
      await tx.execute(sql`
        INSERT INTO bank_match (company_id, row_id, voucher_id, reason, state, created_by)
        VALUES (${scope.companyId}::uuid, ${row.id}::uuid, ${invoice.id}::uuid,
                'Confirmed by the owner', 'confirmed', ${scope.userId})
        ON CONFLICT (company_id, row_id, voucher_id)
        DO UPDATE SET state = 'confirmed'
      `);
      await audit(tx, scope, "create", "bank_match", draft.voucher.id, {
        after: { statementRow: row.id, invoice: invoice.voucherNumber },
      });
      return {
        voucherId: draft.voucher.id,
        voucherNumber: invoice.voucherNumber,
      };
    });
  }

  async function rejectMatch(
    scope: ReportScope,
    rowId: string,
    voucherId: string,
  ): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        INSERT INTO bank_match (company_id, row_id, voucher_id, reason, state, created_by)
        VALUES (${scope.companyId}::uuid, ${rowId}::uuid, ${voucherId}::uuid,
                'Rejected by the owner', 'rejected', ${scope.userId})
        ON CONFLICT (company_id, row_id, voucher_id)
        DO UPDATE SET state = 'rejected'
      `);
    });
  }

  async function ignoreRow(scope: ReportScope, rowId: string): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE bank_statement_row SET status = 'ignored'
        WHERE id = ${rowId}::uuid AND company_id = ${scope.companyId}::uuid
          AND status = 'unmatched'
      `);
    });
  }

  async function categorySuggestion(
    scope: ReportScope,
    rowId: string,
  ): Promise<{ accountId: string; accountName: string } | null> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        accountId: string;
        accountName: string;
      }>(sql`
        SELECT rule.account_id::text AS "accountId", a.name AS "accountName"
        FROM bank_statement_row r
          JOIN bank_rule rule ON rule.company_id = r.company_id
            AND r.description ILIKE '%' || rule.pattern || '%'
          JOIN account a ON a.id = rule.account_id
        WHERE r.id = ${rowId}::uuid AND r.company_id = ${scope.companyId}::uuid
        ORDER BY rule.created_at DESC LIMIT 1
      `);
      return rows[0] ?? null;
    });
  }

  async function teachRule(
    scope: ReportScope,
    pattern: string,
    accountId: string,
  ): Promise<{ id: string }> {
    const clean = pattern.trim();
    if (clean.length < 3)
      throw new Error("Use at least three characters in the pattern.");
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO bank_rule (company_id, pattern, account_id, created_by)
        VALUES (${scope.companyId}::uuid, ${clean}, ${accountId}::uuid, ${scope.userId})
        RETURNING id
      `);
      const id = rows[0]?.id;
      if (!id) throw new Error("The rule could not be saved.");
      await audit(tx, scope, "create", "bank_rule", id, {
        after: { pattern: clean },
      });
      return { id };
    });
  }

  async function setCategory(
    scope: ReportScope,
    rowId: string,
    accountId: string,
  ): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE bank_statement_row SET category_account_id = ${accountId}::uuid
        WHERE id = ${rowId}::uuid AND company_id = ${scope.companyId}::uuid
      `);
    });
  }

  async function reconciliation(
    scope: ReportScope,
  ): Promise<BankReconciliation[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        accountId: string;
        accountName: string;
        ledgerName: string | null;
        bookBalance: string | null;
        statementBalance: string | null;
        matched: number;
        unmatched: number;
        ignored: number;
      }>(sql`
        SELECT b.id AS "accountId", b.name AS "accountName", a.name AS "ledgerName",
               ab.net_balance::text AS "bookBalance",
               (SELECT r.balance::text FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id AND r.balance IS NOT NULL
                 ORDER BY r.txn_date DESC, r.imported_at DESC LIMIT 1) AS "statementBalance",
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id AND r.status = 'matched') AS matched,
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id AND r.status = 'unmatched') AS unmatched,
               (SELECT COUNT(*)::int FROM bank_statement_row r
                 WHERE r.bank_account_id = b.id AND r.status = 'ignored') AS ignored
        FROM bank_account b
          LEFT JOIN account a ON a.id = b.ledger_account_id
          LEFT JOIN account_balance ab ON ab.account_id = b.ledger_account_id
            AND ab.company_id = b.company_id
        WHERE b.company_id = ${scope.companyId}::uuid
        ORDER BY b.name
      `);
      return rows.map((row) => {
        const book = row.bookBalance ? new Decimal(row.bookBalance) : null;
        const statement = row.statementBalance
          ? new Decimal(row.statementBalance)
          : null;
        return {
          ...row,
          bookBalance: book?.toFixed(2) ?? "0.00",
          statementBalance: statement?.toFixed(2) ?? null,
          difference:
            book && statement ? statement.minus(book).toFixed(2) : null,
        };
      });
    });
  }

  return {
    listAccounts,
    createAccount,
    updateAccount,
    deleteAccount,
    getMapping,
    preview,
    importStatement,
    listRows,
    suggest,
    confirmMatch,
    rejectMatch,
    ignoreRow,
    categorySuggestion,
    teachRule,
    setCategory,
    reconciliation,
  };
}
