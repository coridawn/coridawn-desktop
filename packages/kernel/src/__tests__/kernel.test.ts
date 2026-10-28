import { describe, it, expect } from "vitest";
import { previewVoucher, createVoucherSchema } from "../index";

describe("Accounting Kernel", () => {
  it("previews balanced voucher correctly", () => {
    const result = previewVoucher({
      companyId: "123e4567-e89b-12d3-a456-426614174000",
      userId: "user_123",
      voucherType: "journal",
      date: "2026-04-01",
      lines: [
        {
          accountId: "123e4567-e89b-12d3-a456-426614174001",
          debit: "1000.50",
          credit: "0.00",
        },
        {
          accountId: "123e4567-e89b-12d3-a456-426614174002",
          debit: "0.00",
          credit: "1000.50",
        },
      ],
    });

    expect(result.isBalanced).toBe(true);
    expect(result.totalDebit).toBe("1000.50");
    expect(result.totalCredit).toBe("1000.50");
    expect(result.difference).toBe("0.00");
    expect(result.linesCount).toBe(2);
  });

  it("detects unbalanced voucher", () => {
    const result = previewVoucher({
      companyId: "123e4567-e89b-12d3-a456-426614174000",
      userId: "user_123",
      voucherType: "journal",
      date: "2026-04-01",
      lines: [
        {
          accountId: "123e4567-e89b-12d3-a456-426614174001",
          debit: "1000.00",
          credit: "0.00",
        },
        {
          accountId: "123e4567-e89b-12d3-a456-426614174002",
          debit: "0.00",
          credit: "900.00",
        },
      ],
    });

    expect(result.isBalanced).toBe(false);
    expect(result.totalDebit).toBe("1000.00");
    expect(result.totalCredit).toBe("900.00");
    expect(result.difference).toBe("100.00");
  });

  it("validates createVoucherSchema requirements", () => {
    const invalidVoucher = {
      companyId: "123e4567-e89b-12d3-a456-426614174000",
      userId: "user_123",
      voucherType: "journal",
      date: "invalid-date",
      lines: [
        {
          accountId: "123e4567-e89b-12d3-a456-426614174001",
          debit: "100.00",
          credit: "0.00",
        },
      ],
    };

    const parsed = createVoucherSchema.safeParse(invalidVoucher);
    expect(parsed.success).toBe(false);
  });
});
