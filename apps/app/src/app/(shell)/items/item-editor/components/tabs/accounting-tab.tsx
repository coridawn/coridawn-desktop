"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/patterns";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { InfoIcon } from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../../context/item-context";

const DEFAULT_INCOME_VALUE = "__default__";

export function AccountingTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  const incomeItems = [
    { value: DEFAULT_INCOME_VALUE, label: "(Default: Sales Accounts)" },
    ...bundle.ledgers.income.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];
  const expenseItems = [
    { value: DEFAULT_INCOME_VALUE, label: "(Default: Cost of Goods Sold)" },
    ...bundle.ledgers.expense.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];
  const assetItems = [
    { value: DEFAULT_INCOME_VALUE, label: "(Default: Stock-in-Hand)" },
    ...bundle.ledgers.asset.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];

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
              <Select
                value={data.incomeAccountId || DEFAULT_INCOME_VALUE}
                items={incomeItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "incomeAccountId",
                    value:
                      !next || next === DEFAULT_INCOME_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-income-acc" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {incomeItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="text-xs text-muted-foreground">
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
              <Select
                value={data.expenseAccountId || DEFAULT_INCOME_VALUE}
                items={expenseItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "expenseAccountId",
                    value:
                      !next || next === DEFAULT_INCOME_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-expense-acc" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {expenseItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="text-xs text-muted-foreground">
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
              <Select
                value={data.assetAccountId || DEFAULT_INCOME_VALUE}
                items={assetItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "assetAccountId",
                    value:
                      !next || next === DEFAULT_INCOME_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-asset-acc" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {assetItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="text-xs text-muted-foreground">
                Holds balance-sheet asset valuation of stock in hand.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
