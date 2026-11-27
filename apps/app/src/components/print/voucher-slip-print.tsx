import { formatINR } from "@indisoftpro/i18n";
import type { CustomVoucherPayload } from "@indisoftpro/services/custom-document-types";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { DocumentPrintShell } from "./document-print-shell";

export interface VoucherSlipLine {
  id: string;
  accountName: string;
  debit: string;
  credit: string;
  narration?: string | null;
}

export interface VoucherSlipPrintProps {
  company: {
    legalName: string;
    addressLine?: string | null;
    gstin?: string | null;
    contactLine?: string | null;
    logoUrl?: string | null;
  };
  documentTitle: string;
  voucherNumber: string;
  date: string;
  partyName?: string | null;
  reference?: string | null;
  narration?: string | null;
  customFields?: CustomVoucherPayload | null;
  totalAmount: string;
  amountInWords: string;
  lines: VoucherSlipLine[];
}

export function VoucherSlipPrint({
  company,
  documentTitle,
  voucherNumber,
  date,
  partyName,
  reference,
  narration,
  customFields,
  totalAmount,
  amountInWords,
  lines,
}: VoucherSlipPrintProps) {
  return (
    <DocumentPrintShell
      paper="a4-portrait"
      className="mx-auto max-w-[210mm] p-8 shadow-xs"
    >
      <div className="border-b-2 border-neutral-900 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold uppercase text-neutral-900">
              {company.legalName}
            </h1>
            {company.addressLine && (
              <p className="mt-1 text-xs text-neutral-600">
                {company.addressLine}
              </p>
            )}
            {company.gstin && (
              <p className="text-xs text-neutral-600">GSTIN: {company.gstin}</p>
            )}
            {company.contactLine && (
              <p className="text-xs text-neutral-600">{company.contactLine}</p>
            )}
          </div>
          <div className="text-right">
            <div className="inline-block rounded border border-neutral-900 px-3 py-1 text-xs font-bold uppercase tracking-wider">
              {documentTitle}
            </div>
            <div className="mt-2 text-xs">
              <span className="text-neutral-500">Voucher No:</span>{" "}
              <span className="font-bold tabular-nums">{voucherNumber}</span>
            </div>
            <div className="text-xs">
              <span className="text-neutral-500">Date:</span>{" "}
              <span className="font-semibold tabular-nums">{date}</span>
            </div>
            {reference && (
              <div className="text-xs">
                <span className="text-neutral-500">Reference / Inst #:</span>{" "}
                <span className="font-semibold">{reference}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {partyName && (
        <div className="border-b border-neutral-300 py-3 text-xs">
          <span className="font-bold uppercase tracking-wider text-neutral-500">
            Account / Party
          </span>
          <p className="mt-0.5 text-sm font-semibold text-neutral-900">
            {partyName}
          </p>
        </div>
      )}

      <div className="py-4">
        <Table className="w-full text-left text-xs">
          <TableHeader className="border-y-2 border-neutral-900 bg-neutral-50 font-bold uppercase tracking-wider">
            <TableRow>
              <TableHead className="py-2 pr-2">#</TableHead>
              <TableHead className="py-2 pr-4">Particulars / Ledger</TableHead>
              <TableHead className="py-2 pr-4 text-right">Debit (₹)</TableHead>
              <TableHead className="py-2 text-right">Credit (₹)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-neutral-200">
            {lines.map((line, idx) => (
              <TableRow key={line.id}>
                <TableCell className="py-2 pr-2 tabular-nums text-neutral-500">
                  {idx + 1}
                </TableCell>
                <TableCell className="py-2 pr-4">
                  <div className="font-medium text-neutral-900">
                    {line.accountName}
                  </div>
                  {line.narration && (
                    <div className="text-xs text-neutral-600">
                      {line.narration}
                    </div>
                  )}
                </TableCell>
                <TableCell className="py-2 pr-4 text-right font-semibold tabular-nums">
                  {Number(line.debit) > 0 ? formatINR(line.debit) : "—"}
                </TableCell>
                <TableCell className="py-2 text-right font-semibold tabular-nums">
                  {Number(line.credit) > 0 ? formatINR(line.credit) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div
        data-print-keep
        className="mt-2 flex flex-col gap-2 border-t-2 border-neutral-900 pt-3 text-xs"
      >
        <div className="flex items-center justify-between text-sm font-bold">
          <span>Voucher Total</span>
          <span className="tabular-nums">{formatINR(totalAmount)}</span>
        </div>
        <div className="text-neutral-700">
          <span className="font-semibold">Amount in words:</span>{" "}
          {amountInWords}
        </div>
        {narration && (
          <div className="mt-1 rounded bg-neutral-50 p-2.5 text-neutral-700">
            <span className="font-semibold">Narration:</span> {narration}
          </div>
        )}
        {customFields &&
          customFields.fieldsMeta &&
          customFields.fieldsMeta.length > 0 && (
            <div
              data-testid="print-custom-fields"
              className="mt-2 rounded border border-border p-2.5"
            >
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-foreground">
                {customFields.documentTypeName || "Custom document fields"}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                {customFields.fieldsMeta.map((meta) => {
                  const val = customFields.values?.[meta.key];
                  if (
                    val === undefined ||
                    val === null ||
                    String(val).trim() === ""
                  ) {
                    return null;
                  }
                  return (
                    <div key={meta.key} className="flex justify-between gap-2">
                      <span className="text-muted-foreground">{meta.label}:</span>
                      <span className="font-semibold text-foreground">
                        {typeof val === "boolean"
                          ? val
                            ? "Yes"
                            : "No"
                          : String(val)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
      </div>

      <div
        data-print-keep
        className="mt-14 grid grid-cols-3 gap-6 border-t border-neutral-300 pt-6 text-xs"
      >
        <div>
          <div className="mt-8 border-t border-neutral-400 pt-1 text-neutral-600">
            Prepared By
          </div>
        </div>
        <div className="text-center">
          <div className="mt-8 border-t border-neutral-400 pt-1 text-neutral-600">
            Verified / Approved By
          </div>
        </div>
        <div className="text-right">
          <div className="mt-8 border-t border-neutral-400 pt-1 text-neutral-600">
            Receiver&apos;s Signature
          </div>
        </div>
      </div>
    </DocumentPrintShell>
  );
}
