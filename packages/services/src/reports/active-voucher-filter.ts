import { sql, type SQL } from "drizzle-orm";

function qual(alias: string, column: string): SQL {
  if (alias !== "" && !/^[a-z_][a-z0-9_]*$/.test(alias)) {
    throw new Error(`Invalid SQL table alias: ${alias}`);
  }
  return alias ? sql.raw(`${alias}.${column}`) : sql.raw(column);
}

/**
 * Shared S1-05 base predicate excluding non-bookkeeping / non-active vouchers:
 * - cancelled (`is_cancelled = true`)
 * - optional (`is_optional = true`)
 * - post-dated (`is_post_dated = true`)
 * - memorandum (`voucher_type = 'memorandum'`)
 */
export function activeVoucherBaseSql(alias = "v"): SQL {
  const isCancelled = qual(alias, "is_cancelled");
  const isOptional = qual(alias, "is_optional");
  const isPostDated = qual(alias, "is_post_dated");
  const voucherType = qual(alias, "voucher_type");
  return sql`COALESCE(${isCancelled}, false) = false AND COALESCE(${isOptional}, false) = false AND COALESCE(${isPostDated}, false) = false AND ${voucherType} <> 'memorandum'`;
}

/**
 * Document-level active posted voucher predicate (registers, open bills, top customers,
 * overdue invoices, dashboard custom cards). Excludes reversed/amended originals alongside
 * cancelled/optional/post-dated/memorandum vouchers.
 */
export function activePostedVoucherSql(alias = "v"): SQL {
  const status = qual(alias, "status");
  return sql`${status} = 'posted' AND ${activeVoucherBaseSql(alias)}`;
}

/**
 * GL-level voucher predicate (Trial Balance, P&L, Balance Sheet, Cash Book, Ledger,
 * Sales Trend, Cash Flow). Includes `status IN ('posted', 'reversed', 'amended')` so
 * reversed/amended originals net to 0 alongside their posted reversal counter-vouchers,
 * while excluding cancelled/optional/post-dated/memorandum vouchers.
 */
export function glIncludedVoucherSql(alias = "v"): SQL {
  const status = qual(alias, "status");
  return sql`${status} IN ('posted', 'reversed', 'amended') AND ${activeVoucherBaseSql(alias)}`;
}

/**
 * Day-book voucher predicate: keeps active drafts and GL-included posted/reversed/amended
 * vouchers, while excluding cancelled/optional/post-dated/memorandum vouchers.
 */
export function dayBookIncludedVoucherSql(alias = ""): SQL {
  const status = qual(alias, "status");
  return sql`${status} IN ('draft', 'posted', 'reversed', 'amended') AND ${activeVoucherBaseSql(alias)}`;
}
