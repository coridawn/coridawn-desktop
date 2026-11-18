"use client";

import * as React from "react";
import {
  HSN_DIRECTORY,
  findHsnEntry,
  suggestHsnMatches,
  type HsnContextHints,
  type HsnDirectoryEntry,
} from "@indisoftpro/contracts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@indisoftpro/ui/components/ui/combobox";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface HsnSacComboboxProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (code: string) => void;
  onSelectEntry?: (entry: HsnDirectoryEntry) => void;
  contextHint?: HsnContextHints & { title?: string | null; description?: string | null };
  placeholder?: string;
  size?: "xs" | "sm" | "default";
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

export function HsnSacCombobox({
  id,
  name = "hsnSac",
  value,
  onChange,
  onSelectEntry,
  contextHint,
  placeholder = "Search HSN / SAC (e.g. 4802, copier paper)",
  size = "default",
  className,
  disabled,
  "aria-label": ariaLabel = "HSN or SAC code",
}: HsnSacComboboxProps) {
  const matchedEntry = React.useMemo(
    () => findHsnEntry(value) ?? null,
    [value],
  );

  const filteredItems = React.useMemo(() => {
    const q = value.trim();
    const hasContext = Boolean(
      contextHint?.title?.trim() ||
        contextHint?.description?.trim() ||
        contextHint?.categoryHint ||
        contextHint?.groupHint ||
        contextHint?.unitHint ||
        contextHint?.supplyTypeHint,
    );

    if (!q && !hasContext) {
      return [...HSN_DIRECTORY];
    }

    return suggestHsnMatches({
      searchQuery: q || undefined,
      title: contextHint?.title,
      description: contextHint?.description,
      categoryHint: contextHint?.categoryHint,
      groupHint: contextHint?.groupHint,
      unitHint: contextHint?.unitHint,
      supplyTypeHint: contextHint?.supplyTypeHint,
      limit: q ? 20 : 25,
    });
  }, [
    value,
    contextHint?.title,
    contextHint?.description,
    contextHint?.categoryHint,
    contextHint?.groupHint,
    contextHint?.unitHint,
    contextHint?.supplyTypeHint,
  ]);

  return (
    <Combobox
      items={filteredItems}
      value={matchedEntry}
      inputValue={value}
      onInputValueChange={(nextInput) => {
        const sanitized = nextInput.replace(/\s+/g, "").slice(0, 12);
        onChange(sanitized);
      }}
      onValueChange={(selected) => {
        if (!selected) return;
        onChange(selected.code);
        onSelectEntry?.(selected);
      }}
      itemToStringValue={(item) => item.code}
      itemToStringLabel={(item) => item.code}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        name={name}
        size={size}
        showClear={Boolean(value)}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className={cn("font-sans tabular-nums", className)}
      />
      <ComboboxPopup className="w-80 sm:w-96">
        <ComboboxEmpty>
          <span className="text-xs text-muted-foreground">
            {value.trim()
              ? `Using custom code "${value.trim()}". Press Enter or pick a GST rate.`
              : "Type an HSN/SAC code or keyword to search CBIC directory."}
          </span>
        </ComboboxEmpty>
        <ComboboxList>
          {(entry: HsnDirectoryEntry) => (
            <ComboboxItem
              key={entry.code}
              value={entry}
              description={entry.description}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium tabular-nums">{entry.code}</span>
                  <Badge variant={entry.isService ? "ai-light" : "outline"}>
                    {entry.isService ? "SAC" : "HSN"}
                  </Badge>
                </div>
                <Badge variant="info-light">{entry.gstRate}% GST</Badge>
              </div>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
