"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  buildDynamicPageCss,
  getPrintPaperSpec,
  type PrintPaperId,
} from "@coridawn/ui/print";
import {
  VoucherPrintTemplate,
  type VoucherPrintData,
} from "@/components/print/templates/voucher-print-template";
import {
  ItemMasterPrintTemplate,
  PartyStatementPrintTemplate,
} from "@/components/print/templates/master-print-templates";
import { ReportPrintTemplate } from "@/components/print/templates/report-print-template";
import { PurchaseOrderEditor } from "@/modules/procurement/purchase-order-editor";
import { PurchaseBillEditor } from "@/modules/procurement/purchase-bill-editor";
import { StudioPaperQa } from "./studio-paper-qa";
import type { VoucherPrintTemplateId } from "@/lib/print/print-settings";

function makeSampleVoucher(rowCount: number): VoucherPrintData {
  const lines = Array.from({ length: rowCount }, (_, i) => ({
    id: `line-${i + 1}`,
    name: `Precision Industrial Bearing 620${i % 9}ZZ — Batch Grade A`,
    hsnSac: "848210",
    qty: String(i + 1),
    unit: "Nos",
    rate: "450.00",
    discount: i % 3 === 0 ? "10.00" : "0.00",
    taxable: String(((i + 1) * 450 - (i % 3 === 0 ? 10 : 0)).toFixed(2)),
    gstRate: "18",
    taxAmount: String(
      (((i + 1) * 450 - (i % 3 === 0 ? 10 : 0)) * 0.18).toFixed(2),
    ),
    total: String((((i + 1) * 450 - (i % 3 === 0 ? 10 : 0)) * 1.18).toFixed(2)),
  }));

  return {
    documentTitle: "Tax Invoice",
    voucherNumber: "INV/2026-27/0142",
    date: "2026-12-26",
    dueDate: "2027-01-25",
    referenceNo: "PO/2026-27/0089",
    companyName: "Apex Industrial Distributors Pvt. Ltd.",
    companyAddress: "Plot 42, MIDC Phase II, Andheri East, Mumbai 400093",
    companyGstin: "27AABCA1234F1Z5",
    companyState: "27 - Maharashtra",
    partyName: "Shree Ganesh Engineering Works",
    partyAddress: "Gala 18, Bhosari Industrial Estate, Pune 411026",
    partyGstin: "27AABCS5678G1Z9",
    placeOfSupply: "27 - Maharashtra",
    isInterstate: false,
    lines,
    hsnSummary: [
      {
        hsnSac: "848210",
        taxable: "54,000.00",
        cgst: "4,860.00",
        sgst: "4,860.00",
        igst: "0.00",
        totalTax: "9,720.00",
      },
    ],
    subtotal: "54,000.00",
    discountTotal: "100.00",
    cgst: "4,851.00",
    sgst: "4,851.00",
    igst: "0.00",
    roundOff: "0.00",
    grandTotal: "63,602.00",
    amountInWords: "Sixty Three Thousand Six Hundred Two Rupees Only",
    bankName: "HDFC Bank, Andheri East",
    bankAccount: "50200012345678",
    bankIfsc: "HDFC0000123",
    upiId: "apexdistributors@hdfcbank",
    terms:
      "Payment due within 30 days. Disputes subject to Mumbai jurisdiction.",
    signatoryName: "Rajesh Kulkarni",
  };
}

const SAMPLE_MASTERS = {
  companyStateCode: "27",
  multiGodownEnabled: true,
  suppliers: [
    {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Bharat Steel Traders",
      gstin: "27AAACB1234A1Z5",
      stateCode: "27",
      creditPeriodDays: 30,
    },
  ],
  stockItems: [
    {
      id: "22222222-2222-2222-2222-222222222222",
      name: "Steel Rod 10mm",
      unitSymbol: "Kg",
      hsnSac: "7214",
      gstRate: "18.00",
      buyingPrice: "62.00",
      itemType: "stock",
      isBatchWise: false,
      isSerialWise: false,
      trackExpiry: false,
      shelfLifeDays: null,
      defaultGodownId: "33333333-3333-3333-3333-333333333333",
      isActive: true,
    },
    {
      id: "44444444-4444-4444-4444-444444444444",
      name: "Freight & Delivery Service",
      unitSymbol: "Job",
      hsnSac: "996511",
      gstRate: "18.00",
      buyingPrice: "1500.00",
      itemType: "service",
      isBatchWise: false,
      isSerialWise: false,
      trackExpiry: false,
      shelfLifeDays: null,
      defaultGodownId: null,
      isActive: true,
    },
  ],
  godowns: [
    {
      id: "33333333-3333-3333-3333-333333333333",
      name: "Main Warehouse",
      allowDirectStock: true,
      isActive: true,
      isDefault: true,
      parentId: null,
      hierarchyPath: "Main Warehouse",
    },
  ],
  settings: {
    poApprovalEnabled: false,
    poApprovalThreshold: "100000.00",
    threeWayMatchEnabled: true,
    threeWayMatchQtyTolerancePct: "2.00",
    threeWayMatchRateTolerancePct: "1.00",
    grnAutoPostGl: false,
    grnAccrualEnabled: false,
    defaultGrnAccrualAccountId: null,
    defaultPpvAccountId: null,
  },
};

function PrintQaInner() {
  const params = useSearchParams();
  const mode = params.get("mode") ?? "print-voucher";
  const paper = (params.get("paper") ?? "a4-portrait") as PrintPaperId;
  const template = (params.get("template") ??
    "modern-chalkhill") as VoucherPrintTemplateId;
  const rows = Math.max(1, Number(params.get("rows") ?? "1"));

  const effectivePaper =
    mode === "print-report" ? ("a4-landscape" as PrintPaperId) : paper;
  const spec = getPrintPaperSpec(effectivePaper);
  const [thermalHeightMm, setThermalHeightMm] = React.useState<number | null>(
    null,
  );
  React.useLayoutEffect(() => {
    if (!spec.isThermal || !mode.startsWith("print-")) {
      setThermalHeightMm(null);
      return;
    }
    const el = document.querySelector(
      "[data-print-root]",
    ) as HTMLElement | null;
    if (el) {
      const mm = Math.max(60, Math.ceil((el.scrollHeight * 25.4) / 96) + 6);
      setThermalHeightMm(mm);
    }
  }, [spec.isThermal, mode, rows, paper, template]);

  const dynamicCss = React.useMemo(
    () =>
      mode.startsWith("print-")
        ? buildDynamicPageCss(spec, thermalHeightMm)
        : "",
    [mode, spec, thermalHeightMm],
  );

  if (mode === "studio-paper") {
    const studioTemplate =
      template === ("classic-tally-gst" as string)
        ? "classic-tally-gst"
        : "modern-gst-a4";
    return (
      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <StudioPaperQa templateId={studioTemplate} rows={rows} />
      </main>
    );
  }

  if (mode === "po") {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl p-5 focus:outline-none"
      >
        <PurchaseOrderEditor masters={SAMPLE_MASTERS} />
      </main>
    );
  }

  if (mode === "bill") {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl p-5 focus:outline-none"
      >
        <PurchaseBillEditor
          masters={SAMPLE_MASTERS}
          accounts={[
            {
              id: "55555555-5555-5555-5555-555555555555",
              name: "Purchase Account",
              code: "PUR",
              isParty: false,
              partyType: null,
              reservedKey: null,
              gstin: null,
              stateCode: null,
              creditPeriodDays: null,
              balance: "0.00",
              gstinStatus: null,
              gstTaxpayerType: null,
              gstRegistrationType: null,
            } as never,
          ]}
          taxRates={[]}
          initialBillNumber="PUR/0001"
        />
      </main>
    );
  }

  return (
    <main id="main-content" tabIndex={-1} className="focus:outline-none">
      <style id="cd-qa-dynamic-page-css">{dynamicCss}</style>
      {mode === "print-voucher" && (
        <VoucherPrintTemplate
          data={makeSampleVoucher(rows)}
          paperId={effectivePaper}
          templateId={template}
        />
      )}
      {mode === "print-item" && (
        <ItemMasterPrintTemplate
          paperId={effectivePaper}
          data={{
            companyName: "Apex Industrial Distributors Pvt. Ltd.",
            showLabelGrid: true,
            items: [
              {
                name: "Steel Rod 10mm",
                sku: "SR-10MM",
                itemType: "stock",
                hsnSac: "7214",
                unit: "Kg",
                gstRate: "18",
                buyingPrice: "55.00",
                sellingPrice: "65.00",
                currentStock: "120",
              },
              {
                name: "AMC Installation Service",
                sku: "SRV-AMC",
                itemType: "service",
                hsnSac: "9987",
                unit: "Hrs",
                gstRate: "18",
                buyingPrice: "0.00",
                sellingPrice: "2500.00",
                currentStock: null,
              },
              {
                name: "Packing Tape & Labels",
                sku: "NS-TAPE",
                itemType: "non-stock",
                hsnSac: "3919",
                unit: "Roll",
                gstRate: "18",
                buyingPrice: "45.00",
                sellingPrice: "0.00",
                currentStock: null,
              },
            ],
          }}
        />
      )}
      {mode === "print-party" && (
        <PartyStatementPrintTemplate
          paperId={effectivePaper}
          data={{
            companyName: "Apex Industrial Distributors Pvt. Ltd.",
            partyName: "Shree Ganesh Engineering Works",
            role: "Customer",
            gstin: "27AABCS5678G1Z9",
            address: "Pune, Maharashtra 411026",
            phone: "+91 98200 12345",
            creditLimit: "5,00,000.00",
            openingBalance: "12,500.00 Dr",
            closingBalance: "76,102.00 Dr",
            periodLabel: "01 Apr 2026 – 26 Dec 2026",
            entries: [
              {
                date: "2026-12-01",
                voucherNumber: "INV/2026-27/0101",
                voucherType: "Sales Invoice",
                debit: "63,602.00",
                credit: "0.00",
                balance: "76,102.00 Dr",
              },
            ],
          }}
        />
      )}
      {mode === "print-report" && (
        <ReportPrintTemplate
          paperId="a4-landscape"
          data={{
            companyName: "Apex Industrial Distributors Pvt. Ltd.",
            reportTitle: "GSTR-1 Sales Register (Summary)",
            periodLabel: "FY 2026-27 · Apr–Dec 2026",
            columns: [
              { key: "date", label: "Date", widthPct: 9 },
              { key: "inv", label: "Invoice #", widthPct: 14 },
              { key: "party", label: "Customer", widthPct: 18 },
              { key: "gstin", label: "GSTIN", widthPct: 13 },
              { key: "pos", label: "PoS", widthPct: 7 },
              {
                key: "taxable",
                label: "Taxable",
                align: "right",
                widthPct: 11,
              },
              { key: "cgst", label: "CGST", align: "right", widthPct: 9 },
              { key: "sgst", label: "SGST", align: "right", widthPct: 9 },
              { key: "total", label: "Total", align: "right", widthPct: 10 },
            ],
            rows: Array.from({ length: 18 }, (_, i) => ({
              date: `2026-12-${String((i % 25) + 1).padStart(2, "0")}`,
              inv: `INV/26-27/${String(i + 1).padStart(4, "0")}`,
              party: `Shree Ganesh Works Unit ${i + 1}`,
              gstin: "27AABCS5678G1Z9",
              pos: "27-MH",
              taxable: "54,000.00",
              cgst: "4,860.00",
              sgst: "4,860.00",
              total: "63,720.00",
            })),
            totalsRow: {
              date: "TOTAL",
              taxable: "9,72,000.00",
              cgst: "87,480.00",
              sgst: "87,480.00",
              total: "11,46,960.00",
            },
          }}
        />
      )}
    </main>
  );
}

export default function PrintQaPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_DEV_UI !== "1"
  ) {
    return null;
  }
  return (
    <React.Suspense fallback={null}>
      <PrintQaInner />
    </React.Suspense>
  );
}
