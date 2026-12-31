import { describe, expect, it } from "vitest";
import {
  STARTER_ERP_PLAYBOOKS,
  createReorderPointPlaybook,
  evaluateCondition,
  evaluatePlaybookRule,
  evaluatePlaybooks,
} from "../automations/playbook-engine";

describe("P7-04 No-Code ERP Playbook Engine", () => {
  it("evaluates reorder-point PO draft rule using Decimal comparisons", () => {
    const rule = createReorderPointPlaybook("25.50");

    const skipped = evaluatePlaybookRule(rule, {
      trigger: "inventory.low_stock",
      data: {
        stockItemId: "item-1",
        itemName: "Brass Valve 2in",
        availableQty: "30.00",
        reorderPoint: "25.50",
        targetStockQty: "100.00",
      },
    });
    expect(skipped).toBeNull();

    const draft = evaluatePlaybookRule(rule, {
      trigger: "inventory.low_stock",
      data: {
        stockItemId: "item-1",
        itemName: "Brass Valve 2in",
        availableQty: "10.00",
        reorderPoint: "25.50",
        targetStockQty: "100.00",
        minOrderQty: "20.00",
      },
    });

    expect(draft).not.toBeNull();
    expect(draft?.status).toBe("draft");
    expect(draft?.requiresApproval).toBe(true);
    expect(draft?.autoPostAllowed).toBe(false);
    expect(draft?.title).toBe("Draft PO: Brass Valve 2in");
    expect(draft?.payload.suggestedOrderQty).toBe("90.00");
  });

  it("emits MSME Section 43B(h) 45-day warning draft for registered Micro/Small supplier", () => {
    const drafts = evaluatePlaybooks(STARTER_ERP_PLAYBOOKS, {
      trigger: "payable.msme_aging",
      data: {
        supplierId: "sup-9",
        supplierName: "Kiran Precision Works",
        isMsmeMicroOrSmall: true,
        daysOutstanding: 41,
        hasWrittenAgreement: true,
        invoiceNumber: "KPW-2026-08",
        invoiceAmount: "85000.00",
      },
    });

    expect(drafts).toHaveLength(1);
    const d = drafts[0]!;
    expect(d.actionKind).toBe("msme_43bh_warning_draft");
    expect(d.severity).toBe("critical");
    expect(d.requiresApproval).toBe(true);
    expect(d.autoPostAllowed).toBe(false);
    expect(d.payload.statutoryLimitDays).toBe(45);
    expect(d.payload.daysRemaining).toBe("4");
    expect(d.payload.overdue).toBe(false);
    expect(d.statutoryNotes[0]).toContain("43B(h)");
  });

  it("emits balanced Cashfree settlement receipt draft using Decimal math", () => {
    const drafts = evaluatePlaybooks(STARTER_ERP_PLAYBOOKS, {
      trigger: "settlement.cashfree_received",
      data: {
        settlementId: "CF_STL_889",
        settlementDate: "2026-12-22",
        grossAmount: "10000.00",
        gatewayFee: "200.00",
        gstOnFee: "36.00",
      },
    });

    expect(drafts).toHaveLength(1);
    const d = drafts[0]!;
    expect(d.actionKind).toBe("receipt_voucher_draft");
    expect(d.requiresApproval).toBe(true);
    expect(d.autoPostAllowed).toBe(false);
    expect(d.payload.netAmount).toBe("9764.00");
    expect(d.payload.balanced).toBe(true);
    expect(d.payload.totalDebit).toBe("10000.00");
    expect(d.payload.totalCredit).toBe("10000.00");
  });

  it("supports all typed condition operators", () => {
    const data = { amount: "100.50", status: "overdue", tags: "msme-vendor" };
    expect(
      evaluateCondition(data, { field: "amount", op: "gt", value: "100.49" }),
    ).toBe(true);
    expect(
      evaluateCondition(data, { field: "amount", op: "lte", value: "100.50" }),
    ).toBe(true);
    expect(
      evaluateCondition(data, {
        field: "status",
        op: "in",
        value: ["overdue", "due"],
      }),
    ).toBe(true);
    expect(
      evaluateCondition(data, { field: "tags", op: "contains", value: "MSME" }),
    ).toBe(true);
    expect(evaluateCondition(data, { field: "missing", op: "exists" })).toBe(
      false,
    );
  });
});
