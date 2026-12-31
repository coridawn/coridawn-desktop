import { describe, expect, it } from "vitest";
import {
  autoLayoutBlueprintGraph,
  compileAndVerifyBlueprint,
  compileBlueprintToKernelInput,
  evaluateFormulaExpression,
  synthesizeDefaultGraphForFields,
  type DocumentTypeBlueprint,
} from "../document-type-compiler";

const UUID_EXPENSE = "11111111-1111-4111-8111-111111111111";
const UUID_CASH = "22222222-2222-4222-8222-222222222222";
const UUID_PARTY = "33333333-3333-4333-8333-333333333333";
const UUID_CGST = "44444444-4444-4444-8444-444444444444";
const UUID_SGST = "55555555-5555-4555-8555-555555555555";
const UUID_IGST = "66666666-6666-4666-8666-666666666666";
const UUID_TDS = "77777777-7777-4777-8777-777777777777";

describe("Document Studio Compiler (Decimal.js AST & DAG Verifier)", () => {
  it("evaluates Decimal.js formulas without float drift", () => {
    const res = evaluateFormulaExpression("0.1 + 0.2", { values: {} });
    expect(res.ok).toBe(true);
    expect(res.text).toBe("0.30");

    const rounded = evaluateFormulaExpression("round(100.005, 2)", {
      values: {},
    });
    expect(rounded.ok).toBe(true);
    expect(rounded.text).toBe("100.01");

    const cond = evaluateFormulaExpression(
      "if(amount > 5000, amount * 0.1, 0)",
      {
        values: { amount: "6500" },
      },
    );
    expect(cond.ok).toBe(true);
    expect(cond.text).toBe("650.00");

    const tableSum = evaluateFormulaExpression("SUM(items.amount) + 100", {
      values: {},
      tables: {
        items: [{ amount: "1200.50" }, { amount: "799.50" }],
      },
    });
    expect(tableSum.ok).toBe(true);
    expect(tableSum.text).toBe("2100.00");
  });

  it("rejects invalid syntax and safely handles division by zero", () => {
    const bad = evaluateFormulaExpression("amount + (2 * 3", {
      values: { amount: "10" },
    });
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/parenthesis/i);

    const divZero = evaluateFormulaExpression("amount / 0", {
      values: { amount: "100" },
    });
    expect(divZero.ok).toBe(true);
    expect(divZero.text).toBe("0.00");
    expect(divZero.warnings.length).toBeGreaterThan(0);
  });

  it("detects circular wires in DAG graphs", () => {
    const cyclicBlueprint: DocumentTypeBlueprint = {
      schemaVersion: 2,
      code: "cyclic-test",
      name: "Cyclic Test",
      category: "accounting",
      baseVoucherType: "journal",
      prefix: "CYC",
      iconName: "file-text",
      numbering: {
        format: "{PREFIX}-{SEQ:4}",
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner"],
      fields: [],
      nodes: [
        {
          id: "n1",
          type: "formula",
          position: { x: 0, y: 0 },
          data: { label: "A", expression: "1" },
        },
        {
          id: "n2",
          type: "formula",
          position: { x: 100, y: 0 },
          data: { label: "B", expression: "1" },
        },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n1" },
      ],
      sampleValues: {},
      badges: [],
      suggestedNewLedgers: [],
    };
    const res = compileAndVerifyBlueprint(cyclicBlueprint);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("fails verification when debit and credit legs are imbalanced", () => {
    const unbalanced: DocumentTypeBlueprint = {
      schemaVersion: 2,
      code: "imbalanced-test",
      name: "Imbalanced",
      category: "accounting",
      baseVoucherType: "journal",
      prefix: "IMB",
      iconName: "file-text",
      numbering: {
        format: "{PREFIX}-{SEQ:4}",
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner"],
      fields: [
        {
          id: "f1",
          key: "amount",
          label: "Amount",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 0,
          audience: "both",
        },
      ],
      nodes: [
        {
          id: "src",
          type: "source_field",
          position: { x: 0, y: 0 },
          data: { label: "Amount", fieldKey: "amount", dataType: "money" },
        },
        {
          id: "f_half",
          type: "formula",
          position: { x: 200, y: 0 },
          data: { label: "Half", expression: "amount / 2" },
        },
        {
          id: "dr",
          type: "debit_leg",
          position: { x: 400, y: 0 },
          data: {
            label: "Dr",
            accountBinding: { source: "fixed", accountId: UUID_EXPENSE },
          },
        },
        {
          id: "cr",
          type: "credit_leg",
          position: { x: 400, y: 100 },
          data: {
            label: "Cr",
            accountBinding: { source: "fixed", accountId: UUID_CASH },
          },
        },
      ],
      edges: [
        { id: "e1", source: "src", target: "dr" },
        { id: "e2", source: "src", target: "f_half" },
        { id: "e3", source: "f_half", target: "cr" },
      ],
      sampleValues: { amount: "1000.00" },
      badges: [],
      suggestedNewLedgers: [],
    };
    const res = compileAndVerifyBlueprint(unbalanced);
    expect(res.ok).toBe(false);
    expect(res.isBalanced).toBe(false);
    expect(res.difference).toBe("500.00");
  });

  it("splits GST intra-state (CGST+SGST) and inter-state (IGST) exactly", () => {
    const bp: DocumentTypeBlueprint = {
      schemaVersion: 2,
      code: "gst-sale-test",
      name: "GST Sale",
      category: "sales",
      baseVoucherType: "sales",
      prefix: "INV",
      iconName: "sales",
      numbering: {
        format: "{PREFIX}-{SEQ:4}",
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner"],
      fields: [
        {
          id: "f1",
          key: "amount",
          label: "Taxable",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 0,
          audience: "both",
        },
      ],
      ...synthesizeDefaultGraphForFields(
        [
          {
            id: "f1",
            key: "amount",
            label: "Taxable",
            type: "currency",
            colSpan: 6,
            required: true,
            order: 0,
            audience: "both",
          },
        ],
        { preset: "sales_gst", gstRatePercent: "18" },
      ),
      sampleValues: { amount: "1000.01" },
      badges: ["GST"],
      suggestedNewLedgers: [],
    };

    const intra = compileAndVerifyBlueprint(bp, {
      companyStateCode: "27",
      partyStateCode: "27",
    });
    expect(intra.ok).toBe(true);
    expect(intra.isBalanced).toBe(true);
    expect(intra.taxSummary.cgst).toBe("90.00");
    expect(intra.taxSummary.sgst).toBe("90.00");
    expect(intra.taxSummary.igst).toBe("0.00");
    expect(intra.totalDebit).toBe("1180.01");
    expect(intra.totalCredit).toBe("1180.01");

    const inter = compileAndVerifyBlueprint(bp, {
      companyStateCode: "27",
      partyStateCode: "29",
    });
    expect(inter.ok).toBe(true);
    expect(inter.isBalanced).toBe(true);
    expect(inter.taxSummary.cgst).toBe("0.00");
    expect(inter.taxSummary.sgst).toBe("0.00");
    expect(inter.taxSummary.igst).toBe("180.00");
    expect(inter.totalDebit).toBe("1180.01");
    expect(inter.totalCredit).toBe("1180.01");
  });

  it("compiles compound purchase + GST + TDS 194J to balanced kernel lines", () => {
    const graph = synthesizeDefaultGraphForFields(
      [
        {
          id: "f1",
          key: "amount",
          label: "Taxable",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 0,
          audience: "both",
        },
      ],
      {
        preset: "purchase_gst_tds",
        gstRatePercent: "18",
        tdsSection: "194J",
        tdsRatePercent: "10",
      },
    );
    const wiredNodes = graph.nodes.map((n) => {
      if (n.id === "dr_exp")
        return {
          ...n,
          data: {
            ...n.data,
            accountBinding: {
              source: "fixed" as const,
              accountId: UUID_EXPENSE,
            },
          },
        };
      if (n.id === "dr_cgst")
        return {
          ...n,
          data: {
            ...n.data,
            accountBinding: { source: "fixed" as const, accountId: UUID_CGST },
          },
        };
      if (n.id === "dr_sgst")
        return {
          ...n,
          data: {
            ...n.data,
            accountBinding: { source: "fixed" as const, accountId: UUID_SGST },
          },
        };
      if (n.id === "dr_igst")
        return {
          ...n,
          data: {
            ...n.data,
            accountBinding: { source: "fixed" as const, accountId: UUID_IGST },
          },
        };
      if (n.id === "cr_tds")
        return {
          ...n,
          data: {
            ...n.data,
            accountBinding: { source: "fixed" as const, accountId: UUID_TDS },
          },
        };
      if (n.id === "cr_vendor")
        return {
          ...n,
          data: {
            ...n.data,
            accountBinding: { source: "fixed" as const, accountId: UUID_PARTY },
          },
        };
      return n;
    });

    const bp: DocumentTypeBlueprint = {
      schemaVersion: 2,
      code: "service-bill-tds",
      name: "Service Bill TDS",
      category: "purchases",
      baseVoucherType: "purchase",
      prefix: "SVB",
      iconName: "purchases",
      numbering: {
        format: "{PREFIX}-{SEQ:4}",
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner"],
      fields: [
        {
          id: "f1",
          key: "amount",
          label: "Taxable",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 0,
          audience: "both",
        },
      ],
      nodes: autoLayoutBlueprintGraph(wiredNodes, graph.edges),
      edges: graph.edges,
      sampleValues: { amount: "50000.00" },
      badges: ["GST", "Multi-Leg GL"],
      suggestedNewLedgers: [],
    };

    const payload = compileBlueprintToKernelInput(bp, {
      values: { amount: "50000.00" },
      companyStateCode: "27",
      partyStateCode: "27",
    });

    expect(payload.totalAmount).toBe("59000.00");
    expect(payload.taxSummary.cgst).toBe("4500.00");
    expect(payload.taxSummary.sgst).toBe("4500.00");
    expect(payload.taxSummary.tdsTotal).toBe("5000.00");
    expect(payload.taxSummary.netPayable).toBe("54000.00");
    expect(payload.lines.length).toBe(5);
  });

  it("evaluates conditional approval gate triggers cleanly", () => {
    const bp: DocumentTypeBlueprint = {
      schemaVersion: 2,
      code: "pcv-approval",
      name: "Petty Cash",
      category: "internal",
      baseVoucherType: "payment",
      prefix: "PCV",
      iconName: "wallet",
      numbering: {
        format: "{PREFIX}-{SEQ:4}",
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner"],
      fields: [
        {
          id: "f1",
          key: "amount",
          label: "Amount",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 0,
          audience: "both",
        },
      ],
      ...synthesizeDefaultGraphForFields(
        [
          {
            id: "f1",
            key: "amount",
            label: "Amount",
            type: "currency",
            colSpan: 6,
            required: true,
            order: 0,
            audience: "both",
          },
        ],
        { preset: "approval_threshold", approvalThreshold: "2000" },
      ),
      sampleValues: { amount: "2500.00" },
      badges: ["Approval"],
      suggestedNewLedgers: [],
    };

    const over = compileAndVerifyBlueprint(bp, {
      sampleValues: { amount: "2500.00" },
      verifyAllBranches: true,
    });
    expect(over.ok).toBe(true);
    expect(over.approvals[0]?.active).toBe(true);

    const under = compileAndVerifyBlueprint(bp, {
      sampleValues: { amount: "1200.00" },
      verifyAllBranches: true,
    });
    expect(under.ok).toBe(true);
    expect(under.approvals[0]?.active).toBe(false);
  });
});
