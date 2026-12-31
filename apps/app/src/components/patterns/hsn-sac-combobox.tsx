"use client";

import * as React from "react";
import {
  HSN_DIRECTORY,
  findHsnEntry,
  suggestHsnMatches,
  type HsnContextHints,
  type HsnDirectoryEntry,
} from "@coridawn/contracts";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxPrimitive,
} from "@coridawn/ui/components/ui/combobox";
import { cn } from "@coridawn/ui/lib/utils";

export interface HsnSacComboboxProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (code: string) => void;
  onSelectEntry?: (entry: HsnDirectoryEntry) => void;
  suggestedCodes?: readonly string[];
  contextHint?: HsnContextHints & {
    title?: string | null;
    description?: string | null;
  };
  placeholder?: string;
  size?: "xs" | "sm" | "default";
  /** Whether to show the inline clear (`×`) button when a value is present. */
  showClear?: boolean;
  className?: string;
  disabled?: boolean;
  ai?: boolean;
  "aria-label"?: string;
}

export function HsnSacCombobox({
  id,
  name = "hsnSac",
  value,
  onChange,
  onSelectEntry,
  suggestedCodes,
  contextHint,
  placeholder = "Search HSN / SAC (e.g. 4802, copier paper)",
  size = "default",
  showClear = true,
  className,
  disabled,
  ai = false,
  "aria-label": ariaLabel = "HSN or SAC code",
}: HsnSacComboboxProps) {
  const [draftText, setDraftText] = React.useState(value);
  const actionsRef = React.useRef<ComboboxPrimitive.Root.Actions | null>(null);
  const [isOpen, setIsOpen] = React.useState(false);

  // Sync draft text whenever external `value` changes (e.g., clicking a 1-click suggestion pill)
  React.useEffect(() => {
    setDraftText(value);
  }, [value]);

  const matchedEntry = React.useMemo<HsnDirectoryEntry | null>(() => {
    const clean = value.trim();
    if (!clean) return null;
    const curated = findHsnEntry(clean);
    if (curated) return curated;
    return {
      code: clean,
      description: `Custom HSN / SAC (${clean})`,
      isService: clean.startsWith("99"),
      gstRate: "18",
      unit: null,
      category: "Custom",
      notificationRef: "User entered",
    };
  }, [value]);

  const suggestedCodeSet = React.useMemo(
    () => new Set(suggestedCodes ?? []),
    [suggestedCodes],
  );

  const filteredItems = React.useMemo(() => {
    const q = draftText.trim();
    const numericOnly = /^\d+$/.test(q);
    let list: HsnDirectoryEntry[];
    if (numericOnly) {
      list = HSN_DIRECTORY.filter((entry) => entry.code.startsWith(q));
    } else {
      const hasContext = Boolean(
        contextHint?.title?.trim() ||
        contextHint?.description?.trim() ||
        contextHint?.categoryHint ||
        contextHint?.groupHint ||
        contextHint?.unitHint ||
        contextHint?.supplyTypeHint,
      );

      list =
        !q && !hasContext
          ? [...HSN_DIRECTORY]
          : suggestHsnMatches({
              searchQuery: q || undefined,
              title: contextHint?.title,
              description: contextHint?.description,
              categoryHint: contextHint?.categoryHint,
              groupHint: contextHint?.groupHint,
              unitHint: contextHint?.unitHint,
              supplyTypeHint: contextHint?.supplyTypeHint,
              limit: q ? 20 : 25,
            });
    }

    if (suggestedCodeSet.size === 0) return list;

    // Ensure suggested entries appear right at the top when opening the picker.
    const suggestedEntries: HsnDirectoryEntry[] = [];
    for (const code of suggestedCodes ?? []) {
      const found =
        list.find((entry) => entry.code === code) ?? findHsnEntry(code);
      if (found) suggestedEntries.push(found);
    }
    const rest = list.filter((entry) => !suggestedCodeSet.has(entry.code));
    return [...suggestedEntries, ...rest];
  }, [
    draftText,
    suggestedCodes,
    suggestedCodeSet,
    contextHint?.title,
    contextHint?.description,
    contextHint?.categoryHint,
    contextHint?.groupHint,
    contextHint?.unitHint,
    contextHint?.supplyTypeHint,
  ]);

  const commitFreeformDigitsOrRevert = React.useCallback(() => {
    const clean = draftText.replace(/\s+/g, "").slice(0, 12);
    if (/^\d{2,12}$/.test(clean)) {
      if (clean !== value) {
        onChange(clean);
      }
      setDraftText(clean);
      const exact = findHsnEntry(clean);
      if (exact) {
        onSelectEntry?.(exact);
      }
      return true;
    }
    setDraftText(value);
    return false;
  }, [draftText, value, onChange, onSelectEntry]);

  return (
    <Combobox
      actionsRef={actionsRef}
      autoHighlight
      filter={null}
      isItemEqualToValue={(item, val) => item.code === val.code}
      items={filteredItems}
      open={isOpen}
      onOpenChange={(nextOpen) => {
        setIsOpen(nextOpen);
      }}
      value={matchedEntry}
      inputValue={draftText}
      onInputValueChange={(nextInput, details) => {
        // Ignore Base UI's automatic reset/clear on blur, Escape, or unmatched Enter
        if (details.reason === "input-clear" || details.reason === "none") {
          return;
        }
        if (details.reason === "clear-press") {
          setDraftText("");
          onChange("");
          return;
        }
        if (details.reason === "input-change") {
          setDraftText(nextInput);
          const stripped = nextInput.replace(/\s+/g, "").slice(0, 12);
          if (stripped === "") {
            onChange("");
          } else if (/^\d{1,12}$/.test(stripped)) {
            onChange(stripped);
          }
        }
      }}
      onValueChange={(selected) => {
        if (!selected) return;
        setDraftText(selected.code);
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
        ai={ai}
        showClear={showClear && Boolean(draftText)}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          const clean = draftText.replace(/\s+/g, "").slice(0, 12);
          const hasExactDirectoryMatch = Boolean(findHsnEntry(clean));
          // If typing a custom code (not in directory) or popup is closed, commit the code directly and prevent reset/form submit
          if (
            (clean && /^\d{2,12}$/.test(clean) && !hasExactDirectoryMatch) ||
            filteredItems.length === 0 ||
            !isOpen
          ) {
            e.preventDefault();
            e.stopPropagation();
            commitFreeformDigitsOrRevert();
            actionsRef.current?.close();
          }
        }}
        onBlur={() => {
          commitFreeformDigitsOrRevert();
        }}
        className={cn("font-sans tabular-nums", className)}
      />
      <ComboboxPopup className="w-80 sm:w-96">
        <ComboboxEmpty>
          <span className="text-xs text-muted-foreground">
            {draftText.trim()
              ? `Using custom code "${draftText.replace(/\s+/g, "").slice(0, 12)}". Press Enter to keep it.`
              : "Type an HSN/SAC code or keyword to search CBIC directory."}
          </span>
        </ComboboxEmpty>
        <ComboboxList>
          {(entry: HsnDirectoryEntry) => {
            const isSuggested = suggestedCodeSet.has(entry.code);
            return (
              <ComboboxItem
                key={entry.code}
                value={entry}
                description={entry.description}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium tabular-nums">
                      {entry.code}
                    </span>
                    <Badge variant={entry.isService ? "ai-light" : "outline"}>
                      {entry.isService ? "SAC" : "HSN"}
                    </Badge>
                    {isSuggested && (
                      <Badge variant="ai-light" size="xs">
                        Suggested
                      </Badge>
                    )}
                  </div>
                  <Badge variant="info-light">{entry.gstRate}% GST</Badge>
                </div>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
