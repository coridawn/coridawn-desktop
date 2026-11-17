import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { checkDuplicateName, type IsoDate, type ReportScope } from "@indisoftpro/contracts";
import { createAndPostVoucher } from "@indisoftpro/kernel";

const pgClient = createSql();

export type LedgerRow = {
  id: string;
  name: string;
  code: string | null;
  openingBalance: string;
  openingBalanceType: "Dr" | "Cr";
  netBalance?: string;
  netBalanceType?: "Dr" | "Cr";
  isParty: boolean;
  isSystem: boolean;
  isPredefined: boolean;
  isUsed: boolean;
  isArchived?: boolean;
  scheduleIiiHead?: string | null;
};

export type LedgerVoucherEntryRow = {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  date: string;
  narration: string | null;
  debit: string;
  credit: string;
};

export type AccountGroupRow = {
  id: string;
  name: string;
  reservedKey: string | null;
  nature: string;
  isPredefined: boolean;
  isPrimary: boolean;
  parentId: string | null;
  ledgers: LedgerRow[];
};

type AccountMasterSqlRow = {
  group_id: string;
  group_name: string;
  reserved_key: string | null;
  nature: string;
  group_is_predefined: boolean;
  is_primary: boolean;
  parent_id: string | null;
  account_id: string | null;
  account_name: string | null;
  code: string | null;
  opening_balance: string | null;
  opening_balance_type: "Dr" | "Cr" | null;
  net_balance: string | null;
  net_balance_type: "Dr" | "Cr" | null;
  is_party: boolean | null;
  is_system: boolean | null;
  is_predefined: boolean | null;
  is_archived: boolean | null;
  schedule_iii_head: string | null;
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

export type OpeningBalanceSummary = {
  debitTotal: string;
  creditTotal: string;
  differenceAmount: string;
  differenceType: "Dr" | "Cr";
  isBalanced: boolean;
};

function assertUuid(value: string, label: string): void {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) {
    throw new Error(`Choose a valid ${label}.`);
  }
}

function validateOpeningBalance(amount: string): string {
  const trimmed = amount.trim();
  if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error(
      "Enter a non-negative opening balance with up to 2 decimal places.",
    );
  }
  const value = new Decimal(trimmed);
  if (value.greaterThan("9999999999999999.99")) {
    throw new Error("Opening balances cannot exceed 9,999,999,999,999,999.99.");
  }
  return value.toFixed(2);
}

export async function rebuildLedgerBalance(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  companyId: string,
  accountId: string,
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO account_balance (
      company_id, account_id, debit_total, credit_total,
      net_balance, net_balance_type, updated_at
    )
    SELECT
      a.company_id,
      a.id,
      COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr'
        THEN a.opening_balance ELSE 0 END,
      COALESCE(m.credit, 0) + CASE WHEN a.opening_balance_type = 'Cr'
        THEN a.opening_balance ELSE 0 END,
      ABS(
        COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr'
          THEN a.opening_balance ELSE 0 END
        - COALESCE(m.credit, 0) - CASE WHEN a.opening_balance_type = 'Cr'
          THEN a.opening_balance ELSE 0 END
      ),
      CASE
        WHEN COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr'
          THEN a.opening_balance ELSE 0 END
          >= COALESCE(m.credit, 0) + CASE WHEN a.opening_balance_type = 'Cr'
          THEN a.opening_balance ELSE 0 END
        THEN 'Dr' ELSE 'Cr'
      END,
      NOW()
    FROM account a
    LEFT JOIN (
      SELECT vl.account_id, SUM(vl.debit) AS debit, SUM(vl.credit) AS credit
      FROM voucher_line vl
      JOIN voucher v
        ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      WHERE vl.company_id = ${companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.is_optional = false
        AND v.is_post_dated = false
        AND v.voucher_type <> 'memorandum'
      GROUP BY vl.account_id
    ) m ON m.account_id = a.id
    WHERE a.company_id = ${companyId}::uuid
      AND a.id = ${accountId}::uuid
    ON CONFLICT (company_id, account_id)
    DO UPDATE SET
      debit_total = EXCLUDED.debit_total,
      credit_total = EXCLUDED.credit_total,
      net_balance = EXCLUDED.net_balance,
      net_balance_type = EXCLUDED.net_balance_type,
      updated_at = NOW()
  `);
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
        SELECT g.id AS group_id, g.name AS group_name, g.reserved_key,
               g.nature,
               g.is_predefined AS group_is_predefined, g.is_primary,
               g.parent_id,
               a.id AS account_id, a.name AS account_name, a.code,
               a.opening_balance::text AS opening_balance,
               a.opening_balance_type,
               COALESCE(ab.net_balance, a.opening_balance)::text AS net_balance,
               COALESCE(ab.net_balance_type, a.opening_balance_type) AS net_balance_type,
               a.is_party, a.is_system, a.is_predefined,
               a.is_archived, a.schedule_iii_head,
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
        LEFT JOIN account_balance ab
          ON ab.company_id = a.company_id AND ab.account_id = a.id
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
        reservedKey: row.reserved_key,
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
        netBalance: row.net_balance ?? row.opening_balance ?? "0.00",
        netBalanceType: row.net_balance_type ?? row.opening_balance_type ?? "Dr",
        isParty: row.is_party ?? false,
        isSystem: row.is_system ?? false,
        isPredefined: row.is_predefined ?? false,
        isUsed: row.is_used ?? false,
        isArchived: row.is_archived ?? false,
        scheduleIiiHead: row.schedule_iii_head ?? null,
      });
    }
  }
  return [...groups.values()];
}

export async function getOpeningBalanceSummary(
  scope: ReportScope,
): Promise<OpeningBalanceSummary> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      debit_total: string;
      credit_total: string;
    }>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Dr'
          THEN opening_balance ELSE 0 END), 0)::text AS debit_total,
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Cr'
          THEN opening_balance ELSE 0 END), 0)::text AS credit_total
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const row = rows[0];
    if (!row) throw new Error("Opening balances could not be summarized.");
    const debit = new Decimal(row.debit_total);
    const credit = new Decimal(row.credit_total);
    const difference = debit.minus(credit);
    return {
      debitTotal: debit.toFixed(2),
      creditTotal: credit.toFixed(2),
      differenceAmount: difference.abs().toFixed(2),
      differenceType: difference.isNegative() ? "Cr" : "Dr",
      isBalanced: difference.isZero(),
    };
  });
}

export async function setLedgerOpeningBalance(
  scope: ReportScope,
  input: { accountId: string; amount: string; type: "Dr" | "Cr" },
): Promise<void> {
  assertUuid(input.accountId, "account");
  if (input.type !== "Dr" && input.type !== "Cr") {
    throw new Error("Choose Dr or Cr for the opening balance.");
  }
  const amount = validateOpeningBalance(input.amount);

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':opening-balances')
      )
    `);
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':' || ${input.accountId})
      )
    `);
    const accounts = await tx.execute<{
      id: string;
      name: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_party: boolean;
    }>(sql`
      SELECT id, name, opening_balance::text, opening_balance_type, is_party
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.accountId}::uuid
      FOR UPDATE
    `);
    const account = accounts[0];
    if (!account) throw new Error("Choose an account in this company.");
    if (account.is_party) {
      throw new Error(
        "Party opening balances must be managed from the Parties screen.",
      );
    }

    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${amount}::numeric,
          opening_balance_type = ${input.type},
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.accountId}::uuid
    `);
    await rebuildLedgerBalance(tx, scope.companyId, input.accountId);
    await tx.execute(sql`
      INSERT INTO audit_log
        (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid, ${scope.userId}, 'update',
        'account', ${account.id},
        ${JSON.stringify({
          openingBalance: {
            before: {
              amount: account.opening_balance,
              type: account.opening_balance_type,
            },
            after: { amount, type: input.type },
          },
        })}::jsonb
      )
    `);
  });
}

export async function balanceOpeningDifferenceToSuspense(
  scope: ReportScope,
): Promise<{ accountId: string; amount: string; type: "Dr" | "Cr" }> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':opening-balances')
      )
    `);
    const totals = await tx.execute<{
      debit_total: string;
      credit_total: string;
    }>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Dr'
          THEN opening_balance ELSE 0 END), 0)::text AS debit_total,
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Cr'
          THEN opening_balance ELSE 0 END), 0)::text AS credit_total
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const total = totals[0];
    if (!total) throw new Error("Opening balances could not be read.");
    const difference = new Decimal(total.debit_total).minus(total.credit_total);
    if (difference.isZero()) {
      throw new Error("Opening balances are already balanced.");
    }

    const groups = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
        AND reserved_key = 'suspense_account'
      LIMIT 1
    `);
    const group = groups[0];
    if (!group) {
      throw new Error("The predefined Suspense A/c group is unavailable.");
    }

    const existing = await tx.execute<{
      id: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_party: boolean;
      is_system: boolean;
      is_predefined: boolean;
    }>(sql`
      SELECT id, opening_balance::text, opening_balance_type,
             is_party, is_system, is_predefined
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND account_group_id = ${group.id}::uuid
        AND name = 'Opening Balance Suspense'
      ORDER BY id
      LIMIT 2
    `);
    if (existing.length > 1) {
      throw new Error(
        "More than one Opening Balance Suspense account exists; resolve the duplicate before balancing.",
      );
    }

    const prior = existing[0];
    if (prior && (prior.is_party || prior.is_system || prior.is_predefined)) {
      throw new Error(
        "The Opening Balance Suspense account is not eligible for adjustment.",
      );
    }

    let accountId = prior?.id;
    const opening = prior
      ? new Decimal(prior.opening_balance).mul(
          prior.opening_balance_type === "Cr" ? -1 : 1,
        )
      : new Decimal(0);
    if (accountId) {
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(
          hashtext(${scope.companyId} || ':' || ${accountId})
        )
      `);
      await tx.execute(sql`
        SELECT id FROM account
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${accountId}::uuid
        FOR UPDATE
      `);
    } else {
      const created = await tx.execute<{ id: string }>(sql`
        INSERT INTO account
          (company_id, account_group_id, name, opening_balance,
           opening_balance_type, is_system, is_predefined, is_party)
        VALUES (
          ${scope.companyId}::uuid, ${group.id}::uuid,
          'Opening Balance Suspense', '0.00', 'Dr', false, false, false
        )
        RETURNING id
      `);
      accountId = created[0]?.id;
      if (!accountId) {
        throw new Error(
          "The Opening Balance Suspense account could not be created.",
        );
      }
    }

    const adjustedOpening = opening.minus(difference);
    const amount = adjustedOpening.abs().toFixed(2);
    const type = adjustedOpening.isNegative() ? "Cr" : "Dr";
    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${amount}::numeric,
          opening_balance_type = ${type},
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${accountId}::uuid
    `);
    await rebuildLedgerBalance(tx, scope.companyId, accountId);
    await tx.execute(sql`
      INSERT INTO audit_log
        (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid, ${scope.userId}, 'adjust_opening_balance',
        'account', ${accountId},
        ${JSON.stringify({
          suspenseAdjustment: {
            differenceBefore: {
              amount: difference.abs().toFixed(2),
              type: difference.isNegative() ? "Cr" : "Dr",
            },
            accountOpeningBefore: {
              amount: opening.abs().toFixed(2),
              type: opening.isNegative() ? "Cr" : "Dr",
            },
            accountOpeningAfter: { amount, type },
          },
        })}::jsonb
      )
    `);
    return { accountId, amount, type };
  });
}

export async function createLedger(
  scope: ReportScope,
  input: { name: string; groupId: string; code?: string | null; scheduleIiiHead?: string | null },
): Promise<{ id: string }> {
  const name = validateName(input.name);
  await assertGroupInCompany(scope, input.groupId);
  const code = input.code?.trim().toUpperCase() || null;
  const scheduleIiiHead = input.scheduleIiiHead?.trim() || null;

  const created = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const existing = await tx.execute<{ id: string; name: string }>(sql`
        SELECT id, name FROM account WHERE company_id = ${scope.companyId}::uuid
      `);
      const dup = checkDuplicateName(name, existing);
      if (dup.exact) {
        throw new Error(`Ledger "${dup.exact.name}" already exists in your Chart of Accounts.`);
      }
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO account
          (company_id, account_group_id, name, code, schedule_iii_head, opening_balance,
           opening_balance_type, is_system, is_predefined, is_party)
        VALUES
          (${scope.companyId}::uuid, ${input.groupId}::uuid, ${name},
           ${code}, ${scheduleIiiHead}, '0.00', 'Dr', false, false, false)
        RETURNING id
      `);
      const created = rows[0];
      if (!created) throw new Error("The account could not be created.");
      await tx.execute(sql`
        INSERT INTO audit_log
          (company_id, user_id, action, entity_type, entity_id, changes)
        VALUES (${scope.companyId}::uuid, ${scope.userId}, 'create',
                'account', ${created.id}, ${JSON.stringify({ after: { name, code, scheduleIiiHead } })}::jsonb)
      `);
      return created;
    },
  );
  return created;
}

export async function updateLedger(
  scope: ReportScope,
  input: { id: string; name: string; groupId: string; code?: string | null; scheduleIiiHead?: string | null },
): Promise<void> {
  assertUuid(input.id, "account");
  const name = validateName(input.name);
  await assertGroupInCompany(scope, input.groupId);
  const code = input.code !== undefined ? input.code?.trim().toUpperCase() || null : undefined;
  const scheduleIiiHead =
    input.scheduleIiiHead !== undefined ? input.scheduleIiiHead?.trim() || null : undefined;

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
      SET name = ${name},
          account_group_id = ${input.groupId}::uuid,
          ${code !== undefined ? sql`code = ${code},` : sql``}
          ${scheduleIiiHead !== undefined ? sql`schedule_iii_head = ${scheduleIiiHead},` : sql``}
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
    const accounts = await tx.execute<
      AccountSqlRow & { opening_balance: string }
    >(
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
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':opening-balances')
      )
    `);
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
    const mergedOpeningBalance = openingBalance(keep).plus(
      openingBalance(merge),
    );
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
    await rebuildLedgerBalance(tx, scope.companyId, keepAccountId);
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

export async function listLedgerVouchers(
  scope: ReportScope,
  accountId: string,
): Promise<LedgerVoucherEntryRow[]> {
  assertUuid(accountId, "account");
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const ledgerRows = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      date: string;
      narration: string | null;
      debit: string;
      credit: string;
    }>(sql`
      SELECT v.id AS voucher_id,
             v.voucher_number,
             v.voucher_type,
             v.date::text AS date,
             COALESCE(vl.narration, v.narration) AS narration,
             vl.debit::text AS debit,
             vl.credit::text AS credit
      FROM voucher_line vl
      JOIN voucher v
        ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND vl.account_id = ${accountId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
      ORDER BY v.date DESC, v.created_at DESC
      LIMIT 100
    `);

    return ledgerRows.map((r) => ({
      voucherId: r.voucher_id,
      voucherNumber: r.voucher_number,
      voucherType: r.voucher_type,
      date: r.date,
      narration: r.narration,
      debit: r.debit,
      credit: r.credit,
    }));
  });
}

export interface MergePreview {
  keepAccountId: string;
  keepName: string;
  mergeAccountId: string;
  mergeName: string;
  voucherLineCount: number;
  openBillCount: number;
  combinedOpeningBalance: string;
  combinedOpeningBalanceType: "Dr" | "Cr";
}

export async function previewMergeLedgers(
  scope: ReportScope,
  input: { keepAccountId: string; mergeAccountId: string },
): Promise<MergePreview> {
  assertUuid(input.keepAccountId, "account to keep");
  assertUuid(input.mergeAccountId, "account to merge");
  if (input.keepAccountId === input.mergeAccountId) {
    throw new Error("Choose two different accounts to merge.");
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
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
      SELECT id, name, account_group_id, opening_balance::text,
             opening_balance_type, is_system, is_predefined, is_party
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${input.keepAccountId}::uuid, ${input.mergeAccountId}::uuid)
    `);
    const keep = accounts.find((a) => a.id === input.keepAccountId);
    const merge = accounts.find((a) => a.id === input.mergeAccountId);
    if (!keep || !merge) throw new Error("Both accounts must exist in this company.");
    if (keep.is_system || keep.is_predefined || merge.is_system || merge.is_predefined) {
      throw new Error("Predefined system accounts cannot be merged.");
    }
    if (keep.account_group_id !== merge.account_group_id) {
      throw new Error("Accounts must belong to the same group to be merged.");
    }

    const [vlCount] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM voucher_line
      WHERE company_id = ${scope.companyId}::uuid AND account_id = ${merge.id}::uuid
    `);
    const [billCount] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM bill_allocation
      WHERE company_id = ${scope.companyId}::uuid AND account_id = ${merge.id}::uuid
    `);

    const signed = (row: typeof keep) =>
      new Decimal(row.opening_balance).mul(row.opening_balance_type === "Cr" ? -1 : 1);
    const combined = signed(keep).plus(signed(merge));
    return {
      keepAccountId: keep.id,
      keepName: keep.name,
      mergeAccountId: merge.id,
      mergeName: merge.name,
      voucherLineCount: Number(vlCount?.cnt ?? "0"),
      openBillCount: Number(billCount?.cnt ?? "0"),
      combinedOpeningBalance: combined.abs().toFixed(2),
      combinedOpeningBalanceType: combined.isNegative() ? "Cr" : "Dr",
    };
  });
}

export async function archiveLedger(
  scope: ReportScope,
  accountId: string,
  archived: boolean,
): Promise<void> {
  assertUuid(accountId, "account");
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [acc] = await tx.execute<{
      id: string;
      name: string;
      is_system: boolean;
      is_predefined: boolean;
      opening_balance: string;
      net_balance: string | null;
    }>(sql`
      SELECT a.id, a.name, a.is_system, a.is_predefined,
             a.opening_balance::text, ab.net_balance::text
      FROM account a
      LEFT JOIN account_balance ab ON ab.account_id = a.id AND ab.company_id = a.company_id
      WHERE a.company_id = ${scope.companyId}::uuid AND a.id = ${accountId}::uuid
      LIMIT 1
    `);
    if (!acc) throw new Error("Account not found.");
    if (archived && (acc.is_system || acc.is_predefined)) {
      throw new Error("Protected system accounts cannot be archived.");
    }
    const closing = new Decimal(acc.net_balance ?? acc.opening_balance ?? "0");
    if (archived && !closing.isZero()) {
      throw new Error(
        `"${acc.name}" still has a closing balance of ₹${closing.toFixed(2)}. Clear it before archiving.`,
      );
    }
    await tx.execute(sql`
      UPDATE account SET is_archived = ${archived}, updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${accountId}::uuid
    `);
    await tx.execute(sql`
      INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${archived ? "archive" : "restore"},
        'account',
        ${accountId},
        ${JSON.stringify({ name: acc.name, isArchived: archived })}::jsonb
      )
    `);
  });
}

export async function exportChartOfAccountsCsv(scope: ReportScope): Promise<string> {
  const groups = await listAccountMasters(scope);
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    "Code,Account Name,Group,Nature,Schedule III Head,Opening Balance,Opening Type,Net Balance,Net Type,Status",
  ];
  for (const grp of groups) {
    for (const l of grp.ledgers) {
      lines.push(
        [
          esc(l.code ?? ""),
          esc(l.name),
          esc(grp.name),
          esc(grp.nature),
          esc(l.scheduleIiiHead ?? ""),
          esc(l.openingBalance),
          esc(l.openingBalanceType),
          esc(l.netBalance ?? l.openingBalance),
          esc(l.netBalanceType ?? l.openingBalanceType),
          esc(l.isArchived ? "Archived" : "Active"),
        ].join(","),
      );
    }
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function closeFiscalYearAndCarryForward(
  scope: ReportScope,
  input: { fromDate: IsoDate; toDate: IsoDate; lockPeriod?: boolean },
): Promise<{
  voucherId: string;
  voucherNumber: string;
  netResult: string;
  resultType: "Profit" | "Loss";
}> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [retained] = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND (code = 'RETAINED' OR LOWER(name) = 'retained earnings')
      LIMIT 1
    `);
    if (!retained) {
      throw new Error(
        "Retained Earnings ledger is missing. Refresh your Chart of Accounts first.",
      );
    }

    // Compute closing period Income vs Expense net balance per nominal ledger
    const nominalRows = await tx.execute<{
      account_id: string;
      account_name: string;
      nature: string;
      net_dr_minus_cr: string;
    }>(sql`
      SELECT a.id AS account_id,
             a.name AS account_name,
             g.nature,
             COALESCE(SUM(vl.debit - vl.credit), 0)::text AS net_dr_minus_cr
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.date >= ${input.fromDate}::date
        AND v.date <= ${input.toDate}::date
        AND g.nature IN ('income', 'expense')
      GROUP BY a.id, a.name, g.nature
      HAVING COALESCE(SUM(vl.debit - vl.credit), 0) <> 0
    `);

    if (nominalRows.length === 0) {
      throw new Error(
        `No Income or Expense activity found between ${input.fromDate} and ${input.toDate} to close.`,
      );
    }

    const journalLines: Array<{
      accountId: string;
      debit: string;
      credit: string;
      narration: string;
    }> = [];
    let netProfit = new Decimal(0);

    for (const r of nominalRows) {
      const bal = new Decimal(r.net_dr_minus_cr || "0");
      if (bal.isZero()) continue;
      // Credit balances (income) need Debit to zero; Debit balances (expense) need Credit to zero.
      if (bal.isNegative()) {
        const amt = bal.abs();
        netProfit = netProfit.plus(amt);
        journalLines.push({
          accountId: r.account_id,
          debit: amt.toFixed(2),
          credit: "0.00",
          narration: `FY closing transfer — ${r.account_name}`,
        });
      } else {
        netProfit = netProfit.minus(bal);
        journalLines.push({
          accountId: r.account_id,
          debit: "0.00",
          credit: bal.toFixed(2),
          narration: `FY closing transfer — ${r.account_name}`,
        });
      }
    }

    if (!netProfit.isZero()) {
      journalLines.push({
        accountId: retained.id,
        debit: netProfit.isNegative() ? netProfit.abs().toFixed(2) : "0.00",
        credit: netProfit.gt(0) ? netProfit.toFixed(2) : "0.00",
        narration: `Net ${netProfit.gte(0) ? "Profit" : "Loss"} carried forward (${input.fromDate} to ${input.toDate})`,
      });
    }

    const posted = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "journal",
      date: input.toDate,
      narration: `Year-end P&L closing & carry-forward (${input.fromDate} to ${input.toDate})`,
      isInvoice: false,
      lines: journalLines,
    });

    if (input.lockPeriod) {
      await tx.execute(sql`
        INSERT INTO period_lock (company_id, locked_upto_date)
        VALUES (${scope.companyId}::uuid, ${input.toDate}::date)
      `);
    }

    await tx.execute(sql`
      INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        'fy_close',
        'fiscal_year',
        ${posted.id},
        ${JSON.stringify({
          fromDate: input.fromDate,
          toDate: input.toDate,
          netResult: netProfit.abs().toFixed(2),
          resultType: netProfit.gte(0) ? "Profit" : "Loss",
          locked: Boolean(input.lockPeriod),
        })}::jsonb
      )
    `);

    return {
      voucherId: posted.id,
      voucherNumber: posted.voucherNumber,
      netResult: netProfit.abs().toFixed(2),
      resultType: netProfit.gte(0) ? "Profit" : "Loss",
    };
  });
}

export * from "./import";
export * from "./onboarding";
