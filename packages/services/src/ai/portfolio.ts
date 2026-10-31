import Decimal from "decimal.js";
import type { Money } from "@indisoftpro/contracts";
import { createReportQueries } from "../report-queries";
import { listUserCompanies, type AiCompany } from "./companies";
import { findOverlaps, type OverlapReport } from "./overlap";

const reports = createReportQueries();

export type CompanyOverview = {
  company: AiCompany;
  sales: Money;
  profit: Money;
  receivable: Money;
  payable: Money;
};

export type PortfolioOverview = {
  companies: CompanyOverview[];
  totals: { sales: Money; profit: Money; receivable: Money; payable: Money };
  overlaps: OverlapReport;
};

/** Every company's key numbers, each read in its own tenant transaction. */
export async function portfolioOverview(
  userId: string,
  from: string,
  to: string,
): Promise<PortfolioOverview> {
  const companies = await listUserCompanies(userId);
  const rows: CompanyOverview[] = [];
  let sales = new Decimal(0);
  let profit = new Decimal(0);
  let receivable = new Decimal(0);
  let payable = new Decimal(0);

  for (const company of companies) {
    const scope = {
      companyId: company.companyId,
      userId,
      period: { key: "custom" as const, from, to },
    };
    const [statements, owed, owing] = await Promise.all([
      reports.getProfitAndLoss(scope),
      reports.getReceivables(scope, to),
      reports.getPayables(scope, to),
    ]);
    const companySales =
      statements.income.find((row) => /sale/i.test(row.accountName))?.amount ??
      statements.totalIncome;
    rows.push({
      company,
      sales: companySales,
      profit: statements.netProfit,
      receivable: owed.total,
      payable: owing.total,
    });
    sales = sales.plus(companySales);
    profit = profit.plus(statements.netProfit);
    receivable = receivable.plus(owed.total);
    payable = payable.plus(owing.total);
  }

  return {
    companies: rows,
    totals: {
      sales: sales.toFixed(2),
      profit: profit.toFixed(2),
      receivable: receivable.toFixed(2),
      payable: payable.toFixed(2),
    },
    overlaps: await findOverlaps(userId, companies, to),
  };
}
