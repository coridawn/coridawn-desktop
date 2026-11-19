"use client";

import * as React from "react";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface GodownOption {
  id: string;
  name: string;
  location?: string | null;
}

export interface GodownPickerProps {
  id?: string;
  godowns: readonly GodownOption[];
  value: string | null | undefined;
  onValueChange: (godownId: string, godown: GodownOption | null) => void;
  placeholder?: string;
  allowClear?: boolean;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
}

export function GodownPicker({
  id,
  godowns,
  value,
  onValueChange,
  placeholder = "Select godown…",
  allowClear = false,
  loading = false,
  disabled = false,
  invalid = false,
  className,
}: GodownPickerProps): React.ReactElement {
  const options = React.useMemo<ComboboxOption<GodownOption>[]>(
    () =>
      godowns.map((g) => ({
        id: g.id,
        label: g.name,
        subtitle: g.location ?? null,
        meta: g,
      })),
    [godowns],
  );

  return (
    <EntityCombobox<GodownOption>
      id={id}
      ariaLabel="Select godown"
      options={options}
      value={value}
      onValueChange={(nextId, opt) => onValueChange(nextId, opt?.meta ?? null)}
      placeholder={placeholder}
      searchPlaceholder="Search godowns…"
      entityNoun="godown"
      entityPlural="godowns"
      recentsKey="godown"
      allowClear={allowClear}
      loading={loading}
      disabled={disabled}
      invalid={invalid}
      className={className}
    />
  );
}
