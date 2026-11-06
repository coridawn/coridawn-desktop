"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { InfoIcon } from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../../context/item-context";

export function AccountingTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5 rounded-md border border-border/80 bg-muted/40 p-3 text-xs text-muted-foreground">
        <InfoIcon className="mt-0.5 size-4 shrink-0 text-chart-1" />
        <div>
          <span className="font-semibold text-foreground">Double-Entry Ledger Routing:</span>{" "}
          Vouchers automatically route debits and credits to these designated nominal and real
          accounts according to Indian Accounting Standards (AS-2 / Ind AS 2 & Schedule III).
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Income / Sales Account */}
        <Card className="border-border/80 shadow-(--p-shadow-100)">
          <CardHeader className="p-3.5 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sales / Income Ledger
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-income-acc" className="text-xs font-medium">
                Income account
              </Label>
              <select
                id="item-income-acc"
                value={data.incomeAccountId || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "incomeAccountId",
                    value: e.target.value || null,
                  })
                }
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">(Default: Sales Accounts)</option>
                {bundle.ledgers.income.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} {acc.code ? `[${acc.code}]` : ""}
                  </option>
                ))}
              </select>
              <span className="text-[10px] text-muted-foreground">
                Credited when sales invoices and credit notes are posted.
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Expense / COGS Account */}
        <Card className="border-border/80 shadow-(--p-shadow-100)">
          <CardHeader className="p-3.5 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Purchase / Expense Ledger
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-expense-acc" className="text-xs font-medium">
                Expense account
              </Label>
              <select
                id="item-expense-acc"
                value={data.expenseAccountId || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "expenseAccountId",
                    value: e.target.value || null,
                  })
                }
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">(Default: Cost of Goods Sold)</option>
                {bundle.ledgers.expense.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} {acc.code ? `[${acc.code}]` : ""}
                  </option>
                ))}
              </select>
              <span className="text-[10px] text-muted-foreground">
                Debited on vendor purchases and inventory issues.
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Inventory / Asset Account */}
        <Card className="border-border/80 shadow-(--p-shadow-100)">
          <CardHeader className="p-3.5 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Inventory / Asset Ledger
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-asset-acc" className="text-xs font-medium">
                Stock asset account
              </Label>
              <select
                id="item-asset-acc"
                value={data.assetAccountId || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "assetAccountId",
                    value: e.target.value || null,
                  })
                }
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">(Default: Stock-in-Hand)</option>
                {bundle.ledgers.asset.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} {acc.code ? `[${acc.code}]` : ""}
                  </option>
                ))}
              </select>
              <span className="text-[10px] text-muted-foreground">
                Holds balance-sheet asset valuation of stock in hand.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
