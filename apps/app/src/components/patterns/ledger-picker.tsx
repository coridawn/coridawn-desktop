"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import {
  getEligibleCounterLedgers,
  type LedgerEligibilityOptions,
} from "@/lib/accounting/ledger-eligibility";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface LedgerPickerProps {
  id?: string;
  accounts: readonly FlowAccount[];
  eligibility: LedgerEligibilityOptions;
  value: string | null | undefined;
  onValueChange: (accountId: string, account: FlowAccount | null) => void;
  placeholder?: string;
  onCreateNew?: (initialText: string) => void;
  allowClear?: boolean;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
}

export function LedgerPicker({
  id,
  accounts,
  eligibility,
  value,
  onValueChange,
  placeholder = "Select ledger…",
  onCreateNew,
  allowClear = false,
  loading = false,
  disabled = false,
  invalid = false,
  className,
}: LedgerPickerProps): React.ReactElement {
  const eligible = React.useMemo(
    () => getEligibleCounterLedgers(accounts, eligibility),
    [accounts, eligibility],
  );

  const options = React.useMemo<ComboboxOption<FlowAccount>[]>(
    () =>
      eligible.map((acc) => ({
        id: acc.id,
        label: acc.name,
        subtitle: acc.gstin
          ? `${acc.gstin} · ${acc.groupName ?? acc.section}`
          : (acc.groupName ?? acc.section),
        badge: acc.nature
          ? acc.nature.charAt(0).toUpperCase() + acc.nature.slice(1)
          : null,
        badgeVariant: "neutral",
        group: acc.section,
        keywords: `${acc.gstin ?? ""} ${acc.groupName ?? ""} ${acc.nature ?? ""} ${acc.section}`,
        meta: acc,
      })),
    [eligible],
  );

  return (
    <EntityCombobox<FlowAccount>
      id={id}
      ariaLabel="Select ledger"
      options={options}
      value={value}
      onValueChange={(nextId, opt) => onValueChange(nextId, opt?.meta ?? null)}
      placeholder={placeholder}
      searchPlaceholder="Search ledgers by name, group, or GSTIN…"
      entityNoun="ledger"
      entityPlural="ledgers"
      recentsKey={`ledger:${eligibility.flowId}`}
      onCreateNew={onCreateNew}
      allowClear={allowClear}
      loading={loading}
      disabled={disabled}
      invalid={invalid}
      className={className}
    />
  );
}
