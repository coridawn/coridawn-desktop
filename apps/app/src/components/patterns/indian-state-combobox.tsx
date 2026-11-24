"use client";

import * as React from "react";
import { INDIAN_STATES } from "@/modules/transactions/components/entry-flow/indian-states";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface IndianStateComboboxProps {
  id?: string;
  value: string | null | undefined;
  onValueChange: (stateCode: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  aiSuggested?: boolean;
  className?: string;
}

const STATE_OPTIONS: ComboboxOption<{ code: string; name: string; alpha: string }>[] =
  INDIAN_STATES.map((s) => ({
    id: s.code,
    label: `${s.name} (${s.code})`,
    badge: s.alpha,
    badgeVariant: "neutral",
    keywords: `${s.code} ${s.name} ${s.alpha}`,
    meta: s,
  }));

/**
 * Searchable Indian GST State / UT picker.
 * Statutory enum list: strictly omits any inline "+ Create" option.
 */
export function IndianStateCombobox({
  id,
  value,
  onValueChange,
  placeholder = "Select state / UT…",
  allowClear = false,
  disabled = false,
  invalid = false,
  aiSuggested = false,
  className,
}: IndianStateComboboxProps): React.ReactElement {
  return (
    <EntityCombobox
      id={id}
      ariaLabel="Indian State or Union Territory"
      options={STATE_OPTIONS}
      value={value}
      onValueChange={(nextCode) => onValueChange(nextCode)}
      placeholder={placeholder}
      searchPlaceholder="Search state or code (e.g. 27, Maharashtra)…"
      entityNoun="state"
      entityPlural="states"
      allowClear={allowClear}
      disabled={disabled}
      invalid={invalid}
      aiSuggested={aiSuggested}
      className={className}
    />
  );
}
