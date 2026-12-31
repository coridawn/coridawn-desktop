"use client";

import * as React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Paper } from "@/modules/transactions/components/entry-flow/v3/paper/Paper";
import { PageHeader } from "@/modules/transactions/components/entry-flow/v3/paper/PageHeader";
import { PartyBlock } from "@/modules/transactions/components/entry-flow/v3/paper/PartyBlock";
import { DetailsGrid } from "@/modules/transactions/components/entry-flow/v3/paper/DetailsGrid";
import { TotalsStack } from "@/modules/transactions/components/entry-flow/v3/paper/TotalsStack";
import { FooterBlocks } from "@/modules/transactions/components/entry-flow/v3/paper/FooterBlocks";
import { saleBlueprint } from "@/modules/transactions/components/entry-flow/v3/blueprints/sale";
import { FALLBACK_COMPANY_PROFILE } from "@/modules/transactions/components/entry-flow/types";

const QA_COMPANY_PROFILE = {
  ...FALLBACK_COMPANY_PROFILE,
  tradeName: "Apex Distributors",
  legalName: "Apex Precision Distributors Pvt. Ltd.",
  gstin: "27AABCA9021D1Z4",
  stateCode: "27",
  address: "Plot 42, MIDC Phase II, Andheri East, Mumbai 400093",
  signatoryName: "Apex Precision Distributors Pvt. Ltd.",
};

export function StudioPaperQa({
  templateId,
  rows = 1,
}: {
  templateId: "modern-gst-a4" | "classic-tally-gst";
  rows?: number;
}) {
  const isClassic = templateId === "classic-tally-gst";
  const lineRows = Array.from({ length: rows }, (_, i) => ({
    idx: i + 1,
    name: rows === 1 ? "" : `Industrial Steel Bearing 620${i % 9}ZZ — Grade A`,
    hsn: rows === 1 ? "" : "848210",
    qty: "1",
    rate: rows === 1 ? "0.00" : "450.00",
    gst: rows === 1 ? "" : "18%",
    amount: rows === 1 ? "₹0.00" : "₹531.00",
  }));

  return (
    <>
      <h1 className="sr-only">Invoice Studio Preview</h1>
      <Paper
        templateId={templateId}
        header={
          <PageHeader
            blueprint={saleBlueprint}
            companyProfile={QA_COMPANY_PROFILE}
            documentTitle="TAX INVOICE"
            onDocumentTitleChange={() => {}}
            voucherNumber="INV/26-27/0019"
            onVoucherNumberChange={() => {}}
            selectedCopyLabel="Original for Recipient"
            onCopyLabelChange={() => {}}
            templateId={templateId}
          />
        }
        footer={
          <FooterBlocks
            notes=""
            onNotesChange={() => {}}
            terms="Payment is due within the agreed credit period."
            onTermsChange={() => {}}
            companyProfile={QA_COMPANY_PROFILE}
            totalAmount="0.00"
            voucherNumber="INV/26-27/0019"
            preview={null}
            hsnSummary={[
              {
                hsnSac: "",
                taxableAmount: "0.00",
                taxRatePct: "0",
                cgstAmount: "0.00",
                sgstAmount: "0.00",
                igstAmount: "0.00",
                cessAmount: "0.00",
                totalTax: "0.00",
              },
            ]}
            templateId={templateId}
            blueprint={saleBlueprint}
          />
        }
      >
        <PartyBlock
          blueprint={saleBlueprint}
          parties={[]}
          selectedPartyId=""
          onSelectPartyId={() => {}}
          billingAddress=""
          onBillingAddressChange={() => {}}
          shippingAddress=""
          onShippingAddressChange={() => {}}
          hasShipTo={false}
          onToggleShipTo={() => {}}
          placeOfSupplyStateCode="27"
          onPlaceOfSupplyChange={() => {}}
          companyStateCode="27"
          templateId={templateId}
        />
        <DetailsGrid
          issueDate="2026-12-26"
          onIssueDateChange={() => {}}
          dueDate="2027-01-25"
          onDueDateChange={() => {}}
          creditDays={30}
          onCreditDaysChange={() => {}}
          amountDue="0.00"
          reference=""
          onReferenceChange={() => {}}
          poNumber=""
          onPoNumberChange={() => {}}
          transportDetails={{}}
          onTransportDetailsChange={() => {}}
          templateId={templateId}
          blueprint={saleBlueprint}
        />
        <div
          className={
            isClassic
              ? "overflow-hidden border border-paper-foreground"
              : "overflow-hidden rounded-control border border-paper-border"
          }
        >
          <Table
            borderless
            data-print-table="lines"
            className="w-full border-collapse"
          >
            <TableHeader>
              <TableRow
                className={
                  isClassic ? "border-b border-paper-foreground" : undefined
                }
              >
                <TableHead className="w-8 px-1 text-center text-th text-paper-label">
                  #
                </TableHead>
                <TableHead className="min-w-44 text-left text-th text-paper-label">
                  Item &amp; Description
                </TableHead>
                <TableHead className="w-22 whitespace-nowrap text-left text-th text-paper-label">
                  HSN / SAC
                </TableHead>
                <TableHead className="w-20 whitespace-nowrap text-right text-th text-paper-label">
                  Qty
                </TableHead>
                <TableHead className="w-24 whitespace-nowrap text-right text-th text-paper-label">
                  Rate
                </TableHead>
                <TableHead className="w-20 min-w-20 whitespace-nowrap text-center text-th text-paper-label">
                  GST %
                </TableHead>
                <TableHead className="w-26 whitespace-nowrap text-right text-th text-paper-label">
                  Amount
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lineRows.map((row) => (
                <TableRow key={row.idx}>
                  <TableCell className="text-center tabular-nums">
                    {row.idx}
                  </TableCell>
                  <TableCell>
                    {row.name || (
                      <>
                        <span className="print:hidden text-muted-foreground">
                          Select item
                        </span>
                        <span className="hidden print:inline text-paper-muted">
                          —
                        </span>
                      </>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {row.hsn || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.qty} Nos
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    ₹{row.rate}
                  </TableCell>
                  <TableCell className="text-center tabular-nums">
                    {row.gst || (
                      <>
                        <span className="print:hidden text-muted-foreground">
                          Select
                        </span>
                        <span className="hidden print:inline text-paper-muted">
                          —
                        </span>
                      </>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {row.amount}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <TotalsStack
          subtotal="0.00"
          preview={null}
          discount="0.00"
          onDiscountChange={() => {}}
          charges={[]}
          onChargesChange={() => {}}
          tdsRate="0"
          onTdsRateChange={() => {}}
          tcsRate="0"
          onTcsRateChange={() => {}}
          roundOff="0.00"
          onRoundOffChange={() => {}}
          total="0.00"
          templateId={templateId}
        />
      </Paper>
    </>
  );
}
