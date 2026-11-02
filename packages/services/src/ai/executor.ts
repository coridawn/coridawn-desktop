import Decimal from "decimal.js";
import type {
  BalanceSheet,
  IsoDate,
  Money,
  OutstandingReport,
  Period,
  ProfitAndLoss,
  ReportScope,
} from "@indisoftpro/contracts";
import type {
  Fact,
  InsightBlock,
  Source,
  ToolName,
  ToolPlan,
} from "@indisoftpro/ai";
import {
  figuresBlock,
  sourceFor,
  tableBlock,
  TOOL_TEMPLATES,
} from "@indisoftpro/ai";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowAccount,
  type FlowSubmission,
} from "../transactions/index";
import { createPartyService, type PartyRow } from "../parties/index";
import { createStockMasters, type StockItemRow } from "../stock/masters";
import { createStockValuation } from "../stock/valuation";
import { createReportQueries } from "../report-queries";
import { listUserCompanies } from "./companies";
import { createAiGlossary } from "./glossary";
import { findOverlaps } from "./overlap";

const reports = createReportQueries();
const parties = createPartyService();
const transactions = createTransactionService();
const masters = createStockMasters();
const valuation = createStockValuation();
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
  ];
  const block = tableBlock(
    kind === "receivable" ? "Who owes you" : "Who you owe",
    ["Party", "Outstanding", "Overdue", "Bills"],
    rows.map((row) => [
      textFact("party", "Party", row.partyName),
      moneyFact("total", "Outstanding", row.totalDue),
      moneyFact("overdue", "Overdue", row.overdue),
      countFact("bills", "Bills", row.openBillCount),
    ]),
  );
  return {
    facts,
    blocks: rows.length ? [block] : [],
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

async function runCompanyTool(
  scope: ReportScope,
  plan: ToolPlan,
): Promise<AiToolResult> {
  const input = plan.input;
  const to = iso(input.to, scope.period.to);
  const from = iso(input.from, scope.period.from);
  const window = periodScope(scope, from, to);

  switch (plan.tool) {
    case "get_summary": {
      const [profit, receivable, payable] = await Promise.all([
        reports.getProfitAndLoss(window),
        reports.getReceivables(window, to),
        reports.getPayables(window, to),
      ]);
      return {
        facts: [
          moneyFact("f_sales", "Sales", salesOf(profit)),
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
      return {
        facts: [
          moneyFact("f_sales", "Sales", salesOf(profit)),
          countFact("f_count", "Entries", sales.length),
        ],
        blocks: [
          figuresBlock("Sales in this period", [
            moneyFact("sales", "Sales", salesOf(profit)),
            countFact("entries", "Entries", sales.length),
          ]),
        ],
        sources: [sourceFor("Profit and loss", from, to)],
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
      const rows = await valuation.getLowStock(window, { asOf: to });
      const names = rows
        .slice(0, 5)
        .map((row) => row.stockItemName)
        .join(", ");
      return {
        facts: [
          countFact("f_count", "Items", rows.length),
          textFact("f_names", "Items", names || "nothing"),
        ],
        blocks: rows.length
          ? [
              tableBlock(
                "At or below reorder level",
                ["Item", "In stock", "Reorder level"],
                rows.slice(0, 20).map((row) => [
                  textFact("item", "Item", row.stockItemName),
                  {
                    key: "qty",
                    label: "In stock",
                    value: row.quantity,
                    kind: "quantity",
                  },
                  {
                    key: "reorder",
                    label: "Reorder level",
                    value: row.reorderLevel ?? "0",
                    kind: "quantity",
                  },
                ]),
              ),
            ]
          : [],
        sources: [sourceFor("Low stock", from, to)],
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
      return draftEntry(scope, plan, to);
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
