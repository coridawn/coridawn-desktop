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

export interface SalesOrderPrintProps {
  orderNumber: string;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  customerName: string;
  customerPoNumber?: string | null;
  notes?: string | null;
  lines: Array<{
    id: string;
    description: string;
    hsnSac?: string | null;
    orderedQty: string;
    unitSymbol?: string | null;
    conversionFactor?: string | null;
    baseQty?: string | null;
    baseUnit?: string | null;
    rate: string;
    taxRate: string;
    lineTotal: string;
  }>;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  printOnly?: boolean;
}

export function SalesOrderPrint({
  orderNumber,
  orderDate,
  expectedDeliveryDate,
  customerName,
  customerPoNumber,
  notes,
  lines,
  subtotal,
  taxTotal,
  grandTotal,
  printOnly = true,
}: SalesOrderPrintProps) {
  return (
    <DocumentPrintShell
      paper="a4-portrait"
      printOnly={printOnly}
      className="mx-auto max-w-[210mm] p-6"
    >
      <div className="flex items-start justify-between border-b-2 border-stone-900 pb-4">
        <div>
          <h1 className="text-lg font-bold uppercase text-stone-900">
            Sales Order Confirmation
          </h1>
          <p className="mt-1 text-xs text-stone-600">
            Customer: <strong className="text-stone-900">{customerName}</strong>
          </p>
        </div>
        <div className="text-right text-xs">
          <div>
            <span className="text-stone-500">Order No:</span>{" "}
            <strong className="tabular-nums">{orderNumber}</strong>
          </div>
          <div>
            <span className="text-stone-500">Order Date:</span>{" "}
            <span className="tabular-nums">{orderDate}</span>
          </div>
          {expectedDeliveryDate && (
            <div>
              <span className="text-stone-500">Delivery Date:</span>{" "}
              <span className="tabular-nums">{expectedDeliveryDate}</span>
            </div>
          )}
          {customerPoNumber && (
            <div>
              <span className="text-stone-500">Customer PO:</span>{" "}
              {customerPoNumber}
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
              <TableHead className="py-2 text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-stone-200">
            {lines.map((line, idx) => {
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
                <TableRow key={line.id}>
                  <TableCell className="py-2 pr-2 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="py-2 pr-4 font-medium">
                    {line.description}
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
                    {line.taxRate}%
                  </TableCell>
                  <TableCell className="py-2 text-right font-semibold tabular-nums">
                    {formatINR(line.lineTotal)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div
        data-print-keep
        className="flex items-start justify-between gap-8 border-t-2 border-stone-900 pt-4 text-xs"
      >
        <div className="max-w-md text-stone-700">
          {notes && (
            <p>
              <strong>Notes:</strong> {notes}
            </p>
          )}
        </div>
        <div className="w-60 space-y-1">
          <div className="flex justify-between">
            <span>Subtotal:</span>
            <span className="tabular-nums">{formatINR(subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>Tax Total:</span>
            <span className="tabular-nums">{formatINR(taxTotal)}</span>
          </div>
          <div className="flex justify-between border-t border-stone-300 pt-1 text-sm font-bold">
            <span>Grand Total:</span>
            <span className="tabular-nums">{formatINR(grandTotal)}</span>
          </div>
        </div>
      </div>

      <div
        data-print-keep
        className="mt-12 flex justify-between border-t border-stone-300 pt-6 text-xs"
      >
        <div className="w-44 border-t border-stone-400 pt-1 text-stone-600">
          Customer Confirmation
        </div>
        <div className="w-44 border-t border-stone-400 pt-1 text-right text-stone-600">
          Authorised Signatory
        </div>
      </div>
    </DocumentPrintShell>
  );
}
