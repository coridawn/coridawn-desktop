"use client";

import React from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/patterns";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { useItemEditor } from "../../context/item-context";
import { ItemControllingCard } from "../item-controlling-card";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";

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
    { value: DEFAULT_INCOME_VALUE, label: "(Default: Purchase / Expense)" },
    ...bundle.ledgers.expense.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];
  const cogsItems = [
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
      <Alert variant="info">
        <AlertTitle>Double-Entry Ledger Routing</AlertTitle>
        <AlertDescription>
          Vouchers automatically route debits and credits to these designated
          nominal and real accounts according to Indian Accounting Standards
          (AS-2 / Ind AS 2 & Schedule III).
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-2">
        {/* Income / Sales Account */}
        <Card className="shadow-100">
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
        <Card className="shadow-100">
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

        {/* COGS Account */}
        <Card className="shadow-100">
          <CardHeader className="p-3.5 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Cost of Goods Sold (COGS) Ledger
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-cogs-acc" className="text-xs font-medium">
                COGS account
              </Label>
              <Select
                value={data.cogsAccountId || DEFAULT_INCOME_VALUE}
                items={cogsItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "cogsAccountId",
                    value:
                      !next || next === DEFAULT_INCOME_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-cogs-acc" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {cogsItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="text-xs text-muted-foreground">
                Debited for product cost of sales under perpetual inventory.
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Inventory / Asset Account */}
        <Card className="shadow-100">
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

      <ItemControllingCard variant="accounting" />
    </div>
  );
}
