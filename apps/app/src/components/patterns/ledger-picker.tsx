"use client";

import React, { useMemo, useState } from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  CheckIcon,
  ChevronDownIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export type LedgerPickerPurpose = "receipt" | "payment" | "sales" | "purchase";

export interface LedgerPickerProps {
  id?: string;
  purpose: LedgerPickerPurpose;
  accounts: ReadonlyArray<FlowAccount>;
  value: string;
  onValueChange: (id: string, account: FlowAccount | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const CASH_BANK_KEYS = new Set([
  "cash_in_hand",
  "bank_accounts",
  "bank_od_accounts",
]);

function bucketForAccount(acc: FlowAccount): string {
  const kind =
    acc.ledgerKind ??
    (acc.partyType === "debtor"
      ? "customer"
      : acc.partyType === "creditor"
        ? "supplier"
        : "general");
  if (kind === "customer") return "Customers";
  if (kind === "supplier") return "Suppliers";
  const rk = acc.reservedKey ?? "";
  if (
    rk === "capital_account" ||
    rk === "loans_liability" ||
    rk === "secured_loans" ||
    rk === "unsecured_loans" ||
    acc.nature === "equity"
  ) {
    return "Capital & Loans";
  }
  if (acc.nature === "income" || acc.nature === "expense") {
    return "Income & Expenses";
  }
  return "Other Ledgers";
}

const BUCKET_ORDER: Record<LedgerPickerPurpose, string[]> = {
  receipt: [
    "Customers",
    "Capital & Loans",
    "Income & Expenses",
    "Suppliers",
    "Other Ledgers",
  ],
  payment: [
    "Suppliers",
    "Income & Expenses",
    "Capital & Loans",
    "Customers",
    "Other Ledgers",
  ],
  sales: ["Customers"],
  purchase: ["Suppliers"],
};

export function filterAccountsForPurpose(
  accounts: ReadonlyArray<FlowAccount>,
  purpose: LedgerPickerPurpose,
): FlowAccount[] {
  return accounts.filter((acc) => {
    if (acc.isSystem) return false;
    const kind =
      acc.ledgerKind ??
      (acc.partyType === "debtor"
        ? "customer"
        : acc.partyType === "creditor"
          ? "supplier"
          : "general");
    if (purpose === "sales") return kind === "customer";
    if (purpose === "purchase") return kind === "supplier";
    // receipt / payment: exclude cash & bank accounts (they belong on the settlement side)
    if (acc.reservedKey && CASH_BANK_KEYS.has(acc.reservedKey)) return false;
    return true;
  });
}

export function LedgerPicker({
  id,
  purpose,
  accounts,
  value,
  onValueChange,
  placeholder = "Select account…",
  disabled = false,
  className,
}: LedgerPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const eligible = useMemo(
    () => filterAccountsForPurpose(accounts, purpose),
    [accounts, purpose],
  );

  const selected = useMemo(
    () => accounts.find((a) => a.id === value) ?? null,
    [accounts, value],
  );

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? eligible.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            (a.groupName ?? "").toLowerCase().includes(q) ||
            (a.gstin ?? "").toLowerCase().includes(q),
        )
      : eligible;

    const map = new Map<string, FlowAccount[]>();
    for (const acc of filtered) {
      const b = bucketForAccount(acc);
      const list = map.get(b) ?? [];
      list.push(acc);
      map.set(b, list);
    }

    const order = BUCKET_ORDER[purpose];
    return order
      .map((label) => ({ label, items: map.get(label) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [eligible, query, purpose]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            className={cn(
              "w-full justify-between font-normal",
              !selected && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <span className="truncate">
          {selected ? selected.name : placeholder}
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <div className="relative mb-2">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            size="sm"
            className="pl-8"
            placeholder="Search ledgers or parties…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <div className="max-h-72 overflow-y-auto">
          {grouped.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-muted-foreground">
              No matching accounts found.
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.label} className="mb-2 last:mb-0">
                <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {section.label}
                </div>
                <div className="flex flex-col gap-0.5">
                  {section.items.map((acc) => {
                    const isSelected = acc.id === value;
                    return (
                      <Button
                        key={acc.id}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onValueChange(acc.id, acc);
                          setOpen(false);
                          setQuery("");
                        }}
                        className={cn(
                          "h-auto w-full justify-between px-2 py-1.5 text-left font-normal",
                          isSelected && "bg-accent text-accent-foreground",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <CheckIcon
                            className={cn(
                              "size-3.5 shrink-0",
                              isSelected ? "opacity-100" : "opacity-0",
                            )}
                          />
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate text-xs font-medium text-foreground">
                              {acc.name}
                            </span>
                            {acc.groupName && (
                              <span className="truncate text-xs text-muted-foreground">
                                {acc.groupName}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="ml-2 flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground">
                          <Money value={acc.balance} tabular />
                          <Badge variant="neutral" size="xs">
                            {acc.balanceType}
                          </Badge>
                        </div>
                      </Button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
