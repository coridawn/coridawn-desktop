"use client";

import React from "react";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { useItemEditor } from "../../context/item-context";
import { ItemControllingCard } from "../item-controlling-card";

const DEFAULT_LEDGER_VALUE = "__default__";

export function AccountingTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  const incomeItems = [
    { value: DEFAULT_LEDGER_VALUE, label: "(Default: Sales Accounts)" },
    ...bundle.ledgers.income.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];
  const expenseItems = [
    { value: DEFAULT_LEDGER_VALUE, label: "(Default: Purchase / Expense)" },
    ...bundle.ledgers.expense.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];
  const cogsItems = [
    { value: DEFAULT_LEDGER_VALUE, label: "(Default: Cost of Goods Sold)" },
    ...bundle.ledgers.expense.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];
  const assetItems = [
    { value: DEFAULT_LEDGER_VALUE, label: "(Default: Stock-in-Hand)" },
    ...bundle.ledgers.asset.map((acc) => ({
      value: acc.id,
      label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
    })),
  ];

  return (
    <div className="flex flex-col gap-5">
      <FormCard id="card-ledger-mapping">
        <FormCardHeader
          title="Ledger Mapping"
          description="Invoices and stock entries route debits and credits to these accounts (AS-2 / Ind AS 2)."
        />
        <FormCardBody className="@container/card">
          <div className="grid grid-cols-1 gap-4 @[24rem]/card:grid-cols-2">
            <FormField
              id="item-income-acc"
              label="Sales / Income ledger"
              hint="Credited when sales invoices and credit notes post."
            >
              <Select
                value={data.incomeAccountId || DEFAULT_LEDGER_VALUE}
                items={incomeItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "incomeAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-income-acc">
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
            </FormField>

            <FormField
              id="item-expense-acc"
              label="Purchase / Expense ledger"
              hint="Debited on supplier bills and inventory issues."
            >
              <Select
                value={data.expenseAccountId || DEFAULT_LEDGER_VALUE}
                items={expenseItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "expenseAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-expense-acc">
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
            </FormField>

            <FormField
              id="item-cogs-acc"
              label="Cost of Goods Sold (COGS) ledger"
              hint="Debited for cost of goods sold under perpetual inventory."
            >
              <Select
                value={data.cogsAccountId || DEFAULT_LEDGER_VALUE}
                items={cogsItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "cogsAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-cogs-acc">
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
            </FormField>

            <FormField
              id="item-asset-acc"
              label="Inventory / Stock asset ledger"
              hint="Tracks balance-sheet valuation of stock in hand."
            >
              <Select
                value={data.assetAccountId || DEFAULT_LEDGER_VALUE}
                items={assetItems}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "assetAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-asset-acc">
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
            </FormField>
          </div>
        </FormCardBody>
      </FormCard>

      <ItemControllingCard variant="accounting" />
    </div>
  );
}
