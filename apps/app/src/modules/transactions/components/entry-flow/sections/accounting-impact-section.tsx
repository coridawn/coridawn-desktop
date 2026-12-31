"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount, FlowPreview } from "@coridawn/services/transactions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";

import { formatInr } from "../indian-states";

export interface AccountingImpactSectionProps {
  preview: FlowPreview | null;
  previewPending: boolean;
  accounts: FlowAccount[];
}

export function AccountingImpactSection({
  preview,
  previewPending,
  accounts,
}: AccountingImpactSectionProps) {
  const [viewMode, setViewMode] = React.useState<"journal" | "plain">(
    "journal",
  );

  const accountNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      map.set(acc.id, acc.name);
    }
    return map;
  }, [accounts]);

  const journalSummary = React.useMemo(() => {
    let totalDr = new Decimal(0);
    let totalCr = new Decimal(0);
    const lines = preview?.lines ?? [];
    for (const line of lines) {
      try {
        const dr = new Decimal(line.debit || "0");
        const cr = new Decimal(line.credit || "0");
        totalDr = totalDr.plus(dr);
        totalCr = totalCr.plus(cr);
      } catch {
        // ignore invalid line
      }
    }
    const diff = totalDr.minus(totalCr).abs();
    // Balanced ONLY if there are at least 2 lines, non-zero total, diff <= 0.01, and no missing ledger names
    const hasNonZero = totalDr.gt(0) && totalCr.gt(0);
    const hasCompleteLedgers =
      lines.length >= 2 &&
      lines.every((l) => {
        const label = l.ledgerName ?? accountNameById.get(l.accountId);
        return Boolean(label && label.trim().length > 0);
      });
    const balanced =
      hasCompleteLedgers && hasNonZero && diff.lte(new Decimal("0.01"));
    return {
      totalDr: totalDr.toFixed(2),
      totalCr: totalCr.toFixed(2),
      diff: diff.toFixed(2),
      hasCompleteLedgers,
      hasNonZero,
      balanced,
    };
  }, [preview, accountNameById]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Live double-entry preview calculated by the accounting kernel
          </span>
          {previewPending ? (
            <Badge variant="secondary">updating…</Badge>
          ) : !journalSummary.hasCompleteLedgers &&
            (preview?.lines.length ?? 0) > 0 ? (
            <Badge variant="secondary">Awaiting customer selection</Badge>
          ) : journalSummary.balanced ? (
            <Badge variant="success-light">Dr = Cr ✓</Badge>
          ) : (preview?.lines.length ?? 0) > 0 ? (
            <Badge variant="warning-light">
              Diff {formatInr(journalSummary.diff)}
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center gap-1 rounded-md border border-border/70 bg-muted/30 p-0.5 print:hidden">
          <Button
            type="button"
            variant={viewMode === "journal" ? "secondary" : "tertiary"}
            size="sm"
            onClick={() => setViewMode("journal")}
          >
            Journal Dr / Cr
          </Button>
          <Button
            type="button"
            variant={viewMode === "plain" ? "secondary" : "tertiary"}
            size="sm"
            onClick={() => setViewMode("plain")}
          >
            Plain English
          </Button>
        </div>
      </div>

      {!preview ||
      (preview.lines.length === 0 && preview.effects.length === 0) ? (
        <div className="flex items-center justify-between rounded-lg border border-solid border-border/70 bg-muted/15 px-4 py-3 text-xs text-muted-foreground">
          <span>
            Add a party or line amount above to see the exact Debit / Credit
            ledger postings.
          </span>
          <Badge variant="outline">Awaiting lines</Badge>
        </div>
      ) : viewMode === "journal" ? (
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="border-b border-border/60 bg-muted/30 text-left text-muted-foreground">
                <TableHead className="w-10 px-3 py-2 font-medium tabular-nums">
                  #
                </TableHead>
                <TableHead className="px-3 py-2 font-medium">
                  Ledger Account
                </TableHead>
                <TableHead className="w-24 px-3 py-2 font-medium">
                  Type
                </TableHead>
                <TableHead className="w-36 px-3 py-2 text-right font-medium">
                  Debit (Dr)
                </TableHead>
                <TableHead className="w-36 px-3 py-2 text-right font-medium">
                  Credit (Cr)
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.lines.map((line, index) => {
                const rawLabel =
                  line.ledgerName ?? accountNameById.get(line.accountId);
                const ledgerLabel =
                  rawLabel && rawLabel.trim().length > 0
                    ? rawLabel
                    : line.isParty
                      ? "Select customer / party…"
                      : line.narration ||
                        `System Account (${line.accountId.slice(0, 8)})`;
                const drDec = new Decimal(line.debit || "0");
                const crDec = new Decimal(line.credit || "0");
                const isDebit = drDec.greaterThan(0);
                return (
                  <TableRow key={`${line.accountId}-${index}`}>
                    <TableCell className="w-10 px-3 py-2 text-muted-foreground/80 tabular-nums">
                      {index + 1}
                    </TableCell>
                    <TableCell className="px-3 py-2 font-medium text-foreground">
                      <span
                        className={isDebit ? "" : "pl-4 text-muted-foreground"}
                      >
                        {isDebit ? "" : "To "}
                        {ledgerLabel}
                      </span>
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <Badge variant={isDebit ? "info-light" : "secondary"}>
                        {isDebit ? "Dr" : "Cr"}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right tabular-nums lining-nums text-foreground">
                      {isDebit ? formatInr(drDec.toFixed(2)) : "—"}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right tabular-nums lining-nums text-foreground">
                      {!isDebit ? formatInr(crDec.toFixed(2)) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow className="border-t border-border/80 bg-muted/25 font-semibold text-foreground">
                <TableCell colSpan={3} className="px-3 py-2">
                  Total Journal Impact
                </TableCell>
                <TableCell className="px-3 py-2 text-right tabular-nums lining-nums">
                  {formatInr(journalSummary.totalDr)}
                </TableCell>
                <TableCell className="px-3 py-2 text-right tabular-nums lining-nums">
                  {formatInr(journalSummary.totalCr)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {preview.effects.map((eff, idx) => (
            <div
              key={`${eff.ledgerName}-${idx}`}
              className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/15 px-3.5 py-2.5"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground">
                  {eff.ledgerName}
                </span>
                <span className="text-xs text-muted-foreground">
                  {eff.meaning}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold tabular-nums lining-nums">
                <Badge
                  variant={eff.side === "debit" ? "info-light" : "secondary"}
                >
                  {eff.side === "debit" ? "Dr" : "Cr"}
                </Badge>
                <span>{formatInr(eff.amount)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
