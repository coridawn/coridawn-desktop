"use client";

import * as React from "react";
import { GST_STATES } from "@coridawn/tax";
import {
  Combobox,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
} from "@coridawn/ui/components/ui/combobox";

export interface StateOption {
  code: string;
  name: string;
  label: string;
}

const STATE_OPTIONS: StateOption[] = GST_STATES.map((s) => ({
  code: s.code,
  name: s.name,
  label: `${s.name} (${s.code})`,
}));

export interface OnboardingStateComboboxProps {
  id?: string;
  value: string;
  onValueChange: (stateCode: string) => void;
  ai?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Searchable Indian State / UT picker for apps/accounts onboarding.
 * Auto-focuses search on open (`ComboboxSearch`) and strictly omits any "+ Create" footer.
 */
export function OnboardingStateCombobox({
  id,
  value,
  onValueChange,
  ai = false,
  disabled = false,
  placeholder = "Select state / UT…",
}: OnboardingStateComboboxProps): React.ReactElement {
  const selected = STATE_OPTIONS.find((s) => s.code === value) ?? null;

  return (
    <Combobox
      items={STATE_OPTIONS}
      value={selected}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) onValueChange(next.code);
      }}
      itemToStringValue={(item) => item.code}
      itemToStringLabel={(item) => item.label}
    >
      <ComboboxButton
        id={id}
        size="default"
        variant="outline"
        ai={ai}
        disabled={disabled}
        className="w-full"
      >
        {selected ? selected.label : placeholder}
      </ComboboxButton>
      <ComboboxPopup>
        <ComboboxSearch
          aria-label="Search Indian state or UT"
          placeholder="Search state or code (e.g. 27, Maharashtra)…"
        />
        <ComboboxEmpty>No matching state or UT found.</ComboboxEmpty>
        <ComboboxList>
          {(item: StateOption) => (
            <ComboboxItem key={item.code} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
