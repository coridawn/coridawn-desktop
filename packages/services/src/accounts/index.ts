import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const pgClient = createSql();

export type LedgerRow = {
  id: string;
  name: string;
  code: string | null;
  openingBalance: string;
  openingBalanceType: "Dr" | "Cr";
  isSystem: boolean;
  isPredefined: boolean;
  isUsed: boolean;
};

export type AccountGroupRow = {
  id: string;
  name: string;
  nature: string;
  isPredefined: boolean;
  isPrimary: boolean;
  parentId: string | null;
  ledgers: LedgerRow[];
};

type AccountMasterSqlRow = {
  group_id: string;
  group_name: string;
  nature: string;
  group_is_predefined: boolean;
  is_primary: boolean;
  parent_id: string | null;
  account_id: string | null;
  account_name: string | null;
  code: string | null;
  opening_balance: string | null;
  opening_balance_type: "Dr" | "Cr" | null;
  is_system: boolean | null;
  is_predefined: boolean | null;
  is_used: boolean | null;
};

type AccountSqlRow = {
  id: string;
  name: string;
  account_group_id: string;
  account_group_name: string;
  is_system: boolean;
  is_predefined: boolean;
};

function assertUuid(value: string, label: string): void {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) {
    throw new Error(`Choose a valid ${label}.`);
  }
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Enter an account name.");
  if (trimmed.length > 200) {
    throw new Error("Account names must be 200 characters or fewer.");
  }
  return trimmed;
}

async function assertGroupInCompany(
  scope: ReportScope,
  groupId: string,
): Promise<void> {
  assertUuid(groupId, "account group");
  const groups = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id FROM account_group
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${groupId}::uuid
        LIMIT 1
      `),
  );
  if (!groups[0]) throw new Error("Choose an account group in this company.");
}

export async function listAccountMasters(
  scope: ReportScope,
): Promise<AccountGroupRow[]> {
  const rows = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) =>
      tx.execute<AccountMasterSqlRow>(sql`
        SELECT g.id AS group_id, g.name AS group_name, g.nature,
               g.is_predefined AS group_is_predefined, g.is_primary,
               g.parent_id,
               a.id AS account_id, a.name AS account_name, a.code,
               a.opening_balance::text AS opening_balance,
               a.opening_balance_type, a.is_system, a.is_predefined,
               CASE WHEN a.id IS NULL THEN NULL ELSE (
                 EXISTS (
                   SELECT 1 FROM voucher_line vl
                   WHERE vl.company_id = a.company_id AND vl.account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM account_opening_bill ob
                   WHERE ob.company_id = a.company_id AND ob.account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bank_account ba
                   WHERE ba.company_id = a.company_id
                     AND ba.ledger_account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bank_rule br
                   WHERE br.company_id = a.company_id AND br.account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bank_statement_row bsr
                   WHERE bsr.company_id = a.company_id
                     AND bsr.category_account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bill_allocation bill
                   WHERE bill.company_id = a.company_id AND bill.account_id = a.id
                 )
               ) END AS is_used
        FROM account_group g
        LEFT JOIN account a
          ON a.company_id = g.company_id AND a.account_group_id = g.id
        WHERE g.company_id = ${scope.companyId}::uuid
        ORDER BY g.sort_order, g.name, a.name
      `),
  );

  const groups = new Map<string, AccountGroupRow>();
  for (const row of rows) {
    let group = groups.get(row.group_id);
    if (!group) {
      group = {
        id: row.group_id,
        name: row.group_name,
        nature: row.nature,
        isPredefined: row.group_is_predefined,
        isPrimary: row.is_primary,
        parentId: row.parent_id,
        ledgers: [],
      };
      groups.set(row.group_id, group);
    }
    if (row.account_id && row.account_name !== null) {
      group.ledgers.push({
        id: row.account_id,
        name: row.account_name,
        code: row.code,
        openingBalance: row.opening_balance ?? "0.00",
        openingBalanceType: row.opening_balance_type ?? "Dr",
        isSystem: row.is_system ?? false,
        isPredefined: row.is_predefined ?? false,
        isUsed: row.is_used ?? false,
      });
    }
  }
  return [...groups.values()];
}

export async function createLedger(
  scope: ReportScope,
  input: { name: string; groupId: string },
): Promise<{ id: string }> {
  const name = validateName(input.name);
  await assertGroupInCompany(scope, input.groupId);

  const created = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO account
          (company_id, account_group_id, name, opening_balance,
           opening_balance_type, is_system, is_predefined, is_party)
        VALUES
          (${scope.companyId}::uuid, ${input.groupId}::uuid, ${name},
           '0.00', 'Dr', false, false, false)
        RETURNING id
      `);
      const created = rows[0];
      if (!created) throw new Error("The account could not be created.");
      await tx.execute(sql`
        INSERT INTO audit_log
          (company_id, user_id, action, entity_type, entity_id, changes)
        VALUES (${scope.companyId}::uuid, ${scope.userId}, 'create',
                'account', ${created.id}, ${JSON.stringify({ after: { name } })}::jsonb)
      `);
      return created;
    },
  );
  return created;
}

export async function updateLedger(
  scope: ReportScope,
  input: { id: string; name: string; groupId: string },
): Promise<void> {
  assertUuid(input.id, "account");
  const name = validateName(input.name);
  await assertGroupInCompany(scope, input.groupId);

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const accounts = await tx.execute<AccountSqlRow>(sql`
      SELECT a.id, a.name, a.account_group_id, g.name AS account_group_name,
             a.is_system, a.is_predefined
      FROM account a
      JOIN account_group g
        ON g.id = a.account_group_id AND g.company_id = a.company_id
      WHERE a.company_id = ${scope.companyId}::uuid
        AND a.id = ${input.id}::uuid
      FOR UPDATE OF a
    `);
    const account = accounts[0];
    if (!account) throw new Error("This account no longer exists.");
    if (account.is_system || account.is_predefined) {
      throw new Error("Predefined accounts cannot be edited here.");
    }
    await tx.execute(sql`
      UPDATE account
      SET name = ${name}, account_group_id = ${input.groupId}::uuid,
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.id}::uuid
    `);
    await tx.execute(sql`
      INSERT INTO audit_log
        (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (${scope.companyId}::uuid, ${scope.userId}, 'update',
              'account', ${input.id},
              ${JSON.stringify({
                before: {
                  name: account.name,
                  groupId: account.account_group_id,
                },
                after: { name, groupId: input.groupId },
              })}::jsonb)
    `);
  });
}

export async function deleteLedger(
  scope: ReportScope,
  accountId: string,
): Promise<void> {
  assertUuid(accountId, "account");
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const accounts = await tx.execute<AccountSqlRow & { opening_balance: string }>(
      sql`
        SELECT a.id, a.name, a.account_group_id,
               g.name AS account_group_name, a.is_system, a.is_predefined,
               a.opening_balance::text
        FROM account a
        JOIN account_group g
          ON g.id = a.account_group_id AND g.company_id = a.company_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.id = ${accountId}::uuid
        FOR UPDATE OF a
      `,
    );
    const account = accounts[0];
    if (!account) throw new Error("This account no longer exists.");
    if (account.is_system || account.is_predefined) {
      throw new Error("Predefined accounts cannot be deleted.");
    }

    const references = await tx.execute<{ is_used: boolean }>(sql`
      SELECT (
        EXISTS (
          SELECT 1 FROM voucher_line vl
          WHERE vl.company_id = ${scope.companyId}::uuid
            AND vl.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM account_opening_bill ob
          WHERE ob.company_id = ${scope.companyId}::uuid
            AND ob.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bank_account ba
          WHERE ba.company_id = ${scope.companyId}::uuid
            AND ba.ledger_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bank_rule br
          WHERE br.company_id = ${scope.companyId}::uuid
            AND br.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bank_statement_row bsr
          WHERE bsr.company_id = ${scope.companyId}::uuid
            AND bsr.category_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bill_allocation bill
          WHERE bill.company_id = ${scope.companyId}::uuid
            AND bill.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM account_balance ab
          WHERE ab.company_id = ${scope.companyId}::uuid
            AND ab.account_id = ${accountId}::uuid
            AND (ab.debit_total <> 0 OR ab.credit_total <> 0 OR ab.net_balance <> 0)
        )
      ) AS is_used
    `);
    if (
      !new Decimal(account.opening_balance).isZero() ||
      references[0]?.is_used === true
    ) {
      throw new Error(
        "This account is in use or has a balance. Clear its references and balances before deleting it.",
      );
    }

    await tx.execute(sql`
      DELETE FROM account_balance
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${accountId}::uuid
    `);
    await tx.execute(sql`
      DELETE FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${accountId}::uuid
    `);
    await tx.execute(sql`
      INSERT INTO audit_log
        (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (${scope.companyId}::uuid, ${scope.userId}, 'delete',
              'account', ${accountId}, ${JSON.stringify({ before: { name: account.name } })}::jsonb)
    `);
  });
}

export async function mergeLedgers(
  scope: ReportScope,
  input: { keepAccountId: string; mergeAccountId: string },
): Promise<{ movedVoucherLines: number }> {
  const { keepAccountId, mergeAccountId } = input;
  assertUuid(keepAccountId, "account to keep");
  assertUuid(mergeAccountId, "account to merge");
  if (keepAccountId === mergeAccountId) {
    throw new Error("Choose two different accounts to merge.");
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    for (const accountId of [keepAccountId, mergeAccountId].sort()) {
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtext(${scope.companyId} || ':' || ${accountId}))
      `);
    }

    const accounts = await tx.execute<{
      id: string;
      name: string;
      account_group_id: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_system: boolean;
      is_predefined: boolean;
      is_party: boolean;
    }>(sql`
      SELECT a.id, a.name, a.account_group_id, a.opening_balance::text,
             a.opening_balance_type, a.is_system, a.is_predefined, a.is_party
      FROM account a
      WHERE a.company_id = ${scope.companyId}::uuid
        AND a.id IN (${keepAccountId}::uuid, ${mergeAccountId}::uuid)
      ORDER BY a.id
      FOR UPDATE OF a
    `);
    const keep = accounts.find((account) => account.id === keepAccountId);
    const merge = accounts.find((account) => account.id === mergeAccountId);
    if (!keep || !merge) {
      throw new Error("Both accounts must exist in this company.");
    }
    if (
      keep.is_system ||
      keep.is_predefined ||
      merge.is_system ||
      merge.is_predefined
    ) {
      throw new Error("Predefined accounts cannot be merged.");
    }
    if (keep.is_party || merge.is_party) {
      throw new Error("Party accounts must be merged from the Parties screen.");
    }
    if (keep.account_group_id !== merge.account_group_id) {
      throw new Error("Accounts must belong to the same group to be merged.");
    }

    const openingBalance = (account: typeof keep) =>
      new Decimal(account.opening_balance).mul(
        account.opening_balance_type === "Cr" ? -1 : 1,
      );
    const mergedOpeningBalance = openingBalance(keep).plus(openingBalance(merge));
    const mergedOpeningBalanceType = mergedOpeningBalance.isNegative()
      ? "Cr"
      : "Dr";
    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${mergedOpeningBalance.abs().toFixed(2)}::numeric,
          opening_balance_type = ${mergedOpeningBalanceType},
          code = COALESCE(code, (
            SELECT code FROM account
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${mergeAccountId}::uuid
          )),
          description = COALESCE(description, (
            SELECT description FROM account
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${mergeAccountId}::uuid
          )),
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${keepAccountId}::uuid
    `);

    const movedLines = await tx.execute<{ id: string }>(sql`
      UPDATE voucher_line
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
      RETURNING id
    `);
    await tx.execute(sql`
      UPDATE account_opening_bill
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bill_allocation
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bank_account
      SET ledger_account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND ledger_account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bank_rule
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bank_statement_row
      SET category_account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND category_account_id = ${mergeAccountId}::uuid
    `);
    const balances = await tx.execute<{
      debit_total: string;
      credit_total: string;
      row_count: string;
    }>(sql`
      SELECT COALESCE(SUM(debit_total), 0)::text AS debit_total,
             COALESCE(SUM(credit_total), 0)::text AS credit_total,
             COUNT(*)::text AS row_count
      FROM account_balance
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id IN (${keepAccountId}::uuid, ${mergeAccountId}::uuid)
    `);
    const balance = balances[0];
    if (balance && Number(balance.row_count) > 0) {
      const debitTotal = new Decimal(balance.debit_total);
      const creditTotal = new Decimal(balance.credit_total);
      const net = debitTotal.minus(creditTotal);
      await tx.execute(sql`
        INSERT INTO account_balance (
          company_id, account_id, debit_total, credit_total,
          net_balance, net_balance_type, updated_at
        ) VALUES (
          ${scope.companyId}::uuid, ${keepAccountId}::uuid,
          ${debitTotal.toFixed(2)}::numeric, ${creditTotal.toFixed(2)}::numeric,
          ${net.abs().toFixed(2)}::numeric, ${net.isNegative() ? "Cr" : "Dr"},
          NOW()
        )
        ON CONFLICT (company_id, account_id)
        DO UPDATE SET
          debit_total = EXCLUDED.debit_total,
          credit_total = EXCLUDED.credit_total,
          net_balance = EXCLUDED.net_balance,
          net_balance_type = EXCLUDED.net_balance_type,
          updated_at = NOW()
      `);
    }
    await tx.execute(sql`
      DELETE FROM account_balance
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      DELETE FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      INSERT INTO audit_log
        (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid, ${scope.userId}, 'merge',
        'account', ${keepAccountId},
        ${JSON.stringify({
          mergedAccount: { id: merge.id, name: merge.name },
          movedVoucherLines: movedLines.length,
          openingBalance: {
            amount: mergedOpeningBalance.abs().toFixed(2),
            type: mergedOpeningBalanceType,
          },
        })}::jsonb
      )
    `);
    return { movedVoucherLines: movedLines.length };
  });
}
