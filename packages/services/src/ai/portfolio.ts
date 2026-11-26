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
  unauthorizedRequestedIds: string[];
  totals: { sales: Money; profit: Money; receivable: Money; payable: Money };
  overlaps: OverlapReport;
};

/**
 * Every company's key numbers, strictly scoped to active `membership` rows for `userId`.
 * Any requested `companyIds` not belonging to `userId` are rejected cleanly without touching those tenants.
 */
export async function portfolioOverview(
  userId: string,
  from: string,
  to: string,
  requestedCompanyIds?: string[],
): Promise<PortfolioOverview> {
  const authorized = await listUserCompanies(userId);
  const authorizedSet = new Set(authorized.map((c) => c.companyId));
  const unauthorizedRequestedIds = (requestedCompanyIds ?? []).filter(
    (id) => !authorizedSet.has(id),
  );
  const filterSet =
    requestedCompanyIds && requestedCompanyIds.length > 0
      ? new Set(requestedCompanyIds.filter((id) => authorizedSet.has(id)))
      : null;
  const companies = filterSet
    ? authorized.filter((c) => filterSet.has(c.companyId))
    : authorized;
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
    unauthorizedRequestedIds,
    totals: {
      sales: sales.toFixed(2),
      profit: profit.toFixed(2),
      receivable: receivable.toFixed(2),
      payable: payable.toFixed(2),
    },
    overlaps: await findOverlaps(userId, companies, to),
  };
}
