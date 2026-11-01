"use client";

import * as React from "react";
import { GST_STATES } from "@indisoftpro/tax";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@indisoftpro/ui/components/ui/combobox";

export interface StateSelectProps {
  value?: string; // 2-digit state code (e.g. "27")
  onChange?: (code: string) => void;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
}

const stateItems = GST_STATES.map((s) => ({
  value: s.code,
  label: `${s.code} - ${s.name}`,
  code: s.code,
  name: s.name,
}));

export function StateSelect({
  value,
  onChange,
  disabled,
  placeholder = "Select state or union territory",
  id,
}: StateSelectProps) {
  const selectedItem = React.useMemo(() => {
    return stateItems.find((s) => s.code === value) || null;
  }, [value]);

  return (
    <Combobox
      items={stateItems}
      value={selectedItem}
      onValueChange={(item: (typeof stateItems)[number] | null) => {
        if (onChange) {
          onChange(item ? item.code : "");
        }
      }}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        placeholder={placeholder}
        aria-label={placeholder}
        showTrigger
        showClear
      />
      <ComboboxPopup>
        <ComboboxEmpty>No states found.</ComboboxEmpty>
        <ComboboxList>
          {(item: (typeof stateItems)[number]) => (
            <ComboboxItem key={item.code} value={item}>
              <div className="flex items-center gap-2">
                <span className="w-5 tabular-nums text-xs text-muted-foreground">
                  {item.code}
                </span>
                <span>{item.name}</span>
              </div>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
