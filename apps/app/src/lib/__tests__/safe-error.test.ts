import { describe, expect, it } from "vitest";
import {
  isUnsafeErrorMessage,
  sanitizeActionError,
  toUserFriendlyError,
} from "../safe-error";

describe("safe-error sanitization", () => {
  it("scrubs Drizzle Failed query strings with params and UUIDs", () => {
    const rawSql =
      'Failed query: select "id", "voucher_number" from "voucher" where "company_id" = $1 params: 123e4567-e89b-12d3-a456-426614174000';
    expect(isUnsafeErrorMessage(rawSql)).toBe(true);
    const out = sanitizeActionError(
      new Error(rawSql),
      "Could not load transactions. Please try again.",
      "getVouchersAction",
    );
    expect(out).toBe("Could not load transactions. Please try again.");
    expect(out).not.toContain("Failed query");
    expect(out).not.toContain("123e4567");
  });

  it("scrubs Postgres relation/column/constraint errors", () => {
    expect(
      toUserFriendlyError('relation "public.missing_table" does not exist'),
    ).not.toContain("relation");
    expect(toUserFriendlyError('column "foo" does not exist')).not.toContain(
      "column",
    );
    expect(
      toUserFriendlyError('violates foreign key constraint "fk_x"'),
    ).not.toContain("violates");
  });

  it("scrubs stack traces and bare UUIDs", () => {
    expect(
      isUnsafeErrorMessage(
        "Boom\n    at getVouchersAction (/app/actions.ts:1:1)",
      ),
    ).toBe(true);
    expect(
      isUnsafeErrorMessage("Missing row 123e4567-e89b-12d3-a456-426614174000"),
    ).toBe(true);
  });

  it("preserves clean domain validation errors", () => {
    const msg = "Voucher date falls inside a locked financial period.";
    expect(isUnsafeErrorMessage(msg)).toBe(false);
    expect(sanitizeActionError(new Error(msg), "Fallback")).toBe(msg);
  });
});
