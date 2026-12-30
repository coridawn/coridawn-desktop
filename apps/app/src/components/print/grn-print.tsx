import Decimal from "decimal.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { DocumentPrintShell } from "./document-print-shell";

export interface GrnPrintProps {
  grnNumber: string;
  grnDate: string;
  supplierName: string;
  poNumber?: string | null;
  godownName?: string | null;
  challanNumber?: string | null;
  vehicleNumber?: string | null;
  notes?: string | null;
  lines: Array<{
    key: string;
    itemName: string;
    unitSymbol?: string | null;
    conversionFactor?: string | null;
    baseUnit?: string | null;
    receivedQty: string;
    acceptedQty: string;
    rejectedQty: string;
    batchNo?: string | null;
  }>;
  printOnly?: boolean;
}

export function GrnPrint({
  grnNumber,
  grnDate,
  supplierName,
  poNumber,
  godownName,
  challanNumber,
  vehicleNumber,
  notes,
  lines,
  printOnly = true,
}: GrnPrintProps) {
  return (
    <DocumentPrintShell
      paper="a4-portrait"
      printOnly={printOnly}
      className="mx-auto max-w-[210mm] p-6"
    >
      <div className="flex items-start justify-between border-b-2 border-stone-900 pb-4">
        <div>
          <h1 className="text-lg font-bold uppercase text-stone-900">
            Goods Receipt Note (GRN)
          </h1>
          <p className="mt-1 text-xs text-stone-600">
            Supplier: <strong className="text-stone-900">{supplierName}</strong>
          </p>
          {godownName && (
            <p className="text-xs text-stone-600">Godown: {godownName}</p>
          )}
        </div>
        <div className="text-right text-xs">
          <div>
            <span className="text-stone-500">GRN No:</span>{" "}
            <strong className="tabular-nums">{grnNumber || "DRAFT"}</strong>
          </div>
          <div>
            <span className="text-stone-500">Date:</span>{" "}
            <span className="tabular-nums">{grnDate}</span>
          </div>
          {poNumber && (
            <div>
              <span className="text-stone-500">PO Ref:</span> {poNumber}
            </div>
          )}
          {challanNumber && (
            <div>
              <span className="text-stone-500">Supplier Challan:</span>{" "}
              {challanNumber}
            </div>
          )}
          {vehicleNumber && (
            <div>
              <span className="text-stone-500">Vehicle No:</span>{" "}
              {vehicleNumber}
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
              <TableHead className="py-2 pr-4">Batch</TableHead>
              <TableHead className="py-2 pr-4 text-right">Received</TableHead>
              <TableHead className="py-2 pr-4 text-right">Accepted</TableHead>
              <TableHead className="py-2 text-right">Rejected</TableHead>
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
              const baseAccepted = showBase
                ? new Decimal(line.acceptedQty || "0")
                    .times(factorDec)
                    .toDecimalPlaces(4)
                    .toString()
                : null;
              return (
                <TableRow key={line.key}>
                  <TableCell className="py-2 pr-2 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="py-2 pr-4 font-medium">
                    {line.itemName}
                  </TableCell>
                  <TableCell className="py-2 pr-4 tabular-nums">
                    {line.batchNo || "—"}
                  </TableCell>
                  <TableCell className="py-2 pr-4 text-right tabular-nums">
                    {line.receivedQty} {line.unitSymbol || ""}
                  </TableCell>
                  <TableCell className="py-2 pr-4 text-right font-semibold tabular-nums">
                    <div>
                      {line.acceptedQty} {line.unitSymbol || ""}
                    </div>
                    {showBase && baseAccepted && (
                      <div className="text-[11px] font-normal text-stone-500">
                        (= {baseAccepted} {baseSym})
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="py-2 text-right tabular-nums">
                    {line.rejectedQty} {line.unitSymbol || ""}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {notes && (
        <div
          data-print-keep
          className="border-t border-stone-300 pt-3 text-xs text-stone-700"
        >
          <strong>Inspection Remarks / Notes:</strong> {notes}
        </div>
      )}

      <div
        data-print-keep
        className="mt-12 grid grid-cols-3 gap-6 border-t border-stone-300 pt-6 text-xs"
      >
        <div className="border-t border-stone-400 pt-1 text-stone-600">
          Storekeeper Signature
        </div>
        <div className="border-t border-stone-400 pt-1 text-center text-stone-600">
          QC Inspector Signature
        </div>
        <div className="border-t border-stone-400 pt-1 text-right text-stone-600">
          Authorised Signatory
        </div>
      </div>
    </DocumentPrintShell>
  );
}
