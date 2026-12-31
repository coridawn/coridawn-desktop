"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  UnifiedCombobox,
  type UnifiedComboboxOption,
} from "@coridawn/ui/components/ui/combobox";

export interface ComboboxOption<TMeta = unknown> {
  id: string;
  label: string;
  subtitle?: string | null;
  badge?: string | null;
  badgeVariant?:
    | "neutral"
    | "info-light"
    | "success-light"
    | "warning-light"
    | "primary-light"
    | "caution-light"
    | "destructive-light";
  /** Optional grouping section label (e.g. "Customers", "Capital & Owner") */
  group?: string;
  /** Extra searchable text (GSTIN, HSN, code, path, etc.) */
  keywords?: string;
  meta?: TMeta;
}

export interface EntityComboboxProps<TMeta = unknown> {
  id?: string;
  ariaLabel?: string;
  options: readonly ComboboxOption<TMeta>[];
  value: string | null | undefined;
  onValueChange: (id: string, option: ComboboxOption<TMeta> | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  /** Singular noun for empty state and create CTA, e.g. "supplier", "item", "godown" */
  entityNoun?: string;
  /** Plural noun for empty state, e.g. "suppliers", "items", "godowns" */
  entityPlural?: string;
  /** Optional localStorage key to surface up to 3 recently selected IDs first */
  recentsKey?: string;
  /** Optional async search callback (debounced 180ms) */
  onSearch?: (query: string) => void | Promise<void>;
  /** Optional inline create trigger; receives current typed search text */
  onCreateNew?: (initialText: string) => void;
  createLabel?: string;
  allowClear?: boolean;
  clearLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  aiSuggested?: boolean;
  className?: string;
  popupClassName?: string;
}

/**
 * Domain data adapter rendering the canonical `@coridawn/ui` UnifiedCombobox.
 */
export function EntityCombobox<TMeta = unknown>({
  id,
  ariaLabel,
  options,
  value,
  onValueChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  entityNoun = "record",
  entityPlural = "records",
  recentsKey,
  onSearch,
  onCreateNew,
  createLabel,
  allowClear = false,
  clearLabel = "Clear selection",
  loading = false,
  disabled = false,
  invalid = false,
  aiSuggested = false,
  className,
  popupClassName,
}: EntityComboboxProps<TMeta>): React.ReactElement {
  const sourceById = React.useMemo(() => {
    const map = new Map<string, ComboboxOption<TMeta>>();
    for (const opt of options) map.set(opt.id, opt);
    return map;
  }, [options]);

  const unifiedOptions = React.useMemo<UnifiedComboboxOption<TMeta>[]>(
    () =>
      options.map((o) => ({
        value: o.id,
        label: o.label,
        description: o.subtitle ?? undefined,
        badge: o.badge ?? undefined,
        group: o.group,
        keywords: o.keywords ? [o.keywords] : undefined,
        meta: o.meta,
      })),
    [options],
  );

  return (
    <UnifiedCombobox<TMeta>
      id={id}
      ariaLabel={ariaLabel ?? placeholder}
      options={unifiedOptions}
      value={value ?? null}
      onValueChange={(nextId) => {
        const strId = typeof nextId === "string" ? nextId : "";
        onValueChange(strId, strId ? (sourceById.get(strId) ?? null) : null);
      }}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyMessage={`No matching ${entityPlural}`}
      recentsKey={recentsKey}
      onSearchChange={onSearch ? (q) => void onSearch(q) : undefined}
      creatable={Boolean(onCreateNew)}
      createLabel={(query) =>
        query ? `Add "${query}"` : (createLabel ?? `Add ${entityNoun}`)
      }
      onCreate={onCreateNew ? (query) => onCreateNew(query) : undefined}
      clearable={allowClear}
      emptyOption={
        allowClear && Boolean(value)
          ? {
              label: clearLabel,
              value: "",
            }
          : undefined
      }
      loading={loading}
      disabled={disabled}
      invalid={invalid}
      ai={aiSuggested}
      className={className}
      popupClassName={popupClassName}
      renderOption={(opt) => {
        const src = sourceById.get(opt.value);
        return (
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <span className="truncate text-foreground">{opt.label}</span>
            {src?.badge ? (
              <Badge variant={src.badgeVariant ?? "neutral"} size="xs">
                {src.badge}
              </Badge>
            ) : null}
          </div>
        );
      }}
    />
  );
}
