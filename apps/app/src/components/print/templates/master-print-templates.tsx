"use client";

import * as React from "react";
import { formatVoucherType } from "@coridawn/contracts";
import { getPrintPaperSpec, type PrintPaperId } from "@coridawn/ui/print";
import { Table } from "@coridawn/ui/components/ui/table";
import { cn } from "@coridawn/ui/lib/utils";

export interface ItemMasterPrintData {
  companyName: string;
  items: Array<{
    name: string;
    sku?: string | null;
    itemType: "stock" | "service" | "non-stock";
    hsnSac?: string | null;
    unit?: string | null;
    gstRate?: string | null;
    sellingPrice?: string | null;
    buyingPrice?: string | null;
    currentStock?: string | null;
  }>;
  showLabelGrid?: boolean;
}

/**
 * Clean, zero-clipping print template for Item / Service / Non-stock Masters
 * with optional SKU/barcode label grid.
 */
export function ItemMasterPrintTemplate({
  data,
  paperId = "a4-portrait",
  className,
}: {
  data: ItemMasterPrintData;
  paperId?: PrintPaperId;
  className?: string;
}) {
  const spec = getPrintPaperSpec(paperId);
  return (
    <div
      data-print-root=""
      data-print-paper={spec.id}
      className={cn(
        "cd-print-sheet bg-paper text-paper-foreground text-[11px] leading-[1.4] tabular-nums",
        className,
      )}
      style={{
        width: `${spec.widthMm}mm`,
        maxWidth: `${spec.widthMm}mm`,
        minHeight: spec.heightMm ? `${spec.heightMm}mm` : undefined,
        padding: `${spec.paddingMm.top}mm ${spec.paddingMm.right}mm ${spec.paddingMm.bottom}mm ${spec.paddingMm.left}mm`,
      }}
    >
      <div className="flex justify-between items-end border-b-2 border-paper-foreground/80 pb-2 mb-4">
        <div>
          <h1 className="text-base font-bold">{data.companyName}</h1>
          <p className="text-xs text-paper-muted">
            Item, Service &amp; Non-Stock Master Catalogue
          </p>
        </div>
        <div className="text-right text-[10px] text-paper-muted">
          Total records: {data.items.length}
        </div>
      </div>

      <Table
        borderless
        data-print-table="lines"
        className="w-full border-collapse"
      >
        <thead>
          <tr className="border-b border-paper-foreground/70 bg-paper-accent text-left font-semibold">
            <th className="py-1.5 px-1.5 w-[28%]">Name</th>
            <th className="py-1.5 px-1.5 w-[12%]">Type</th>
            <th className="py-1.5 px-1.5 w-[12%]">HSN / SAC</th>
            <th className="py-1.5 px-1.5 w-[8%]">Unit</th>
            <th className="py-1.5 px-1.5 w-[9%] text-right">GST %</th>
            <th className="py-1.5 px-1.5 w-[11%] text-right">Buy (₹)</th>
            <th className="py-1.5 px-1.5 w-[11%] text-right">Sell (₹)</th>
            <th className="py-1.5 px-1.5 w-[9%] text-right">Stock</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, idx) => (
            <tr
              key={`${item.name}-${idx}`}
              className="border-b border-paper-border print-keep-together"
            >
              <td className="py-1.5 px-1.5 break-words font-medium">
                {item.name}
                {item.sku && (
                  <div className="text-[9px] text-paper-muted">
                    SKU: {item.sku}
                  </div>
                )}
              </td>
              <td className="py-1.5 px-1.5 capitalize">{item.itemType}</td>
              <td className="py-1.5 px-1.5">{item.hsnSac || "—"}</td>
              <td className="py-1.5 px-1.5">{item.unit || "—"}</td>
              <td className="py-1.5 px-1.5 text-right">
                {item.gstRate ?? "0"}%
              </td>
              <td className="py-1.5 px-1.5 text-right">
                {item.buyingPrice ?? "—"}
              </td>
              <td className="py-1.5 px-1.5 text-right">
                {item.sellingPrice ?? "—"}
              </td>
              <td className="py-1.5 px-1.5 text-right">
                {item.itemType === "stock" ? (item.currentStock ?? "0") : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      {data.showLabelGrid && (
        <div className="mt-6 print-keep-together">
          <div className="text-[10px] font-semibold text-paper-muted mb-2">
            SKU Label Grid
          </div>
          <div className="grid grid-cols-3 gap-2">
            {data.items
              .filter((i) => i.itemType === "stock")
              .slice(0, 9)
              .map((item, idx) => (
                <div
                  key={`lbl-${idx}`}
                  className="border border-dashed border-paper-border p-2 text-center"
                >
                  <div className="text-[10px] font-semibold truncate">
                    {item.name}
                  </div>
                  <div className="tabular-nums text-[9px] text-paper-muted">
                    {item.sku || item.hsnSac || "SKU"}
                  </div>
                  <div className="text-xs font-bold mt-0.5">
                    ₹{item.sellingPrice ?? "0.00"}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface PartyStatementPrintData {
  companyName: string;
  partyName: string;
  role: "Customer" | "Supplier";
  gstin?: string | null;
  address?: string | null;
  phone?: string | null;
  creditLimit?: string | null;
  openingBalance: string;
  closingBalance: string;
  periodLabel: string;
  entries: Array<{
    date: string;
    voucherNumber: string;
    voucherType: string;
    debit: string;
    credit: string;
    balance: string;
  }>;
}

/**
 * Clean, zero-clipping print template for Party Master & Statement of Account.
 */
export function PartyStatementPrintTemplate({
  data,
  paperId = "a4-portrait",
  className,
}: {
  data: PartyStatementPrintData;
  paperId?: PrintPaperId;
  className?: string;
}) {
  const spec = getPrintPaperSpec(paperId);
  return (
    <div
      data-print-root=""
      data-print-paper={spec.id}
      className={cn(
        "cd-print-sheet bg-paper text-paper-foreground text-[11px] leading-[1.4] tabular-nums",
        className,
      )}
      style={{
        width: `${spec.widthMm}mm`,
        maxWidth: `${spec.widthMm}mm`,
        minHeight: spec.heightMm ? `${spec.heightMm}mm` : undefined,
        padding: `${spec.paddingMm.top}mm ${spec.paddingMm.right}mm ${spec.paddingMm.bottom}mm ${spec.paddingMm.left}mm`,
      }}
    >
      <div className="flex justify-between items-start border-b-2 border-paper-foreground/80 pb-3 mb-4">
        <div className="space-y-0.5">
          <h1 className="text-base font-bold">{data.companyName}</h1>
          <div className="text-xs font-semibold text-primary">
            Statement of Account ({data.role})
          </div>
          <div className="text-[10px] text-paper-muted">{data.periodLabel}</div>
        </div>
        <div className="text-right space-y-0.5 max-w-[45%]">
          <div className="font-bold break-words">{data.partyName}</div>
          {data.address && (
            <div className="text-[10px] text-paper-muted break-words">
              {data.address}
            </div>
          )}
          {data.gstin && <div className="text-[10px]">GSTIN: {data.gstin}</div>}
          {data.phone && <div className="text-[10px]">{data.phone}</div>}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-4 text-[10px] border border-paper-border p-2.5 bg-paper-accent/50">
        <div>
          <span className="text-paper-muted block">Opening Balance</span>
          <strong className="text-xs">₹{data.openingBalance}</strong>
        </div>
        <div>
          <span className="text-paper-muted block">Credit Limit</span>
          <strong className="text-xs">
            {data.creditLimit ? `₹${data.creditLimit}` : "Not set"}
          </strong>
        </div>
        <div className="text-right">
          <span className="text-paper-muted block">Closing Balance</span>
          <strong className="text-xs">₹{data.closingBalance}</strong>
        </div>
      </div>

      <Table
        borderless
        data-print-table="lines"
        className="w-full border-collapse"
      >
        <thead>
          <tr className="border-b border-paper-foreground/70 bg-paper-accent text-left font-semibold">
            <th className="py-1.5 px-1.5 w-[15%]">Date</th>
            <th className="py-1.5 px-1.5 w-[21%]">Voucher #</th>
            <th className="py-1.5 px-1.5 w-[16%]">Type</th>
            <th className="py-1.5 px-1.5 w-[16%] text-right">Debit (₹)</th>
            <th className="py-1.5 px-1.5 w-[16%] text-right">Credit (₹)</th>
            <th className="py-1.5 px-1.5 w-[16%] text-right">Balance (₹)</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((e, idx) => (
            <tr
              key={`${e.voucherNumber}-${idx}`}
              className="border-b border-paper-border print-keep-together"
            >
              <td className="py-1.5 px-1.5">{e.date}</td>
              <td className="py-1.5 px-1.5 font-medium">{e.voucherNumber}</td>
              <td className="py-1.5 px-1.5">
                {formatVoucherType(e.voucherType, "ca_pro")}
              </td>
              <td className="py-1.5 px-1.5 text-right">{e.debit}</td>
              <td className="py-1.5 px-1.5 text-right">{e.credit}</td>
              <td className="py-1.5 px-1.5 text-right font-semibold">
                {e.balance}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
