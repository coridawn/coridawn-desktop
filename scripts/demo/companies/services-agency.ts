import type { IsoDate } from "../../../packages/contracts/src/index";
import { createPrng, deterministicUuid } from "../framework/prng";
import { makeValidGstin } from "../framework/safety";
import {
  assertBalancedLines,
  buildTrailingMonthWindows,
  buildVoucherSummary,
  computeGstBreakdown,
  computeTdsDetail,
  fmtMoney,
  pickDayInMonth,
} from "./ledger-math";
import {
  MoneyDecimal,
  type DemoCompanyDataset,
  type DemoCpcBudgetRef,
  type DemoGeneratedVoucher,
} from "./types";

const FIRM_STATE_CODE = "07"; // Delhi

const GODOWNS = [
  { code: "HQ-DEL", name: "Connaught Place Office (Service)" },
] as const;

const PROJECTS = [
  {
    projectCode: "PRJ-CLOUD-MIG",
    projectName: "FinServe Cloud Migration Retainer",
    costCentreCode: "CC-ENG",
    profitCentreCode: "PC-ADVISORY",
    monthlyBudget: "120000.00",
    clientName: "FinServe Capital India",
    clientState: "27",
  },
  {
    projectCode: "PRJ-BRAND-UX",
    projectName: "Retail Brand Refresh & Analytics",
    costCentreCode: "CC-DESIGN",
    profitCentreCode: "PC-CREATIVE",
    monthlyBudget: "85000.00",
    clientName: "Verve Lifestyle Pvt Ltd",
    clientState: "07",
  },
  {
    projectCode: "PRJ-GST-AUTO",
    projectName: "Enterprise Compliance Automation",
    costCentreCode: "CC-OPS",
    profitCentreCode: "PC-ADVISORY",
    monthlyBudget: "95000.00",
    clientName: "Surya Logistics Corp",
    clientState: "29",
  },
] as const;

export function buildServicesAgencyDataset(params: {
  asOf: IsoDate;
  seed: number;
  months: number;
}): DemoCompanyDataset {
  const prng = createPrng(params.seed + 303, "services-agency");
  const windows = buildTrailingMonthWindows(params.asOf, params.months);
  const vouchers: DemoGeneratedVoucher[] = [];
  const projectSpend = new Map<string, MoneyDecimal>();
  for (const p of PROJECTS)
    projectSpend.set(p.projectCode, new MoneyDecimal(0));
  let seq = 1;

  const pushVoucher = (
    input: Omit<DemoGeneratedVoucher, "id" | "totalDebit" | "totalCredit">,
  ) => {
    const totals = assertBalancedLines(input.voucherNumber, input.lines);
    vouchers.push({
      id: deterministicUuid("svc-voucher", input.voucherNumber),
      ...input,
      ...totals,
    });
  };

  for (const win of windows) {
    const project = PROJECTS[win.index % PROJECTS.length]!;
    const retainerAmount = fmtMoney(
      new MoneyDecimal("180000.00").plus(prng.nextInt(0, 6) * 15000),
    );
    const salesGst = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: FIRM_STATE_CODE,
      placeOfSupplyStateCode: project.clientState,
      hsnSac: "998314",
      gstRatePercent: "18",
      taxableValue: retainerAmount,
    });
    const invNo = `VCA/INV/${String(seq++).padStart(4, "0")}`;

    // 1. Monthly Retainer / Milestone Service Invoice
    pushVoucher({
      voucherNumber: invNo,
      voucherType: "sales",
      date: pickDayInMonth(win, 3),
      monthKey: win.monthKey,
      partyName: project.clientName,
      narration: `Retainer invoice — ${project.projectName}`,
      isInvoice: true,
      gst: salesGst,
      cpcRef: {
        projectCode: project.projectCode,
        projectName: project.projectName,
        costCentreCode: project.costCentreCode,
        profitCentreCode: project.profitCentreCode,
        budgetAmount: project.monthlyBudget,
        actualAmount: "0.00",
      },
      lines: [
        {
          accountCode: "1200",
          accountName: project.clientName,
          debit: salesGst.totalInvoiceValue,
          credit: "0.00",
          narration: `Advisory invoice ${invNo}`,
          costCentreCode: project.costCentreCode,
          profitCentreCode: project.profitCentreCode,
        },
        {
          accountCode: "4210",
          accountName: "Advisory & Retainer Fees",
          debit: "0.00",
          credit: salesGst.taxableValue,
          narration: `SAC 998314`,
          costCentreCode: project.costCentreCode,
          profitCentreCode: project.profitCentreCode,
        },
        ...(salesGst.isInterState
          ? [
              {
                accountCode: "2330",
                accountName: "Output IGST",
                debit: "0.00",
                credit: salesGst.igst,
                narration: "IGST @ 18%",
              },
            ]
          : [
              {
                accountCode: "2310",
                accountName: "Output CGST",
                debit: "0.00",
                credit: salesGst.cgst,
                narration: "CGST @ 9%",
              },
              {
                accountCode: "2320",
                accountName: "Output SGST",
                debit: "0.00",
                credit: salesGst.sgst,
                narration: "SGST @ 9%",
              },
            ]),
      ],
    });

    // 2. Consultant Payout with TDS 194J (or Contractor 194C on alternate months)
    const is194J = win.index % 2 === 0;
    const feeBase = fmtMoney(is194J ? "75000.00" : "42000.00");
    const tds = computeTdsDetail({
      section: is194J ? "194J" : "194C",
      deducteePan: is194J ? "ABCPV8821K" : "AACCA4102M",
      baseAmount: feeBase,
      ratePercent: is194J ? "10" : "2",
    });
    const prevSpend =
      projectSpend.get(project.projectCode) ?? new MoneyDecimal(0);
    const updatedSpend = prevSpend.plus(feeBase);
    projectSpend.set(project.projectCode, updatedSpend);

    const consultNo = `VCA/CON/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: consultNo,
      voucherType: "purchase",
      date: pickDayInMonth(win, 12),
      monthKey: win.monthKey,
      partyName: is194J
        ? "Arora Solutions Consultant"
        : "PixelPrint Studio LLP",
      narration: is194J
        ? `Technical consulting fee (TDS 194J) — ${project.projectCode}`
        : `Campaign production contractor (TDS 194C) — ${project.projectCode}`,
      isInvoice: true,
      tds,
      cpcRef: {
        projectCode: project.projectCode,
        projectName: project.projectName,
        costCentreCode: project.costCentreCode,
        profitCentreCode: project.profitCentreCode,
        budgetAmount: project.monthlyBudget,
        actualAmount: feeBase,
      },
      lines: [
        {
          accountCode: is194J ? "5510" : "5520",
          accountName: is194J ? "Consultant Fees" : "Sub-Contractor Expenses",
          debit: tds.baseAmount,
          credit: "0.00",
          narration: `Project ${project.projectCode}`,
          costCentreCode: project.costCentreCode,
          profitCentreCode: project.profitCentreCode,
        },
        {
          accountCode: "2410",
          accountName: `TDS Payable - ${tds.section}`,
          debit: "0.00",
          credit: tds.tdsAmount,
          narration: `TDS @ ${tds.ratePercent}%`,
        },
        {
          accountCode: "2050",
          accountName: is194J
            ? "Arora Solutions Consultant"
            : "PixelPrint Studio LLP",
          debit: "0.00",
          credit: tds.netPayable,
          narration: `Net payable`,
        },
      ],
    });

    // 3. Reverse Charge Mechanism (RCM) Legal / GTA Services entry
    const rcmBase = "25000.00";
    const rcmGst = computeGstBreakdown({
      supplyType: "rcm",
      supplierStateCode: FIRM_STATE_CODE,
      placeOfSupplyStateCode: FIRM_STATE_CODE,
      hsnSac: "998211",
      gstRatePercent: "18",
      taxableValue: rcmBase,
    });
    const rcmNo = `VCA/RCM/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: rcmNo,
      voucherType: "journal",
      date: pickDayInMonth(win, 19),
      monthKey: win.monthKey,
      partyName: "Adv. R.K. Malhotra Chambers",
      narration: `Legal services under Reverse Charge Mechanism (RCM)`,
      isInvoice: false,
      gst: rcmGst,
      lines: [
        {
          accountCode: "5610",
          accountName: "Legal & Statutory Fees (RCM)",
          debit: rcmGst.taxableValue,
          credit: "0.00",
          narration: "Legal service fee",
          costCentreCode: "CC-OPS",
          profitCentreCode: "PC-ADVISORY",
        },
        {
          accountCode: "1310",
          accountName: "Input CGST (RCM Credit)",
          debit: rcmGst.cgst,
          credit: "0.00",
          narration: "RCM CGST credit",
        },
        {
          accountCode: "1320",
          accountName: "Input SGST (RCM Credit)",
          debit: rcmGst.sgst,
          credit: "0.00",
          narration: "RCM SGST credit",
        },
        {
          accountCode: "2060",
          accountName: "Adv. R.K. Malhotra Chambers",
          debit: "0.00",
          credit: rcmGst.taxableValue,
          narration: "Payable to advocate",
        },
        {
          accountCode: "2340",
          accountName: "Output CGST Payable (RCM)",
          debit: "0.00",
          credit: rcmGst.cgst,
          narration: "RCM liability CGST",
        },
        {
          accountCode: "2350",
          accountName: "Output SGST Payable (RCM)",
          debit: "0.00",
          credit: rcmGst.sgst,
          narration: "RCM liability SGST",
        },
      ],
    });
  }

  // 4. Add 2 AI-suggested receipt OCR DRAFT entries (strictly drafts, never auto-posted)
  const latestWin = windows[windows.length - 1]!;
  for (let i = 1; i <= 2; i += 1) {
    const dNo = `VCA/DRF/${String(i).padStart(4, "0")}`;
    const amt = i === 1 ? "4850.00" : "11200.00";
    pushVoucher({
      voucherNumber: dNo,
      voucherType: "journal",
      date: pickDayInMonth(latestWin, 22 + i),
      monthKey: latestWin.monthKey,
      partyName: i === 1 ? "CloudHost India" : "IndiGo Corporate Travel",
      narration:
        i === 1
          ? "AI OCR Draft: SaaS hosting invoice awaiting approval"
          : "AI OCR Draft: Client site visit airfare awaiting approval",
      isInvoice: false,
      isDraft: true,
      aiSuggested: true,
      aiConfidence: i === 1 ? "0.94" : "0.87",
      lines: [
        {
          accountCode: i === 1 ? "5710" : "5720",
          accountName:
            i === 1 ? "Cloud & SaaS Subscriptions" : "Travel & Conveyance",
          debit: amt,
          credit: "0.00",
          narration: "AI-suggested draft debit",
          costCentreCode: "CC-ENG",
          profitCentreCode: "PC-ADVISORY",
        },
        {
          accountCode: "2080",
          accountName: i === 1 ? "CloudHost India" : "IndiGo Corporate Travel",
          debit: "0.00",
          credit: amt,
          narration: "AI-suggested draft credit",
        },
      ],
    });
  }

  const projectBudgets: DemoCpcBudgetRef[] = PROJECTS.map((p) => ({
    projectCode: p.projectCode,
    projectName: p.projectName,
    costCentreCode: p.costCentreCode,
    profitCentreCode: p.profitCentreCode,
    budgetAmount: fmtMoney(
      new MoneyDecimal(p.monthlyBudget).times(
        Math.ceil(windows.length / PROJECTS.length),
      ),
    ),
    actualAmount: fmtMoney(
      projectSpend.get(p.projectCode) ?? new MoneyDecimal(0),
    ),
  }));

  return {
    key: "services_agency",
    slug: "verma-advisory",
    companyId: deterministicUuid("company", "verma-advisory"),
    legalName: "Verma & Co. Advisory LLP",
    tradeName: "Verma Advisory",
    gstin: makeValidGstin("07AABFV3920E1Z"),
    stateCode: FIRM_STATE_CODE,
    archetype: "GST Services / Agency Firm (TDS 194J/194C, RCM, CPC Budgets)",
    monthsCovered: windows.length,
    fromDate: windows[0]!.firstDay,
    toDate: windows[windows.length - 1]!.lastDay,
    godowns: GODOWNS,
    projectBudgets,
    vouchers,
    summary: buildVoucherSummary(vouchers),
  };
}
