"use client";

import React, { useState, useEffect } from "react";
import Decimal from "decimal.js";
import { type BillAllocationInput } from "@indisoftpro/kernel";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { PlusIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";

interface BillAllocationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ledgerName: string;
  expectedAmount: string;
  allocations: BillAllocationInput[];
  onSave: (allocations: BillAllocationInput[]) => void;
}

export function BillAllocationModal({
  open,
  onOpenChange,
  ledgerName,
  expectedAmount,
  allocations,
  onSave,
}: BillAllocationModalProps) {
  const [rows, setRows] = useState<BillAllocationInput[]>([]);

  useEffect(() => {
    if (open) {
      if (allocations && allocations.length > 0) {
        setRows([...allocations]);
      } else {
        // Pre-populate single row with expected amount
        setRows([
          {
            billType: "new_ref",
            billName: `REF-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}`,
            amount:
              expectedAmount && Number(expectedAmount) > 0
                ? expectedAmount
                : "0.00",
            creditPeriodDays: 30,
          },
        ]);
      }
    }
  }, [open, allocations, expectedAmount]);

  const addRow = () => {
    setRows([
      ...rows,
      {
        billType: "against_ref",
        billName: "",
        amount: "0.00",
        creditPeriodDays: 30,
      },
    ]);
  };

  const removeRow = (index: number) => {
    setRows(rows.filter((_, i) => i !== index));
  };

  const updateRow = (
    index: number,
    field: keyof BillAllocationInput,
    value: any,
  ) => {
    const updated = [...rows];
    const current = updated[index];
    if (!current) return;
    updated[index] = { ...current, [field]: value };
    setRows(updated);
  };

  const totalAllocated = rows.reduce((sum, r) => {
    try {
      return sum.plus(new Decimal(r.amount || 0));
    } catch {
      return sum;
    }
  }, new Decimal(0));

  const expectedDec = new Decimal(expectedAmount || 0);
  const diff = expectedDec.minus(totalAllocated);
  const isMatch = diff.isZero();

  const handleSave = () => {
    // Filter out rows with zero or empty amounts
    const validRows = rows.filter(
      (r) => Number(r.amount) > 0 && r.billName.trim().length > 0,
    );
    onSave(validRows);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Bill-wise Allocation: {ledgerName}</DialogTitle>
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <span>
              Voucher Line Amount:{" "}
              <strong className="text-foreground">₹{expectedAmount}</strong>
            </span>
            <span>
              Allocated:{" "}
              <strong
                className={isMatch ? "text-emerald-600" : "text-amber-600"}
              >
                ₹{totalAllocated.toFixed(2)}
              </strong>
            </span>
            {!isMatch && (
              <span className="text-destructive font-medium">
                Diff: ₹{diff.toFixed(2)}
              </span>
            )}
          </div>
        </DialogHeader>

        <div className="p-6 pt-2 space-y-3 max-h-[60vh] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b text-muted-foreground text-left">
                <th className="pb-2 font-medium w-32">Type of Ref</th>
                <th className="pb-2 font-medium">Name / Ref No.</th>
                <th className="pb-2 font-medium w-20">Cr Days</th>
                <th className="pb-2 font-medium w-28 text-right">Amount (₹)</th>
                <th className="pb-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-muted/50">
                  <td className="py-2 pr-2">
                    <select
                      value={row.billType}
                      onChange={(e) =>
                        updateRow(idx, "billType", e.target.value)
                      }
                      className="w-full rounded border bg-background px-2 py-1 text-xs"
                    >
                      <option value="new_ref">New Ref</option>
                      <option value="against_ref">Agst Ref</option>
                      <option value="advance">Advance</option>
                      <option value="on_account">On Account</option>
                    </select>
                  </td>
                  <td className="py-2 pr-2">
                    <Input
                      value={row.billName}
                      onChange={(e) =>
                        updateRow(idx, "billName", e.target.value)
                      }
                      placeholder="e.g. INV-2026-001"
                      className="h-7 text-xs"
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <Input
                      type="number"
                      value={row.creditPeriodDays ?? ""}
                      onChange={(e) =>
                        updateRow(
                          idx,
                          "creditPeriodDays",
                          e.target.value ? parseInt(e.target.value, 10) : null,
                        )
                      }
                      placeholder="Days"
                      className="h-7 text-xs"
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <Input
                      type="number"
                      step="0.01"
                      value={row.amount}
                      onChange={(e) => updateRow(idx, "amount", e.target.value)}
                      placeholder="0.00"
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="py-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="text-muted-foreground hover:text-destructive p-1 rounded"
                      title="Remove allocation line"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addRow}
              className="text-xs h-7 gap-1"
            >
              <PlusIcon className="size-3.5" />
              <span>Add Bill Line</span>
            </Button>
          </div>
        </div>

        <DialogFooter className="flex justify-between items-center sm:justify-between">
          <div className="text-xs text-muted-foreground">
            {isMatch ? (
              <span className="text-emerald-600 font-medium">
                ✓ Fully allocated
              </span>
            ) : (
              <span>Balance will remain as On Account</span>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSave}>
              Apply Allocation
            </Button>
          </div>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
