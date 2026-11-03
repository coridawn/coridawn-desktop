"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";

interface AccountingTabProps {
  valuationMethod: string;
  onValuationMethodChange: (val: string) => void;
  incomeLedger: string;
  onIncomeLedgerChange: (val: string) => void;
  expenseLedger: string;
  onExpenseLedgerChange: (val: string) => void;
  inventoryLedger: string;
  onInventoryLedgerChange: (val: string) => void;
  standardCost: string;
  onStandardCostChange: (val: string) => void;
}

export function AccountingTab({
  valuationMethod,
  onValuationMethodChange,
  incomeLedger,
  onIncomeLedgerChange,
  expenseLedger,
  onExpenseLedgerChange,
  inventoryLedger,
  onInventoryLedgerChange,
  standardCost,
  onStandardCostChange,
}: AccountingTabProps) {
  return (
    <div className="space-y-6">
      {/* Valuation Method */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Inventory Valuation Method</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Select the statutory cost flow assumption used for stock valuation and COGS calculations.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">Valuation Method</Label>
            <Select value={valuationMethod || "fifo"} onValueChange={(val) => onValuationMethodChange(val || "fifo")}>
              <SelectTrigger className="w-full text-xs">
                <SelectValue placeholder="Select method" />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="fifo" className="text-xs">
                  FIFO (First In, First Out) — Standard AS-2
                </SelectItem>
                <SelectItem value="weighted_average" className="text-xs">
                  Weighted Average Cost (WAC)
                </SelectItem>
                <SelectItem value="standard" className="text-xs">
                  Standard Costing
                </SelectItem>
              </SelectPopup>
            </Select>
          </div>

          {valuationMethod === "standard" && (
            <div className="space-y-1.5">
              <Label htmlFor="std-cost" className="text-xs font-medium text-foreground">
                Standard Cost Base (₹)
              </Label>
              <MoneyInput
                id="std-cost"
                value={standardCost}
                onChange={(val) => onStandardCostChange(val || "")}
                className="text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* General Ledger Accounts */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">General Ledger Posting Accounts</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Automatic double-entry bookkeeping ledger mappings for this item.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="income-ledger" className="text-xs font-medium text-foreground">
              Income / Sales Revenue Account
            </Label>
            <Input
              id="income-ledger"
              value={incomeLedger}
              onChange={(e) => onIncomeLedgerChange(e.target.value)}
              placeholder="e.g. Sales Accounts / Revenue from Operations"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="expense-ledger" className="text-xs font-medium text-foreground">
              Expense / COGS Account
            </Label>
            <Input
              id="expense-ledger"
              value={expenseLedger}
              onChange={(e) => onExpenseLedgerChange(e.target.value)}
              placeholder="e.g. Cost of Goods Sold / Direct Materials"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-ledger" className="text-xs font-medium text-foreground">
              Inventory Asset Account
            </Label>
            <Input
              id="inv-ledger"
              value={inventoryLedger}
              onChange={(e) => onInventoryLedgerChange(e.target.value)}
              placeholder="e.g. Stock-in-Hand / Finished Goods Inventory"
              className="text-xs"
            />
          </div>
        </div>
      </div>

      {/* Cost History Audit Preview */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Cost Price History</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Historical purchase rates captured from approved purchase vouchers.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
          No previous purchase transactions recorded yet. Cost baseline will update automatically as bills are booked.
        </div>
      </div>
    </div>
  );
}
