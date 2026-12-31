"use client";

import { useState } from "react";
import Decimal from "decimal.js";
import { type BillAllocationInput } from "@coridawn/kernel";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { PlusIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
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

export interface BillAllocationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ledgerName: string;
  expectedAmount: string;
  allocations: BillAllocationInput[];
  onSave: (allocations: BillAllocationInput[]) => void;
}

const BILL_TYPES: { value: BillAllocationInput["billType"]; label: string }[] =
  [
    { value: "new_ref", label: "New bill" },
    { value: "against_ref", label: "Against a bill" },
    { value: "advance", label: "Advance" },
    { value: "on_account", label: "On account" },
  ];

function referenceName(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  return `REF-${stamp}`;
}

function startingRows(
  allocations: BillAllocationInput[],
  expectedAmount: string,
): BillAllocationRow[] {
  if (allocations.length > 0) return allocations.map((bill) => ({ ...bill }));
  const amount = new Decimal(expectedAmount || 0).gt(0)
    ? expectedAmount
    : "0.00";
  return [
    {
      billType: "new_ref",
      billName: referenceName(),
      amount,
      creditPeriodDays: 30,
    },
  ];
}

type BillAllocationRow = BillAllocationInput & { id?: string };

/**
 * Remounted whenever the dialog opens or the amount it is splitting changes,
 * which is how the form starts from the saved bills without an effect.
 */
export function BillAllocationModal({
  open,
  onOpenChange,
  ledgerName,
  expectedAmount,
  allocations,
  onSave,
}: BillAllocationModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        {open && (
          <AllocationForm
            expectedAmount={expectedAmount}
            ledgerName={ledgerName}
            onClose={() => onOpenChange(false)}
            onSave={onSave}
            rows={startingRows(allocations, expectedAmount)}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}

function AllocationForm({
  rows: initialRows,
  ledgerName,
  expectedAmount,
  onSave,
  onClose,
}: {
  rows: BillAllocationRow[];
  ledgerName: string;
  expectedAmount: string;
  onSave: (allocations: BillAllocationInput[]) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<BillAllocationRow[]>(initialRows);

  const expected = new Decimal(expectedAmount || 0);
  const allocated = rows.reduce(
    (sum, row) => sum.plus(new Decimal(row.amount || 0)),
    new Decimal(0),
  );
  const remaining = expected.minus(allocated);

  function update(index: number, patch: Partial<BillAllocationRow>): void {
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function save(): void {
    onSave(
      rows.filter(
        (row) =>
          new Decimal(row.amount || 0).gt(0) && row.billName.trim() !== "",
      ),
    );
    onClose();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Bill-wise detail for {ledgerName}</DialogTitle>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
          <span>
            This entry is{" "}
            <Money
              className="text-foreground"
              value={expected.toFixed(2)}
              tabular
            />
          </span>
          <span>
            Covered{" "}
            <Money
              className="text-foreground"
              value={allocated.toFixed(2)}
              tabular
            />
          </span>
          {!remaining.isZero() && (
            <span
              className={
                remaining.isNeg() ? "text-destructive" : "text-warning"
              }
            >
              Left over{" "}
              <Money value={remaining.toFixed(2)} parentheses tabular />
            </span>
          )}
        </div>
      </DialogHeader>

      <div className="flex flex-col gap-3 overflow-y-auto p-6 pt-2">
        <Table variant="card">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                #
              </TableHead>
              <TableHead className="w-40">Reference type</TableHead>
              <TableHead>Bill name or number</TableHead>
              <TableHead className="w-24">Credit days</TableHead>
              <TableHead className="w-32 text-end">Amount</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={row.id ?? index}>
                <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                  {index + 1}
                </TableCell>
                <TableCell>
                  <Select
                    items={BILL_TYPES.map((type) => ({
                      value: type.value,
                      label: type.label,
                    }))}
                    onValueChange={(value) =>
                      update(index, {
                        billType:
                          (value as BillAllocationRow["billType"]) ?? "new_ref",
                      })
                    }
                    value={row.billType}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      {BILL_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </TableCell>
                <TableCell>
                  <Input
                    aria-label="Bill name or number"
                    onChange={(event) =>
                      update(index, { billName: event.target.value })
                    }
                    placeholder="For example INV-2026-001"
                    value={row.billName}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    aria-label="Credit days"
                    className="text-end"
                    inputMode="numeric"
                    onChange={(event) =>
                      update(index, {
                        creditPeriodDays: event.target.value
                          ? Number.parseInt(event.target.value, 10)
                          : null,
                      })
                    }
                    placeholder="Days"
                    value={row.creditPeriodDays ?? ""}
                  />
                </TableCell>
                <TableCell className="text-end">
                  <Input
                    aria-label="Amount"
                    className="text-end"
                    inputMode="decimal"
                    onChange={(event) =>
                      update(index, { amount: event.target.value })
                    }
                    placeholder="0.00"
                    value={row.amount}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    aria-label="Remove this bill"
                    onClick={() => setRows(rows.filter((_, i) => i !== index))}
                    size="icon"
                    variant="tertiary"
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <Button
          className="self-start"
          onClick={() =>
            setRows([
              ...rows,
              {
                billType: "against_ref",
                billName: "",
                amount: "0.00",
                creditPeriodDays: 30,
              },
            ])
          }
          size="sm"
          variant="secondary"
        >
          <PlusIcon aria-hidden="true" />
          Add a bill
        </Button>
      </div>

      <DialogFooter>
        <span className="me-auto text-xs text-muted-foreground">
          {remaining.isZero()
            ? "Every rupee is tied to a bill."
            : "Anything left over stays on account."}
        </span>
        <Button onClick={onClose} size="sm" variant="secondary">
          Cancel
        </Button>
        <Button onClick={save} size="sm">
          Save bills
        </Button>
      </DialogFooter>
    </>
  );
}
