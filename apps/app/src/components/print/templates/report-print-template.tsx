"use client";

import * as React from "react";
import { getPrintPaperSpec, type PrintPaperId } from "@coridawn/ui/print";
import { Table } from "@coridawn/ui/components/ui/table";
import { cn } from "@coridawn/ui/lib/utils";

export interface ReportPrintColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  widthPct?: number;
}

export interface ReportPrintData {
  companyName: string;
  reportTitle: string;
  periodLabel: string;
  columns: ReportPrintColumn[];
  rows: Array<Record<string, string>>;
  totalsRow?: Record<string, string>;
}

/**
 * Multi-column Financial / GST Report & Ledger print template.
 * Auto-selects `a4-landscape` when column count > 6 so wide registers never clip.
 */
export function ReportPrintTemplate({
  data,
  paperId,
  className,
}: {
  data: ReportPrintData;
  paperId?: PrintPaperId;
  className?: string;
}) {
  const effectivePaper: PrintPaperId =
    paperId ?? (data.columns.length > 6 ? "a4-landscape" : "a4-portrait");
  const spec = getPrintPaperSpec(effectivePaper);
  const defaultWidth = Math.floor(1000 / Math.max(1, data.columns.length)) / 10;

  return (
    <div
      data-print-root=""
      data-print-paper={spec.id}
      className={cn(
        "cd-print-sheet bg-paper text-paper-foreground text-[10px] leading-[1.35] tabular-nums",
        className,
      )}
      style={{
        width: `${spec.widthMm}mm`,
        maxWidth: `${spec.widthMm}mm`,
        minHeight: spec.heightMm ? `${spec.heightMm}mm` : undefined,
        padding: `${spec.paddingMm.top}mm ${spec.paddingMm.right}mm ${spec.paddingMm.bottom}mm ${spec.paddingMm.left}mm`,
      }}
    >
      <div className="flex justify-between items-end border-b-2 border-paper-foreground/80 pb-2 mb-3">
        <div>
          <h1 className="text-sm font-bold">{data.companyName}</h1>
          <div className="text-xs font-semibold">{data.reportTitle}</div>
        </div>
        <div className="text-right text-[10px] text-paper-muted">
          <div>{data.periodLabel}</div>
          <div>
            {spec.shortLabel} · {data.rows.length} rows
          </div>
        </div>
      </div>

      <Table
        borderless
        data-print-table="lines"
        className="w-full border-collapse"
      >
        <thead>
          <tr className="border-b border-paper-foreground/70 bg-paper-accent font-semibold">
            {data.columns.map((col) => (
              <th
                key={col.key}
                style={{ width: `${col.widthPct ?? defaultWidth}%` }}
                className={cn(
                  "py-1.5 px-1.5 break-words",
                  col.align === "right" ? "text-right" : "text-left",
                )}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, idx) => (
            <tr
              key={`r-${idx}`}
              className="border-b border-paper-border/70 print-keep-together"
            >
              {data.columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    "py-1 px-1.5 break-words",
                    col.align === "right" ? "text-right" : "text-left",
                  )}
                >
                  {row[col.key] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {data.totalsRow && (
          <tfoot>
            <tr className="border-t-2 border-paper-foreground/80 font-bold bg-paper-accent/50 print-keep-together">
              {data.columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    "py-1.5 px-1.5",
                    col.align === "right" ? "text-right" : "text-left",
                  )}
                >
                  {data.totalsRow?.[col.key] ?? ""}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </Table>
    </div>
  );
}
