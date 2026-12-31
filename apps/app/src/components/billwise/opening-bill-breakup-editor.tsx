"use client";

import * as React from "react";
import {
  paiseToDecimalString,
  parseDueDateOrCreditDays,
  parseIndianAmountToPaise,
} from "@coridawn/services/billwise/types";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Section } from "@coridawn/ui/components/patterns/section";
import { SurfaceTable } from "@coridawn/ui/components/patterns/surface";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CheckIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { saveOpeningBillsAction } from "@/app/(shell)/billwise/actions";

export interface OpeningBillRow {
  id: string;
  billName: string;
  dueInput: string;
  amountInput: string;
  balanceType: "Dr" | "Cr";
}

export interface OpeningBillBreakupEditorProps {
  ledgerId: string;
  booksBeginDate: string;
  ledgerOpeningPaise: number;
  ledgerOpeningSide: "Dr" | "Cr";
  initialBills?: OpeningBillRow[];
  onSaved?: () => void;
}

export function OpeningBillBreakupEditor({
  ledgerId,
  booksBeginDate,
  ledgerOpeningPaise,
  ledgerOpeningSide,
  initialBills = [],
  onSaved,
}: OpeningBillBreakupEditorProps) {
  const [rows, setRows] = React.useState<OpeningBillRow[]>(
    initialBills.length > 0
      ? initialBills
      : [
          {
            id: crypto.randomUUID(),
            billName: "",
            dueInput: "30",
            amountInput: "",
            balanceType: ledgerOpeningSide,
          },
        ],
  );
  const [saving, setSaving] = React.useState(false);

  const billsTotalPaise = React.useMemo(() => {
    let net = 0;
    for (const r of rows) {
      const p = parseIndianAmountToPaise(r.amountInput) ?? 0;
      net += r.balanceType === ledgerOpeningSide ? p : -p;
    }
    return net;
  }, [ledgerOpeningSide, rows]);

  const onAccountPaise = Math.max(0, ledgerOpeningPaise - billsTotalPaise);
  const exceeds = billsTotalPaise > ledgerOpeningPaise;

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const txt = e.clipboardData.getData("text/plain");
    if (!txt.includes("\t") && !txt.includes("\n")) return;
    const lines = txt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsed: OpeningBillRow[] = [];
    for (const line of lines) {
      const cols = line.split("\t");
      if (cols.length < 2) continue;
      parsed.push({
        id: crypto.randomUUID(),
        billName: (cols[0] ?? "").trim(),
        dueInput: (cols[1] ?? "30").trim(),
        amountInput: (cols[2] ?? cols[1] ?? "0").trim(),
        balanceType:
          (cols[3] ?? "").trim().toLowerCase() === "cr"
            ? "Cr"
            : (cols[3] ?? "").trim().toLowerCase() === "dr"
              ? "Dr"
              : ledgerOpeningSide,
      });
    }
    if (parsed.length > 0) {
      e.preventDefault();
      setRows(parsed);
    }
  };

  const handleSave = async () => {
    if (exceeds) {
      toastManager.add({
        title: "Opening bills exceed ledger opening balance",
        description:
          "Reduce bill amounts or increase the ledger opening balance.",
        type: "warning",
      });
      return;
    }
    setSaving(true);
    try {
      const payloadBills = rows
        .filter((r) => r.billName.trim().length > 0)
        .map((r) => {
          const parsedDue = parseDueDateOrCreditDays(
            r.dueInput,
            booksBeginDate,
          );
          return {
            billName: r.billName.trim(),
            dueDate: parsedDue?.dueDate ?? null,
            creditDays: parsedDue?.creditDays ?? null,
            amountPaise: parseIndianAmountToPaise(r.amountInput) ?? 0,
            balanceType: r.balanceType,
          };
        })
        .filter((b) => b.amountPaise > 0);

      const res = await saveOpeningBillsAction({
        ledgerId,
        booksBeginDate,
        bills: payloadBills,
      });
      if (!res.ok) {
        toastManager.add({
          title: "Save failed",
          description: res.error,
          type: "error",
        });
        return;
      }
      toastManager.add({
        title: "Opening bill breakup saved",
        description: `Saved ${res.data.count} opening bill references.`,
        type: "success",
      });
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="opening-bill-breakup" onPaste={handlePaste}>
      <Section
        title="Bill-wise opening breakup"
        description={
          <>
            Break down opening balance (₹
            {paiseToDecimalString(ledgerOpeningPaise)} {ledgerOpeningSide}) into
            individual bills. Paste rows directly from Excel.
          </>
        }
        action={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setRows((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    billName: "",
                    dueInput: "30",
                    amountInput: "",
                    balanceType: ledgerOpeningSide,
                  },
                ])
              }
            >
              <PlusIcon className="size-3" aria-hidden="true" />
              Add bill
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={saving || exceeds}
              onClick={() => void handleSave()}
              loading={saving}
            >
              <CheckIcon className="size-3" aria-hidden="true" />
              Save breakup
            </Button>
          </div>
        }
        surface
        surfacePadding="none"
      >
        <SurfaceTable>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Bill reference</TableHead>
                <TableHead>Due date or credit days</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="w-24">Dr/Cr</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, rowIdx) => (
                <TableRow key={r.id}>
                  <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                    {rowIdx + 1}
                  </TableCell>
                  <TableCell>
                    <Input
                      size="sm"
                      placeholder="e.g. AI/001"
                      value={r.billName}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) =>
                            x.id === r.id
                              ? { ...x, billName: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      size="sm"
                      placeholder="31-Mar-25 or 30d"
                      value={r.dueInput}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) =>
                            x.id === r.id
                              ? { ...x, dueInput: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      size="sm"
                      className="text-right tabular-nums"
                      placeholder="0.00"
                      value={r.amountInput}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) =>
                            x.id === r.id
                              ? { ...x, amountInput: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={r.balanceType}
                      onValueChange={(v) =>
                        v &&
                        setRows((prev) =>
                          prev.map((x) =>
                            x.id === r.id
                              ? { ...x, balanceType: v as "Dr" | "Cr" }
                              : x,
                          ),
                        )
                      }
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Dr">Dr</SelectItem>
                        <SelectItem value="Cr">Cr</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label="Remove row"
                      onClick={() =>
                        setRows((prev) => prev.filter((x) => x.id !== r.id))
                      }
                    >
                      <TrashIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SurfaceTable>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subdued px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3">
            <span>
              Total bills:{" "}
              <Money value={paiseToDecimalString(billsTotalPaise)} />
            </span>
            <Badge
              variant={onAccountPaise === 0 ? "success-light" : "warning-light"}
            >
              On account: ₹{paiseToDecimalString(onAccountPaise)}
            </Badge>
          </div>
          {exceeds && (
            <Badge variant="destructive-light">
              Exceeds opening balance by ₹
              {paiseToDecimalString(billsTotalPaise - ledgerOpeningPaise)}
            </Badge>
          )}
        </div>
      </Section>
    </div>
  );
}
