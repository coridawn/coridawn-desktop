import Decimal from "decimal.js";
import { formatINR } from "@coridawn/i18n";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { DocumentPrintShell } from "./document-print-shell";

export interface PurchaseOrderPrintProps {
  poNumber: string;
  poDate: string;
  expectedDeliveryDate?: string | null;
  supplierName: string;
  supplierGstin?: string | null;
  deliveryGodownName?: string | null;
  referenceNo?: string | null;
  paymentTerms?: string | null;
  notes?: string | null;
  lines: Array<{
    key: string;
    itemName: string;
    hsnSac?: string | null;
    orderedQty: string;
    unitSymbol?: string | null;
    conversionFactor?: string | null;
    baseQty?: string | null;
    baseUnit?: string | null;
    rate: string;
    gstRate: string;
    amount: string;
  }>;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  printOnly?: boolean;
}

export function PurchaseOrderPrint({
  poNumber,
  poDate,
  expectedDeliveryDate,
  supplierName,
  supplierGstin,
  deliveryGodownName,
  referenceNo,
  paymentTerms,
  notes,
  lines,
  subtotal,
  taxTotal,
  grandTotal,
  printOnly = true,
}: PurchaseOrderPrintProps) {
  return (
    <DocumentPrintShell
      paper="a4-portrait"
      printOnly={printOnly}
      className="mx-auto max-w-[210mm] p-6"
    >
      <div className="flex items-start justify-between border-b-2 border-stone-900 pb-4">
        <div>
          <h1 className="text-lg font-bold uppercase text-stone-900">
            Purchase Order
          </h1>
          <p className="mt-1 text-xs text-stone-600">
            Vendor: <strong className="text-stone-900">{supplierName}</strong>
            {supplierGstin ? ` · GSTIN: ${supplierGstin}` : ""}
          </p>
          {deliveryGodownName && (
            <p className="text-xs text-stone-600">
              Delivery Godown: {deliveryGodownName}
            </p>
          )}
        </div>
        <div className="text-right text-xs">
          <div>
            <span className="text-stone-500">PO No:</span>{" "}
            <strong className="tabular-nums">{poNumber || "DRAFT"}</strong>
          </div>
          <div>
            <span className="text-stone-500">PO Date:</span>{" "}
            <span className="tabular-nums">{poDate}</span>
          </div>
          {expectedDeliveryDate && (
            <div>
              <span className="text-stone-500">Expected Delivery:</span>{" "}
              <span className="tabular-nums">{expectedDeliveryDate}</span>
            </div>
          )}
          {referenceNo && (
            <div>
              <span className="text-stone-500">Reference:</span> {referenceNo}
            </div>
          )}
        </div>
      </div>

      <div className="py-4">
        <Table className="w-full text-left text-xs">
          <TableHeader className="border-y-2 border-stone-900 bg-stone-50 font-bold uppercase">
            <TableRow>
              <TableHead className="py-2 pr-2">#</TableHead>
              <TableHead className="py-2 pr-4">Item Description</TableHead>
              <TableHead className="py-2 pr-4">HSN/SAC</TableHead>
              <TableHead className="py-2 pr-4 text-right">Qty</TableHead>
              <TableHead className="py-2 pr-4 text-right">Rate</TableHead>
              <TableHead className="py-2 pr-4 text-right">GST %</TableHead>
              <TableHead className="py-2 text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-stone-200">
            {lines.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-4 text-center text-muted-foreground"
                >
                  No line items
                </TableCell>
              </TableRow>
            ) : (
              lines.map((line, idx) => {
                let factorDec: Decimal;
                try {
                  factorDec = new Decimal(line.conversionFactor || "1");
                } catch {
                  factorDec = new Decimal(1);
                }
                const sym = line.unitSymbol?.trim() || "";
                const baseSym = line.baseUnit?.trim() || "Nos";
                const showBase =
                  factorDec.gt(1) &&
                  Boolean(sym) &&
                  sym.toLowerCase() !== baseSym.toLowerCase();
                const baseTotal = line.baseQty
                  ? new Decimal(line.baseQty).toDecimalPlaces(4).toString()
                  : new Decimal(line.orderedQty || "0")
                      .times(factorDec)
                      .toDecimalPlaces(4)
                      .toString();
                return (
                  <TableRow key={line.key}>
                    <TableCell className="py-2 pr-2 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="py-2 pr-4 font-medium">
                      {line.itemName}
                    </TableCell>
                    <TableCell className="py-2 pr-4 tabular-nums">
                      {line.hsnSac || "—"}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      <div>
                        {line.orderedQty} {line.unitSymbol || ""}
                      </div>
                      {showBase && (
                        <div className="text-[11px] text-stone-500">
                          (= {baseTotal} {baseSym})
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      {formatINR(line.rate)}
                      {sym ? (
                        <span className="text-[11px] text-stone-500">
                          {" "}
                          / {sym}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      {line.gstRate}%
                    </TableCell>
                    <TableCell className="py-2 text-right font-semibold tabular-nums">
                      {formatINR(line.amount)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div
        data-print-keep
        className="flex items-start justify-between gap-8 border-t-2 border-stone-900 pt-4 text-xs"
      >
        <div className="max-w-md space-y-1 text-stone-700">
          {paymentTerms && (
            <p>
              <strong>Payment Terms:</strong> {paymentTerms}
            </p>
          )}
          {notes && (
            <p>
              <strong>Notes:</strong> {notes}
            </p>
          )}
        </div>
        <div className="w-60 space-y-1">
          <div className="flex justify-between">
            <span>Taxable Subtotal:</span>
            <span className="tabular-nums">{formatINR(subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>GST Total:</span>
            <span className="tabular-nums">{formatINR(taxTotal)}</span>
          </div>
          <div className="flex justify-between border-t border-stone-300 pt-1 text-sm font-bold">
            <span>Order Total:</span>
            <span className="tabular-nums">{formatINR(grandTotal)}</span>
          </div>
        </div>
      </div>

      <div
        data-print-keep
        className="mt-12 flex justify-between border-t border-stone-300 pt-6 text-xs"
      >
        <div className="w-44 border-t border-stone-400 pt-1 text-stone-600">
          Vendor Acceptance
        </div>
        <div className="w-44 border-t border-stone-400 pt-1 text-right text-stone-600">
          Authorised Signatory
        </div>
      </div>
    </DocumentPrintShell>
  );
}
