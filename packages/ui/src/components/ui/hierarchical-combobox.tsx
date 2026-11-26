"use client";

import type { VariantProps } from "class-variance-authority";
import * as React from "react";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  XIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  renderSelectDot,
  selectIconVisibilityClassName,
  selectTriggerIconClassName,
  selectTriggerVariants,
  type SelectDotProp,
  type SelectIconMode,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Public types                                                               */
/* -------------------------------------------------------------------------- */

export interface HierarchicalOption<T = unknown> {
  /** Unique across the whole tree. */
  id: string;
  label: string;
  /** Secondary line in browse mode. In search mode the ancestor path is shown instead. */
  description?: string;
  /** Extra search terms (aliases, codes, …). */
  keywords?: string[];
  disabled?: boolean;
  icon?: React.ReactNode;
  /** Anything you want back in `onValueChange` (e.g. the DB row). */
  data?: T;
  children?: HierarchicalOption<T>[];
}

export interface HierarchicalComboboxProps<T = unknown> extends VariantProps<
  typeof selectTriggerVariants
> {
  options: HierarchicalOption<T>[];

  /** Controlled selected id. `null` = nothing selected. */
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (
    id: string | null,
    option: HierarchicalOption<T> | null,
    /** Root → … → selected option. Empty when cleared. */
    path: HierarchicalOption<T>[],
  ) => void;

  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;

  /**
   * Can a parent (an option that has children) itself be chosen?
   * true  → browsing shows a "Select <parent>" row at the top of each drilled level.
   * false → only leaves are selectable and appear in search results.
   * @default true
   */
  selectableBranches?: boolean;
  /** Label for the "choose this parent" row. */
  selectParentLabel?: (option: HierarchicalOption<T>) => React.ReactNode;
  clearable?: boolean;
  /** Separator used in the trigger tooltip and search-result paths. @default " › " */
  pathSeparator?: string;
  /** Show the full path ("Hardware › Fasteners › Bolts") in the trigger instead of just the leaf. */
  showPathInTrigger?: boolean;
  /** Cap on search results rendered. @default 100 */
  maxResults?: number;

  /** Adds a "+ Create '<query>'" row when nothing matches the typed text exactly. */
  onCreate?: (query: string) => void;
  createLabel?: (query: string) => React.ReactNode;

  dot?: SelectDotProp;
  icon?: SelectIconMode;
  disabled?: boolean;
  invalid?: boolean;
  ai?: boolean;
  id?: string;
  name?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  className?: string;
  popupClassName?: string;

  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/* -------------------------------------------------------------------------- */
/*  Tree helpers                                                               */
/* -------------------------------------------------------------------------- */

export interface FlatHierarchyNode {
  id: string;
  name: string;
  parentId?: string | null;
  alias?: string | null;
  code?: string | null;
  fullPath?: string | null;
}

/**
 * Builds nested HierarchicalOption[] from flat parent-linked master rows,
 * safely breaking any malformed cycles and preserving alias/code search keywords.
 */
export function buildHierarchicalOptions<T extends FlatHierarchyNode>(
  rows: readonly T[],
): HierarchicalOption<T>[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const childrenByParentId = new Map<string, T[]>();

  for (const row of rows) {
    if (!row.parentId || !byId.has(row.parentId)) continue;
    const list = childrenByParentId.get(row.parentId) ?? [];
    list.push(row);
    childrenByParentId.set(row.parentId, list);
  }

  const visited = new Set<string>();
  const buildNode = (row: T, ancestors: Set<string>): HierarchicalOption<T> => {
    visited.add(row.id);
    const nextAncestors = new Set(ancestors).add(row.id);
    const children = (childrenByParentId.get(row.id) ?? [])
      .filter((child) => !nextAncestors.has(child.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((child) => buildNode(child, nextAncestors));
    const keywords = [row.alias, row.code, row.fullPath]
      .filter((v): v is string => Boolean(v && v.trim()));
    return {
      id: row.id,
      label: row.name,
      ...(row.fullPath && row.fullPath !== row.name
        ? { description: row.fullPath }
        : {}),
      ...(keywords.length ? { keywords } : {}),
      data: row,
      ...(children.length ? { children } : {}),
    };
  };

  const roots = rows
    .filter((r) => !r.parentId || r.parentId === r.id || !byId.has(r.parentId))
    .sort((a, b) => a.name.localeCompare(b.name));
  const options = roots.map((r) => buildNode(r, new Set()));
  for (const r of rows) {
    if (!visited.has(r.id)) options.push(buildNode(r, new Set()));
  }
  return options;
}

interface IndexEntry<T> {
  option: HierarchicalOption<T>;
  /** Root → … → option (inclusive). */
  path: HierarchicalOption<T>[];
  /** Normalised label for matching. */
  label: string;
  /** Normalised ancestors + keywords for matching. */
  context: string;
  order: number;
}

const normalize = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function buildIndex<T>(
  options: HierarchicalOption<T>[],
): Map<string, IndexEntry<T>> {
  const index = new Map<string, IndexEntry<T>>();
  let order = 0;

  const visit = (
    nodes: HierarchicalOption<T>[],
    ancestors: HierarchicalOption<T>[],
  ) => {
    for (const option of nodes) {
      if (index.has(option.id)) {
        console.warn(
          `[HierarchicalCombobox] duplicate option id "${option.id}" ignored`,
        );
        continue;
      }
      const path = [...ancestors, option];
      index.set(option.id, {
        option,
        path,
        label: normalize(option.label),
        context: normalize(
          [...ancestors.map((a) => a.label), ...(option.keywords ?? [])].join(
            " ",
          ),
        ),
        order: order++,
      });
      if (option.children?.length) visit(option.children, path);
    }
  };

  visit(options, []);
  return index;
}

/** Root → … → option for `id`, or `[]` if it isn't in the tree. */
export function findHierarchicalPath<T>(
  options: HierarchicalOption<T>[],
  id: string,
): HierarchicalOption<T>[] {
  return buildIndex(options).get(id)?.path ?? [];
}

const hasChildren = <T,>(option: HierarchicalOption<T>) =>
  Boolean(option.children && option.children.length > 0);

type Row<T> =
  | { kind: "self"; option: HierarchicalOption<T> }
  | {
      kind: "option";
      option: HierarchicalOption<T>;
      description?: string;
      drill: boolean;
    }
  | { kind: "create"; query: string };

const isDisabledRow = <T,>(row: Row<T>) =>
  row.kind !== "create" && Boolean(row.option.disabled);

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

export function HierarchicalCombobox<T = unknown>({
  options,
  value: valueProp,
  defaultValue = null,
  onValueChange,
  placeholder = "Select",
  searchPlaceholder = "Search",
  emptyText = "No results",
  selectableBranches = true,
  selectParentLabel,
  clearable = false,
  pathSeparator = " › ",
  showPathInTrigger = false,
  maxResults = 100,
  onCreate,
  createLabel,
  size,
  variant,
  dot,
  icon,
  disabled,
  invalid,
  ai = false,
  id,
  name,
  className,
  popupClassName,
  open: openProp,
  onOpenChange,
  ...aria
}: HierarchicalComboboxProps<T>): React.ReactElement {
  const listId = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const pendingHighlightRef = React.useRef<string | null>(null);

  const index = React.useMemo(() => buildIndex(options), [options]);

  // value (controlled or not)
  const [innerValue, setInnerValue] = React.useState<string | null>(
    defaultValue,
  );
  const value = valueProp !== undefined ? valueProp : innerValue;
  const selected = value ? index.get(value) : undefined;

  // open (controlled or not)
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = openProp ?? innerOpen;

  const [query, setQuery] = React.useState("");
  /** Ids of the branches we've drilled into; the last one is the current level. */
  const [stack, setStack] = React.useState<string[]>([]);
  const [highlight, setHighlight] = React.useState(0);

  const currentNode = stack.length
    ? index.get(stack[stack.length - 1]!)?.option
    : undefined;
  const trimmedQuery = query.trim();
  const searching = trimmedQuery.length > 0;

  /* ----------------------------- rows ----------------------------------- */

  const { rows, resultCount, truncated } = React.useMemo(() => {
    const out: Row<T>[] = [];
    let count = 0;
    let wasTruncated = false;

    if (!searching) {
      if (currentNode && selectableBranches) {
        out.push({ kind: "self", option: currentNode });
      }
      const level = currentNode ? (currentNode.children ?? []) : options;
      for (const option of level) {
        out.push({
          kind: "option",
          option,
          description: option.description,
          drill: hasChildren(option),
        });
      }
    } else {
      const tokens = normalize(trimmedQuery).split(/\s+/).filter(Boolean);
      const scored: { entry: IndexEntry<T>; score: number }[] = [];

      for (const entry of index.values()) {
        const branch = hasChildren(entry.option);
        if (branch && !selectableBranches) continue;
        const haystack = `${entry.label} ${entry.context}`;
        if (!tokens.every((t) => haystack.includes(t))) continue;
        const score = entry.label.startsWith(tokens[0]!)
          ? 0
          : entry.label.includes(tokens[0]!)
            ? 1
            : 2;
        scored.push({ entry, score });
      }

      scored.sort(
        (a, b) =>
          a.score - b.score ||
          a.entry.path.length - b.entry.path.length ||
          a.entry.order - b.entry.order,
      );

      count = scored.length;
      wasTruncated = scored.length > maxResults;
      for (const { entry } of scored.slice(0, maxResults)) {
        const ancestors = entry.path.slice(0, -1).map((o) => o.label);
        out.push({
          kind: "option",
          option: entry.option,
          description: ancestors.length
            ? ancestors.join(pathSeparator)
            : entry.option.description,
          drill: false,
        });
      }

      const exact = scored.some(
        ({ entry }) => entry.label === normalize(trimmedQuery),
      );
      if (onCreate && !exact) out.push({ kind: "create", query: trimmedQuery });
    }

    return { rows: out, resultCount: count, truncated: wasTruncated };
  }, [
    searching,
    trimmedQuery,
    currentNode,
    selectableBranches,
    options,
    index,
    maxResults,
    pathSeparator,
    onCreate,
  ]);

  // Keep the highlight valid whenever the rows change.
  React.useEffect(() => {
    if (!open) return;
    const pending = pendingHighlightRef.current;
    pendingHighlightRef.current = null;
    let next = -1;
    if (pending) {
      next = rows.findIndex(
        (r) => r.kind !== "create" && r.option.id === pending,
      );
    }
    if (next < 0) next = rows.findIndex((r) => !isDisabledRow(r));
    setHighlight(next < 0 ? 0 : next);
  }, [rows, open]);

  // Scroll the highlighted row into view.
  React.useEffect(() => {
    if (!open) return;
    document
      .getElementById(`${listId}-opt-${highlight}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight, listId, open, rows]);

  /* ----------------------------- actions -------------------------------- */

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setQuery("");
      // Open on the level that contains the current selection so it is visible.
      setStack(selected ? selected.path.slice(0, -1).map((o) => o.id) : []);
      pendingHighlightRef.current = selected?.option.id ?? null;
    }
    setOpen(next);
  };

  const commit = (option: HierarchicalOption<T> | null) => {
    const entry = option ? index.get(option.id) : undefined;
    if (valueProp === undefined) setInnerValue(option?.id ?? null);
    onValueChange?.(option?.id ?? null, option, entry?.path ?? []);
    setOpen(false);
  };

  const drillInto = (option: HierarchicalOption<T>) => {
    const entry = index.get(option.id);
    if (!entry || !hasChildren(option)) return;
    setQuery("");
    setStack(entry.path.map((o) => o.id));
    inputRef.current?.focus();
  };

  const goBack = () => {
    if (!stack.length) return;
    pendingHighlightRef.current = stack[stack.length - 1] ?? null;
    setStack(stack.slice(0, -1));
    inputRef.current?.focus();
  };

  const activate = (row: Row<T> | undefined) => {
    if (!row || isDisabledRow(row)) return;
    if (row.kind === "create") {
      onCreate?.(row.query);
      setOpen(false);
      return;
    }
    if (row.kind === "self") return commit(row.option);
    if (row.drill) return drillInto(row.option);
    commit(row.option);
  };

  const move = (direction: 1 | -1) => {
    if (!rows.length) return;
    let next = highlight;
    for (let i = 0; i < rows.length; i++) {
      next = (next + direction + rows.length) % rows.length;
      if (!isDisabledRow(rows[next]!)) break;
    }
    setHighlight(next);
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const input = event.currentTarget;
    const row = rows[highlight];
    const branchOption =
      row && row.kind !== "create" && hasChildren(row.option)
        ? row.option
        : undefined;

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        break;
      case "ArrowRight": {
        const atEnd = input.selectionStart === input.value.length;
        if (branchOption && atEnd) {
          event.preventDefault();
          drillInto(branchOption);
        }
        break;
      }
      case "ArrowLeft":
        if (!searching && stack.length) {
          event.preventDefault();
          goBack();
        }
        break;
      case "Backspace":
        if (!searching && stack.length) {
          event.preventDefault();
          goBack();
        }
        break;
      case "Enter":
        event.preventDefault();
        activate(row);
        break;
      default:
        break;
    }
  };

  /* ----------------------------- render --------------------------------- */

  const triggerText = selected
    ? showPathInTrigger
      ? selected.path.map((o) => o.label).join(pathSeparator)
      : selected.option.label
    : null;
  const fullPathText = selected?.path.map((o) => o.label).join(pathSeparator);
  const iconMode: SelectIconMode =
    icon ?? (variant === "ghost" ? "hover" : "always");
  const showClearButton = clearable && Boolean(selected) && !disabled;
  const activeDescendant = rows.length
    ? `${listId}-opt-${highlight}`
    : undefined;

  return (
    <span
      className={cn(
        "relative inline-flex min-w-0",
        (variant ?? "outline") === "outline" && "w-full",
      )}
      data-slot="hierarchical-combobox"
    >
      {name && <input name={name} type="hidden" value={value ?? ""} />}

      <Popover onOpenChange={handleOpenChange} open={open}>
        <PopoverTrigger
          aria-invalid={invalid || undefined}
          aria-label={aria["aria-label"]}
          aria-labelledby={aria["aria-labelledby"]}
          className={cn(
            selectTriggerVariants({ size, variant }),
            showClearButton && "pe-14",
            className,
          )}
          data-ai={ai ? "true" : undefined}
          data-disabled={disabled ? "" : undefined}
          data-slot="hierarchical-combobox-trigger"
          disabled={disabled}
          id={id}
          title={fullPathText}
        >
          {renderSelectDot(dot)}
          <span
            className={cn(
              "flex-1 truncate text-left",
              !triggerText && "text-muted-foreground",
            )}
          >
            {triggerText ?? placeholder}
          </span>
          {iconMode !== "never" && (
            <ChevronsUpDownIcon
              className={cn(
                selectTriggerIconClassName,
                selectIconVisibilityClassName(iconMode),
              )}
            />
          )}
        </PopoverTrigger>

        {showClearButton && (
          <button
            aria-label="Clear selection"
            className="absolute end-7 top-1/2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-option text-muted-foreground opacity-80 outline-none hover:opacity-100 focus-visible:ring-2 focus-visible:ring-interactive/40"
            onClick={() => commit(null)}
            type="button"
          >
            <XIcon className="size-4" />
          </button>
        )}

        <PopoverContent
          align="start"
          className={cn(
            "max-w-(--available-width) min-w-[max(var(--anchor-width),18rem)] gap-0 overflow-hidden rounded-popover border-0 p-1 shadow-popover",
            popupClassName,
          )}
          initialFocus={inputRef}
          sideOffset={4}
        >
          {/* Search row — first in DOM so it receives initial focus */}
          <div className="relative -mx-1 -mt-1 mb-1 flex shrink-0 items-center border-b border-border">
            <SearchIcon className="pointer-events-none absolute start-3 size-4 text-muted-foreground" />
            <input
              aria-activedescendant={activeDescendant}
              aria-autocomplete="list"
              aria-controls={listId}
              aria-expanded
              aria-label={searchPlaceholder}
              autoComplete="off"
              className="h-control-default w-full min-w-0 bg-transparent ps-9 pe-9 text-label text-foreground outline-none focus-visible:outline-none placeholder:text-text-disabled"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder={searchPlaceholder}
              ref={inputRef}
              role="combobox"
              spellCheck={false}
              type="text"
              value={query}
            />
            {query && (
              <button
                aria-label="Clear search"
                className="absolute end-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-option text-muted-foreground opacity-80 outline-none hover:opacity-100"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                onMouseDown={(e) => e.preventDefault()}
                tabIndex={-1}
                type="button"
              >
                <XIcon className="size-4" />
              </button>
            )}
          </div>

          {/* Breadcrumb header while drilled in */}
          {!searching && currentNode && (
            <div className="flex shrink-0 items-center gap-1 border-b border-border px-1.5 py-1">
              <button
                aria-label={`Back to ${
                  stack.length > 1
                    ? (index.get(stack[stack.length - 2]!)?.option.label ??
                      "previous level")
                    : "all"
                }`}
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-option text-muted-foreground outline-none hover:bg-surface-secondary hover:text-foreground"
                onClick={goBack}
                onMouseDown={(e) => e.preventDefault()}
                tabIndex={-1}
                type="button"
              >
                <ChevronLeftIcon className="size-4" />
              </button>
              <span className="min-w-0 truncate text-label font-medium text-foreground">
                {currentNode.label}
              </span>
            </div>
          )}

          <div
            aria-label={searchPlaceholder}
            className="max-h-[min(var(--available-height,20rem),20rem)] scroll-py-1 overflow-y-auto overscroll-contain p-1"
            id={listId}
            role="listbox"
          >
            {rows.length === 0 && (
              <div className="px-3 py-6 text-center text-label text-muted-foreground">
                {emptyText}
              </div>
            )}

            {rows.map((row, i) => {
              const highlighted = i === highlight;
              const optionId = `${listId}-opt-${i}`;
              const rowProps = {
                id: optionId,
                role: "option" as const,
                "data-highlighted": highlighted ? "" : undefined,
                onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
                onMouseMove: () => {
                  if (!highlighted && !isDisabledRow(row)) setHighlight(i);
                },
                onClick: () => activate(row),
              };

              if (row.kind === "create") {
                return (
                  <div
                    key={`create-${row.query}`}
                    {...rowProps}
                    aria-selected={false}
                    className="flex min-h-7 w-full cursor-pointer select-none items-center gap-2 rounded-option px-2.5 py-1.5 text-label font-medium text-foreground hover:bg-surface-hover data-highlighted:bg-surface-hover"
                  >
                    <span className="inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground">
                      +
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {createLabel
                        ? createLabel(row.query)
                        : `Create “${row.query}”`}
                    </span>
                  </div>
                );
              }

              const option = row.option;
              const isSelected = option.id === value;
              const label =
                row.kind === "self"
                  ? (selectParentLabel?.(option) ?? `Select “${option.label}”`)
                  : option.label;
              const description =
                row.kind === "option" ? row.description : undefined;

              return (
                <div
                  key={`${row.kind}-${option.id}`}
                  {...rowProps}
                  aria-disabled={option.disabled || undefined}
                  aria-selected={isSelected}
                  className={cn(
                    "flex w-full cursor-pointer select-none items-center gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected",
                    description ? "min-h-10 items-start py-2" : "min-h-7",
                    option.disabled && "pointer-events-none opacity-40",
                    row.kind === "self" && "font-medium",
                  )}
                  data-selected={isSelected ? "" : undefined}
                >
                  <span className="inline-flex size-4 shrink-0 items-center justify-center">
                    {isSelected && <CheckIcon className="size-4" />}
                  </span>
                  {option.icon}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{label}</span>
                    {description && (
                      <span className="truncate text-xs text-muted-foreground">
                        {description}
                      </span>
                    )}
                  </span>
                  {row.kind === "option" && row.drill && (
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                </div>
              );
            })}

            {truncated && (
              <div className="px-3 py-2 text-xs text-muted-foreground">
                Showing the first {maxResults} of {resultCount}. Keep typing to
                narrow it down.
              </div>
            )}
          </div>

          <div aria-live="polite" className="sr-only" role="status">
            {searching
              ? `${resultCount} ${resultCount === 1 ? "result" : "results"}`
              : ""}
          </div>
        </PopoverContent>
      </Popover>
    </span>
  );
}
