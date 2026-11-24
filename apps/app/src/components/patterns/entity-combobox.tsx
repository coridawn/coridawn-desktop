"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  ArrowUpDownIcon,
  CheckIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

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

const MAX_RECENTS = 3;
const VIRTUAL_THRESHOLD = 100;
const INITIAL_WINDOW = 80;

function loadRecents(key: string | undefined): string[] {
  if (!key || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`indisoftpro:recents:${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((x): x is string => typeof x === "string")
          .slice(0, MAX_RECENTS)
      : [];
  } catch {
    return [];
  }
}

function saveRecent(key: string | undefined, id: string): void {
  if (!key || !id || typeof window === "undefined") return;
  try {
    const prev = loadRecents(key).filter((x) => x !== id);
    window.localStorage.setItem(
      `indisoftpro:recents:${key}`,
      JSON.stringify([id, ...prev].slice(0, MAX_RECENTS)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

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
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [focusedIndex, setFocusedIndex] = React.useState(0);
  const [visibleLimit, setVisibleLimit] = React.useState(INITIAL_WINDOW);
  const [recentIds, setRecentIds] = React.useState<string[]>([]);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const prevOpenRef = React.useRef(false);

  // Load recents & focus search ONLY on open false -> true transition
  React.useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open) {
      if (wasOpen) {
        setSearch("");
        setVisibleLimit(INITIAL_WINDOW);
      }
      return;
    }
    if (wasOpen) return;

    setRecentIds(loadRecents(recentsKey));
    setFocusedIndex(0);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open, recentsKey]);

  // Debounced async search hook if provided
  React.useEffect(() => {
    if (!open || !onSearch) return;
    const timer = window.setTimeout(() => {
      void onSearch(search.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, search, onSearch]);

  const selectedOption = React.useMemo(
    () => (value ? (options.find((o) => o.id === value) ?? null) : null),
    [options, value],
  );

  // Filter and order (Recents first when not searching and no explicit grouping overrides)
  const { flatItems, sections } = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? options.filter((o) => {
          const hay =
            `${o.label} ${o.subtitle ?? ""} ${o.badge ?? ""} ${o.keywords ?? ""}`.toLowerCase();
          return hay.includes(q);
        })
      : options;

    const hasGroups = filtered.some((o) => Boolean(o.group));
    const grouped: Array<{
      title: string | null;
      items: ComboboxOption<TMeta>[];
    }> = [];

    if (!q && recentIds.length > 0 && filtered.length > 3) {
      const byId = new Map(filtered.map((o) => [o.id, o]));
      const recents = recentIds
        .map((rid) => byId.get(rid))
        .filter((x): x is ComboboxOption<TMeta> => Boolean(x));
      if (recents.length > 0) {
        grouped.push({ title: "Recent", items: recents });
      }
    }

    if (hasGroups) {
      const map = new Map<string, ComboboxOption<TMeta>[]>();
      for (const item of filtered) {
        const key = item.group ?? "Other";
        const list = map.get(key) ?? [];
        list.push(item);
        map.set(key, list);
      }
      for (const [title, items] of map.entries()) {
        grouped.push({ title, items });
      }
    } else {
      const recentSet = new Set(grouped[0]?.items.map((i) => i.id) ?? []);
      const rest = filtered.filter((o) => !recentSet.has(o.id));
      if (rest.length > 0) {
        grouped.push({
          title: grouped.length > 0 ? `All ${entityPlural}` : null,
          items: rest,
        });
      }
    }

    const flat: ComboboxOption<TMeta>[] = [];
    for (const sec of grouped) {
      for (const item of sec.items) {
        flat.push(item);
      }
    }
    return { flatItems: flat, sections: grouped };
  }, [options, search, recentIds, entityPlural]);

  // Apply window cap for very large lists (>100 rows)
  const isWindowed = flatItems.length > VIRTUAL_THRESHOLD;
  const displayedCount = isWindowed
    ? Math.min(visibleLimit, flatItems.length)
    : flatItems.length;

  const handleSelect = React.useCallback(
    (option: ComboboxOption<TMeta>) => {
      saveRecent(recentsKey, option.id);
      onValueChange(option.id, option);
      setOpen(false);
    },
    [onValueChange, recentsKey],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((prev) =>
        Math.min(prev + 1, Math.max(0, displayedCount - 1)),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusedIndex(Math.max(0, displayedCount - 1));
    } else if (e.key === "Enter") {
      const target = flatItems[focusedIndex];
      if (target) {
        e.preventDefault();
        handleSelect(target);
      } else if (onCreateNew && search.trim()) {
        e.preventDefault();
        const typed = search.trim();
        setOpen(false);
        onCreateNew(typed);
      }
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!isWindowed || visibleLimit >= flatItems.length) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      setVisibleLimit((prev) =>
        Math.min(prev + INITIAL_WINDOW, flatItems.length),
      );
    }
  };

  const listboxId = id ? `${id}-listbox` : "entity-combobox-listbox";
  const activeOption = flatItems[focusedIndex];
  const activeOptionId = activeOption?.id;

  React.useEffect(() => {
    if (!open || !activeOptionId) return;
    const el = document.getElementById(`${listboxId}-opt-${activeOptionId}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [open, listboxId, activeOptionId]);

  const trimmedSearch = search.trim();
  const resolvedCreateLabel =
    trimmedSearch && onCreateNew
      ? `Add "${trimmedSearch}"`
      : (createLabel ?? `Add ${entityNoun}`);

  let runningIndex = 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="secondary"
            size="sm"
            aria-label={ariaLabel ?? placeholder}
            aria-invalid={invalid || undefined}
            data-ai={aiSuggested ? "true" : undefined}
            disabled={disabled}
            className={cn(
              "w-full justify-between gap-2 font-normal text-left shadow-input hover:shadow-input-strong aria-invalid:shadow-input-critical",
              aiSuggested && "bg-ai-field-bg shadow-input-ai",
              className,
            )}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              {selectedOption ? (
                <span className="truncate text-foreground">
                  {selectedOption.label}
                </span>
              ) : (
                <span className="truncate text-muted-foreground">
                  {placeholder}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {selectedOption?.badge && (
                <Badge
                  variant={selectedOption.badgeVariant ?? "neutral"}
                  size="xs"
                >
                  {selectedOption.badge}
                </Badge>
              )}
              <ArrowUpDownIcon
                aria-hidden="true"
                className="size-3.5 text-muted-foreground"
              />
            </span>
          </Button>
        }
      />

      <PopoverPopup
        align="start"
        className={cn("w-(--anchor-width) min-w-72 p-0", popupClassName)}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <SearchIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            aria-label={searchPlaceholder}
            aria-controls={listboxId}
            aria-activedescendant={
              activeOption ? `${listboxId}-opt-${activeOption.id}` : undefined
            }
            placeholder={searchPlaceholder}
            size="sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setFocusedIndex(0);
              setVisibleLimit(INITIAL_WINDOW);
            }}
            className="flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
          />
          {search && (
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Clear search"
              onClick={() => {
                setSearch("");
                setFocusedIndex(0);
                searchRef.current?.focus();
              }}
            >
              <XIcon aria-hidden="true" className="size-3.5" />
            </Button>
          )}
        </div>

        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel ?? entityPlural}
          onScroll={handleScroll}
          className="max-h-64 overflow-y-auto p-1.5 flex flex-col gap-0.5"
        >
          {allowClear && value && !trimmedSearch && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                onValueChange("", null);
                setOpen(false);
              }}
              className="w-full justify-start px-2 text-xs font-normal text-muted-foreground"
            >
              {clearLabel}
            </Button>
          )}

          {loading ? (
            <div className="flex flex-col gap-1.5 p-2">
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-5/6" />
              <Skeleton className="h-7 w-4/6" />
            </div>
          ) : flatItems.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-5 text-center">
              <p className="text-xs font-medium text-foreground">
                {options.length === 0
                  ? `No ${entityPlural} yet`
                  : `No matching ${entityPlural}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {options.length === 0
                  ? `Create your first ${entityNoun} to select it here.`
                  : `Try a different search or add a new ${entityNoun}.`}
              </p>
              {onCreateNew && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const typed = trimmedSearch;
                    setOpen(false);
                    onCreateNew(typed);
                  }}
                >
                  <PlusIcon aria-hidden="true" className="size-3.5" />
                  {resolvedCreateLabel}
                </Button>
              )}
            </div>
          ) : (
            sections.map((section, sIdx) => {
              const itemsToRender: Array<{
                opt: ComboboxOption<TMeta>;
                idx: number;
              }> = [];
              for (const opt of section.items) {
                if (runningIndex < displayedCount) {
                  itemsToRender.push({ opt, idx: runningIndex });
                }
                runningIndex += 1;
              }
              if (itemsToRender.length === 0) return null;

              return (
                <div
                  key={section.title ?? `sec-${sIdx}`}
                  className="flex flex-col gap-0.5"
                >
                  {section.title && (
                    <div className="px-2 pt-1.5 pb-0.5 text-xs font-medium text-muted-foreground">
                      {section.title}
                    </div>
                  )}
                  {itemsToRender.map(({ opt, idx }) => {
                    const isSelected = value === opt.id;
                    const isFocused = idx === focusedIndex;
                    return (
                      <div
                        key={`${section.title ?? "all"}-${opt.id}`}
                        id={`${listboxId}-opt-${opt.id}`}
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setFocusedIndex(idx)}
                        onClick={() => handleSelect(opt)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors cursor-pointer",
                          isSelected
                            ? "bg-primary/10 text-foreground font-medium"
                            : isFocused
                              ? "bg-muted text-foreground"
                              : "text-foreground hover:bg-muted/70",
                        )}
                      >
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate">{opt.label}</span>
                          {opt.subtitle && (
                            <span className="truncate text-xs text-muted-foreground">
                              {opt.subtitle}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {opt.badge && (
                            <Badge
                              variant={opt.badgeVariant ?? "neutral"}
                              size="xs"
                            >
                              {opt.badge}
                            </Badge>
                          )}
                          {isSelected && (
                            <CheckIcon
                              aria-hidden="true"
                              className="size-3.5 text-primary"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {onCreateNew && flatItems.length > 0 && (
          <div className="border-t border-border p-1.5">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                const typed = trimmedSearch;
                setOpen(false);
                onCreateNew(typed);
              }}
              className="w-full justify-start gap-1.5 text-primary"
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              {resolvedCreateLabel}
            </Button>
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
