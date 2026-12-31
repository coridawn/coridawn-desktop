import Decimal from "decimal.js";
import type {
  BalanceSheet,
  IsoDate,
  Money,
  OutstandingReport,
  Period,
  ProfitAndLoss,
  ReportScope,
} from "@coridawn/contracts";
import type {
  Fact,
  InsightBlock,
  Source,
  ToolName,
  ToolPlan,
} from "@coridawn/ai";
import {
  actionCardBlock,
  chartBlock,
  draftCardBlock,
  figuresBlock,
  findRoutesByIntent,
  formatDdMmYyyy,
  kpiBlock,
  resolveEntity,
  resolveRouteAtlasEntry,
  sanitizeForAssistant,
  sourceFor,
  tableBlock,
  TOOL_TEMPLATES,
} from "@coridawn/ai";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowAccount,
  type FlowSubmission,
} from "../transactions/index";
import { createPartyService, type PartyRow } from "../parties/index";
import { createStockMasters, type StockItemRow } from "../stock/masters";
import { createStockValuation } from "../stock/valuation";
import { createGstService } from "../gst/index";
import { createReportQueries } from "../report-queries";
import { queryTopSellingItems } from "./top-selling-items";
import { listUserCompanies } from "./companies";
import { createAiGlossary } from "./glossary";
import { findOverlaps } from "./overlap";
import {
  createPurchaseOrder,
  getPendingGrnsReport,
  getPendingPurchaseOrdersReport,
  getThreeWayMatchVarianceReport,
} from "../procurement";
import {
  getBudgetVsActualReport,
  getCpcSettings,
  getNeedsAllocationQueue,
  runCpcReport,
  suggestCentreForLine,
} from "../cpc";

const reports = createReportQueries();
const parties = createPartyService();
const transactions = createTransactionService();
const masters = createStockMasters();
const valuation = createStockValuation();
const gstService = createGstService();
const glossary = createAiGlossary();

export type AiToolResult = {
  facts: Fact[];
  blocks: InsightBlock[];
  sources: Source[];
  /** A single party, item or account the tool resolved, for actions in the UI. */
  entity?: { kind: "party" | "item" | "account"; id: string; name: string };
  /** Set when the request was understood but cannot be answered from the books. */
  refusal?: string;
  /** draft_entry only: the saved voucher id. Nothing has been posted. */
  draft?: { voucherId: string };
};

export function emptyResult(refusal?: string): AiToolResult {
  return {
    facts: [],
    blocks: [],
    sources: [],
    ...(refusal ? { refusal } : {}),
  };
}

function periodScope(
  scope: ReportScope,
  from: IsoDate,
  to: IsoDate,
): ReportScope {
  const period: Period = { key: "custom", from, to };
  return { ...scope, period };
}

function moneyFact(key: string, label: string, value: Money): Fact {
  return { key, label, value, kind: "money" };
}

function textFact(key: string, label: string, value: string): Fact {
  return { key, label, value, kind: "text" };
}

function countFact(key: string, label: string, value: number): Fact {
  return { key, label, value: String(value), kind: "count" };
}

function iso(value: unknown, fallback: IsoDate): IsoDate {
  return typeof value === "string" ? (value as IsoDate) : fallback;
}

function number(value: unknown, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function sum(values: string[]): Money {
  return values
    .reduce(
      (total, value) => total.plus(new Decimal(value || 0)),
      new Decimal(0),
    )
    .toFixed(2);
}

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Exact match first, then prefix, then substring; null when nothing is close. */
function pickBest<T>(
  rows: T[],
  wanted: string,
  nameOf: (row: T) => string,
): T | null {
  const needle = normalise(wanted);
  if (!needle) return rows[0] ?? null;
  let best: { row: T; score: number } | null = null;
  for (const row of rows) {
    const haystack = normalise(nameOf(row));
    const score =
      haystack === needle
        ? 3
        : haystack.startsWith(needle)
          ? 2
          : haystack.includes(needle)
            ? 1
            : 0;
    if (score > 0 && (!best || score > best.score)) best = { row, score };
  }
  return best?.row ?? null;
}

function topRows<T>(
  rows: T[],
  valueOf: (row: T) => string,
  limit: number,
): T[] {
  return [...rows]
    .sort((a, b) => new Decimal(valueOf(b)).comparedTo(valueOf(a)))
    .slice(0, limit);
}

function outstandingResult(
  report: OutstandingReport,
  kind: "receivable" | "payable",
  limit: number,
  source: Source,
): AiToolResult {
  const rows = topRows(report.rows, (row) => row.totalDue, limit);
  const top = rows[0];
  const overdueTotal = sum(report.rows.map((r) => r.overdue));
  const criticalOverdue =
    report.ageing?.find((a) => a.bucket === "over_90")?.amount ?? "0.00";

  const facts: Fact[] = [
    moneyFact(
      "f_total",
      kind === "receivable" ? "Total receivable" : "Total payable",
      report.total,
    ),
    textFact(
      "f_top_party",
      kind === "receivable" ? "Biggest customer" : "Biggest supplier",
      top?.partyName ?? "Nobody",
    ),
    moneyFact("f_top_amount", "Biggest amount", top?.totalDue ?? "0.00"),
    moneyFact("f_overdue", "Total overdue", overdueTotal),
    moneyFact("f_critical_overdue", "Overdue (90+ days)", criticalOverdue),
  ];

  const blocks: InsightBlock[] = [];

  if (rows.length > 0) {
    blocks.push(
      tableBlock(
        kind === "receivable" ? "Customer Receivables" : "Supplier Payables",
        ["Party", "Total Due", "Overdue", "Bills"],
        rows.map((row) => [
          textFact("party", "Party", row.partyName),
          moneyFact("total", "Total Due", row.totalDue),
          moneyFact("overdue", "Overdue", row.overdue),
          countFact("bills", "Bills", row.openBillCount),
        ]),
        {
          hrefs: rows.map((row) => `/parties/${row.accountId}`),
          reportHref:
            kind === "receivable"
              ? "/reports/receivables"
              : "/reports/payables",
        },
      ),
    );

    if (report.ageing && report.ageing.length > 0) {
      blocks.push(
        chartBlock(
          "bar",
          kind === "receivable"
            ? "Receivables Ageing Breakdown (INR)"
            : "Payables Ageing Breakdown (INR)",
          "money",
          report.ageing.map((a) => ({
            label: `${a.bucket} Days`,
            value: a.amount,
          })),
        ),
      );
    } else {
      blocks.push(
        chartBlock(
          "bar",
          kind === "receivable"
            ? "Top customer receivables (INR)"
            : "Top supplier payables (INR)",
          "money",
          rows.slice(0, 6).map((row) => ({
            label: row.partyName,
            value: row.totalDue,
            secondaryValue: row.overdue,
          })),
        ),
      );
    }

    if (kind === "receivable" && top && new Decimal(top.overdue || 0).gt(0)) {
      blocks.push(
        actionCardBlock(
          "Send payment reminder",
          `Prepare and send payment reminder to ${top.partyName} for overdue balance.`,
          "Review Party Statement",
          `/parties/${top.accountId}`,
        ),
      );
    }
  }

  return {
    facts,
    blocks,
    sources: [source],
    ...(top
      ? {
          entity: {
            kind: "party" as const,
            id: top.accountId,
            name: top.partyName,
          },
        }
      : {}),
  };
}

function profitFacts(profit: ProfitAndLoss): Fact[] {
  return [
    moneyFact("f_income", "Income", profit.totalIncome),
    moneyFact("f_expenses", "Expenses", profit.totalExpenses),
    moneyFact("f_profit", "Profit", profit.netProfit),
  ];
}

function salesOf(profit: ProfitAndLoss): Money {
  const sales = profit.income.find((row) => /sale/i.test(row.accountName));
  return sales?.amount ?? profit.totalIncome;
}

function formatInrString(value: string): string {
  const dec = new Decimal(value || 0);
  const neg = dec.isNegative();
  const abs = dec.abs().toFixed(2);
  const [intPart = "0", decPart = "00"] = abs.split(".");
  if (intPart.length <= 3) {
    return `${neg ? "-" : ""}₹${intPart}.${decPart}`;
  }
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}₹${rest},${lastThree}.${decPart}`;
}

async function gstSummaryResult(
  scope: ReportScope,
  from: string,
  to: string,
): Promise<AiToolResult> {
  const summary = await gstService.getSummary(scope, from, to);
  const sumTax = (
    rows: Array<{ cgst: string; sgst: string; igst: string; cess: string }>,
  ) =>
    rows.reduce(
      (acc, r) =>
        acc
          .plus(r.cgst || 0)
          .plus(r.sgst || 0)
          .plus(r.igst || 0)
          .plus(r.cess || 0),
      new Decimal(0),
    );

  const outwardTax = sumTax(summary.outward);
  const inwardItc = sumTax(summary.inward);
  const netPayable = summary.net.payable;

  const facts: Fact[] = [
    moneyFact("f_net_payable", "Net GST Payable", netPayable),
    moneyFact("f_outward_tax", "Total Outward Tax", outwardTax.toFixed(2)),
    moneyFact("f_itc", "Input Tax Credit (ITC)", inwardItc.toFixed(2)),
    moneyFact("f_cgst", "Net CGST", summary.net.cgst),
    moneyFact("f_sgst", "Net SGST", summary.net.sgst),
    moneyFact("f_igst", "Net IGST", summary.net.igst),
    textFact("f_gstr1_deadline", "GSTR-1 Due Date", "11th of next month"),
    textFact("f_gstr3b_deadline", "GSTR-3B Due Date", "20th of next month"),
  ];

  const sumHead = (
    rows: Array<{ cgst: string; sgst: string; igst: string }>,
    key: "cgst" | "sgst" | "igst",
  ) => rows.reduce((a, r) => a.plus(r[key] || 0), new Decimal(0)).toFixed(2);

  const blocks: InsightBlock[] = [
    figuresBlock("GST Liability & ITC Summary", [
      moneyFact("net", "Net Payable", netPayable),
      moneyFact("outward", "Outward Tax", outwardTax.toFixed(2)),
      moneyFact("itc", "Input Tax Credit", inwardItc.toFixed(2)),
      moneyFact("cgst", "Net CGST", summary.net.cgst),
      moneyFact("sgst", "Net SGST", summary.net.sgst),
    ]),
    tableBlock(
      "GST Head Breakdown",
      ["Tax Head", "Outward (Output)", "Inward (ITC)", "Net Liability"],
      [
        [
          textFact("head", "Tax Head", "CGST"),
          moneyFact("out", "Outward", sumHead(summary.outward, "cgst")),
          moneyFact("in", "Inward", sumHead(summary.inward, "cgst")),
          moneyFact("net", "Net", summary.net.cgst),
        ],
        [
          textFact("head", "Tax Head", "SGST"),
          moneyFact("out", "Outward", sumHead(summary.outward, "sgst")),
          moneyFact("in", "Inward", sumHead(summary.inward, "sgst")),
          moneyFact("net", "Net", summary.net.sgst),
        ],
        [
          textFact("head", "Tax Head", "IGST"),
          moneyFact("out", "Outward", sumHead(summary.outward, "igst")),
          moneyFact("in", "Inward", sumHead(summary.inward, "igst")),
          moneyFact("net", "Net", summary.net.igst),
        ],
        [
          textFact("head", "Tax Head", "Total Payable"),
          moneyFact("out", "Outward", outwardTax.toFixed(2)),
          moneyFact("in", "Inward", inwardItc.toFixed(2)),
          moneyFact("net", "Net", netPayable),
        ],
      ],
      { reportHref: "/gst" },
    ),
    chartBlock("bar", "Output Tax vs ITC vs Net Payable (INR)", "money", [
      { label: "Output Tax", value: outwardTax.toFixed(2) },
      { label: "Input Credit (ITC)", value: inwardItc.toFixed(2) },
      { label: "Net Payable", value: netPayable },
    ]),
    actionCardBlock(
      "Review & File GST Returns",
      "Check GSTR-1 outward invoice details and GSTR-3B summary before monthly filing deadlines (GSTR-1 on the 11th, GSTR-3B on the 20th).",
      "Open GST Center",
      "/gst",
    ),
  ];

  return {
    facts,
    blocks,
    sources: [sourceFor("GST Return Summary", from, to)],
  };
}

async function runCompanyTool(
  scope: ReportScope,
  plan: ToolPlan,
): Promise<AiToolResult> {
  const input = plan.input;
  const to = iso(input.to, scope.period.to);
  const from = iso(input.from, scope.period.from);
  const window = periodScope(scope, from, to);

  switch (plan.tool) {
    case "get_gst_summary":
      return gstSummaryResult(scope, from, to);
    case "get_summary":
    case "get_dashboard_kpis": {
      const [profit, receivable, payable] = await Promise.all([
        reports.getProfitAndLoss(window),
        reports.getReceivables(window, to),
        reports.getPayables(window, to),
      ]);
      const salesVal = salesOf(profit);
      return {
        facts: [
          moneyFact("f_sales", "Sales", salesVal),
          moneyFact("f_expenses", "Expenses", profit.totalExpenses),
          moneyFact("f_profit", "Profit", profit.netProfit),
          moneyFact("f_receivable", "Owed to you", receivable.total),
          moneyFact("f_payable", "You owe", payable.total),
        ],
        blocks: [
          figuresBlock("The period in numbers", [
            ...profitFacts(profit),
            moneyFact("owed", "Owed to you", receivable.total),
            moneyFact("owing", "You owe", payable.total),
          ]),
          tableBlock(
            "Financial summary",
            ["Metric", "Amount"],
            [
              [
                textFact("metric", "Metric", "Sales"),
                moneyFact("amount", "Amount", salesVal),
              ],
              [
                textFact("metric", "Metric", "Expenses"),
                moneyFact("amount", "Amount", profit.totalExpenses),
              ],
              [
                textFact("metric", "Metric", "Net Profit"),
                moneyFact("amount", "Amount", profit.netProfit),
              ],
              [
                textFact("metric", "Metric", "Receivables"),
                moneyFact("amount", "Amount", receivable.total),
              ],
              [
                textFact("metric", "Metric", "Payables"),
                moneyFact("amount", "Amount", payable.total),
              ],
            ],
            { reportHref: "/reports/profit-and-loss" },
          ),
          chartBlock("bar", "Financial overview (INR)", "money", [
            { label: "Sales", value: salesVal },
            { label: "Expenses", value: profit.totalExpenses },
            { label: "Profit", value: profit.netProfit },
            { label: "Receivable", value: receivable.total },
            { label: "Payable", value: payable.total },
          ]),
        ],
        sources: [
          sourceFor("Profit and loss", from, to),
          sourceFor("Receivables and payables", from, to),
        ],
      };
    }
    case "get_receivables":
      return outstandingResult(
        await reports.getReceivables(window, to),
        "receivable",
        number(input.limit, 5),
        sourceFor("Receivables", from, to),
      );
    case "get_payables":
      return outstandingResult(
        await reports.getPayables(window, to),
        "payable",
        number(input.limit, 5),
        sourceFor("Payables", from, to),
      );
    case "get_sales": {
      const profit = await reports.getProfitAndLoss(window);
      const entries = await reports.listRecentEntries(window, 200);
      const sales = entries.filter(
        (row) =>
          /sale|invoice/i.test(row.voucherType) && row.status === "posted",
      );
      const draftCountExcluded = entries.filter(
        (row) =>
          /sale|invoice/i.test(row.voucherType) && row.status === "draft",
      ).length;
      const taxableSubtotal = salesOf(profit);
      const grossTotal = sum(sales.map((e) => e.amount));
      const gstDiff = new Decimal(grossTotal || "0").minus(
        taxableSubtotal || "0",
      );
      const gstTotal = (
        gstDiff.isNegative() ? new Decimal(0) : gstDiff
      ).toFixed(2);
      // Headline sales metric uses Gross Total (incl. GST) when posted invoices exist so figures, monthly chart, and invoice register reconcile cleanly (D-13)
      const headlineSales = sales.length > 0 ? grossTotal : taxableSubtotal;

      const fyMonths = [
        { label: "Apr", prefix: "04" },
        { label: "May", prefix: "05" },
        { label: "Jun", prefix: "06" },
        { label: "Jul", prefix: "07" },
        { label: "Aug", prefix: "08" },
        { label: "Sep", prefix: "09" },
        { label: "Oct", prefix: "10" },
        { label: "Nov", prefix: "11" },
        { label: "Dec", prefix: "12" },
        { label: "Jan", prefix: "01" },
        { label: "Feb", prefix: "02" },
        { label: "Mar", prefix: "03" },
      ];

      const monthPoints = fyMonths.map((m) => {
        const inMonth = sales.filter(
          (e) => e.date && e.date.slice(5, 7) === m.prefix,
        );
        const sumVal = sum(inMonth.map((e) => e.amount));
        return {
          label: m.label,
          value: sumVal,
        };
      });

      const partyTotals = new Map<string, Decimal>();
      for (const s of sales) {
        const name = s.partyName ?? "Direct Counter Sales";
        partyTotals.set(
          name,
          (partyTotals.get(name) ?? new Decimal(0)).plus(s.amount || 0),
        );
      }
      let topCustomerName = "Direct Sales";
      let topCustomerAmount = "0.00";
      let maxVal = new Decimal(0);
      for (const [pName, pAmt] of partyTotals.entries()) {
        if (pAmt.gt(maxVal)) {
          maxVal = pAmt;
          topCustomerName = pName;
          topCustomerAmount = pAmt.toFixed(2);
        }
      }

      const blocks: InsightBlock[] = [
        figuresBlock("Sales in this period", [
          moneyFact("sales", "Total Sales (incl. GST)", headlineSales),
          moneyFact("taxable_sales", "Taxable Sales", taxableSubtotal),
          moneyFact("gst_total", "GST Collected", gstTotal),
          countFact("entries", "Posted Invoices", sales.length),
        ]),
        tableBlock(
          "Sales summary",
          ["Measure", "Value"],
          [
            [
              textFact("measure", "Measure", "Total Sales (incl. GST)"),
              moneyFact("val", "Value", headlineSales),
            ],
            [
              textFact("measure", "Measure", "Taxable Subtotal (excl. GST)"),
              moneyFact("val", "Value", taxableSubtotal),
            ],
            [
              textFact("measure", "Measure", "GST Collected"),
              moneyFact("val", "Value", gstTotal),
            ],
            [
              textFact("measure", "Measure", "Posted Invoices"),
              countFact("val", "Value", sales.length),
            ],
            [
              textFact("measure", "Measure", "Drafts Excluded"),
              countFact("val", "Value", draftCountExcluded),
            ],
            [
              textFact("measure", "Measure", "Net Profit"),
              moneyFact("val", "Value", profit.netProfit),
            ],
          ],
          { reportHref: "/reports/profit-and-loss" },
        ),
        chartBlock("bar", "Sales & Profit (INR)", "money", [
          { label: "Gross Sales", value: headlineSales },
          { label: "Taxable Sales", value: taxableSubtotal },
          { label: "Expenses", value: profit.totalExpenses },
          { label: "Net Profit", value: profit.netProfit },
        ]),
        chartBlock(
          "bar",
          "Monthly Sales Trend (INR, incl. GST)",
          "money",
          monthPoints,
        ),
        tableBlock(
          "Sales Invoices",
          ["Invoice #", "Date", "Amount"],
          sales.slice(0, 25).map((e) => [
            {
              ...textFact("number", "Invoice #", e.voucherNumber),
              subLabel: e.partyName ?? "Walk-in / Cash Customer",
            },
            {
              key: "date",
              label: "Date",
              value: formatDdMmYyyy(e.date),
              kind: "date" as const,
            },
            moneyFact("amount", "Amount", e.amount),
          ]),
          {
            hrefs: sales.slice(0, 25).map((e) => `/vouchers/${e.voucherId}`),
            reportHref: "/reports/profit-and-loss",
          },
        ),
      ];

      return {
        facts: [
          moneyFact("f_sales", "Total Sales (incl. GST)", headlineSales),
          moneyFact(
            "f_taxable_sales",
            "Taxable Subtotal (excl. GST)",
            taxableSubtotal,
          ),
          moneyFact("f_gst_total", "GST Collected", gstTotal),
          countFact("f_count", "Posted Invoices", sales.length),
          countFact("f_drafts_excluded", "Drafts Excluded", draftCountExcluded),
          textFact("f_top_party", "Top Customer", topCustomerName),
          moneyFact("f_top_amount", "Top Customer Amount", topCustomerAmount),
          moneyFact("f_net_profit", "Net Profit", profit.netProfit),
        ],
        blocks,
        sources: [sourceFor("Sales register", from, to)],
      };
    }
    case "get_expenses": {
      const profit = await reports.getProfitAndLoss(window);
      const top = topRows(profit.expenses, (row) => row.amount, 1)[0];
      return {
        facts: [
          moneyFact("f_expenses", "Expenses", profit.totalExpenses),
          textFact(
            "f_top_head",
            "Largest head",
            top?.accountName ?? "Nothing recorded",
          ),
          moneyFact("f_top_amount", "Largest amount", top?.amount ?? "0.00"),
        ],
        blocks: profit.expenses.length
          ? [
              tableBlock(
                "Where the money went",
                ["Head", "Amount"],
                topRows(profit.expenses, (row) => row.amount, 10).map((row) => [
                  textFact("head", "Head", row.accountName),
                  moneyFact("amount", "Amount", row.amount),
                ]),
              ),
            ]
          : [],
        sources: [sourceFor("Profit and loss", from, to)],
      };
    }
    case "get_profit_and_loss": {
      const profit = await reports.getProfitAndLoss(window);
      return {
        facts: profitFacts(profit),
        blocks: [figuresBlock("Profit and loss", profitFacts(profit))],
        sources: [sourceFor("Profit and loss", from, to)],
      };
    }
    case "get_balance_sheet": {
      const asOf = iso(input.asOf, to);
      const sheet = await reports.getBalanceSheet(window, asOf);
      return balanceSheetResult(sheet, asOf);
    }
    case "get_ledger": {
      const wanted = text(input.party) || text(input.account);
      if (!wanted) return emptyResult("I need a name to look up a statement.");
      const accounts = await transactions.listAccounts(scope);
      const account = pickBest(accounts, wanted, (row) => row.name);
      if (!account)
        return emptyResult(`I could not find an account called ${wanted}.`);
      const ledger = await reports.getLedger(window, account.id);
      const factList: Fact[] = [
        textFact("f_party", "Account", ledger.accountName),
        moneyFact("f_closing", "Closing balance", ledger.closingBalance),
        textFact("f_side", "Side", ledger.closingBalanceType),
        countFact("f_entries", "Entries", ledger.rows.length),
      ];
      return {
        facts: factList,
        blocks: [figuresBlock(`Statement for ${ledger.accountName}`, factList)],
        sources: [sourceFor("Ledger", from, to)],
        entity: {
          kind: account.isParty ? "party" : "account",
          id: account.id,
          name: account.name,
        },
      };
    }
    case "get_stock_levels": {
      const rows = await valuation.listStockValues(window, { asOf: to });
      const wanted = text(input.item);
      const filtered = wanted
        ? rows.filter((row) =>
            normalise(row.stockItemName).includes(normalise(wanted)),
          )
        : rows;
      if (wanted && filtered.length === 0) {
        return emptyResult(
          `I could not find an item called ${wanted} in stock.`,
        );
      }
      const value = sum(filtered.map((row) => row.value));
      const facts: Fact[] = [
        countFact(
          "f_items",
          "Items",
          filtered.filter((row) => new Decimal(row.quantity).gt(0)).length,
        ),
        moneyFact("f_value", "Stock value", value),
      ];
      return {
        facts,
        blocks: filtered.length
          ? [
              tableBlock(
                "Stock in hand",
                ["Item", "Quantity", "Rate", "Value"],
                filtered.slice(0, 20).map((row) => [
                  textFact("item", "Item", row.stockItemName),
                  {
                    key: "qty",
                    label: "Quantity",
                    value: row.quantity,
                    kind: "quantity",
                  },
                  moneyFact("rate", "Rate", row.valuationRate),
                  moneyFact("value", "Value", row.value),
                ]),
              ),
            ]
          : [],
        sources: [sourceFor("Stock summary", from, to)],
      };
    }
    case "get_low_stock": {
      const allValues = await valuation.listStockValues(window, { asOf: to });
      const configuredRows = allValues.filter(
        (row) => row.reorderLevel !== null,
      );
      const isReorderConfigured = configuredRows.length > 0;
      const lowStockRows = isReorderConfigured
        ? allValues.filter((row) => row.reorderLevel !== null && row.isLowStock)
        : allValues.filter((row) => new Decimal(row.quantity).lte(0));

      const outOfStockCount = allValues.filter((row) =>
        new Decimal(row.quantity).lte(0),
      ).length;
      const names = lowStockRows
        .slice(0, 5)
        .map((row) => row.stockItemName)
        .join(", ");
      const blocks: InsightBlock[] = [];

      if (!isReorderConfigured) {
        blocks.push(
          tableBlock(
            "Out of stock items (No reorder levels configured)",
            ["Item", "In stock", "Reorder level", "Unit"],
            lowStockRows.map((row) => [
              textFact("item", "Item", row.stockItemName),
              {
                key: "qty",
                label: "In stock",
                value: row.quantity,
                kind: "quantity" as const,
              },
              textFact("reorder", "Reorder level", "Not configured"),
              textFact("unit", "Unit", row.unitSymbol ?? "PCS"),
            ]),
            {
              hrefs: lowStockRows.map((row) => `/items/${row.stockItemId}`),
              reportHref: "/items",
            },
          ),
        );
        blocks.push(
          actionCardBlock(
            "Set reorder levels",
            "Configure minimum reorder thresholds on your item catalogue to receive automatic alerts before items run out.",
            "Configure in Items",
            "/items",
          ),
        );
      } else if (lowStockRows.length > 0) {
        blocks.push(
          tableBlock(
            "At or below reorder level",
            ["Item", "In stock", "Reorder level", "Unit"],
            lowStockRows.map((row) => [
              textFact("item", "Item", row.stockItemName),
              {
                key: "qty",
                label: "In stock",
                value: row.quantity,
                kind: "quantity" as const,
              },
              {
                key: "reorder",
                label: "Reorder level",
                value: row.reorderLevel ?? "0",
                kind: "quantity" as const,
              },
              textFact("unit", "Unit", row.unitSymbol ?? "PCS"),
            ]),
            {
              hrefs: lowStockRows.map((row) => `/items/${row.stockItemId}`),
              reportHref: "/items",
            },
          ),
        );
      }

      return {
        facts: [
          countFact("f_count", "Items", lowStockRows.length),
          textFact("f_names", "Items", names || "nothing"),
          countFact("f_out_of_stock", "Out of stock", outOfStockCount),
          countFact(
            "f_reorder_configured",
            "Reorder levels configured",
            configuredRows.length,
          ),
          countFact("f_total_items", "Total catalogue items", allValues.length),
          textFact(
            "f_reorder_status",
            "Reorder status",
            isReorderConfigured
              ? `${configuredRows.length} items configured`
              : "No reorder levels are currently configured",
          ),
        ],
        blocks,
        sources: [sourceFor("Stock summary", from, to)],
      };
    }
    case "find_party": {
      const name = text(input.name);
      const rows = await parties.listParties(scope, { search: name });
      let match = pickBest(rows, name, (row) => row.name);
      if (!match) {
        const alias = await glossary.resolve(scope, "party", name);
        if (alias) {
          const all = await parties.listParties(scope);
          match = all.find((row) => row.accountId === alias.targetId) ?? null;
        }
      }
      if (!match)
        return emptyResult(`I could not find a party called ${name}.`);
      const facts: Fact[] = [
        textFact("f_name", "Party", match.name),
        moneyFact("f_outstanding", "Outstanding", match.outstanding),
        moneyFact("f_overdue", "Overdue", match.overdue),
        textFact("f_gstin", "GSTIN", match.gstin ?? "not recorded"),
      ];
      return {
        facts,
        blocks: [
          figuresBlock(match.name, [
            moneyFact("outstanding", "Outstanding", match.outstanding),
            moneyFact("overdue", "Overdue", match.overdue),
            textFact("gstin", "GSTIN", match.gstin ?? "not recorded"),
          ]),
        ],
        sources: [
          sourceFor(
            match.side === "debtor" ? "Receivables" : "Payables",
            from,
            to,
          ),
        ],
        entity: { kind: "party", id: match.accountId, name: match.name },
      };
    }
    case "find_item": {
      const name = text(input.name);
      const items = await masters.listItems(scope, name);
      let match = pickBest(items, name, (row) => row.name);
      if (!match) {
        const alias = await glossary.resolve(scope, "item", name);
        if (alias) {
          const all = await masters.listItems(scope);
          match = all.find((row) => row.id === alias.targetId) ?? null;
        }
      }
      if (!match)
        return emptyResult(`I could not find an item called ${name}.`);
      const stock = (
        await valuation.listStockValues(window, { asOf: to })
      ).find((row) => row.stockItemId === match.id);
      const facts: Fact[] = [
        textFact("f_name", "Item", match.name),
        {
          key: "f_quantity",
          label: "In stock",
          value: stock?.quantity ?? "0",
          kind: "quantity",
        },
        moneyFact("f_rate", "Average rate", stock?.valuationRate ?? "0.00"),
        moneyFact("f_value", "Stock value", stock?.value ?? "0.00"),
      ];
      return {
        facts,
        blocks: [figuresBlock(match.name, facts)],
        sources: [sourceFor("Stock summary", from, to)],
        entity: { kind: "item", id: match.id, name: match.name },
      };
    }
    case "list_overdue": {
      const side = text(input.side) || "owed_to_us";
      const asOf = iso(input.asOf, to);
      const invoices =
        side === "owed_by_us"
          ? []
          : await reports.listOverdueInvoices(window, 20);
      const payable =
        side === "owed_to_us" ? null : await reports.getPayables(window, asOf);
      const invoiceTotal = sum(invoices.map((row) => row.outstanding));
      const payableRows = (payable?.rows ?? []).filter((row) =>
        new Decimal(row.overdue).gt(0),
      );
      const total =
        side === "owed_to_us"
          ? invoiceTotal
          : side === "owed_by_us"
            ? sum(payableRows.map((row) => row.overdue))
            : new Decimal(invoiceTotal)
                .plus(sum(payableRows.map((row) => row.overdue)))
                .toFixed(2);
      const count =
        side === "owed_to_us"
          ? invoices.length
          : side === "owed_by_us"
            ? payableRows.length
            : invoices.length + payableRows.length;
      const rows: Fact[][] = [
        ...invoices.map((row) => [
          textFact("party", "Party", row.partyName),
          textFact("number", "Bill", row.voucherNumber),
          moneyFact("outstanding", "Outstanding", row.outstanding),
          countFact("days", "Days late", row.daysLate),
        ]),
        ...payableRows.map((row) => [
          textFact("party", "Party", row.partyName),
          textFact("number", "Bills", String(row.openBillCount)),
          moneyFact("outstanding", "Overdue", row.overdue),
          textFact("days", "Days late", "—"),
        ]),
      ];
      return {
        facts: [
          countFact("f_count", "Bills", count),
          moneyFact("f_total", "Total", total),
        ],
        blocks: rows.length
          ? [
              tableBlock(
                "Past due",
                ["Party", "Bill", "Outstanding", "Days late"],
                rows,
              ),
            ]
          : [],
        sources: [sourceFor("Overdue bills", from, to)],
      };
    }
    case "compare_periods": {
      const metric = text(input.metric) || "sales";
      const current = periodScope(
        scope,
        iso(input.currentFrom, from),
        iso(input.currentTo, to),
      );
      const previous = periodScope(
        scope,
        iso(input.previousFrom, from),
        iso(input.previousTo, to),
      );
      const [currentValue, previousValue] = await Promise.all([
        metricValue(reports, current, metric),
        metricValue(reports, previous, metric),
      ]);
      const change = new Decimal(previousValue).eq(0)
        ? "not comparable"
        : `${new Decimal(currentValue).minus(previousValue).div(previousValue).times(100).toFixed(1)}%`;
      return {
        facts: [
          textFact("f_metric", "Measure", metric),
          moneyFact("f_current", "This period", currentValue),
          moneyFact("f_previous", "Previous period", previousValue),
          textFact("f_change", "Change", change),
        ],
        blocks: [
          figuresBlock(`${metric} across two periods`, [
            moneyFact("current", "This period", currentValue),
            moneyFact("previous", "Previous period", previousValue),
            textFact("change", "Change", change),
          ]),
        ],
        sources: [sourceFor(metric, current.period.from, current.period.to)],
      };
    }
    case "portfolio_summary": {
      const companies = await listUserCompanies(scope.userId);
      const companyIds = companies.map((company) => company.companyId);
      const [totals, overlaps] = await Promise.all([
        portfolioTotals(scope.userId, companyIds, from, to),
        findOverlaps(scope.userId, companies, to),
      ]);
      const blocks: InsightBlock[] = [
        figuresBlock("Across your companies", [
          countFact("companies", "Companies", companyIds.length),
          moneyFact("sales", "Sales", totals.sales),
          moneyFact("profit", "Profit", totals.profit),
          moneyFact("receivable", "Owed to you", totals.receivable),
          moneyFact("payable", "You owe", totals.payable),
        ]),
      ];
      if (overlaps.sharedParties.length > 0) {
        blocks.push(
          tableBlock(
            "The same party in more than one company",
            ["Party", "Companies"],
            overlaps.sharedParties.map((entry) => [
              textFact("party", "Party", entry.names.join(" / ")),
              textFact("companies", "Companies", entry.companyNames.join(", ")),
            ]),
          ),
        );
      }
      if (overlaps.interCompany.length > 0) {
        blocks.push(
          tableBlock(
            "Between your own companies",
            ["Owed to", "Owed by", "Amount"],
            overlaps.interCompany.map((entry) => [
              textFact("to", "Owed to", entry.owedTo.name),
              textFact("by", "Owed by", entry.owedBy.name),
              moneyFact("amount", "Amount", entry.amount),
            ]),
          ),
        );
      }
      return {
        facts: [
          countFact("f_companies", "Companies", companyIds.length),
          moneyFact("f_sales", "Sales", totals.sales),
          moneyFact("f_profit", "Profit", totals.profit),
          moneyFact("f_receivable", "Owed to you", totals.receivable),
          moneyFact("f_payable", "You owe", totals.payable),
        ],
        blocks,
        sources: [sourceFor("All companies", from, to, companyIds)],
      };
    }
    case "draft_entry":
    case "create_draft_entry":
      return draftEntry(scope, plan, to);
    case "list_parties": {
      const sideRaw = text(input.side);
      const side =
        sideRaw === "debtor" || sideRaw === "creditor" ? sideRaw : undefined;
      const search = text(input.search);
      const limit = number(input.limit, 15);
      const rows = await parties.listParties(scope, {
        ...(side ? { side } : {}),
        ...(search ? { search } : {}),
      });
      const sorted = topRows(rows, (r) => r.outstanding, limit);
      const top = sorted[0];
      const total = sum(sorted.map((r) => r.outstanding));
      return {
        facts: [
          countFact("f_count", "Parties", sorted.length),
          moneyFact("f_total", "Total outstanding", total),
          textFact("f_top_party", "Top party", top?.name ?? "None"),
          moneyFact("f_top_amount", "Top balance", top?.outstanding ?? "0.00"),
        ],
        blocks: sorted.length
          ? [
              tableBlock(
                "Parties register",
                ["Party", "Role", "Outstanding", "Overdue"],
                sorted.map((r) => [
                  textFact("party", "Party", r.name),
                  textFact(
                    "role",
                    "Role",
                    r.side === "debtor" ? "Customer" : "Supplier",
                  ),
                  moneyFact("outstanding", "Outstanding", r.outstanding),
                  moneyFact("overdue", "Overdue", r.overdue),
                ]),
                {
                  hrefs: sorted.map((r) => `/parties/${r.accountId}`),
                  reportHref: "/parties",
                },
              ),
              chartBlock(
                "bar",
                "Party balances (INR)",
                "money",
                sorted.slice(0, 6).map((r) => ({
                  label: r.name,
                  value: r.outstanding,
                })),
              ),
            ]
          : [],
        sources: [sourceFor("Parties register", from, to)],
      };
    }
    case "get_party_statement": {
      return runCompanyTool(scope, {
        tool: "get_ledger",
        input: { from, to, party: input.party },
      });
    }
    case "list_items": {
      const search = text(input.search);
      const limit = number(input.limit, 20);
      const items = await masters.listItems(scope, search || undefined);
      const stockVals = await valuation.listStockValues(window, { asOf: to });
      const valMap = new Map(stockVals.map((s) => [s.stockItemId, s]));
      const slice = items.slice(0, limit);
      const totalVal = sum(slice.map((i) => valMap.get(i.id)?.value ?? "0.00"));
      return {
        facts: [
          countFact("f_count", "Items", slice.length),
          moneyFact("f_value", "Stock value", totalVal),
        ],
        blocks: slice.length
          ? [
              tableBlock(
                "Items register",
                ["Item", "HSN/SAC", "In stock", "Value"],
                slice.map((i) => {
                  const st = valMap.get(i.id);
                  return [
                    textFact("item", "Item", i.name),
                    textFact("hsn", "HSN/SAC", i.hsnSac ?? "—"),
                    {
                      key: "qty",
                      label: "In stock",
                      value: st?.quantity ?? "0.0000",
                      kind: "quantity" as const,
                    },
                    moneyFact("value", "Value", st?.value ?? "0.00"),
                  ];
                }),
                {
                  hrefs: slice.map((i) => `/items/${i.id}`),
                  reportHref: "/items",
                },
              ),
            ]
          : [],
        sources: [sourceFor("Items register", from, to)],
      };
    }
    case "get_stock_position": {
      if (input.lowOnly) {
        return runCompanyTool(scope, { tool: "get_low_stock", input: {} });
      }
      return runCompanyTool(scope, {
        tool: "get_stock_levels",
        input: { item: input.item },
      });
    }
    case "search_entries": {
      const query = text(input.query).toLowerCase();
      const vType = text(input.voucherType).toLowerCase();
      const limit = number(input.limit, 20);
      const all = await reports.listRecentEntries(window, 100);
      const filtered = all
        .filter((e) => {
          if (vType && !e.voucherType.toLowerCase().includes(vType))
            return false;
          if (
            query &&
            !`${e.voucherNumber} ${e.partyName ?? ""} ${e.voucherType}`
              .toLowerCase()
              .includes(query)
          ) {
            return false;
          }
          return true;
        })
        .slice(0, limit);
      const total = sum(filtered.map((e) => e.amount));
      return {
        facts: [
          countFact("f_count", "Entries", filtered.length),
          moneyFact("f_total", "Total amount", total),
        ],
        blocks: filtered.length
          ? [
              tableBlock(
                "Matching entries",
                ["Date", "Number", "Type", "Party", "Amount"],
                filtered.map((e) => [
                  {
                    key: "date",
                    label: "Date",
                    value: e.date,
                    kind: "date" as const,
                  },
                  textFact("number", "Number", e.voucherNumber),
                  textFact("type", "Type", e.voucherType),
                  textFact("party", "Party", e.partyName ?? "—"),
                  moneyFact("amount", "Amount", e.amount),
                ]),
                {
                  hrefs: filtered.map((e) => `/vouchers/${e.voucherId}`),
                  reportHref: "/vouchers",
                },
              ),
            ]
          : [],
        sources: [sourceFor("Day book", from, to)],
      };
    }
    case "get_entry": {
      const vNum = text(input.voucherNumber).toLowerCase();
      const vId = text(input.voucherId);
      const all = await reports.listRecentEntries(window, 200);
      const found =
        all.find(
          (e) =>
            (vId && e.voucherId === vId) ||
            (vNum && e.voucherNumber.toLowerCase() === vNum),
        ) ?? all[0];
      if (!found)
        return emptyResult("I could not find that entry in your books.");
      const facts: Fact[] = [
        textFact("f_number", "Number", found.voucherNumber),
        textFact("f_type", "Type", found.voucherType),
        textFact("f_party", "Party", found.partyName ?? "General ledger"),
        { key: "f_date", label: "Date", value: found.date, kind: "date" },
        moneyFact("f_amount", "Amount", found.amount),
        textFact("f_status", "Status", found.status),
      ];
      return {
        facts,
        blocks: [figuresBlock(`Entry ${found.voucherNumber}`, facts)],
        sources: [sourceFor("Voucher register", found.date, found.date)],
      };
    }
    case "get_report": {
      const rep = text(input.report) || "profit_and_loss";
      if (rep === "gst_summary" || rep === "gst") {
        return gstSummaryResult(scope, from, to);
      }
      if (rep === "receivables") {
        return runCompanyTool(scope, {
          tool: "get_receivables",
          input: { from, to },
        });
      }
      if (rep === "payables") {
        return runCompanyTool(scope, {
          tool: "get_payables",
          input: { from, to },
        });
      }
      if (rep === "balance_sheet") {
        return runCompanyTool(scope, {
          tool: "get_balance_sheet",
          input: { asOf: to },
        });
      }
      if (rep === "stock_summary") {
        return runCompanyTool(scope, { tool: "get_stock_levels", input: {} });
      }
      if (rep === "trial_balance") {
        const tb = await reports.getTrialBalance(window, to);
        const facts: Fact[] = [
          textFact("f_report", "Report", "Trial Balance"),
          textFact("f_primary_label", "Total Debits", "Total Debits"),
          moneyFact("f_primary", "Total Debits", tb.totalDebit),
          textFact("f_secondary_label", "Total Credits", "Total Credits"),
          moneyFact("f_secondary", "Total Credits", tb.totalCredit),
        ];
        return {
          facts,
          blocks: [
            tableBlock(
              "Trial balance",
              ["Account", "Debit", "Credit"],
              tb.rows
                .slice(0, 20)
                .map((r) => [
                  textFact("account", "Account", r.accountName),
                  moneyFact("debit", "Debit", r.closingDr),
                  moneyFact("credit", "Credit", r.closingCr),
                ]),
              { reportHref: "/reports/trial-balance" },
            ),
          ],
          sources: [sourceFor("Trial balance", from, to)],
        };
      }
      if (rep === "day_book") {
        const entries = await reports.listRecentEntries(window, 30);
        const total = sum(entries.map((e) => e.amount));
        return {
          facts: [
            textFact("f_report", "Report", "Day Book"),
            textFact("f_primary_label", "Entries", "Entries"),
            countFact("f_primary", "Entries", entries.length),
            textFact("f_secondary_label", "Total volume", "Total volume"),
            moneyFact("f_secondary", "Total volume", total),
          ],
          blocks: [
            tableBlock(
              "Day book",
              ["Date", "Number", "Type", "Party", "Amount"],
              entries.slice(0, 20).map((e) => [
                {
                  key: "date",
                  label: "Date",
                  value: e.date,
                  kind: "date" as const,
                },
                textFact("number", "Number", e.voucherNumber),
                textFact("type", "Type", e.voucherType),
                textFact("party", "Party", e.partyName ?? "—"),
                moneyFact("amount", "Amount", e.amount),
              ]),
              {
                hrefs: entries
                  .slice(0, 20)
                  .map((e) => `/vouchers/${e.voucherId}`),
                reportHref: "/reports/day-book",
              },
            ),
          ],
          sources: [sourceFor("Day book", from, to)],
        };
      }
      return runCompanyTool(scope, {
        tool: "get_profit_and_loss",
        input: { from, to },
      });
    }
    case "top_n": {
      const dim = text(input.dimension) || "customers";
      const limit = number(input.limit, 5);
      if (dim === "customers") {
        const rec = await reports.getReceivables(window, to);
        const rows = topRows(rec.rows, (r) => r.totalDue, limit);
        const top = rows[0];
        const total = sum(rows.map((r) => r.totalDue));
        return {
          facts: [
            textFact("f_dimension", "Dimension", "customer"),
            textFact("f_top_name", "Top customer", top?.partyName ?? "None"),
            moneyFact("f_top_value", "Top amount", top?.totalDue ?? "0.00"),
            countFact("f_count", "Count", rows.length),
            moneyFact("f_total", "Total", total),
          ],
          blocks: [
            tableBlock(
              `Top ${rows.length} customers`,
              ["Customer", "Outstanding", "Overdue"],
              rows.map((r) => [
                textFact("party", "Customer", r.partyName),
                moneyFact("total", "Outstanding", r.totalDue),
                moneyFact("overdue", "Overdue", r.overdue),
              ]),
              {
                hrefs: rows.map((r) => `/parties/${r.accountId}`),
                reportHref: "/reports/receivables",
              },
            ),
            chartBlock(
              "bar",
              `Top ${rows.length} customers (INR)`,
              "money",
              rows.map((r) => ({ label: r.partyName, value: r.totalDue })),
            ),
          ],
          sources: [sourceFor("Receivables", from, to)],
        };
      }
      if (dim === "suppliers") {
        const pay = await reports.getPayables(window, to);
        const rows = topRows(pay.rows, (r) => r.totalDue, limit);
        const top = rows[0];
        const total = sum(rows.map((r) => r.totalDue));
        return {
          facts: [
            textFact("f_dimension", "Dimension", "supplier"),
            textFact("f_top_name", "Top supplier", top?.partyName ?? "None"),
            moneyFact("f_top_value", "Top amount", top?.totalDue ?? "0.00"),
            countFact("f_count", "Count", rows.length),
            moneyFact("f_total", "Total", total),
          ],
          blocks: [
            tableBlock(
              `Top ${rows.length} suppliers`,
              ["Supplier", "Payable", "Overdue"],
              rows.map((r) => [
                textFact("party", "Supplier", r.partyName),
                moneyFact("total", "Payable", r.totalDue),
                moneyFact("overdue", "Overdue", r.overdue),
              ]),
              {
                hrefs: rows.map((r) => `/parties/${r.accountId}`),
                reportHref: "/reports/payables",
              },
            ),
            chartBlock(
              "bar",
              `Top ${rows.length} suppliers (INR)`,
              "money",
              rows.map((r) => ({ label: r.partyName, value: r.totalDue })),
            ),
          ],
          sources: [sourceFor("Payables", from, to)],
        };
      }
      if (dim === "expenses") {
        const pnl = await reports.getProfitAndLoss(window);
        const rows = topRows(pnl.expenses, (r) => r.amount, limit);
        const top = rows[0];
        const total = sum(rows.map((r) => r.amount));
        return {
          facts: [
            textFact("f_dimension", "Dimension", "expense head"),
            textFact("f_top_name", "Top expense", top?.accountName ?? "None"),
            moneyFact("f_top_value", "Top amount", top?.amount ?? "0.00"),
            countFact("f_count", "Count", rows.length),
            moneyFact("f_total", "Total", total),
          ],
          blocks: [
            tableBlock(
              `Top ${rows.length} expenses`,
              ["Expense head", "Amount"],
              rows.map((r) => [
                textFact("head", "Expense head", r.accountName),
                moneyFact("amount", "Amount", r.amount),
              ]),
              { reportHref: "/reports/profit-and-loss" },
            ),
            chartBlock(
              "donut",
              `Top ${rows.length} expenses (INR)`,
              "money",
              rows.map((r) => ({ label: r.accountName, value: r.amount })),
            ),
          ],
          sources: [sourceFor("Profit and loss", from, to)],
        };
      }
      if (dim === "products" || dim === "items_by_sales") {
        const soldItems = await queryTopSellingItems(window, limit);
        const top = soldItems[0];
        const total = sum(soldItems.map((r) => r.netSalesAmount));
        return {
          facts: [
            textFact("f_dimension", "Dimension", "best-selling product"),
            textFact(
              "f_top_name",
              "Best-selling product",
              top?.stockItemName ?? "No product sales found",
            ),
            moneyFact(
              "f_top_value",
              "Top product sales",
              top?.netSalesAmount ?? "0.00",
            ),
            countFact("f_count", "Products sold", soldItems.length),
            moneyFact("f_total", "Total sales", total),
          ],
          blocks:
            soldItems.length === 0
              ? []
              : [
                  tableBlock(
                    `Top ${soldItems.length} best-selling products`,
                    ["Product", "Qty sold", "Invoices", "Net sales"],
                    soldItems.map((r) => [
                      textFact("product", "Product", r.stockItemName),
                      {
                        key: "qty",
                        label: "Qty sold",
                        value: `${r.quantitySold}${r.unitSymbol ? ` ${r.unitSymbol}` : ""}`,
                        kind: "quantity" as const,
                      },
                      countFact("invoices", "Invoices", r.invoiceCount),
                      moneyFact("sales", "Net sales", r.netSalesAmount),
                    ]),
                    {
                      hrefs: soldItems.map((r) =>
                        r.stockItemId ? `/items/${r.stockItemId}` : "/items",
                      ),
                      reportHref: "/items",
                    },
                  ),
                  chartBlock(
                    "bar",
                    `Top ${soldItems.length} products by sales (INR)`,
                    "money",
                    soldItems.map((r) => ({
                      label: r.stockItemName,
                      value: r.netSalesAmount,
                    })),
                  ),
                ],
          sources: [sourceFor("Sales item lines", from, to)],
        };
      }
      // dimension === "items" (ranked by closing stock value)
      const stockVals = await valuation.listStockValues(window, { asOf: to });
      const rows = topRows(stockVals, (r) => r.value, limit);
      const top = rows[0];
      const total = sum(rows.map((r) => r.value));
      return {
        facts: [
          textFact("f_dimension", "Dimension", "item"),
          textFact("f_top_name", "Top item", top?.stockItemName ?? "None"),
          moneyFact("f_top_value", "Top value", top?.value ?? "0.00"),
          countFact("f_count", "Count", rows.length),
          moneyFact("f_total", "Total", total),
        ],
        blocks: [
          tableBlock(
            `Top ${rows.length} items by stock value`,
            ["Item", "Quantity", "Rate", "Value"],
            rows.map((r) => [
              textFact("item", "Item", r.stockItemName),
              {
                key: "qty",
                label: "Quantity",
                value: r.quantity,
                kind: "quantity" as const,
              },
              moneyFact("rate", "Rate", r.valuationRate),
              moneyFact("value", "Value", r.value),
            ]),
            {
              hrefs: rows.map((r) => `/items/${r.stockItemId}`),
              reportHref: "/reports/stock-summary",
            },
          ),
          chartBlock(
            "bar",
            `Top ${rows.length} items (INR)`,
            "money",
            rows.map((r) => ({ label: r.stockItemName, value: r.value })),
          ),
        ],
        sources: [sourceFor("Stock summary", from, to)],
      };
    }
    case "find_anomalies": {
      const [partyRows, stockVals, entries] = await Promise.all([
        parties.listParties(scope),
        valuation.listStockValues(window, { asOf: to }),
        reports.listRecentEntries(window, 200),
      ]);
      const findings: {
        kind: string;
        detail: string;
        amount: string;
        href?: string;
      }[] = [];

      // 1. Negative stock values
      for (const s of stockVals) {
        if (new Decimal(s.value).lt(0) || new Decimal(s.quantity).lt(0)) {
          findings.push({
            kind: "Negative stock",
            detail: `${s.stockItemName} (${s.quantity})`,
            amount: s.value,
            href: `/items/${s.stockItemId}`,
          });
        }
      }
      // 2. Duplicate reference / voucher numbers
      const seenRef = new Map<string, string>();
      for (const e of entries) {
        const key = `${e.voucherType}:${e.voucherNumber}`;
        if (seenRef.has(key)) {
          findings.push({
            kind: "Duplicate number",
            detail: `${e.voucherNumber} (${e.partyName ?? e.voucherType})`,
            amount: e.amount,
            href: `/vouchers/${e.voucherId}`,
          });
        } else {
          seenRef.set(key, e.voucherId);
        }
      }
      // 3. High-balance parties missing GSTIN
      for (const p of partyRows) {
        if (!p.gstin && new Decimal(p.outstanding).gt(50000)) {
          findings.push({
            kind: "Missing GSTIN",
            detail: `${p.name} (balance > 50,000 without GSTIN)`,
            amount: p.outstanding,
            href: `/parties/${p.accountId}`,
          });
        }
      }

      const summary =
        findings.length === 0
          ? "no duplicate invoices, negative stock or high-balance missing GSTINs"
          : findings
              .slice(0, 3)
              .map((f) => `${f.kind}: ${f.detail}`)
              .join("; ");
      return {
        facts: [
          countFact("f_count", "Anomalies", findings.length),
          textFact("f_summary", "Summary", summary),
        ],
        blocks: findings.length
          ? [
              tableBlock(
                "Anomalies detected in books",
                ["Anomaly", "Record", "Amount"],
                findings
                  .slice(0, 20)
                  .map((f) => [
                    textFact("kind", "Anomaly", f.kind),
                    textFact("detail", "Record", f.detail),
                    moneyFact("amount", "Amount", f.amount),
                  ]),
                { hrefs: findings.slice(0, 20).map((f) => f.href) },
              ),
            ]
          : [],
        sources: [
          sourceFor("Voucher register", from, to),
          sourceFor("Stock summary", from, to),
        ],
      };
    }
    case "prepare_reminder_draft": {
      const wantedParty = text(input.party);
      const channel = (text(input.channel) || "whatsapp") as
        "whatsapp" | "email" | "sms";
      const partyRows = await parties.listParties(scope, {
        search: wantedParty,
      });
      const party = pickBest(partyRows, wantedParty, (r) => r.name);
      if (!party) {
        return emptyResult(`I could not find a party called ${wantedParty}.`);
      }
      const saved = await parties.createReminderDraft(scope, {
        partyAccountId: party.accountId,
        channel,
        subject: `Payment reminder — ${party.name}`,
        body: `Dear ${party.contactPerson ?? party.name}, our records show INR ${party.outstanding} is outstanding. Kindly arrange settlement at your convenience.`,
      });
      return {
        facts: [
          textFact("f_party", "Party", party.name),
          moneyFact("f_amount", "Amount", party.outstanding),
          textFact("f_channel", "Channel", channel),
        ],
        blocks: [
          figuresBlock("Payment reminder draft (not sent)", [
            textFact("party", "Customer", party.name),
            moneyFact("amount", "Outstanding", party.outstanding),
            textFact("channel", "Channel", channel),
          ]),
        ],
        sources: [sourceFor("Receivables", from, to)],
        entity: { kind: "party", id: party.accountId, name: party.name },
        draft: {
          voucherId: saved.id,
        },
      };
    }
    case "explain_figure": {
      const fig = text(input.figure) || "sales";
      const entries = await reports.listRecentEntries(window, 100);
      const matching = entries.filter((e) => {
        if (e.status !== "posted") return false;
        if (fig === "sales") return /sale|invoice/i.test(e.voucherType);
        if (fig === "expenses")
          return /purchase|payment|expense/i.test(e.voucherType);
        return true;
      });
      const sorted = topRows(matching, (e) => e.amount, 15);
      const total = sum(matching.map((e) => e.amount));
      const top = sorted[0];
      return {
        facts: [
          textFact("f_figure", "Figure", fig),
          moneyFact("f_total", "Total", total),
          countFact("f_count", "Entries", matching.length),
          textFact(
            "f_top_number",
            "Largest entry",
            top?.voucherNumber ?? "None",
          ),
          moneyFact("f_top_amount", "Largest amount", top?.amount ?? "0.00"),
        ],
        blocks: sorted.length
          ? [
              tableBlock(
                `Entries behind ${fig}`,
                ["Date", "Number", "Party", "Amount"],
                sorted.map((e) => [
                  {
                    key: "date",
                    label: "Date",
                    value: formatDdMmYyyy(e.date),
                    kind: "date" as const,
                  },
                  textFact("number", "Number", e.voucherNumber),
                  textFact("party", "Party", e.partyName ?? "—"),
                  moneyFact("amount", "Amount", e.amount),
                ]),
                {
                  hrefs: sorted.map((e) => `/vouchers/${e.voucherId}`),
                  reportHref: "/vouchers",
                },
              ),
            ]
          : [],
        sources: [sourceFor("Voucher register", from, to)],
      };
    }
    case "run_query": {
      const view = text(input.view);
      const permittedViews = [
        "v_sales_summary",
        "v_receivables_ageing",
        "v_stock_valuation",
        "v_ledger_balances",
      ];
      if (!permittedViews.includes(view)) {
        return emptyResult(
          `Refused: View "${view}" is not permitted. Permitted views are: ${permittedViews.join(", ")}.`,
        );
      }
      if (view === "v_sales_summary") {
        const entries = await reports.listRecentEntries(window, 100);
        const sales = entries.filter(
          (row) =>
            /sale|invoice/i.test(row.voucherType) && row.status === "posted",
        );
        const total = sum(sales.map((s) => s.amount));
        return {
          facts: [
            textFact("f_view", "View", view),
            countFact("f_count", "Records", sales.length),
            moneyFact("f_total", "Total sales", total),
          ],
          blocks: [
            tableBlock(
              "Sales Summary Query",
              ["Date", "Invoice", "Party", "Amount"],
              sales.slice(0, 25).map((s) => [
                {
                  key: "date",
                  label: "Date",
                  value: formatDdMmYyyy(s.date),
                  kind: "date" as const,
                },
                textFact("inv", "Invoice", s.voucherNumber),
                textFact("party", "Party", s.partyName ?? "—"),
                moneyFact("amt", "Amount", s.amount),
              ]),
            ),
          ],
          sources: [sourceFor("Sales register view", from, to)],
        };
      } else if (view === "v_receivables_ageing") {
        const rec = await reports.getReceivables(window, to);
        return {
          facts: [
            textFact("f_view", "View", view),
            countFact("f_count", "Debtors", rec.rows.length),
            moneyFact("f_total", "Total outstanding", rec.total),
          ],
          blocks: [
            tableBlock(
              "Receivables Ageing Query",
              [
                "Customer",
                "1-30 Days",
                "31-60 Days",
                "61-90 Days",
                "90+ Days",
                "Total",
              ],
              rec.rows
                .slice(0, 25)
                .map((r) => [
                  textFact("party", "Customer", r.partyName),
                  moneyFact("b0", "1-30", r.buckets.days_1_30 ?? "0.00"),
                  moneyFact("b31", "31-60", r.buckets.days_31_60 ?? "0.00"),
                  moneyFact("b61", "61-90", r.buckets.days_61_90 ?? "0.00"),
                  moneyFact("b90", "90+", r.buckets.over_90 ?? "0.00"),
                  moneyFact("tot", "Total", r.totalDue),
                ]),
            ),
          ],
          sources: [sourceFor("Receivables ageing view", from, to)],
        };
      } else if (view === "v_stock_valuation") {
        const items = await valuation.listStockValues(window, { asOf: to });
        const totalVal = sum(items.map((i) => i.value));
        return {
          facts: [
            textFact("f_view", "View", view),
            countFact("f_count", "Items", items.length),
            moneyFact("f_total", "Total valuation", totalVal),
          ],
          blocks: [
            tableBlock(
              "Stock Valuation Query",
              ["Item", "Quantity", "Rate", "Value"],
              items.slice(0, 25).map((i) => [
                textFact("item", "Item", i.stockItemName),
                {
                  key: "qty",
                  label: "Quantity",
                  value: i.quantity,
                  kind: "quantity" as const,
                },
                moneyFact("rate", "Rate", i.valuationRate),
                moneyFact("val", "Value", i.value),
              ]),
            ),
          ],
          sources: [sourceFor("Stock valuation view", from, to)],
        };
      } else {
        const bs = await reports.getBalanceSheet(window, to);
        const combined = [...(bs.assets ?? []), ...(bs.liabilities ?? [])];
        return {
          facts: [
            textFact("f_view", "View", view),
            countFact("f_count", "Accounts", combined.length),
            moneyFact("f_total", "Total Assets", bs.totalAssets),
          ],
          blocks: [
            tableBlock(
              "Ledger Balances Query",
              ["Account", "Balance"],
              combined
                .slice(0, 25)
                .map((a) => [
                  textFact("acc", "Account", a.accountName),
                  moneyFact("bal", "Balance", a.amount),
                ]),
            ),
          ],
          sources: [sourceFor("Balance sheet view", from, to)],
        };
      }
    }
    case "query_metrics": {
      const metric = text(input.metric) || "sales";
      const _dimension = text(input.dimension) || "none";
      const limit = number(input.limit, 10);

      if (metric === "sales") {
        const profit = await reports.getProfitAndLoss(window);
        const entries = await reports.listRecentEntries(window, 500);
        const sales = entries.filter(
          (row) =>
            /sale|invoice/i.test(row.voucherType) && row.status === "posted",
        );
        const salesTotal = salesOf(profit);

        const partyTotals = new Map<string, Decimal>();
        for (const s of sales) {
          const name = s.partyName ?? "Direct Counter Sales";
          partyTotals.set(
            name,
            (partyTotals.get(name) ?? new Decimal(0)).plus(s.amount || 0),
          );
        }

        const sortedParties = [...partyTotals.entries()]
          .sort((a, b) => b[1].comparedTo(a[1]))
          .slice(0, limit);

        const topParty = sortedParties[0] ?? [
          "Direct Counter Sales",
          new Decimal(0),
        ];

        const points = sortedParties.map(([name, amt]) => ({
          label: name,
          value: amt.toFixed(2),
        }));

        const facts: Fact[] = [
          textFact("f_metric_label", "Metric", "Sales"),
          moneyFact("f_total", "Total Sales", salesTotal),
          countFact("f_count", "Posted Invoices", sales.length),
          textFact("f_top_label", "Top Contributor", topParty[0]),
          moneyFact("f_top_amount", "Top Amount", topParty[1].toFixed(2)),
        ];

        return {
          facts,
          blocks: [
            figuresBlock("Sales Metrics", facts),
            ...(points.length > 0
              ? [
                  chartBlock(
                    "bar",
                    "Sales Breakdown by Party (INR)",
                    "money",
                    points,
                  ),
                ]
              : []),
            tableBlock(
              "Sales by Party",
              ["Party", "Total Amount"],
              sortedParties.map(([name, amt]) => [
                textFact("party", "Party", name),
                moneyFact("amount", "Total", amt.toFixed(2)),
              ]),
              { reportHref: "/reports/profit-and-loss" },
            ),
          ],
          sources: [sourceFor("Sales metrics", from, to)],
        };
      } else if (metric === "receivables") {
        return outstandingResult(
          await reports.getReceivables(window, to),
          "receivable",
          limit,
          sourceFor("Receivables metrics", from, to),
        );
      } else if (metric === "payables") {
        return outstandingResult(
          await reports.getPayables(window, to),
          "payable",
          limit,
          sourceFor("Payables metrics", from, to),
        );
      } else if (metric === "expenses") {
        const profit = await reports.getProfitAndLoss(window);
        const expenses = profit.expenses ?? [];
        const topExpense = expenses[0];
        const facts: Fact[] = [
          textFact("f_metric_label", "Metric", "Expenses"),
          moneyFact("f_total", "Total Expenses", profit.totalExpenses),
          countFact("f_count", "Expense Heads", expenses.length),
          textFact(
            "f_top_label",
            "Largest Head",
            topExpense?.accountName ?? "None",
          ),
          moneyFact(
            "f_top_amount",
            "Largest Head Amount",
            topExpense?.amount ?? "0.00",
          ),
        ];
        return {
          facts,
          blocks: [
            figuresBlock("Expense Metrics", facts),
            chartBlock(
              "donut",
              "Expenses by Account Head (INR)",
              "money",
              expenses
                .slice(0, 8)
                .map((e) => ({ label: e.accountName, value: e.amount })),
            ),
            tableBlock(
              "Expense Heads",
              ["Account", "Amount"],
              expenses.map((e) => [
                textFact("acc", "Account", e.accountName),
                moneyFact("amt", "Amount", e.amount),
              ]),
              { reportHref: "/reports/profit-and-loss" },
            ),
          ],
          sources: [sourceFor("Expense metrics", from, to)],
        };
      } else if (metric === "gross_margin") {
        const profit = await reports.getProfitAndLoss(window);
        const sales = salesOf(profit);
        const margin = new Decimal(sales)
          .minus(profit.totalExpenses)
          .toFixed(2);
        const facts: Fact[] = [
          textFact("f_metric_label", "Metric", "Gross Margin"),
          moneyFact("f_total", "Net Operating Profit", margin),
          countFact(
            "f_count",
            "Revenue Accounts",
            (profit.income ?? []).length,
          ),
          textFact("f_top_label", "Total Sales", sales),
          moneyFact("f_top_amount", "Total Expenses", profit.totalExpenses),
        ];
        return {
          facts,
          blocks: [
            kpiBlock("Gross Margin", margin, { period: `${from} to ${to}` }),
            figuresBlock("Margin Breakdown", facts),
            tableBlock(
              "Operating Summary",
              ["Item", "Amount"],
              [
                [
                  textFact("lbl", "Item", "Total Inflow / Sales"),
                  moneyFact("amt", "Amount", sales),
                ],
                [
                  textFact("lbl", "Item", "Total Outflow / Expenses"),
                  moneyFact("amt", "Amount", profit.totalExpenses),
                ],
                [
                  textFact("lbl", "Item", "Net Margin"),
                  moneyFact("amt", "Amount", margin),
                ],
              ],
              { reportHref: "/reports/profit-and-loss" },
            ),
          ],
          sources: [sourceFor("Profit and loss", from, to)],
        };
      } else if (metric === "gst_collected" || metric === "gst_payable") {
        return gstSummaryResult(scope, from, to);
      } else {
        // Default to summary
        const [profit, receivable, payable] = await Promise.all([
          reports.getProfitAndLoss(window),
          reports.getReceivables(window, to),
          reports.getPayables(window, to),
        ]);
        const salesVal = salesOf(profit);
        const facts: Fact[] = [
          textFact("f_metric_label", "Metric", "Summary"),
          moneyFact("f_total", "Sales", salesVal),
          countFact("f_count", "Receivables", receivable.rows.length),
          textFact("f_top_label", "Payables", payable.total),
          moneyFact("f_top_amount", "Profit", profit.netProfit),
        ];
        return {
          facts,
          blocks: [figuresBlock("Business Metrics", facts)],
          sources: [sourceFor("Financial metrics", from, to)],
        };
      }
    }
    case "find_entities": {
      const q = text(input.query);
      const entityType = text(input.entityType) || "all";
      const limit = number(input.limit, 10);

      const candidates: Array<{
        id: string;
        name: string;
        kind: "party" | "item" | "account";
      }> = [];

      if (entityType === "all" || entityType === "party") {
        const partyRows = await parties.listParties(scope, { search: q });
        for (const p of partyRows) {
          candidates.push({ id: p.accountId, name: p.name, kind: "party" });
        }
      }

      if (entityType === "all" || entityType === "item") {
        const itemRows = await masters.listItems(scope, q);
        for (const it of itemRows) {
          candidates.push({ id: it.id, name: it.name, kind: "item" });
        }
      }

      if (entityType === "all" || entityType === "account") {
        const accRows = await transactions.listAccounts(scope);
        for (const a of accRows) {
          if (q && !a.name.toLowerCase().includes(q.toLowerCase())) continue;
          candidates.push({ id: a.id, name: a.name, kind: "account" });
        }
      }

      const resolution = resolveEntity(q, candidates);
      const matchedList = resolution.candidates.slice(0, limit);

      const facts: Fact[] = [
        countFact("f_count", "Matches", matchedList.length),
        textFact("f_kind", "Type", entityType),
        textFact(
          "f_names",
          "Found",
          matchedList.map((m) => m.name).join(", ") || "None",
        ),
      ];

      const hrefs = matchedList.map((m) =>
        m.kind === "party"
          ? `/parties/${m.id}`
          : m.kind === "item"
            ? "/stock"
            : `/accounts/${m.id}`,
      );

      return {
        facts,
        blocks: [
          tableBlock(
            `Entities matching "${q}"`,
            ["Name", "Type", "Similarity"],
            matchedList.map((m) => [
              textFact("name", "Name", m.name),
              textFact("type", "Type", m.kind.toUpperCase()),
              textFact("score", "Score", `${Math.round(m.score * 100)}%`),
            ]),
            { hrefs },
          ),
        ],
        sources: [sourceFor("Entity Directory", from, to)],
        entity: matchedList[0]
          ? {
              kind: matchedList[0].kind,
              id: matchedList[0].id,
              name: matchedList[0].name,
            }
          : undefined,
      };
    }
    case "get_record": {
      const recordType = text(input.recordType) || "voucher";
      const id = text(input.id);
      const identifier = text(input.numberOrName) || id;

      if (recordType === "voucher") {
        const entries = await reports.listRecentEntries(window, 500);
        const voucher = entries.find(
          (e) =>
            e.voucherId === id ||
            e.voucherNumber.toLowerCase() === identifier.toLowerCase(),
        );
        if (!voucher) {
          return emptyResult(`Could not find voucher ${identifier}.`);
        }
        const facts: Fact[] = [
          textFact("f_identifier", "Voucher #", voucher.voucherNumber),
          textFact("f_kind", "Type", voucher.voucherType.toUpperCase()),
          textFact(
            "f_summary",
            "Summary",
            `${voucher.partyName || "Counter"} · ${voucher.amount} · ${voucher.status}`,
          ),
        ];
        return {
          facts,
          blocks: [
            figuresBlock(`Voucher Details: ${voucher.voucherNumber}`, [
              textFact("number", "Voucher #", voucher.voucherNumber),
              textFact("type", "Type", voucher.voucherType),
              textFact("party", "Party", voucher.partyName || "—"),
              textFact("date", "Date", formatDdMmYyyy(voucher.date)),
              moneyFact("amount", "Total Amount", voucher.amount),
              textFact("status", "Status", voucher.status),
            ]),
            actionCardBlock(
              `View Voucher ${voucher.voucherNumber}`,
              `Open voucher details, line items, and print tax invoice.`,
              "Open Voucher",
              `/vouchers/${voucher.voucherId}`,
            ),
          ],
          sources: [sourceFor("Voucher register", voucher.date, voucher.date)],
        };
      } else if (recordType === "party") {
        const partyRows = await parties.listParties(scope, {
          search: identifier,
        });
        const party =
          partyRows.find(
            (p) =>
              p.accountId === id ||
              p.name.toLowerCase() === identifier.toLowerCase(),
          ) ?? partyRows[0];
        if (!party) return emptyResult(`Party ${identifier} not found.`);

        const facts: Fact[] = [
          textFact("f_identifier", "Party", party.name),
          textFact(
            "f_kind",
            "Type",
            party.side === "debtor" ? "Customer" : "Supplier",
          ),
          textFact(
            "f_summary",
            "Summary",
            `Outstanding: ${party.outstanding} · GSTIN: ${party.gstin || "Unregistered"}`,
          ),
        ];

        return {
          facts,
          blocks: [
            figuresBlock(`Party: ${party.name}`, [
              textFact("name", "Party Name", party.name),
              textFact(
                "type",
                "Side",
                party.side === "debtor" ? "Customer" : "Supplier",
              ),
              moneyFact("due", "Outstanding", party.outstanding),
              textFact("gstin", "GSTIN", party.gstin || "None"),
              textFact("state", "State", party.stateCode || "—"),
            ]),
            actionCardBlock(
              `View Ledger for ${party.name}`,
              `View statement of account, open bills, and payment history.`,
              "View Party",
              `/parties/${party.accountId}`,
            ),
          ],
          sources: [sourceFor("Party master", from, to)],
          entity: { kind: "party", id: party.accountId, name: party.name },
        };
      } else {
        const items = await masters.listItems(scope, identifier);
        const item = items[0];
        if (!item) return emptyResult(`Item ${identifier} not found.`);
        const facts: Fact[] = [
          textFact("f_identifier", "Item", item.name),
          textFact("f_kind", "Type", "STOCK ITEM"),
          textFact(
            "f_summary",
            "Summary",
            `HSN: ${item.hsnSac || "—"} · Rate: ${item.sellingPrice || "0.00"}`,
          ),
        ];
        return {
          facts,
          blocks: [
            figuresBlock(`Item: ${item.name}`, [
              textFact("name", "Item", item.name),
              textFact("hsn", "HSN/SAC", item.hsnSac || "—"),
              moneyFact("rate", "Selling Price", item.sellingPrice || "0.00"),
              countFact(
                "stock",
                "Current Stock",
                Number(item.openingQuantity || 0),
              ),
            ]),
            actionCardBlock(
              `Manage Item ${item.name}`,
              `Inspect stock movements, valuation batches, and reorder levels.`,
              "Open Stock Item",
              `/stock`,
            ),
          ],
          sources: [sourceFor("Stock catalogue", from, to)],
          entity: { kind: "item", id: item.id, name: item.name },
        };
      }
    }
    case "list_records": {
      const recordType = text(input.recordType) || "vouchers";
      const limit = number(input.limit, 20);

      if (recordType === "vouchers") {
        const entries = await reports.listRecentEntries(window, limit);
        const facts: Fact[] = [
          countFact("f_count", "Entries", entries.length),
          textFact("f_kind", "Record", "Vouchers"),
          moneyFact("f_total", "Total Sum", sum(entries.map((e) => e.amount))),
        ];
        return {
          facts,
          blocks: [
            tableBlock(
              "Recent Vouchers",
              ["Date", "Voucher #", "Type", "Party", "Amount"],
              entries.map((e) => [
                {
                  key: "dt",
                  label: "Date",
                  value: formatDdMmYyyy(e.date),
                  kind: "date" as const,
                },
                textFact("num", "Voucher #", e.voucherNumber),
                textFact("typ", "Type", e.voucherType),
                textFact("pty", "Party", e.partyName || "—"),
                moneyFact("amt", "Amount", e.amount),
              ]),
              {
                hrefs: entries.map((e) => `/vouchers/${e.voucherId}`),
              },
            ),
          ],
          sources: [sourceFor("Voucher journal", from, to)],
        };
      } else if (recordType === "parties") {
        const allParties = await parties.listParties(scope);
        const partyRows = allParties.slice(0, limit);
        const facts: Fact[] = [
          countFact("f_count", "Parties", partyRows.length),
          textFact("f_kind", "Record", "Parties"),
          moneyFact(
            "f_total",
            "Total Balance",
            sum(partyRows.map((p) => p.outstanding)),
          ),
        ];
        return {
          facts,
          blocks: [
            tableBlock(
              "Party Directory",
              ["Party Name", "Side", "GSTIN", "Balance"],
              partyRows.map((p) => [
                textFact("name", "Party", p.name),
                textFact(
                  "side",
                  "Side",
                  p.side === "debtor" ? "Customer" : "Supplier",
                ),
                textFact("gst", "GSTIN", p.gstin || "—"),
                moneyFact("bal", "Balance", p.outstanding),
              ]),
              {
                hrefs: partyRows.map((p) => `/parties/${p.accountId}`),
              },
            ),
          ],
          sources: [sourceFor("Party register", from, to)],
        };
      } else {
        const items = await masters.listItems(scope);
        const facts: Fact[] = [
          countFact("f_count", "Items", items.length),
          textFact("f_kind", "Record", "Stock Items"),
          moneyFact("f_total", "Total Items", String(items.length)),
        ];
        return {
          facts,
          blocks: [
            tableBlock(
              "Items Catalogue",
              ["Item Name", "HSN", "Rate", "Stock"],
              items
                .slice(0, limit)
                .map((it) => [
                  textFact("name", "Item", it.name),
                  textFact("hsn", "HSN", it.hsnSac || "—"),
                  moneyFact("rate", "Rate", it.sellingPrice || "0.00"),
                  countFact("qty", "Stock", Number(it.openingQuantity || 0)),
                ]),
              { reportHref: "/stock" },
            ),
          ],
          sources: [sourceFor("Stock catalogue", from, to)],
        };
      }
    }
    case "draft_voucher": {
      const draftResult = await draftEntry(scope, plan, to);
      const draftId = draftResult.draft?.voucherId ?? "";
      const kind = text(input.kind) || "sale";
      const party = text(input.party) || "Customer";
      const amtFact =
        draftResult.facts.find((f) => f.key === "f_amount")?.value ?? "0.00";

      draftResult.blocks.unshift(
        draftCardBlock(
          "voucher",
          {
            kind,
            party,
            amount: amtFact,
            voucherId: draftId,
            items: input.items,
          },
          `/vouchers/${draftId}`,
          ["approve", "edit", "discard"],
        ),
      );

      return draftResult;
    }
    case "draft_item": {
      const name = text(input.name);
      const sku = text(input.sku) || "AUTO";
      const hsn =
        text(input.hsnSac) ||
        (name.toLowerCase().includes("pump") ? "8413" : "8413");
      const rate = text(input.igstRate) || "18";
      const selling = text(input.standardSellingPrice) || "0.00";

      const facts: Fact[] = [
        textFact("f_name", "Item Name", name),
        textFact("f_hsn", "HSN/SAC", hsn),
        textFact("f_rate", "GST Rate", `${rate}%`),
      ];

      return {
        facts,
        blocks: [
          draftCardBlock(
            "item",
            {
              name,
              sku,
              hsnSac: hsn,
              igstRate: rate,
              standardSellingPrice: selling,
            },
            `/stock?draft=item&name=${encodeURIComponent(name)}`,
            ["approve", "edit", "discard"],
          ),
          figuresBlock("Draft Item Master", [
            textFact("name", "Name", name),
            textFact("sku", "SKU", sku),
            textFact("hsn", "HSN", hsn),
            textFact("gst", "GST Rate", `${rate}%`),
            moneyFact("selling", "Selling Price", selling),
          ]),
        ],
        sources: [sourceFor("Draft item master", to, to)],
      };
    }
    case "draft_party": {
      const name = text(input.name);
      const side = text(input.side) || "debtor";
      const gstin = text(input.gstin) || "";
      const stateCode = text(input.stateCode) || "27";

      const facts: Fact[] = [
        textFact("f_name", "Party Name", name),
        textFact("f_side", "Side", side === "debtor" ? "Customer" : "Supplier"),
      ];

      return {
        facts,
        blocks: [
          draftCardBlock(
            "party",
            { name, side, gstin, stateCode },
            `/parties?draft=party&name=${encodeURIComponent(name)}`,
            ["approve", "edit", "discard"],
          ),
          figuresBlock("Draft Party Master", [
            textFact("name", "Name", name),
            textFact(
              "side",
              "Type",
              side === "debtor" ? "Customer" : "Supplier",
            ),
            textFact("gstin", "GSTIN", gstin || "Unregistered"),
            textFact("state", "State Code", stateCode),
          ]),
        ],
        sources: [sourceFor("Draft party master", to, to)],
      };
    }
    case "get_business_snapshot": {
      const [profit, receivable, payable, gstRes, stockRows] =
        await Promise.all([
          reports.getProfitAndLoss(window),
          reports.getReceivables(window, to),
          reports.getPayables(window, to),
          gstSummaryResult(scope, from, to).catch(() => null),
          valuation.listStockValues(window, { asOf: to }).catch(() => []),
        ]);
      const salesVal = salesOf(profit);
      const gstPayableVal =
        gstRes?.facts.find((f) => f.key === "f_net_payable")?.value ?? "0.00";
      const lowStockCount = stockRows.filter(
        (r) => r.isLowStock || new Decimal(r.quantity || 0).lte(0),
      ).length;

      const kpiTotals: Fact[] = [
        moneyFact("f_sales", "Sales", salesVal),
        moneyFact("f_expenses", "Expenses", profit.totalExpenses),
        moneyFact("f_profit", "Net Profit", profit.netProfit),
        moneyFact("f_receivable", "Receivables", receivable.total),
        moneyFact("f_payable", "Payables", payable.total),
        moneyFact("f_gst", "Net GST Payable", gstPayableVal),
        countFact("f_low_stock", "Low/Zero Stock SKUs", lowStockCount),
      ];

      return sanitizeForAssistant({
        facts: kpiTotals,
        blocks: [
          {
            kind: "report",
            title: "Business Snapshot",
            summary: `Period ${formatDdMmYyyy(from)} to ${formatDdMmYyyy(to)}`,
            periodLabel: `${formatDdMmYyyy(from)} – ${formatDdMmYyyy(to)}`,
            totals: kpiTotals.slice(0, 4),
            link: "/dashboard",
            columns: ["Metric", "Value"],
            rows: [
              { Metric: "Sales", Value: formatInrString(salesVal) },
              {
                Metric: "Expenses",
                Value: formatInrString(profit.totalExpenses),
              },
              {
                Metric: "Net Profit",
                Value: formatInrString(profit.netProfit),
              },
              {
                Metric: "Receivables (Owed to you)",
                Value: formatInrString(receivable.total),
              },
              {
                Metric: "Payables (You owe)",
                Value: formatInrString(payable.total),
              },
              {
                Metric: "Net GST Payable",
                Value: formatInrString(gstPayableVal),
              },
              { Metric: "Low/Zero Stock SKUs", Value: String(lowStockCount) },
            ],
            chart: {
              type: "bar",
              title: "Business Snapshot (INR)",
              points: [
                { label: "Sales", value: salesVal },
                { label: "Expenses", value: profit.totalExpenses },
                { label: "Profit", value: profit.netProfit },
                { label: "Receivables", value: receivable.total },
                { label: "Payables", value: payable.total },
              ],
            },
          },
        ],
        sources: [
          sourceFor("Profit & Loss", from, to),
          sourceFor("Receivables & Payables", from, to),
        ],
      });
    }
    case "generate_financial_report": {
      const reportType = text(input.reportType) || "pnl";
      const limit = number(input.limit, 10);

      if (reportType === "balance_sheet") {
        const sheet = await reports.getBalanceSheet(scope, to);
        const totals: Fact[] = [
          textFact("f_report", "Report", "Balance Sheet"),
          moneyFact("f_assets", "Total Assets", sheet.totalAssets),
          moneyFact(
            "f_liabilities",
            "Total Liabilities",
            sheet.totalLiabilities,
          ),
          textFact(
            "f_balanced",
            "Status",
            sheet.isBalanced ? "Balanced" : "Check Imbalance",
          ),
        ];
        return sanitizeForAssistant({
          facts: totals,
          blocks: [
            {
              kind: "report",
              title: "Balance Sheet",
              summary: `As on ${formatDdMmYyyy(to)}`,
              periodLabel: `As on ${formatDdMmYyyy(to)}`,
              totals: totals.slice(1),
              link: "/reports/balance-sheet",
              columns: ["Section", "Account", "Amount"],
              rows: [
                ...sheet.assets.slice(0, limit).map((a) => ({
                  Section: "Asset",
                  Account: a.accountName,
                  Amount: formatInrString(a.amount),
                })),
                ...sheet.liabilities.slice(0, limit).map((l) => ({
                  Section: "Liability",
                  Account: l.accountName,
                  Amount: formatInrString(l.amount),
                })),
              ],
              chart: {
                type: "bar",
                title: "Assets vs Liabilities (INR)",
                points: [
                  { label: "Total Assets", value: sheet.totalAssets },
                  { label: "Total Liabilities", value: sheet.totalLiabilities },
                ],
              },
            },
          ],
          sources: [sourceFor("Balance Sheet", to, to)],
        });
      }

      if (reportType === "trial_balance") {
        const tb = await reports.getTrialBalance(window, to);
        const totals: Fact[] = [
          textFact("f_report", "Report", "Trial Balance"),
          moneyFact("f_dr", "Total Debits", tb.totalDebit),
          moneyFact("f_cr", "Total Credits", tb.totalCredit),
        ];
        return sanitizeForAssistant({
          facts: totals,
          blocks: [
            {
              kind: "report",
              title: "Trial Balance",
              summary: `As on ${formatDdMmYyyy(to)}`,
              periodLabel: `${formatDdMmYyyy(from)} – ${formatDdMmYyyy(to)}`,
              totals: totals.slice(1),
              link: "/reports/trial-balance",
              columns: ["Account", "Debit", "Credit"],
              rows: tb.rows.slice(0, limit).map((r) => ({
                Account: r.accountName,
                Debit: formatInrString(r.closingDr),
                Credit: formatInrString(r.closingCr),
              })),
            },
          ],
          sources: [sourceFor("Trial Balance", from, to)],
        });
      }

      if (
        reportType === "receivables_aging" ||
        reportType === "payables_aging"
      ) {
        const isAr = reportType === "receivables_aging";
        const outstanding = isAr
          ? await reports.getReceivables(window, to)
          : await reports.getPayables(window, to);
        const sortedRows = topRows(outstanding.rows, (r) => r.totalDue, limit);
        const overdueTotal = sum(outstanding.rows.map((r) => r.overdue));
        const totals: Fact[] = [
          textFact(
            "f_report",
            "Report",
            isAr ? "Receivables Aging" : "Payables Aging",
          ),
          moneyFact(
            "f_total",
            isAr ? "Total Receivable" : "Total Payable",
            outstanding.total,
          ),
          moneyFact("f_overdue", "Overdue", overdueTotal),
          countFact("f_count", "Open Accounts", outstanding.rows.length),
        ];
        return sanitizeForAssistant({
          facts: totals,
          blocks: [
            {
              kind: "report",
              title: isAr ? "Receivables Aging" : "Payables Aging",
              summary: `As on ${formatDdMmYyyy(to)}`,
              periodLabel: `As on ${formatDdMmYyyy(to)}`,
              totals: totals.slice(1),
              link: isAr ? "/reports/receivables" : "/reports/payables",
              columns: ["Party", "Total Due", "Overdue", "Bills"],
              rows: sortedRows.map((r) => ({
                Party: r.partyName,
                "Total Due": formatInrString(r.totalDue),
                Overdue: formatInrString(r.overdue),
                Bills: String(r.openBillCount),
              })),
              chart: outstanding.ageing?.length
                ? {
                    type: "bar",
                    title: isAr
                      ? "Receivables Aging (INR)"
                      : "Payables Aging (INR)",
                    points: outstanding.ageing.map((a) => ({
                      label: `${a.bucket}d`,
                      value: a.amount,
                    })),
                  }
                : undefined,
            },
          ],
          sources: [sourceFor(isAr ? "Receivables" : "Payables", from, to)],
        });
      }

      if (reportType === "gst_summary") {
        const gstRes = await gstSummaryResult(scope, from, to);
        return sanitizeForAssistant({
          facts: [
            textFact("f_report", "Report", "GST Summary"),
            ...gstRes.facts,
          ],
          blocks: [
            {
              kind: "report",
              title: "GST Summary",
              summary: `${formatDdMmYyyy(from)} to ${formatDdMmYyyy(to)}`,
              periodLabel: `${formatDdMmYyyy(from)} – ${formatDdMmYyyy(to)}`,
              totals: gstRes.facts.slice(0, 4),
              link: "/gst",
              columns: ["Component", "Amount"],
              rows: gstRes.facts
                .filter((f) => f.kind === "money")
                .map((f) => ({
                  Component: f.label,
                  Amount: formatInrString(f.value),
                })),
            },
          ],
          sources: gstRes.sources,
        });
      }

      if (reportType === "top_items_and_parties") {
        const [topItems, rec, entries] = await Promise.all([
          queryTopSellingItems(window, limit),
          reports.getReceivables(window, to),
          reports.listRecentEntries(window, 100),
        ]);
        const customerTotals = new Map<string, Decimal>();
        for (const e of entries) {
          if (e.voucherType.toLowerCase().includes("sale") && e.partyName) {
            customerTotals.set(
              e.partyName,
              (customerTotals.get(e.partyName) ?? new Decimal(0)).plus(
                e.amount || 0,
              ),
            );
          }
        }
        const rankedCustomers = Array.from(customerTotals.entries())
          .sort((a, b) => b[1].comparedTo(a[1]))
          .slice(0, limit);
        const topItemTotal = topItems.reduce(
          (acc, it) => acc.plus(it.netSalesAmount),
          new Decimal(0),
        );
        const topCustTotal = rankedCustomers.reduce(
          (acc, [, amt]) => acc.plus(amt),
          new Decimal(0),
        );
        const hasItems = topItems.length > 0;
        const totals: Fact[] = hasItems
          ? [
              textFact("f_report", "Report", "Top Products & Customers"),
              textFact(
                "f_best_item",
                "Best Seller",
                topItems[0]!.stockItemName,
              ),
              moneyFact(
                "f_item_sales",
                "Top Product Sales",
                topItemTotal.toFixed(2),
              ),
              moneyFact(
                "f_top_sales",
                "Top Customer Sales",
                topCustTotal.toFixed(2),
              ),
              moneyFact("f_rec", "Total Receivables", rec.total),
            ]
          : [
              textFact("f_report", "Report", "Top Parties & Sales"),
              moneyFact(
                "f_top_sales",
                "Top Customer Sales",
                topCustTotal.toFixed(2),
              ),
              moneyFact("f_rec", "Total Receivables", rec.total),
              countFact("f_cust", "Active Customers", rankedCustomers.length),
            ];
        return sanitizeForAssistant({
          facts: totals,
          blocks: [
            {
              kind: "report",
              title: hasItems
                ? "Top Products & Customers"
                : "Top Customers & Sales",
              summary: hasItems
                ? "Net sales after credit notes"
                : "Top customers by posted sales",
              periodLabel: `${formatDdMmYyyy(from)} – ${formatDdMmYyyy(to)}`,
              totals: totals.slice(1, 5),
              link: hasItems ? "/items" : "/parties",
              columns: hasItems
                ? ["Product", "Qty Sold", "Net Sales"]
                : ["Customer", "Sales Total"],
              rows: hasItems
                ? topItems.map((it) => ({
                    Product: it.stockItemName,
                    "Qty Sold": `${it.quantitySold}${it.unitSymbol ? ` ${it.unitSymbol}` : ""}`,
                    "Net Sales": formatInrString(it.netSalesAmount),
                  }))
                : rankedCustomers.map(([name, amt]) => ({
                    Customer: name,
                    "Sales Total": formatInrString(amt.toFixed(2)),
                  })),
              chart: hasItems
                ? {
                    type: "bar",
                    title: "Top Products by Sales (INR)",
                    points: topItems.slice(0, 6).map((it) => ({
                      label: it.stockItemName,
                      value: it.netSalesAmount,
                    })),
                  }
                : rankedCustomers.length
                  ? {
                      type: "bar",
                      title: "Top Customers (INR)",
                      points: rankedCustomers
                        .slice(0, 6)
                        .map(([name, amt]) => ({
                          label: name,
                          value: amt.toFixed(2),
                        })),
                    }
                  : undefined,
            },
          ],
          sources: [sourceFor("Sales, Products & Parties", from, to)],
        });
      }

      const pnl = await reports.getProfitAndLoss(window);
      const salesVal = salesOf(pnl);
      const pnlFacts: Fact[] = [
        textFact("f_report", "Report", "Profit & Loss Statement"),
        moneyFact("f_sales", "Total Income", salesVal),
        moneyFact("f_expenses", "Total Expenses", pnl.totalExpenses),
        moneyFact("f_profit", "Net Profit", pnl.netProfit),
      ];
      return sanitizeForAssistant({
        facts: pnlFacts,
        blocks: [
          {
            kind: "report",
            title: "Profit & Loss Statement",
            summary: `${formatDdMmYyyy(from)} to ${formatDdMmYyyy(to)}`,
            periodLabel: `${formatDdMmYyyy(from)} – ${formatDdMmYyyy(to)}`,
            totals: pnlFacts.slice(1),
            link: "/reports/profit-and-loss",
            columns: ["Category", "Amount"],
            rows: [
              {
                Category: "Total Income / Sales",
                Amount: formatInrString(salesVal),
              },
              {
                Category: "Total Expenses",
                Amount: formatInrString(pnl.totalExpenses),
              },
              {
                Category: "Net Profit",
                Amount: formatInrString(pnl.netProfit),
              },
            ],
            chart: {
              type: "bar",
              title: "Income vs Expenses (INR)",
              points: [
                { label: "Income", value: salesVal },
                { label: "Expenses", value: pnl.totalExpenses },
                { label: "Net Profit", value: pnl.netProfit },
              ],
            },
          },
        ],
        sources: [sourceFor("Profit & Loss", from, to)],
      });
    }
    case "search_accounting_records": {
      const query = text(input.query).trim();
      const category = text(input.category) || "all";
      const limit = number(input.limit, 10);
      const qLower = query.toLowerCase();

      const [entries, partyRows, itemRows] = await Promise.all([
        category === "all" || category === "vouchers"
          ? reports.listRecentEntries(window, 100)
          : Promise.resolve([]),
        category === "all" || category === "parties"
          ? parties.listParties(scope, { search: query })
          : Promise.resolve([]),
        category === "all" || category === "items"
          ? masters.listItems(scope, query)
          : Promise.resolve([]),
      ]);

      const matchedVouchers = entries
        .filter((e) =>
          `${e.voucherNumber} ${e.partyName ?? ""} ${e.voucherType}`
            .toLowerCase()
            .includes(qLower),
        )
        .slice(0, limit);

      const combinedRows: Fact[][] = [
        ...matchedVouchers.map((v) => [
          textFact("kind", "Kind", v.voucherType),
          textFact("ref", "Reference", v.voucherNumber),
          textFact("name", "Party / Name", v.partyName ?? "—"),
          moneyFact("amount", "Amount", v.amount),
        ]),
        ...partyRows
          .slice(0, limit)
          .map((p) => [
            textFact(
              "kind",
              "Kind",
              p.side === "creditor" ? "Supplier" : "Customer",
            ),
            textFact("ref", "Reference", p.gstin || "Unregistered"),
            textFact("name", "Party / Name", p.name),
            textFact(
              "amount",
              "Amount",
              p.stateCode ? `State ${p.stateCode}` : "Active",
            ),
          ]),
        ...itemRows
          .slice(0, limit)
          .map((it) => [
            textFact("kind", "Kind", "Item"),
            textFact("ref", "Reference", it.hsnSac || "No HSN"),
            textFact("name", "Party / Name", it.name),
            moneyFact("amount", "Amount", it.sellingPrice || "0.00"),
          ]),
      ].slice(0, limit);

      return sanitizeForAssistant({
        facts: [
          countFact("f_matches", "Matches", combinedRows.length),
          textFact("f_query", "Query", query),
        ],
        blocks: combinedRows.length
          ? [
              tableBlock(
                `Search results for "${query}"`,
                ["Type", "Ref / HSN / GSTIN", "Name", "Amount / Status"],
                combinedRows,
                { reportHref: "/vouchers" },
              ),
            ]
          : [],
        sources: [sourceFor("Accounting Records", from, to)],
      });
    }
    case "navigate_to_page": {
      const targetInput = text(input.targetRoute) || "/";
      const matched = findRoutesByIntent(targetInput);
      const entry =
        matched[0] ??
        resolveRouteAtlasEntry(targetInput.startsWith("/") ? targetInput : "/");
      const label = text(input.label) || `Open ${entry.title}`;
      const reason = text(input.reason) || entry.description;

      return sanitizeForAssistant({
        facts: [
          textFact("f_route", "Screen", entry.title),
          textFact("f_path", "Route", entry.route),
        ],
        blocks: [
          {
            kind: "action",
            variant: "navigation",
            title: entry.title,
            description: reason,
            actionLabel: label,
            href: entry.route,
            moduleLabel: entry.navSection,
          },
        ],
        sources: [],
      });
    }
    case "list_procurement": {
      const [pendingPos, pendingGrns, variances] = await Promise.all([
        getPendingPurchaseOrdersReport(scope),
        getPendingGrnsReport(scope),
        getThreeWayMatchVarianceReport(scope),
      ]);
      const supplierFilter = text(input.supplier).toLowerCase();
      const filteredPos = supplierFilter
        ? pendingPos.filter((p) =>
            p.supplierName.toLowerCase().includes(supplierFilter),
          )
        : pendingPos;
      const filteredGrns = supplierFilter
        ? pendingGrns.filter((g) =>
            g.supplierName.toLowerCase().includes(supplierFilter),
          )
        : pendingGrns;

      const view = text(input.view) || "all";
      const rows: Fact[][] = [];
      if (view === "pending_pos" || view === "all") {
        for (const p of filteredPos.slice(0, 10)) {
          rows.push([
            textFact("doc", "Document", `PO ${p.poNumber}`),
            textFact("supplier", "Supplier", p.supplierName),
            textFact(
              "status",
              "Status",
              `${p.status.replace(/_/g, " ")} (${p.pendingQty} pending)`,
            ),
            moneyFact("value", "Pending Value", p.pendingValue),
          ]);
        }
      }
      if (view === "pending_grns" || view === "all") {
        for (const g of filteredGrns.slice(0, 10)) {
          rows.push([
            textFact("doc", "Document", `GRN ${g.grnNumber}`),
            textFact("supplier", "Supplier", g.supplierName),
            textFact("status", "Status", `${g.unbilledQty} unbilled`),
            moneyFact("value", "Unbilled Value", g.unbilledValue),
          ]);
        }
      }
      if (view === "variance") {
        for (const v of variances.slice(0, 10)) {
          rows.push([
            textFact("doc", "Document", `${v.voucherNumber} (${v.itemName})`),
            textFact("supplier", "Supplier", v.poNumber || "Unlinked"),
            textFact("status", "Status", v.matchStatus.replace(/_/g, " ")),
            moneyFact("value", "Rate Var", v.rateVariance),
          ]);
        }
      }

      return sanitizeForAssistant({
        facts: [
          countFact("f_po_count", "Pending POs", filteredPos.length),
          countFact("f_grn_count", "Unbilled GRNs", filteredGrns.length),
        ],
        blocks: rows.length
          ? [
              tableBlock(
                "Procurement status (POs & GRNs)",
                ["Document", "Supplier", "Status", "Amount"],
                rows,
                { reportHref: "/purchases/orders" },
              ),
            ]
          : [],
        sources: [sourceFor("Procurement Register", from, to)],
      });
    }
    case "draft_purchase_order": {
      const supplierNameInput = text(input.supplier);
      const poDateInput = (text(input.date) || to) as IsoDate;
      const partyMatches = await parties.listParties(scope, {
        search: supplierNameInput,
      });
      const creditor =
        partyMatches.find((p) => p.side === "creditor") ?? partyMatches[0];
      if (!creditor) {
        return emptyResult(
          `Could not find supplier "${supplierNameInput}". Create the supplier party first before drafting a purchase order.`,
        );
      }

      const rawItems = Array.isArray(input.items) ? input.items : [];
      const catalog = await masters.listItems(scope);
      const lines = rawItems.map((it) => {
        const rec = (it ?? {}) as Record<string, unknown>;
        const name = text(rec.itemName) || "Item";
        const matched = catalog.find(
          (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase(),
        );
        return {
          stockItemId: matched?.id ?? null,
          itemName: matched?.name ?? name,
          hsnSac: matched?.hsnSac ?? null,
          unitSymbol: matched?.unitSymbol ?? "Nos",
          orderedQty: text(rec.quantity) || "1",
          rate: text(rec.rate) || matched?.buyingPrice || "0.00",
          gstRate: text(rec.gstRate) || matched?.gstRate || "18.00",
        };
      });

      const draftPo = await createPurchaseOrder(scope, {
        poDate: poDateInput,
        expectedDeliveryDate: input.expectedDeliveryDate
          ? (text(input.expectedDeliveryDate) as IsoDate)
          : null,
        supplierAccountId: creditor.accountId,
        notes: text(input.notes) || "Drafted by Scout assistant",
        submitForApproval: false,
        lines,
      });

      return sanitizeForAssistant({
        facts: [
          textFact("f_po_number", "Draft PO #", draftPo.poNumber),
          textFact("f_supplier", "Supplier", draftPo.supplierName),
          moneyFact("f_amount", "Total Amount", draftPo.totalAmount),
        ],
        blocks: [
          draftCardBlock(
            "voucher",
            {
              kind: "purchase_order",
              poNumber: draftPo.poNumber,
              supplier: draftPo.supplierName,
              amount: draftPo.totalAmount,
              poId: draftPo.id,
            },
            `/purchases/orders/${draftPo.id}`,
            ["approve", "edit", "discard"],
          ),
        ],
        sources: [sourceFor("Purchase Order Draft", poDateInput, poDateInput)],
      });
    }
    case "cpc_summary": {
      const settings = await getCpcSettings(scope);
      if (!settings.effectiveEnabled) {
        return emptyResult(
          "Cost & Profit Centres are not enabled for this business yet.",
        );
      }
      const dim =
        text(input.dimension) === "profit_centre"
          ? "profit_centre"
          : "cost_centre";
      const allocMode =
        text(input.allocationMode) === "pre_allocation"
          ? "pre_allocation"
          : "post_allocation";
      const report = await runCpcReport(
        scope,
        dim === "profit_centre" ? "pc-pnl" : "cc-summary",
        { fromDate: from, toDate: to, allocationMode: allocMode },
      );
      const topRow = report.rows[0];
      const topVal =
        dim === "profit_centre"
          ? (topRow?.cells.netProfit?.text ?? "₹0.00")
          : (topRow?.cells.rolledNetCost?.text ?? "₹0.00");
      const footerTotal =
        report.footer?.netProfit?.text ??
        report.footer?.rolledNetPnl?.text ??
        "₹0.00";
      return {
        facts: [
          countFact("f_count", "Centres", report.rows.length),
          textFact("f_total", "Net P&L Effect", footerTotal),
          textFact(
            "f_top_name",
            "Top Centre",
            topRow?.cells.name?.text ?? "None",
          ),
          textFact("f_top_value", "Top Amount", topVal),
        ],
        blocks: [
          tableBlock(
            report.title,
            report.columns.slice(0, 5).map((c) => c.label),
            report.rows.slice(0, 10).map((row) =>
              report.columns.slice(0, 5).map((c) => {
                const cell = row.cells[c.key];
                return cell?.value
                  ? moneyFact(c.key, c.label, cell.value as Money)
                  : textFact(c.key, c.label, cell?.text ?? "—");
              }),
            ),
            {
              reportHref: `/reports/${dim === "profit_centre" ? "pc-pnl" : "cc-summary"}`,
            },
          ),
        ],
        sources: [sourceFor(report.title, from, to)],
      };
    }
    case "cpc_pnl_comparison": {
      const settings = await getCpcSettings(scope);
      if (!settings.effectiveEnabled) {
        return emptyResult(
          "Profit Centres are not enabled for this business yet.",
        );
      }
      const allocMode =
        text(input.allocationMode) === "pre_allocation"
          ? "pre_allocation"
          : "post_allocation";
      const report = await runCpcReport(scope, "pc-comparison", {
        fromDate: from,
        toDate: to,
        allocationMode: allocMode,
      });
      const ranked = [...report.rows].sort(
        (a, b) =>
          (b.cells.netProfit?.paise ?? 0) - (a.cells.netProfit?.paise ?? 0),
      );
      const topRow = ranked[0];
      return {
        facts: [
          countFact("f_count", "Profit Centres", report.rows.length),
          textFact(
            "f_top_name",
            "Top Profit Centre",
            topRow?.cells.name?.text ?? "None",
          ),
          moneyFact(
            "f_top_value",
            "Top Net Profit",
            (topRow?.cells.netProfit?.value ?? "0.00") as Money,
          ),
        ],
        blocks: [
          tableBlock(
            report.title,
            report.columns.slice(0, 5).map((c) => c.label),
            ranked.slice(0, 10).map((row) =>
              report.columns.slice(0, 5).map((c) => {
                const cell = row.cells[c.key];
                return cell?.value
                  ? moneyFact(c.key, c.label, cell.value as Money)
                  : textFact(c.key, c.label, cell?.text ?? "—");
              }),
            ),
            { reportHref: "/reports/pc-comparison" },
          ),
        ],
        sources: [sourceFor(report.title, from, to)],
      };
    }
    case "cpc_budget_variance": {
      const settings = await getCpcSettings(scope);
      if (!settings.effectiveEnabled) {
        return emptyResult("Cost & Profit Centre Budgets are not enabled yet.");
      }
      const dim =
        text(input.dimension) === "profit_centre"
          ? "profit_centre"
          : "cost_centre";
      const fiscalYearName = text(input.fiscalYearName) || undefined;
      const bva = await getBudgetVsActualReport(scope, {
        dimension: dim,
        fiscalYearName,
      });
      return {
        facts: [
          countFact("f_count", "Budget Lines", bva.rows.length),
          moneyFact("f_budget", "Annual Budget", bva.totalAnnualBudget),
          moneyFact(
            "f_actual",
            "Actual + Committed",
            new Decimal(bva.totalActual)
              .plus(bva.totalCommitted)
              .toFixed(2) as Money,
          ),
          moneyFact("f_variance", "Variance", bva.totalVariance),
        ],
        blocks: [
          tableBlock(
            `Budget vs Actual (${bva.fiscalYearName})`,
            [
              "Centre",
              "Annual Budget",
              "Actual",
              "Committed",
              "Variance",
              "Used %",
            ],
            bva.rows
              .slice(0, 12)
              .map((r) => [
                textFact("centre", "Centre", r.dimensionName),
                moneyFact("budget", "Budget", r.annualBudget),
                moneyFact("actual", "Actual", r.actual),
                moneyFact("committed", "Committed", r.committed),
                moneyFact("variance", "Variance", r.variance),
                textFact(
                  "used",
                  "Used %",
                  `${r.utilizationPercent}% (${r.status})`,
                ),
              ]),
            { reportHref: "/accounting/budgets" },
          ),
        ],
        sources: [
          sourceFor(`Budget vs Actual (${bva.fiscalYearName})`, from, to),
        ],
      };
    }
    case "cpc_needs_allocation": {
      const settings = await getCpcSettings(scope);
      if (!settings.effectiveEnabled) {
        return emptyResult(
          "Cost & Profit Centres are not enabled for this business yet.",
        );
      }
      const queue = await getNeedsAllocationQueue(scope, {
        fromDate: text(input.fromDate)
          ? (text(input.fromDate) as IsoDate)
          : undefined,
        toDate: text(input.toDate)
          ? (text(input.toDate) as IsoDate)
          : undefined,
      });
      return {
        facts: [
          countFact("f_count", "Unallocated Lines", queue.summary.totalCount),
          moneyFact("f_total", "Unallocated Amount", queue.summary.totalAmount),
        ],
        blocks: [
          tableBlock(
            "Needs Allocation Queue",
            ["Date", "Voucher #", "Ledger", "Missing", "Amount"],
            queue.items
              .slice(0, 10)
              .map((it) => [
                textFact("date", "Date", it.date),
                textFact("voucher", "Voucher #", it.voucherNumber),
                textFact("ledger", "Ledger", it.ledgerName),
                textFact(
                  "missing",
                  "Missing",
                  [
                    it.missingCostCentre ? "Cost Centre" : null,
                    it.missingProfitCentre ? "Profit Centre" : null,
                  ]
                    .filter(Boolean)
                    .join(" & "),
                ),
                moneyFact("amount", "Amount", it.amount),
              ]),
            { reportHref: "/reports/needs-allocation" },
          ),
          actionCardBlock(
            "Assign unallocated entries",
            `${queue.summary.totalCount} P&L entries (${queue.summary.totalAmount}) need Cost or Profit Centre assignment.`,
            "Open Needs Allocation",
            "/reports/needs-allocation",
          ),
        ],
        sources: [sourceFor("Needs Allocation Queue", from, to)],
      };
    }
    case "cpc_suggest_reclass": {
      const settings = await getCpcSettings(scope);
      if (!settings.effectiveEnabled) {
        return emptyResult(
          "Cost & Profit Centres are not enabled for this business yet.",
        );
      }
      const queue = await getNeedsAllocationQueue(scope);
      const suggestions: Fact[][] = [];
      for (const item of queue.items.slice(0, 5)) {
        const sug = await suggestCentreForLine(scope, {
          accountId: item.accountId,
          partyName: item.partyName,
          asOfDate: item.date,
        });
        suggestions.push([
          textFact(
            "voucher",
            "Voucher",
            `${item.voucherNumber} (${item.date})`,
          ),
          textFact("ledger", "Ledger", item.ledgerName),
          moneyFact("amount", "Amount", item.amount),
          textFact(
            "sug_cc",
            "Suggested Cost Centre",
            sug?.costCentreName ?? "Review manually",
          ),
          textFact(
            "sug_pc",
            "Suggested Profit Centre",
            sug?.profitCentreName ?? "Review manually",
          ),
        ]);
      }
      return {
        facts: [countFact("f_count", "Suggested Entries", suggestions.length)],
        blocks: [
          tableBlock(
            "Draft Allocation Suggestions (Review Required)",
            [
              "Voucher",
              "Ledger",
              "Amount",
              "Suggested Cost Centre",
              "Suggested Profit Centre",
            ],
            suggestions,
            { reportHref: "/reports/needs-allocation" },
          ),
          actionCardBlock(
            "Review & apply draft suggestions",
            "Suggestions are based on historical patterns for the same ledger and party. Nothing has been modified in your books.",
            "Review in Needs Allocation",
            "/reports/needs-allocation",
          ),
        ],
        sources: [sourceFor("Smart Allocation Suggestions", from, to)],
      };
    }
    default:
      return emptyResult("I do not have a tool for that.");
  }
}

async function metricValue(
  queries: ReturnType<typeof createReportQueries>,
  scope: ReportScope,
  metric: string,
): Promise<Money> {
  switch (metric) {
    case "expenses":
      return (await queries.getProfitAndLoss(scope)).totalExpenses;
    case "profit":
      return (await queries.getProfitAndLoss(scope)).netProfit;
    case "receivables":
      return (await queries.getReceivables(scope, scope.period.to)).total;
    case "payables":
      return (await queries.getPayables(scope, scope.period.to)).total;
    default:
      return (await queries.getProfitAndLoss(scope)).totalIncome;
  }
}

function balanceSheetResult(sheet: BalanceSheet, asOf: IsoDate): AiToolResult {
  const facts: Fact[] = [
    moneyFact("f_assets", "Assets", sheet.totalAssets),
    moneyFact("f_liabilities", "Liabilities", sheet.totalLiabilities),
    textFact(
      "f_balanced",
      "Balanced",
      sheet.isBalanced ? "balanced" : "out of balance",
    ),
  ];
  return {
    facts,
    blocks: [figuresBlock(`What the company owns and owes on ${asOf}`, facts)],
    sources: [sourceFor("Balance sheet", asOf, asOf)],
  };
}

async function portfolioTotals(
  userId: string,
  companyIds: string[],
  from: IsoDate,
  to: IsoDate,
): Promise<{ sales: Money; profit: Money; receivable: Money; payable: Money }> {
  let sales: Decimal = new Decimal(0);
  let profit: Decimal = new Decimal(0);
  let receivable: Decimal = new Decimal(0);
  let payable: Decimal = new Decimal(0);
  for (const companyId of companyIds) {
    const scope = periodScope(
      { companyId, userId, period: { key: "custom", from, to } },
      from,
      to,
    );
    const [statements, owed, owing] = await Promise.all([
      reports.getProfitAndLoss(scope),
      reports.getReceivables(scope, to),
      reports.getPayables(scope, to),
    ]);
    sales = sales.plus(salesOf(statements));
    profit = profit.plus(statements.netProfit);
    receivable = receivable.plus(owed.total);
    payable = payable.plus(owing.total);
  }
  return {
    sales: sales.toFixed(2),
    profit: profit.toFixed(2),
    receivable: receivable.toFixed(2),
    payable: payable.toFixed(2),
  };
}

function flowOf(kind: "sale" | "purchase"): EntryFlow {
  const flow = ENTRY_FLOWS.find((entry) => entry.id === kind);
  if (!flow) throw new Error(`Unknown flow ${kind}`);
  return flow;
}

async function draftEntry(
  scope: ReportScope,
  plan: ToolPlan,
  today: IsoDate,
): Promise<AiToolResult> {
  const kind = text(plan.input.kind) === "purchase" ? "purchase" : "sale";
  const wantedParty = text(plan.input.party);
  const wantedItem = text(plan.input.item);
  const quantity = text(plan.input.quantity) || "1";
  const rate = text(plan.input.rate) || "0";
  const date = iso(plan.input.date, today);

  const partyRows = await parties.listParties(scope, {
    search: wantedParty,
    side: kind === "sale" ? "debtor" : "creditor",
  });
  const party = pickBest(partyRows, wantedParty, (row) => row.name);
  if (!party) {
    return emptyResult(
      `I could not find ${kind === "sale" ? "a customer" : "a supplier"} called ${wantedParty}.`,
    );
  }

  const items = await masters.listItems(scope, wantedItem);
  const item = wantedItem
    ? pickBest(items, wantedItem, (row) => row.name)
    : null;
  if (wantedItem && !item) {
    return emptyResult(`I could not find an item called ${wantedItem}.`);
  }

  const accounts = await transactions.listAccounts(scope);
  const head = accounts.find((account) =>
    kind === "sale"
      ? /^sales/i.test(account.name)
      : /^purchase/i.test(account.name),
  );
  if (!head) {
    return emptyResult(
      `This company has no ${kind === "sale" ? "sales" : "purchase"} account yet.`,
    );
  }

  const config = await valuation.getConfig(scope);
  const lines: FlowSubmission["items"] = [
    {
      key: "ai-1",
      accountId: head.id,
      description: item?.name ?? wantedItem ?? head.name,
      quantity,
      rate,
      discount: "0.00",
      stockItemId: item?.id ?? null,
      taxRateId: null,
    },
  ];
  const amount = new Decimal(quantity).times(rate).toFixed(2);
  const stockRows: FlowSubmission["stock"] = [];
  if (config.inventoryEnabled && item) {
    const godowns = await masters.listGodowns(scope);
    const godown = godowns[0];
    stockRows.push({
      stockItemId: item.id,
      stockItemName: item.name,
      godownId: godown?.id ?? null,
      godownName: godown?.name ?? null,
      quantity,
      unitSymbol: item.unitSymbol,
      rate,
      amount,
      direction: kind === "sale" ? "out" : "in",
    });
  }

  const submission: FlowSubmission = {
    flow: flowOf(kind),
    partyAccountId: party.accountId,
    cashAccountId: "",
    toAccountId: "",
    date,
    narration: `Draft from the assistant for ${party.name}`,
    reference: `AI-${date}-${Date.now().toString(36)}`,
    dueDate: null,
    creditPeriodDays: party.creditPeriodDays,
    items: lines,
    journal: [],
    amount,
    allocations: [],
    stock: stockRows,
  };
  const { voucherId } = await transactions.saveFlowDraft(scope, submission);
  const facts: Fact[] = [
    textFact("f_kind", "Entry", kind),
    textFact("f_party", "Party", party.name),
    moneyFact("f_amount", "Amount", amount),
  ];
  return {
    facts,
    blocks: [
      figuresBlock("Draft prepared (not posted)", [
        textFact("type", "Type", kind === "sale" ? "Sale" : "Purchase"),
        textFact("party", "Party", party.name),
        moneyFact("amount", "Amount", amount),
      ]),
      actionCardBlock(
        "Review and post draft",
        `Draft ${kind === "sale" ? "Sales Invoice" : "Purchase Bill"} of ${amount} for ${party.name} is ready. Review lines, tax rates, and post to books.`,
        "Review Voucher",
        `/vouchers/${voucherId}`,
      ),
    ],
    sources: [sourceFor("Draft entry", date, date)],
    entity: { kind: "party", id: party.accountId, name: party.name },
    draft: { voucherId },
  };
}

export interface AiExecutor {
  /** Runs one tool inside the scope it was given. RLS applies at every query. */
  run(scope: ReportScope, plan: ToolPlan): Promise<AiToolResult>;
}

export function createAiExecutor(): AiExecutor {
  return {
    async run(scope, plan) {
      return runCompanyTool(scope, plan);
    },
  };
}

/** The sentence for a tool result; never used with a model-written figure. */
export function templateFor(tool: ToolName): string {
  return TOOL_TEMPLATES[tool];
}

export type { FlowAccount, PartyRow, StockItemRow };
