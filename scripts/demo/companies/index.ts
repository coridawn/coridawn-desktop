import type { IsoDate } from "../../../packages/contracts/src/index";
import { buildFmcgDistributorDataset } from "./fmcg-distributor";
import { assertBalancedLines } from "./ledger-math";
import { buildManufacturingSmeDataset } from "./manufacturing-sme";
import { buildServicesAgencyDataset } from "./services-agency";
import type {
  ThreeCompanyDemoDataset,
  ThreeCompanyVerificationCheck,
  ThreeCompanyVerificationReport,
} from "./types";

export * from "./types";
export * from "./ledger-math";
export { buildFmcgDistributorDataset } from "./fmcg-distributor";
export { buildManufacturingSmeDataset } from "./manufacturing-sme";
export { buildServicesAgencyDataset } from "./services-agency";

export function generateThreeCompanyDemoDataset(params: {
  asOf: IsoDate;
  seed?: number;
  months?: number;
}): ThreeCompanyDemoDataset {
  const seed = params.seed ?? 20250401;
  const months = params.months ?? 18;

  const companies = [
    buildFmcgDistributorDataset({ asOf: params.asOf, seed, months }),
    buildManufacturingSmeDataset({ asOf: params.asOf, seed, months }),
    buildServicesAgencyDataset({ asOf: params.asOf, seed, months }),
  ];

  return {
    seed,
    asOf: params.asOf,
    months,
    fromDate: companies[0]!.fromDate,
    toDate: params.asOf,
    companies,
  };
}

export function verifyThreeCompanyDataset(
  dataset: ThreeCompanyDemoDataset,
): ThreeCompanyVerificationReport {
  const checks: ThreeCompanyVerificationCheck[] = [];

  checks.push({
    name: "Three distinct demo companies generated",
    passed: dataset.companies.length === 3,
    detail: `count=${dataset.companies.length}`,
  });

  for (const company of dataset.companies) {
    let unbalancedVouchers = 0;
    const monthsSeen = new Set<string>();
    for (const v of company.vouchers) {
      monthsSeen.add(v.monthKey);
      try {
        assertBalancedLines(v.voucherNumber, v.lines);
      } catch {
        unbalancedVouchers += 1;
      }
    }

    checks.push({
      name: "Per-voucher & trial balance zero-sum",
      companyKey: company.key,
      passed: unbalancedVouchers === 0 && company.summary.isZeroSumBalanced,
      detail: `Dr=${company.summary.totalDebit}, Cr=${company.summary.totalCredit}, unbalanced=${unbalancedVouchers}`,
    });

    checks.push({
      name: `Covers >= ${dataset.months} distinct months`,
      companyKey: company.key,
      passed: monthsSeen.size >= dataset.months,
      detail: `months=${monthsSeen.size}/${dataset.months}`,
    });

    if (company.key === "fmcg_distributor") {
      const hasTransfer = company.vouchers.some(
        (v) => v.stockLines?.some((s) => s.direction === "transfer") ?? false,
      );
      const hasBatchExpiry = company.vouchers.some(
        (v) =>
          v.stockLines?.some((s) => Boolean(s.batchNo && s.expiryDate)) ??
          false,
      );
      checks.push({
        name: "FMCG multi-godown, batch/expiry & 3 GSTR-2B mismatches",
        companyKey: company.key,
        passed:
          company.godowns.length >= 3 &&
          hasTransfer &&
          hasBatchExpiry &&
          (company.gstr2bMismatches?.length ?? 0) === 3,
        detail: `godowns=${company.godowns.length}, transfer=${hasTransfer}, batchExpiry=${hasBatchExpiry}, mismatches=${company.gstr2bMismatches?.length ?? 0}`,
      });
    }

    if (company.key === "manufacturing_sme") {
      const has3Way = company.vouchers.some((v) =>
        Boolean(v.procurementRef?.poNumber && v.procurementRef?.grnNumber),
      );
      checks.push({
        name: "Manufacturing BOM, PO->GRN->Bill & MSME Udyam vendors",
        companyKey: company.key,
        passed:
          (company.bomRecipes?.length ?? 0) >= 2 &&
          (company.msmeVendors?.length ?? 0) >= 2 &&
          has3Way,
        detail: `boms=${company.bomRecipes?.length ?? 0}, msmeVendors=${company.msmeVendors?.length ?? 0}, threeWay=${has3Way}`,
      });
    }

    if (company.key === "services_agency") {
      const has194J = company.vouchers.some((v) => v.tds?.section === "194J");
      const has194C = company.vouchers.some((v) => v.tds?.section === "194C");
      const hasRcm = company.vouchers.some((v) => v.gst?.supplyType === "rcm");
      const hasDrafts = company.vouchers.some((v) =>
        Boolean(v.isDraft && v.aiSuggested),
      );
      checks.push({
        name: "Services TDS 194J/194C, RCM, CPC budgets & AI drafts",
        companyKey: company.key,
        passed:
          has194J &&
          has194C &&
          hasRcm &&
          hasDrafts &&
          (company.projectBudgets?.length ?? 0) >= 2,
        detail: `194J=${has194J}, 194C=${has194C}, rcm=${hasRcm}, drafts=${hasDrafts}, budgets=${company.projectBudgets?.length ?? 0}`,
      });
    }
  }

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}
