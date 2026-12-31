"use client";

import * as React from "react";
import {
  type OpenBillSummary,
  paiseToDecimalString,
  parseIndianAmountToPaise,
} from "@coridawn/services/billwise/types";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  CheckIcon,
  FileTextIcon,
  SearchIcon,
  ZapIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Money } from "@coridawn/ui/components/ui/money";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";

export interface BillBreakupSelection {
  billRefId: string;
  refNo: string;
  amountPaise: number;
}

export interface BillBreakupGridProps {
  bills: OpenBillSummary[];
  targetAmountPaise: number;
  selections: Record<string, number>;
  onSelectionsChange: (next: Record<string, number>) => void;
  overpaymentRouting?: "advance" | "on_account";
  loading?: boolean;
  onInspectBill?: (billRefId: string) => void;
  onConfirm?: () => void;
  title?: string;
}

export function BillBreakupGrid({
  bills,
  targetAmountPaise,
  selections,
  onSelectionsChange,
  overpaymentRouting = "on_account",
  loading = false,
  onInspectBill,
  onConfirm,
  title = "Open bills",
}: BillBreakupGridProps) {
  const [search, setSearch] = React.useState("");
  const [draftInputs, setDraftInputs] = React.useState<Record<string, string>>(
    {},
  );

  const filteredBills = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter(
      (b) =>
        b.refNo.toLowerCase().includes(q) ||
        (b.dueDate ?? "").includes(q) ||
        b.refDate.includes(q),
    );
  }, [bills, search]);

  const totalSettlingPaise = React.useMemo(
    () => Object.values(selections).reduce((s, v) => s + Math.max(0, v), 0),
    [selections],
  );

  const remainderPaise = Math.max(0, targetAmountPaise - totalSettlingPaise);
  const overAllocatedPaise = Math.max(
    0,
    totalSettlingPaise - targetAmountPaise,
  );

  const toggleRow = React.useCallback(
    (bill: OpenBillSummary, checked: boolean) => {
      const next = { ...selections };
      if (!checked) {
        delete next[bill.billRefId];
        setDraftInputs((prev) => {
          const copy = { ...prev };
          delete copy[bill.billRefId];
          return copy;
        });
      } else {
        const remainingTarget =
          targetAmountPaise > 0
            ? Math.max(0, targetAmountPaise - totalSettlingPaise)
            : bill.outstandingPaise;
        const fill =
          targetAmountPaise > 0
            ? Math.min(
                bill.outstandingPaise,
                remainingTarget || bill.outstandingPaise,
              )
            : bill.outstandingPaise;
        next[bill.billRefId] = fill;
        setDraftInputs((prev) => ({
          ...prev,
          [bill.billRefId]: paiseToDecimalString(fill),
        }));
      }
      onSelectionsChange(next);
    },
    [onSelectionsChange, selections, targetAmountPaise, totalSettlingPaise],
  );

  const setRowAmount = React.useCallback(
    (bill: OpenBillSummary, raw: string) => {
      setDraftInputs((prev) => ({ ...prev, [bill.billRefId]: raw }));
      const parsed = parseIndianAmountToPaise(raw);
      if (parsed === null) return;
      const clamped = Math.max(0, Math.min(bill.outstandingPaise, parsed));
      const next = { ...selections };
      if (clamped === 0) {
        delete next[bill.billRefId];
      } else {
        next[bill.billRefId] = clamped;
      }
      onSelectionsChange(next);
    },
    [onSelectionsChange, selections],
  );

  const handleAutoAllocateOldest = React.useCallback(() => {
    let rem =
      targetAmountPaise > 0
        ? targetAmountPaise
        : bills.reduce((s, b) => s + b.outstandingPaise, 0);
    const next: Record<string, number> = {};
    const drafts: Record<string, string> = {};
    for (const b of bills) {
      if (rem <= 0) break;
      const take = Math.min(rem, b.outstandingPaise);
      if (take > 0) {
        next[b.billRefId] = take;
        drafts[b.billRefId] = paiseToDecimalString(take);
        rem -= take;
      }
    }
    setDraftInputs(drafts);
    onSelectionsChange(next);
  }, [bills, onSelectionsChange, targetAmountPaise]);

  const handleMatchByAmount = React.useCallback(() => {
    if (targetAmountPaise <= 0) return;
    const exact = bills.find((b) => b.outstandingPaise === targetAmountPaise);
    if (exact) {
      setDraftInputs({
        [exact.billRefId]: paiseToDecimalString(exact.outstandingPaise),
      });
      onSelectionsChange({ [exact.billRefId]: exact.outstandingPaise });
    } else {
      handleAutoAllocateOldest();
    }
  }, [bills, handleAutoAllocateOldest, onSelectionsChange, targetAmountPaise]);

  const handleClear = React.useCallback(() => {
    setDraftInputs({});
    onSelectionsChange({});
  }, [onSelectionsChange]);

  const handlePasteTsv = React.useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      const txt = e.clipboardData.getData("text/plain");
      if (!txt.includes("\t") && !txt.includes("\n")) return;
      const lines = txt
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return;

      const byRef = new Map(
        bills.map((b) => [b.refNo.toLowerCase(), b] as const),
      );
      const next = { ...selections };
      const drafts = { ...draftInputs };
      let matchedAny = false;

      for (const line of lines) {
        const cols = line.split("\t");
        if (cols.length < 2) continue;
        const refKey = (cols[0] ?? "").trim().toLowerCase();
        const bill = byRef.get(refKey);
        const amt = parseIndianAmountToPaise(cols[1] ?? "");
        if (bill && amt !== null && amt > 0) {
          const clamped = Math.min(bill.outstandingPaise, amt);
          next[bill.billRefId] = clamped;
          drafts[bill.billRefId] = paiseToDecimalString(clamped);
          matchedAny = true;
        }
      }
      if (matchedAny) {
        e.preventDefault();
        setDraftInputs(drafts);
        onSelectionsChange(next);
      }
    },
    [bills, draftInputs, onSelectionsChange, selections],
  );

  return (
    <Frame
      data-testid="bill-breakup-grid"
      onPaste={handlePasteTsv}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && onConfirm) {
          e.preventDefault();
          onConfirm();
        }
      }}
    >
      <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FrameTitle>{title}</FrameTitle>
          <Badge variant="outline">{bills.length} open</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-44">
            <SearchIcon
              className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              size="sm"
              aria-label="Filter open bills"
              placeholder="Filter ref…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-testid="billwise-auto-allocate"
            disabled={bills.length === 0}
            onClick={handleAutoAllocateOldest}
          >
            <ZapIcon className="size-3" aria-hidden="true" />
            Auto-allocate oldest first
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-testid="billwise-match-amount"
            disabled={bills.length === 0 || targetAmountPaise <= 0}
            onClick={handleMatchByAmount}
          >
            Match by amount
          </Button>
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            data-testid="billwise-clear-alloc"
            disabled={totalSettlingPaise === 0}
            onClick={handleClear}
          >
            Clear
          </Button>
        </div>
      </FrameHeader>

      <FramePanel className="overflow-x-auto p-0">
        {loading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : filteredBills.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <Illustration
                name={
                  bills.length === 0
                    ? "sales-bills-settled"
                    : "system-search-empty"
                }
                size="sm"
                fallback={
                  <EmptyMedia variant="icon">
                    <FileTextIcon className="size-5" aria-hidden="true" />
                  </EmptyMedia>
                }
              />
              <EmptyTitle>No open bills</EmptyTitle>
              <EmptyDescription>
                {bills.length === 0
                  ? "This party has no pending invoices or bills. You can record this as an Advance or Keep on account."
                  : "No open bills match your filter."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Bill date</TableHead>
                <TableHead>Due date</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead className="text-right">Bill amount</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
                <TableHead className="w-36 text-right">Settle now</TableHead>
                <TableHead className="text-right">Balance after</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredBills.map((bill, rowIdx) => {
                const settling = selections[bill.billRefId] ?? 0;
                const checked = settling > 0;
                const after = Math.max(0, bill.outstandingPaise - settling);
                const statusLabel =
                  settling === bill.outstandingPaise
                    ? "Settled"
                    : settling > 0
                      ? "Partial"
                      : bill.daysOverdue > 0
                        ? "Overdue"
                        : "Open";
                const statusVariant =
                  statusLabel === "Settled"
                    ? "success-light"
                    : statusLabel === "Partial"
                      ? "info-light"
                      : statusLabel === "Overdue"
                        ? "destructive-light"
                        : "outline";

                const inputVal =
                  draftInputs[bill.billRefId] ??
                  (settling > 0 ? paiseToDecimalString(settling) : "");

                return (
                  <TableRow
                    key={bill.billRefId}
                    data-testid={`bill-row-${bill.refNo}`}
                    className="transition-colors"
                  >
                    <TableCell>
                      <Checkbox
                        aria-label={`Select ${bill.refNo}`}
                        checked={checked}
                        onCheckedChange={(v) => toggleRow(bill, Boolean(v))}
                      />
                    </TableCell>
                    <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="font-medium">
                      {onInspectBill ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() => onInspectBill(bill.billRefId)}
                          className="h-auto p-0 font-medium"
                        >
                          {bill.refNo}
                        </Button>
                      ) : (
                        bill.refNo
                      )}
                    </TableCell>
                    <TableCell>
                      <DateText value={bill.refDate} />
                    </TableCell>
                    <TableCell>
                      {bill.dueDate ? (
                        <DateText value={bill.dueDate} />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {bill.daysOverdue > 0 ? (
                        <Badge variant="destructive-light">
                          {bill.daysOverdue}d
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">0d</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money
                        value={paiseToDecimalString(bill.originalAmountPaise)}
                        alignRight
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money
                        value={paiseToDecimalString(bill.outstandingPaise)}
                        alignRight
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        size="sm"
                        data-testid={`bill-settle-input-${bill.refNo}`}
                        aria-label={`Settle amount for ${bill.refNo}`}
                        value={inputVal}
                        placeholder="0.00"
                        onChange={(e) => setRowAmount(bill, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key.toLowerCase() === "f") {
                            e.preventDefault();
                            toggleRow(bill, true);
                          }
                        }}
                        className="text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paiseToDecimalString(after)} alignRight />
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant}>{statusLabel}</Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </FramePanel>

      <FrameFooter className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Total settling:{" "}
            <strong className="tabular-nums">
              <Money value={paiseToDecimalString(totalSettlingPaise)} />
            </strong>
          </span>
          {targetAmountPaise > 0 && remainderPaise > 0 && (
            <Badge
              variant="warning-light"
              data-testid="billwise-remainder-chip"
            >
              ₹{paiseToDecimalString(remainderPaise)} will be kept{" "}
              {overpaymentRouting === "advance" ? "as Advance" : "on account"}
            </Badge>
          )}
        </div>

        <div>
          {targetAmountPaise > 0 && totalSettlingPaise === targetAmountPaise ? (
            <Badge variant="success-light" data-testid="billwise-valid-chip">
              <CheckIcon className="size-3" aria-hidden="true" />
              Fully allocated
            </Badge>
          ) : overAllocatedPaise > 0 ? (
            <Badge variant="destructive-light">
              Exceeds payment by ₹{paiseToDecimalString(overAllocatedPaise)}
            </Badge>
          ) : null}
        </div>
      </FrameFooter>
    </Frame>
  );
}
