"use server";

import { headers } from "next/headers";
import { and, asc, eq, desc, gte, ilike, lte, or, sql } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createDb, createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  createDraftVoucher,
  updateDraftVoucher,
  postVoucher,
  reverseVoucher,
  amendVoucher,
  previewVoucherLedgerEffects,
  type CreateVoucherInput,
  type VoucherPreviewResult,
} from "@indisoftpro/kernel";

const dbSql = createSql();

type DraftResult = Awaited<ReturnType<typeof createDraftVoucher>>;
type PostResult = Awaited<ReturnType<typeof postVoucher>>;
type ReverseResult = Awaited<ReturnType<typeof reverseVoucher>>;
type AmendResult = Awaited<ReturnType<typeof amendVoucher>>;

type VoucherRow = typeof schema.voucher.$inferSelect;
type VoucherLineRow = typeof schema.voucherLine.$inferSelect;
type VoucherStockLineRow = typeof schema.voucherStockLine.$inferSelect;
type BillAllocationRow = typeof schema.billAllocation.$inferSelect;
type StockItemOption = {
  id: typeof schema.stockItem.$inferSelect.id;
  name: typeof schema.stockItem.$inferSelect.name;
  baseUnit: typeof schema.stockItem.$inferSelect.baseUnit;
  hsnSac: typeof schema.stockItem.$inferSelect.hsnSac;
};
type GodownOption = { id: string; name: string };

export type VoucherDetail = {
  voucher: VoucherRow;
  lines: VoucherLineRow[];
  stockLines: VoucherStockLineRow[];
  billAllocations: BillAllocationRow[];
};

export type InventoryMasters = {
  stockItems: StockItemOption[];
  godowns: GodownOption[];
};

/** Postgres and Better Auth throw differently; both must reach the user as text. */
function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

async function releaseBankMatchesForVoucher(
  tx: ReturnType<typeof createDb>,
  companyId: string,
  voucherId: string,
): Promise<void> {
  await tx.execute(sql`
    WITH released_rows AS (
      UPDATE bank_statement_row
      SET status = 'unmatched', voucher_id = NULL
      WHERE company_id = ${companyId}::uuid
        AND voucher_id = ${voucherId}::uuid
        AND status = 'matched'
      RETURNING id
    )
    UPDATE bank_match
    SET state = 'reversed'
    WHERE company_id = ${companyId}::uuid
      AND state = 'confirmed'
      AND row_id IN (SELECT id FROM released_rows)
  `);
}

export type ServerActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string; details?: unknown };

interface TenantContext {
  userId: string;
  companyId: string;
  role: string;
}

/**
 * Resolves session, active tenant company, and validates membership and permissions.
 */
async function getTenantContext(
  requireWrite = false,
): Promise<
  { ok: true; ctx: TenantContext } | { ok: false; error: string; code: string }
> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return {
      ok: false,
      error: "Please sign in to proceed",
      code: "UNAUTHORIZED",
    };
  }

  const userId = session.user.id;
  const activeCompanyId = session.session?.activeCompanyId;

  if (!activeCompanyId) {
    return {
      ok: false,
      error:
        "No active company selected. Please select a company from the menu.",
      code: "NO_ACTIVE_COMPANY",
    };
  }

  // Validate active membership and role
  const [membership] = await dbSql`
    SELECT role, is_active
    FROM membership
    WHERE company_id = ${activeCompanyId} AND user_id = ${userId}
    LIMIT 1
  `;

  if (!membership || !membership.is_active) {
    return {
      ok: false,
      error: "You do not have active membership in this company.",
      code: "FORBIDDEN",
    };
  }

  const role = membership.role;
  if (requireWrite && role === "viewer") {
    return {
      ok: false,
      error: "View-only role cannot record or modify vouchers.",
      code: "PERMISSION_DENIED",
    };
  }

  return { ok: true, ctx: { userId, companyId: activeCompanyId, role } };
}

const ALLOWED_SORT_COLUMNS = {
  date: schema.voucher.date,
  voucherNumber: schema.voucher.voucherNumber,
  voucherType: schema.voucher.voucherType,
  partyName: schema.voucher.partyName,
  totalAmount: schema.voucher.totalAmount,
  status: schema.voucher.status,
} as const;

/**
 * Lists vouchers with parameterized server-side filters, keyset/offset pagination,
 * and whitelisted sorting inside withTenantTx (B6).
 */
export async function getVouchersAction(params?: {
  voucherType?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  party?: string;
  minAmount?: string;
  maxAmount?: string;
  q?: string;
  sortField?: string;
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}): Promise<
  ServerActionResult<{ vouchers: VoucherRow[]; totalCount: number }>
> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.min(200, Math.max(1, params?.pageSize || 100));
  const offset = (page - 1) * pageSize;

  try {
    const res = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const conditions = [eq(schema.voucher.companyId, companyId)];

      if (params?.voucherType && params.voucherType !== "all") {
        const vt =
          params.voucherType === "purchases" ? "purchase" : params.voucherType;
        conditions.push(eq(schema.voucher.voucherType, vt));
      }
      if (params?.status && params.status !== "all") {
        conditions.push(eq(schema.voucher.status, params.status));
      }
      if (params?.fromDate) {
        conditions.push(gte(schema.voucher.date, params.fromDate));
      }
      if (params?.toDate) {
        conditions.push(lte(schema.voucher.date, params.toDate));
      }
      if (params?.party) {
        conditions.push(ilike(schema.voucher.partyName, `%${params.party}%`));
      }
      if (params?.minAmount && /^\d+(\.\d+)?$/.test(params.minAmount)) {
        conditions.push(
          sql`${schema.voucher.totalAmount}::numeric >= ${params.minAmount}::numeric`,
        );
      }
      if (params?.maxAmount && /^\d+(\.\d+)?$/.test(params.maxAmount)) {
        conditions.push(
          sql`${schema.voucher.totalAmount}::numeric <= ${params.maxAmount}::numeric`,
        );
      }
      if (params?.q && params.q.trim()) {
        const needle = `%${params.q.trim().slice(0, 120)}%`;
        const searchOr = or(
          ilike(schema.voucher.voucherNumber, needle),
          ilike(schema.voucher.partyName, needle),
          ilike(schema.voucher.narration, needle),
          ilike(schema.voucher.referenceNo, needle),
        );
        if (searchOr) conditions.push(searchOr);
      }

      const whereClause = and(...conditions);

      const sortKey = (
        params?.sortField && params.sortField in ALLOWED_SORT_COLUMNS
          ? params.sortField
          : "date"
      ) as keyof typeof ALLOWED_SORT_COLUMNS;
      const sortCol = ALLOWED_SORT_COLUMNS[sortKey];
      const primaryOrder =
        params?.sortDir === "asc" ? asc(sortCol) : desc(sortCol);

      const vouchers = await tx
        .select()
        .from(schema.voucher)
        .where(whereClause)
        .orderBy(primaryOrder, desc(schema.voucher.createdAt))
        .limit(pageSize)
        .offset(offset);

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.voucher)
        .where(whereClause);

      return {
        vouchers,
        totalCount: countRow?.count ?? 0,
      };
    });

    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to fetch vouchers"),
      code: "QUERY_FAILED",
    };
  }
}

/**
 * Fetches a single voucher by ID including all lines, stock lines, and bill allocations.
 */
export async function getVoucherByIdAction(
  voucherId: string,
): Promise<ServerActionResult<VoucherDetail>> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const data = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const [v] = await tx
        .select()
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.id, voucherId),
            eq(schema.voucher.companyId, companyId),
          ),
        );

      if (!v) {
        throw new Error("Voucher not found");
      }

      const lines = await tx
        .select()
        .from(schema.voucherLine)
        .where(eq(schema.voucherLine.voucherId, voucherId));

      const stockLines = await tx
        .select()
        .from(schema.voucherStockLine)
        .where(eq(schema.voucherStockLine.voucherId, voucherId));

      const billAllocations = await tx
        .select()
        .from(schema.billAllocation)
        .where(eq(schema.billAllocation.voucherId, voucherId));

      return { voucher: v, lines, stockLines, billAllocations };
    });

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to load voucher details"),
      code: "NOT_FOUND",
    };
  }
}

/**
 * Ledger picker entries: every active account with its running balance.
 */
export type VoucherAccountOption = {
  id: string;
  name: string;
  isParty: boolean;
  partyType: string | null;
  balance: string;
  balanceType: string;
};

/**
 * Fetches active accounts for ledger autocomplete with their current balances.
 */
export async function getAccountsForVoucherAction(): Promise<
  ServerActionResult<VoucherAccountOption[]>
> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const rows = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const accounts = await tx
        .select({
          id: schema.account.id,
          name: schema.account.name,
          isParty: schema.account.isParty,
          partyType: schema.account.partyType,
          balance: sql<string>`coalesce(${schema.accountBalance.netBalance}, '0.00')`,
          balanceType: sql<string>`coalesce(${schema.accountBalance.netBalanceType}, 'Dr')`,
        })
        .from(schema.account)
        .leftJoin(
          schema.accountBalance,
          and(
            eq(schema.accountBalance.accountId, schema.account.id),
            eq(schema.accountBalance.companyId, companyId),
          ),
        )
        .where(eq(schema.account.companyId, companyId))
        .orderBy(schema.account.name);

      return accounts;
    });

    return { ok: true, data: rows };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to fetch accounts"),
      code: "ACCOUNTS_LOAD_FAILED",
    };
  }
}

/**
 * Fetches godowns and stock items for inventory lines.
 */
export async function getInventoryMastersAction(): Promise<
  ServerActionResult<InventoryMasters>
> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const data = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const items = await tx
        .select({
          id: schema.stockItem.id,
          name: schema.stockItem.name,
          baseUnit: schema.stockItem.baseUnit,
          hsnSac: schema.stockItem.hsnSac,
        })
        .from(schema.stockItem)
        .where(eq(schema.stockItem.companyId, companyId));

      const godowns = await tx
        .select({
          id: schema.godown.id,
          name: schema.godown.name,
        })
        .from(schema.godown)
        .where(eq(schema.godown.companyId, companyId));

      return { stockItems: items, godowns };
    });

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to load inventory masters"),
      code: "INVENTORY_LOAD_FAILED",
    };
  }
}

/**
 * Previews the ledger effect and period lock warnings before posting.
 */
export async function previewVoucherEffectsAction(
  input: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<VoucherPreviewResult>> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const preview = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return previewVoucherLedgerEffects(tx, {
        ...input,
        companyId,
        userId,
      });
    });

    return { ok: true, data: preview };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Preview calculation failed"),
      code: "PREVIEW_FAILED",
    };
  }
}

/**
 * Creates an autosaved or manual draft voucher.
 */
export async function createDraftVoucherAction(
  input: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<DraftResult>> {
  const authRes = await getTenantContext(true);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const result = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return createDraftVoucher(tx, {
        ...input,
        companyId,
        userId,
      });
    });

    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to create draft voucher"),
      code: "CREATE_DRAFT_FAILED",
    };
  }
}

/**
 * Updates an existing draft voucher.
 */
export async function updateDraftVoucherAction(
  voucherId: string,
  input: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<DraftResult>> {
  const authRes = await getTenantContext(true);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const result = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return updateDraftVoucher(tx, voucherId, {
        ...input,
        companyId,
        userId,
      });
    });

    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to update draft voucher"),
      code: "UPDATE_DRAFT_FAILED",
    };
  }
}

/**
 * Posts a draft voucher or directly posts a balanced entry through the kernel.
 */
export async function postVoucherAction(
  voucherId: string,
): Promise<ServerActionResult<PostResult>> {
  const authRes = await getTenantContext(true);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const posted = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return postVoucher(tx, companyId, userId, voucherId);
    });

    return { ok: true, data: posted };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to post voucher"),
      code: "POST_FAILED",
    };
  }
}

/**
 * Reverses a posted voucher cleanly via a journal entry.
 */
export async function reverseVoucherAction(
  voucherId: string,
  narration?: string,
): Promise<ServerActionResult<ReverseResult>> {
  const authRes = await getTenantContext(true);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const res = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const reversed = await reverseVoucher(
        tx,
        companyId,
        userId,
        voucherId,
        narration,
      );
      await releaseBankMatchesForVoucher(tx, companyId, voucherId);
      return reversed;
    });

    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to reverse voucher"),
      code: "REVERSE_FAILED",
    };
  }
}

/**
 * Atomically amends a posted voucher by reversing the old one and posting the amended one.
 */
export async function amendVoucherAction(
  voucherId: string,
  amendedInput: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<AmendResult>> {
  const authRes = await getTenantContext(true);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const amended = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const result = await amendVoucher(tx, companyId, userId, voucherId, {
        ...amendedInput,
        companyId,
        userId,
      });
      await releaseBankMatchesForVoucher(tx, companyId, voucherId);
      return result;
    });

    return { ok: true, data: amended };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to amend voucher"),
      code: "AMEND_FAILED",
    };
  }
}

/**
 * Adds an audited comment to a voucher's timeline in audit_log (C3).
 */
export async function addVoucherCommentAction(
  voucherId: string,
  comment: string,
): Promise<ServerActionResult<{ at: string; label: string }>> {
  const trimmed = comment.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Comment cannot be empty",
      code: "VALIDATION_ERROR",
    };
  }
  const authRes = await getTenantContext(true);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const res = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const [inserted] = await tx
        .insert(schema.auditLog)
        .values({
          companyId,
          userId,
          action: "COMMENT_VOUCHER",
          entityType: "voucher",
          entityId: voucherId,
          changes: { comment: trimmed.slice(0, 1000) },
        })
        .returning({ createdAt: schema.auditLog.createdAt });

      return {
        at: inserted?.createdAt?.toISOString() ?? new Date().toISOString(),
        label: `Comment: ${trimmed.slice(0, 1000)}`,
      };
    });

    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to record comment"),
      code: "COMMENT_FAILED",
    };
  }
}
