import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  filterRowsByQuery,
  matchesFilterValue,
  parseSearchQuery,
  resolveDatePresetRange,
  sanitizeSpreadsheetCell,
  sortRowsMulti,
  sumDecimalColumn,
  type ActiveFilter,
} from "../table-query";

describe("parseSearchQuery — 65 table-driven cases (B3)", () => {
  const cases: Array<{
    name: string;
    input: string;
    expectedFreeText: string;
    expectedTokens: Array<{
      key: string;
      operator: string;
      value: string;
      valueTo?: string;
      negated?: boolean;
    }>;
  }> = [
    {
      name: "01. empty string",
      input: "",
      expectedFreeText: "",
      expectedTokens: [],
    },
    {
      name: "02. whitespace only",
      input: "    \t  ",
      expectedFreeText: "",
      expectedTokens: [],
    },
    {
      name: "03. plain free text",
      input: "sharma traders invoice",
      expectedFreeText: "sharma traders invoice",
      expectedTokens: [],
    },
    {
      name: "04. party:falgun",
      input: "party:falgun",
      expectedFreeText: "",
      expectedTokens: [{ key: "party", operator: "contains", value: "falgun" }],
    },
    {
      name: "05. item with quoted phrase",
      input: 'item:"brass bearing"',
      expectedFreeText: "",
      expectedTokens: [
        { key: "item", operator: "contains", value: "brass bearing" },
      ],
    },
    {
      name: "06. type:sale",
      input: "type:sale",
      expectedFreeText: "",
      expectedTokens: [{ key: "type", operator: "is", value: "sale" }],
    },
    {
      name: "07. type:purchase",
      input: "type:purchase",
      expectedFreeText: "",
      expectedTokens: [{ key: "type", operator: "is", value: "purchase" }],
    },
    {
      name: "08. status:unpaid",
      input: "status:unpaid",
      expectedFreeText: "",
      expectedTokens: [{ key: "status", operator: "is", value: "unpaid" }],
    },
    {
      name: "09. status:posted",
      input: "status:posted",
      expectedFreeText: "",
      expectedTokens: [{ key: "status", operator: "is", value: "posted" }],
    },
    {
      name: "10. amount:>10000",
      input: "amount:>10000",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "gt", value: "10000" }],
    },
    {
      name: "11. amount:>=25000",
      input: "amount:>=25000",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "gte", value: "25000" }],
    },
    {
      name: "12. amount:<500",
      input: "amount:<500",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "lt", value: "500" }],
    },
    {
      name: "13. amount:<=1500.50",
      input: "amount:<=1500.50",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "lte", value: "1500.50" }],
    },
    {
      name: "14. amount:=999",
      input: "amount:=999",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "eq", value: "999" }],
    },
    {
      name: "15. amount:!=0",
      input: "amount:!=0",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "neq", value: "0" }],
    },
    {
      name: "16. amount range 5000..20000",
      input: "amount:5000..20000",
      expectedFreeText: "",
      expectedTokens: [
        { key: "amount", operator: "between", value: "5000", valueTo: "20000" },
      ],
    },
    {
      name: "17. amount with Indian commas and rupee symbol",
      input: "amount:>₹1,25,000",
      expectedFreeText: "",
      expectedTokens: [{ key: "amount", operator: "gt", value: "125000" }],
    },
    {
      name: "18. date:this-month",
      input: "date:this-month",
      expectedFreeText: "",
      expectedTokens: [
        { key: "date", operator: "this_month", value: "this_month" },
      ],
    },
    {
      name: "19. date:today",
      input: "date:today",
      expectedFreeText: "",
      expectedTokens: [{ key: "date", operator: "today", value: "today" }],
    },
    {
      name: "20. date:yesterday",
      input: "date:yesterday",
      expectedFreeText: "",
      expectedTokens: [
        { key: "date", operator: "yesterday", value: "yesterday" },
      ],
    },
    {
      name: "21. date:this-week",
      input: "date:this-week",
      expectedFreeText: "",
      expectedTokens: [
        { key: "date", operator: "this_week", value: "this_week" },
      ],
    },
    {
      name: "22. date:this-quarter",
      input: "date:this-quarter",
      expectedFreeText: "",
      expectedTokens: [
        { key: "date", operator: "this_quarter", value: "this_quarter" },
      ],
    },
    {
      name: "23. date:this-fy",
      input: "date:this-fy",
      expectedFreeText: "",
      expectedTokens: [{ key: "date", operator: "this_fy", value: "this_fy" }],
    },
    {
      name: "24. date:last-fy",
      input: "date:last-fy",
      expectedFreeText: "",
      expectedTokens: [{ key: "date", operator: "last_fy", value: "last_fy" }],
    },
    {
      name: "25. date custom range 2026-04-01..2026-06-30",
      input: "date:2026-04-01..2026-06-30",
      expectedFreeText: "",
      expectedTokens: [
        {
          key: "date",
          operator: "custom_range",
          value: "2026-04-01",
          valueTo: "2026-06-30",
        },
      ],
    },
    {
      name: "26. date:>2026-04-01 (after)",
      input: "date:>2026-04-01",
      expectedFreeText: "",
      expectedTokens: [{ key: "date", operator: "after", value: "2026-04-01" }],
    },
    {
      name: "27. date:<2026-03-31 (before)",
      input: "date:<2026-03-31",
      expectedFreeText: "",
      expectedTokens: [
        { key: "date", operator: "before", value: "2026-03-31" },
      ],
    },
    {
      name: "28. date exact ISO",
      input: "date:2026-05-15",
      expectedFreeText: "",
      expectedTokens: [{ key: "date", operator: "is", value: "2026-05-15" }],
    },
    {
      name: "29. due:overdue",
      input: "due:overdue",
      expectedFreeText: "",
      expectedTokens: [{ key: "due", operator: "is", value: "overdue" }],
    },
    {
      name: "30. tag:retail",
      input: "tag:retail",
      expectedFreeText: "",
      expectedTokens: [{ key: "tag", operator: "contains", value: "retail" }],
    },
    {
      name: "31. no:RCV/00",
      input: "no:RCV/00",
      expectedFreeText: "",
      expectedTokens: [{ key: "no", operator: "contains", value: "RCV/00" }],
    },
    {
      name: "32. number:INV-2026-001 alias for no",
      input: "number:INV-2026-001",
      expectedFreeText: "",
      expectedTokens: [
        { key: "no", operator: "contains", value: "INV-2026-001" },
      ],
    },
    {
      name: "33. has:note",
      input: "has:note",
      expectedFreeText: "",
      expectedTokens: [{ key: "note", operator: "contains", value: "*" }],
    },
    {
      name: "34. -has:note (negated has)",
      input: "-has:note",
      expectedFreeText: "",
      expectedTokens: [
        { key: "note", operator: "is_empty", value: "*", negated: true },
      ],
    },
    {
      name: "35. is:draft",
      input: "is:draft",
      expectedFreeText: "",
      expectedTokens: [{ key: "status", operator: "is", value: "draft" }],
    },
    {
      name: "36. is:overdue",
      input: "is:overdue",
      expectedFreeText: "",
      expectedTokens: [{ key: "due", operator: "is", value: "overdue" }],
    },
    {
      name: "37. -status:posted (negation)",
      input: "-status:posted",
      expectedFreeText: "",
      expectedTokens: [
        { key: "status", operator: "is_not", value: "posted", negated: true },
      ],
    },
    {
      name: "38. -party:sharma (negated party)",
      input: "-party:sharma",
      expectedFreeText: "",
      expectedTokens: [
        { key: "party", operator: "is_not", value: "sharma", negated: true },
      ],
    },
    {
      name: "39. -amount:>5000 (negated gt becomes lte)",
      input: "-amount:>5000",
      expectedFreeText: "",
      expectedTokens: [
        { key: "amount", operator: "lte", value: "5000", negated: true },
      ],
    },
    {
      name: "40. combined tokens + free text",
      input: 'party:falgun item:"brass bearing" amount:>10000 urgent',
      expectedFreeText: "urgent",
      expectedTokens: [
        { key: "party", operator: "contains", value: "falgun" },
        { key: "item", operator: "contains", value: "brass bearing" },
        { key: "amount", operator: "gt", value: "10000" },
      ],
    },
    {
      name: "41. Hindi party name unquoted",
      input: "party:बालाजी",
      expectedFreeText: "",
      expectedTokens: [{ key: "party", operator: "contains", value: "बालाजी" }],
    },
    {
      name: "42. Hindi party name quoted with spaces",
      input: 'party:"श्री बालाजी ट्रेडर्स" status:posted',
      expectedFreeText: "",
      expectedTokens: [
        { key: "party", operator: "contains", value: "श्री बालाजी ट्रेडर्स" },
        { key: "status", operator: "is", value: "posted" },
      ],
    },
    {
      name: "43. Gujarati / Unicode item name",
      input: 'item:"પટેલ બ્રાસ" qty:>=10',
      expectedFreeText: "",
      expectedTokens: [
        { key: "item", operator: "contains", value: "પટેલ બ્રાસ" },
        { key: "qty", operator: "gte", value: "10" },
      ],
    },
    {
      name: "44. malformed empty modifier value `party:` treated as free text",
      input: "party: invoice",
      expectedFreeText: "party: invoice",
      expectedTokens: [],
    },
    {
      name: "45. unknown modifier prefix `foo:bar` treated as free text",
      input: "foo:bar baz",
      expectedFreeText: "foo:bar baz",
      expectedTokens: [],
    },
    {
      name: "46. unclosed quote in modifier",
      input: 'item:"copper wire',
      expectedFreeText: "",
      expectedTokens: [
        { key: "item", operator: "contains", value: "copper wire" },
      ],
    },
    {
      name: "47. escaped quotes inside quoted modifier",
      input: 'item:"2\\" GI Pipe"',
      expectedFreeText: "",
      expectedTokens: [
        { key: "item", operator: "contains", value: '2" GI Pipe' },
      ],
    },
    {
      name: "48. gstin modifier",
      input: "gstin:27AABCU9603R1ZM",
      expectedFreeText: "",
      expectedTokens: [
        { key: "gstin", operator: "contains", value: "27AABCU9603R1ZM" },
      ],
    },
    {
      name: "49. hsn modifier",
      input: "hsn:8482",
      expectedFreeText: "",
      expectedTokens: [{ key: "hsn", operator: "contains", value: "8482" }],
    },
    {
      name: "50. godown modifier",
      input: 'godown:"Main Warehouse"',
      expectedFreeText: "",
      expectedTokens: [
        { key: "godown", operator: "contains", value: "Main Warehouse" },
      ],
    },
    {
      name: "51. account modifier",
      input: 'account:"HDFC Current"',
      expectedFreeText: "",
      expectedTokens: [
        { key: "account", operator: "contains", value: "HDFC Current" },
      ],
    },
    {
      name: "52. side:debtor",
      input: "side:debtor",
      expectedFreeText: "",
      expectedTokens: [{ key: "side", operator: "is", value: "debtor" }],
    },
    {
      name: "53. side:creditor",
      input: "side:creditor",
      expectedFreeText: "",
      expectedTokens: [{ key: "side", operator: "is", value: "creditor" }],
    },
    {
      name: "54. price:<1000",
      input: "price:<1000",
      expectedFreeText: "",
      expectedTokens: [{ key: "price", operator: "lt", value: "1000" }],
    },
    {
      name: "55. rate:18",
      input: "rate:18",
      expectedFreeText: "",
      expectedTokens: [{ key: "rate", operator: "eq", value: "18" }],
    },
    {
      name: "56. quantity:10..50",
      input: "quantity:10..50",
      expectedFreeText: "",
      expectedTokens: [
        { key: "qty", operator: "between", value: "10", valueTo: "50" },
      ],
    },
    {
      name: "57. uppercase modifier keys normalized",
      input: "PARTY:Mehta STATUS:DRAFT",
      expectedFreeText: "",
      expectedTokens: [
        { key: "party", operator: "contains", value: "Mehta" },
        { key: "status", operator: "is", value: "draft" },
      ],
    },
    {
      name: "58. leading colon `:value` treated as free text",
      input: ":invalid token",
      expectedFreeText: ":invalid token",
      expectedTokens: [],
    },
    {
      name: "59. multiple colons in voucher number `no:FY26:INV:01`",
      input: "no:FY26:INV:01",
      expectedFreeText: "",
      expectedTokens: [
        { key: "no", operator: "contains", value: "FY26:INV:01" },
      ],
    },
    {
      name: "60. very long string (>2000 chars) truncated safely without throwing",
      input: `party:falgun ${"a".repeat(2500)}`,
      expectedFreeText: "a".repeat(2000 - "party:falgun ".length),
      expectedTokens: [{ key: "party", operator: "contains", value: "falgun" }],
    },
    {
      name: "61. SQL injection payload in modifier stays inert literal",
      input: `party:"'; DROP TABLE vouchers; --"`,
      expectedFreeText: "",
      expectedTokens: [
        {
          key: "party",
          operator: "contains",
          value: "'; DROP TABLE vouchers; --",
        },
      ],
    },
    {
      name: "62. XSS payload in free text stays inert literal",
      input: "<script>alert(1)</script>",
      expectedFreeText: "<script>alert(1)</script>",
      expectedTokens: [],
    },
    {
      name: "63. -is:draft negation",
      input: "-is:draft",
      expectedFreeText: "",
      expectedTokens: [
        { key: "status", operator: "is_not", value: "draft", negated: true },
      ],
    },
    {
      name: "64. total:1000..5000",
      input: "total:1000..5000",
      expectedFreeText: "",
      expectedTokens: [
        { key: "total", operator: "between", value: "1000", valueTo: "5000" },
      ],
    },
    {
      name: "65. multiple modifiers + quoted free text",
      input: 'type:sale -status:cancelled amount:>=500 "urgent dispatch"',
      expectedFreeText: "urgent dispatch",
      expectedTokens: [
        { key: "type", operator: "is", value: "sale" },
        {
          key: "status",
          operator: "is_not",
          value: "cancelled",
          negated: true,
        },
        { key: "amount", operator: "gte", value: "500" },
      ],
    },
  ];

  for (const tc of cases) {
    it(tc.name, () => {
      const res = parseSearchQuery(tc.input);
      assert.equal(res.freeText, tc.expectedFreeText);
      assert.equal(res.tokens.length, tc.expectedTokens.length);
      tc.expectedTokens.forEach((exp, idx) => {
        const tok = res.tokens[idx]!;
        assert.equal(tok.key, exp.key);
        assert.equal(tok.operator, exp.operator);
        assert.equal(tok.value, exp.value);
        if (exp.valueTo !== undefined) {
          assert.equal(tok.valueTo, exp.valueTo);
        }
        if (exp.negated !== undefined) {
          assert.equal(tok.negated, exp.negated);
        }
      });
    });
  }
});

describe("matchesFilterValue & resolveDatePresetRange (B2)", () => {
  it("parses schema-backed enum, numeric, and free-text field modifiers", () => {
    const parsed = parseSearchQuery(
      'group:"Sundry Debtors" price:>₹1,250 qty:1..8 name:=Bearing urgent',
      [
        { id: "group", label: "Group", type: "enum" },
        { id: "price", label: "Price", type: "money" },
        { id: "qty", label: "Quantity", type: "number" },
        { id: "name", label: "Name", type: "text" },
      ],
    );

    assert.equal(parsed.freeText, "urgent");
    assert.deepEqual(
      parsed.tokens.map(
        ({ raw, key, operator, value, valueTo, negated }) => ({
          raw,
          key,
          operator,
          value,
          ...(valueTo === undefined ? {} : { valueTo }),
          negated,
        }),
      ),
      [
        {
          raw: 'group:"Sundry Debtors"',
          key: "group",
          operator: "is",
          value: "sundry debtors",
          negated: false,
        },
        {
          raw: "price:>₹1,250",
          key: "price",
          operator: "gt",
          value: "1250",
          negated: false,
        },
        {
          raw: "qty:1..8",
          key: "qty",
          operator: "between",
          value: "1",
          valueTo: "8",
          negated: false,
        },
        {
          raw: "name:=Bearing",
          key: "name",
          operator: "equals",
          value: "Bearing",
          negated: false,
        },
      ],
    );
  });

  it("keeps unknown field modifiers as global search text", () => {
    assert.deepEqual(
      parseSearchQuery("missing:value", [
        { id: "name", label: "Name", type: "text" },
      ]),
      { tokens: [], freeText: "missing:value" },
    );
  });

  it("searches all declared fields and applies query tokens as filters", () => {
    const rows = [
      {
        id: "bearing",
        name: "Brass bearing",
        notes: "In stock",
        group: "Sundry Debtors",
        price: "1500.00",
      },
      {
        id: "washer",
        name: "Brass washer",
        notes: "Out of stock",
        group: "Hardware",
        price: "100.00",
      },
    ];
    const fields = [
      { id: "name", label: "Name", type: "text" as const },
      { id: "notes", label: "Notes", type: "text" as const },
      { id: "group", label: "Group", type: "enum" as const },
      { id: "price", label: "Price", type: "money" as const },
    ];
    const getFieldValue = (row: (typeof rows)[number], fieldId: string) => {
      switch (fieldId) {
        case "name":
          return row.name;
        case "notes":
          return row.notes;
        case "group":
          return row.group;
        case "price":
          return row.price;
        default:
          return "";
      }
    };

    assert.deepEqual(
      filterRowsByQuery(
        rows,
        'bearing stock group:"Sundry Debtors" price:>1000',
        fields,
        [],
        getFieldValue,
      ).map((row) => row.id),
      ["bearing"],
    );
  });

  it("evaluates money comparisons via Decimal.js accurately", () => {
    const fGt: ActiveFilter = {
      fieldId: "amount",
      operator: "gt",
      value: "10000",
    };
    assert.equal(matchesFilterValue("10000.01", fGt, "money"), true);
    assert.equal(matchesFilterValue("9999.99", fGt, "money"), false);

    const fBetween: ActiveFilter = {
      fieldId: "amount",
      operator: "between",
      value: "5000",
      valueTo: "20000",
    };
    assert.equal(matchesFilterValue("5000.00", fBetween, "money"), true);
    assert.equal(matchesFilterValue("12500.50", fBetween, "money"), true);
    assert.equal(matchesFilterValue("25000.00", fBetween, "money"), false);
  });

  it("evaluates Indian FY date presets (this_fy / last_fy)", () => {
    const refNov2026 = new Date(2026, 10, 3); // Nov 3, 2026 -> FY 2026-27
    assert.deepEqual(resolveDatePresetRange("this_fy", refNov2026), [
      "2026-04-01",
      "2027-03-31",
    ]);
    assert.deepEqual(resolveDatePresetRange("last_fy", refNov2026), [
      "2025-04-01",
      "2026-03-31",
    ]);
  });

  it("evaluates any_of OR within a field", () => {
    const filter: ActiveFilter = {
      fieldId: "status",
      operator: "any_of",
      value: "draft,posted",
      values: ["draft", "posted"],
    };
    assert.equal(matchesFilterValue("draft", filter, "status"), true);
    assert.equal(matchesFilterValue("posted", filter, "status"), true);
    assert.equal(matchesFilterValue("cancelled", filter, "status"), false);
  });
});

describe("sortRowsMulti — decimal money sort, nulls last, stable ties (B4)", () => {
  it("sorts money by Decimal value (never lexicographically) and keeps nulls last", () => {
    const rows = [
      { id: "1", amount: "900.00", party: "B" },
      { id: "2", amount: null, party: "A" },
      { id: "3", amount: "10000.00", party: "C" },
      { id: "4", amount: "1000.50", party: "D" },
    ];

    const asc = sortRowsMulti(
      rows,
      [{ columnId: "amount", direction: "asc" }],
      (col) =>
        col === "amount" ? { accessor: (r) => r.amount, type: "money" } : null,
    );
    assert.deepEqual(
      asc.map((r) => r.id),
      ["1", "4", "3", "2"],
    );

    const desc = sortRowsMulti(
      rows,
      [{ columnId: "amount", direction: "desc" }],
      (col) =>
        col === "amount" ? { accessor: (r) => r.amount, type: "money" } : null,
    );
    assert.deepEqual(
      desc.map((r) => r.id),
      ["3", "4", "1", "2"],
    );
  });
});

describe("sanitizeSpreadsheetCell & serializeFormulaSafeCsv (B6)", () => {
  it("neutralizes spreadsheet formula injection while preserving negative numbers", () => {
    assert.equal(
      sanitizeSpreadsheetCell("=CMD|' /C calc'!A0"),
      "'=CMD|' /C calc'!A0",
    );
    assert.equal(sanitizeSpreadsheetCell("+SUM(A1:A10)"), "'+SUM(A1:A10)");
    assert.equal(sanitizeSpreadsheetCell("@import"), "'@import");
    assert.equal(
      sanitizeSpreadsheetCell('-HYPERLINK("http://evil")'),
      '\'-HYPERLINK("http://evil")',
    );
    // Negative decimal amount is safe
    assert.equal(sanitizeSpreadsheetCell("-1250.50"), "-1250.50");
  });

  it("sums decimal columns accurately", () => {
    const rows = [{ a: "100.25" }, { a: "200.75" }, { a: "-50.00" }];
    assert.equal(
      sumDecimalColumn(rows, (r) => r.a),
      "251.00",
    );
  });
});
