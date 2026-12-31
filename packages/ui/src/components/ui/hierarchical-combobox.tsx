"use client";

import type { VariantProps } from "class-variance-authority";
import * as React from "react";
import { Badge, type BadgeProps } from "@coridawn/ui/components/reui/badge";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  renderSelectDot,
  selectIconVisibilityClassName,
  selectTriggerIconClassName,
  selectTriggerVariants,
  type SelectDotProp,
  type SelectIconMode,
} from "@coridawn/ui/components/ui/select";
import type {
  ControlSize,
  ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import { cn } from "@coridawn/ui/lib/utils";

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
  /** Right-aligned secondary text (e.g. code or balance). */
  rightText?: string;
  /** Optional pill badge shown on the right of the option row. */
  badge?: {
    label: string;
    variant?: BadgeProps["variant"];
  };
  disabled?: boolean;
  /** Explanation shown when `disabled` is true. */
  disabledReason?: string;
  icon?: React.ReactNode;
  /** Anything you want back in `onValueChange` (e.g. the DB row). */
  data?: T;
  children?: HierarchicalOption<T>[];
}

export type HierarchicalLeafContext = "parent" | "root" | "path" | "none";
export type HierarchicalLeafLayout = "inline" | "stacked";

export interface HierarchicalSuggestion {
  id: string;
  badgeLabel?: string;
  reason?: string;
}

export interface HierarchicalFooterAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
}

export interface HierarchicalAllOption {
  label: string;
  selected?: boolean;
  onSelect: () => void;
}

export interface HierarchicalComboboxProps<T = unknown> extends VariantProps<
  typeof selectTriggerVariants
> {
  size?: ControlSize;
  variant?: ControlVariant;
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
  /** Fallback display label when `value` is non-empty but missing from `options` (e.g. inactive/closed/loading). */
  fallbackLabel?: string | null;

  /**
   * Show only the lowest child (leaf) nodes as direct flat options instead of
   * drilling through ancestor → parent → child levels.
   * Ideal when only leaf nodes are valid selections (e.g. "Chair in Furniture").
   * @default false
   */
  leavesOnly?: boolean;
  /**
   * Which ancestor context to show beside each leaf when `leavesOnly` is true:
   * - `"path"`   → all ancestors joined by `pathSeparator` (e.g. "in Furniture › Benches")
   * - `"parent"` → immediate parent only (e.g. "in Benches")
   * - `"root"`   → top-level ancestor only (e.g. "in Furniture")
   * - `"none"`   → no ancestor suffix
   * @default "path"
   */
  leafContext?: HierarchicalLeafContext;
  /**
   * How ancestor context is rendered in `leavesOnly` mode:
   * - `"inline"`  → "Chair in Furniture" on a single line
   * - `"stacked"` → "Chair" with "in Furniture" as a secondary line underneath
   * @default "inline"
   */
  leafLayout?: HierarchicalLeafLayout;
  /** Prefix placed before the ancestor label in `leavesOnly` mode. @default "in " */
  leafContextPrefix?: string;

  /**
   * Can a parent (an option that has children) itself be chosen in tree mode?
   * true  → drilled levels show a selectable parent header band at the top.
   * false → only leaves are selectable and appear in search results.
   * Ignored when `leavesOnly` is true (parents are omitted completely).
   * @default true
   */
  selectableBranches?: boolean;
  /** Label for the drilled-in selectable parent header row. Defaults to the parent's label. */
  selectParentLabel?: (option: HierarchicalOption<T>) => React.ReactNode;
  /** Label used for the "Back to …" row when at the top-level branch. @default "all" */
  rootLabel?: string;
  /** Custom formatter for the "Back to …" row (`parent` is `null` at top-level branches). */
  backLabel?: (parent: HierarchicalOption<T> | null) => React.ReactNode;

  /** Optional AI / smart recommendation pinned at the top of the list. */
  suggestion?: HierarchicalSuggestion | null;
  /** Up to 2 AI / smart recommendations pinned at the top of browse mode. */
  suggestions?: readonly HierarchicalSuggestion[] | null;
  /** Recently used option ids pinned below suggestions in browse mode. */
  recentIds?: readonly string[];
  /** Optional "All …" option at the top (useful for filters). */
  allOption?: HierarchicalAllOption | null;
  /** Optional sticky footer button (e.g. "New cost centre"). */
  footerAction?: HierarchicalFooterAction | null;
  /** Optional leading icon on the trigger (when `dot` is not set). */
  leadingIcon?: React.ReactNode;

  clearable?: boolean;
  /** Separator used in the trigger tooltip and ancestor paths. @default " › " */
  pathSeparator?: string;
  /** Show the full path ("Furniture › Benches › Vanity Benches") in the trigger instead of just the leaf. */
  showPathInTrigger?: boolean;
  /** Where the selected check sits. `"end"` matches SelectItem/ComboboxItem. @default "end" */
  indicatorPosition?: "start" | "end";
  /** Cap on search/leaf results rendered. @default 100 */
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
  // Deduplicate by id and by (parentId, normalized name) so duplicate masters never double-render
  const deduped: T[] = [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  for (const r of rows) {
    if (seenIds.has(r.id)) continue;
    const key = `${r.parentId ?? ""}::${r.name.trim().toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenIds.add(r.id);
    seenKeys.add(key);
    deduped.push(r);
  }

  const byId = new Map(deduped.map((r) => [r.id, r]));
  const childrenByParentId = new Map<string, T[]>();

  for (const row of deduped) {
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
    const keywords = [row.alias, row.code, row.fullPath].filter(
      (v): v is string => Boolean(v && v.trim()),
    );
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

  const roots = deduped
    .filter((r) => !r.parentId || r.parentId === r.id || !byId.has(r.parentId))
    .sort((a, b) => a.name.localeCompare(b.name));
  const options = roots.map((r) => buildNode(r, new Set()));
  for (const r of deduped) {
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

export interface HierarchicalClosedParts {
  leaf: string;
  parent: string | null;
  fullPath: string;
}

const UUID_EXACT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Formats a hierarchical path for closed combobox triggers as `"<Leaf> in <ImmediateParent>"`
 * (never multi-segment `>` chains), preserving `fullPath` for tooltips and dropdowns.
 */
export function formatHierarchicalClosedParts(
  path: ReadonlyArray<{ label: string }>,
  pathSeparator = " › ",
): HierarchicalClosedParts {
  const cleaned = path
    .map((node) => node.label.trim())
    .filter((label) => label.length > 0 && !UUID_EXACT_RE.test(label));
  if (cleaned.length === 0) {
    return { leaf: "", parent: null, fullPath: "" };
  }
  const leaf = cleaned[cleaned.length - 1]!;
  const parent =
    cleaned.length >= 2 ? (cleaned[cleaned.length - 2] ?? null) : null;
  return {
    leaf,
    parent,
    fullPath: cleaned.join(pathSeparator),
  };
}

const hasChildren = <T,>(option: HierarchicalOption<T>) =>
  Boolean(option.children && option.children.length > 0);

function formatLeafContext<T>(
  ancestors: HierarchicalOption<T>[],
  mode: HierarchicalLeafContext,
  pathSeparator: string,
  prefix: string,
): string | undefined {
  if (mode === "none" || ancestors.length === 0) return undefined;
  let text: string | undefined;
  if (mode === "parent") {
    text = ancestors[ancestors.length - 1]?.label;
  } else if (mode === "root") {
    text = ancestors[0]?.label;
  } else {
    text = ancestors.map((a) => a.label).join(pathSeparator);
  }
  if (!text) return undefined;
  return prefix ? `${prefix}${text}` : text;
}

type Row<T> =
  | { kind: "all"; label: string; selected: boolean; onSelect: () => void }
  | {
      kind: "suggested";
      option: HierarchicalOption<T>;
      pathLabel?: string;
      badgeLabel?: string;
      reason?: string;
    }
  | {
      kind: "recent";
      option: HierarchicalOption<T>;
      pathLabel?: string;
    }
  | { kind: "self"; option: HierarchicalOption<T> }
  | {
      kind: "option";
      option: HierarchicalOption<T>;
      inlineContext?: string;
      description?: string;
      drill: boolean;
    }
  | { kind: "create"; query: string };

const isDisabledRow = <T,>(row: Row<T>) =>
  row.kind !== "create" && row.kind !== "all" && Boolean(row.option.disabled);

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

const UUID_ONLY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeDisplayText(
  value: string | undefined | null,
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || UUID_ONLY_RE.test(trimmed)) return undefined;
  return trimmed;
}

function suggestionBadgeVariant(
  badgeLabel: string | undefined,
): BadgeProps["variant"] {
  if (!badgeLabel) return "ai-light";
  const lower = badgeLabel.trim().toLowerCase();
  if (lower === "rule") return "info-light";
  if (lower === "history") return "neutral";
  return "ai-light";
}

export function HierarchicalCombobox<T = unknown>({
  options,
  value: valueProp,
  defaultValue = null,
  onValueChange,
  placeholder = "Select",
  searchPlaceholder = "Search",
  emptyText = "No results",
  fallbackLabel = null,
  leavesOnly = false,
  leafContext = "path",
  leafLayout = "inline",
  leafContextPrefix = "in ",
  selectableBranches = true,
  selectParentLabel,
  rootLabel = "all",
  backLabel,
  suggestion,
  suggestions,
  recentIds,
  allOption,
  footerAction,
  leadingIcon,
  clearable = false,
  pathSeparator = " › ",
  showPathInTrigger = false,
  indicatorPosition = "end",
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
  const selectedAncestorIds = React.useMemo(() => {
    if (!selected || selected.path.length <= 1) return new Set<string>();
    return new Set(selected.path.slice(0, -1).map((o) => o.id));
  }, [selected]);

  // open (controlled or not)
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = openProp ?? innerOpen;

  const [query, setQuery] = React.useState("");
  /** Ids of the branches we've drilled into; the last one is the current level. */
  const [stack, setStack] = React.useState<string[]>([]);
  const [highlight, setHighlight] = React.useState(0);

  const currentNode =
    !leavesOnly && stack.length
      ? index.get(stack[stack.length - 1]!)?.option
      : undefined;
  const parentNode =
    !leavesOnly && stack.length > 1
      ? index.get(stack[stack.length - 2]!)?.option
      : undefined;

  const trimmedQuery = query.trim();
  const searching = trimmedQuery.length > 0;

  /* ----------------------------- rows ----------------------------------- */

  const { rows, resultCount, truncated } = React.useMemo(() => {
    const out: Row<T>[] = [];
    let count = 0;
    let wasTruncated = false;

    const pushTopPinned = () => {
      if (allOption) {
        out.push({
          kind: "all",
          label: allOption.label,
          selected: Boolean(allOption.selected),
          onSelect: allOption.onSelect,
        });
      }

      const candidateSuggestions: HierarchicalSuggestion[] = [];
      if (suggestions && suggestions.length > 0) {
        candidateSuggestions.push(...suggestions);
      }
      if (suggestion?.id) {
        candidateSuggestions.push(suggestion);
      }

      const pinnedSuggestedIds = new Set<string>();
      for (const cand of candidateSuggestions) {
        if (pinnedSuggestedIds.size >= 2) break;
        if (!cand?.id || pinnedSuggestedIds.has(cand.id)) continue;
        const sugEntry = index.get(cand.id);
        if (
          sugEntry &&
          !sugEntry.option.disabled &&
          (!leavesOnly && !selectableBranches
            ? !hasChildren(sugEntry.option)
            : true) &&
          (!leavesOnly ? true : !hasChildren(sugEntry.option))
        ) {
          pinnedSuggestedIds.add(cand.id);
          const ancestors = sugEntry.path.slice(0, -1).map((o) => o.label);
          out.push({
            kind: "suggested",
            option: sugEntry.option,
            pathLabel: ancestors.length
              ? ancestors.join(pathSeparator)
              : undefined,
            badgeLabel: sanitizeDisplayText(cand.badgeLabel),
            reason: sanitizeDisplayText(cand.reason),
          });
        }
      }

      if (recentIds && recentIds.length > 0) {
        const seen = new Set<string>();
        let added = 0;
        for (const rid of recentIds) {
          if (added >= 4 || seen.has(rid)) continue;
          if (pinnedSuggestedIds.has(rid)) continue;
          const rEntry = index.get(rid);
          if (!rEntry || rEntry.option.disabled) continue;
          if (
            (leavesOnly || !selectableBranches) &&
            hasChildren(rEntry.option)
          ) {
            continue;
          }
          seen.add(rid);
          const ancestors = rEntry.path.slice(0, -1).map((o) => o.label);
          out.push({
            kind: "recent",
            option: rEntry.option,
            pathLabel: ancestors.length
              ? ancestors.join(pathSeparator)
              : undefined,
          });
          added++;
        }
      }
    };

    if (leavesOnly) {
      if (!searching) pushTopPinned();

      const tokens = searching
        ? normalize(trimmedQuery).split(/\s+/).filter(Boolean)
        : [];
      const matched: { entry: IndexEntry<T>; score: number }[] = [];

      for (const entry of index.values()) {
        if (hasChildren(entry.option)) continue;
        if (tokens.length > 0) {
          const haystack = `${entry.label} ${entry.context}`;
          if (!tokens.every((t) => haystack.includes(t))) continue;
          const score = entry.label.startsWith(tokens[0]!)
            ? 0
            : entry.label.includes(tokens[0]!)
              ? 1
              : 2;
          matched.push({ entry, score });
        } else {
          matched.push({ entry, score: 0 });
        }
      }

      if (searching) {
        matched.sort(
          (a, b) =>
            a.score - b.score ||
            a.entry.path.length - b.entry.path.length ||
            a.entry.order - b.entry.order,
        );
      }

      count = matched.length;
      wasTruncated = matched.length > maxResults;

      for (const { entry } of matched.slice(0, maxResults)) {
        const ancestors = entry.path.slice(0, -1);
        const contextStr = formatLeafContext(
          ancestors,
          leafContext,
          pathSeparator,
          leafContextPrefix,
        );
        out.push({
          kind: "option",
          option: entry.option,
          inlineContext: leafLayout === "inline" ? contextStr : undefined,
          description:
            leafLayout === "stacked"
              ? (contextStr ?? entry.option.description)
              : undefined,
          drill: false,
        });
      }

      if (searching && onCreate) {
        const exact = matched.some(
          ({ entry }) => entry.label === normalize(trimmedQuery),
        );
        if (!exact) out.push({ kind: "create", query: trimmedQuery });
      }
    } else if (!searching) {
      if (!currentNode) {
        pushTopPinned();
      } else if (selectableBranches) {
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
    leavesOnly,
    leafContext,
    leafLayout,
    leafContextPrefix,
    searching,
    trimmedQuery,
    currentNode,
    selectableBranches,
    options,
    index,
    maxResults,
    pathSeparator,
    onCreate,
    allOption,
    suggestion,
    suggestions,
    recentIds,
  ]);

  // Keep the highlight valid whenever the rows change.
  React.useEffect(() => {
    if (!open) return;
    const pending = pendingHighlightRef.current;
    pendingHighlightRef.current = null;
    let next = -1;
    if (pending) {
      next = rows.findIndex(
        (r) =>
          (r.kind === "option" || r.kind === "self") && r.option.id === pending,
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
      // Open on the level that contains the current selection so it is visible (tree mode).
      setStack(
        !leavesOnly && selected
          ? selected.path.slice(0, -1).map((o) => o.id)
          : [],
      );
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
    if (leavesOnly) return;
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
    if (row.kind === "all") {
      row.onSelect();
      setOpen(false);
      return;
    }
    if (row.kind === "create") {
      onCreate?.(row.query);
      setOpen(false);
      return;
    }
    if (
      row.kind === "suggested" ||
      row.kind === "recent" ||
      row.kind === "self"
    ) {
      return commit(row.option);
    }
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
      !leavesOnly && row && row.kind === "option" && hasChildren(row.option)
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
        if (!leavesOnly && !searching && stack.length) {
          event.preventDefault();
          goBack();
        }
        break;
      case "Backspace":
        if (!leavesOnly && !searching && stack.length) {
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

  const hasMissingSelection = Boolean(
    !selected && !allOption?.selected && value && value.trim().length > 0,
  );
  const safeFallbackLabel =
    fallbackLabel &&
    fallbackLabel.trim().length > 0 &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      fallbackLabel.trim(),
    )
      ? fallbackLabel.trim()
      : "Selected item (inactive)";
  const closedParts = selected
    ? formatHierarchicalClosedParts(selected.path, pathSeparator)
    : null;
  const triggerText = closedParts
    ? showPathInTrigger && closedParts.parent
      ? `${closedParts.leaf} in ${closedParts.parent}`
      : closedParts.leaf
    : allOption?.selected
      ? allOption.label
      : hasMissingSelection
        ? safeFallbackLabel
        : null;
  const fullPathText =
    closedParts?.fullPath ||
    (hasMissingSelection ? safeFallbackLabel : undefined);
  const iconMode: SelectIconMode =
    icon ?? (variant === "ghost" || variant === "inline" ? "hover" : "always");
  const showClearButton =
    clearable && Boolean(selected || hasMissingSelection) && !disabled;
  const activeDescendant = rows.length
    ? `${listId}-opt-${highlight}`
    : undefined;

  const backText = backLabel
    ? backLabel(parentNode ?? null)
    : `Back to ${parentNode ? parentNode.label : rootLabel}`;

  const leadingTriggerAddon = renderSelectDot(dot) ?? leadingIcon;

  return (
    <span
      className={cn(
        "relative inline-flex min-w-0 max-w-full",
        (variant === undefined ||
          variant === "default" ||
          variant === "outline") &&
          "w-full",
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
            "min-w-0 max-w-full overflow-hidden",
            className,
          )}
          data-ai={ai ? "true" : undefined}
          data-disabled={disabled ? "" : undefined}
          data-slot="hierarchical-combobox-trigger"
          disabled={disabled}
          id={id}
          title={fullPathText}
        >
          {leadingTriggerAddon && (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex shrink-0 items-center",
                size === "xs" || size === "sm"
                  ? "[&_svg:not([class*='size-'])]:size-3.5"
                  : "[&_svg:not([class*='size-'])]:size-4",
              )}
            >
              {leadingTriggerAddon}
            </span>
          )}
          <span className="flex min-w-0 flex-1 items-baseline gap-1 overflow-hidden text-left">
            {closedParts ? (
              <>
                <span className="cd-hierarchy-leaf truncate font-medium text-foreground">
                  {closedParts.leaf}
                </span>
                {showPathInTrigger && closedParts.parent ? (
                  <span className="cd-hierarchy-parent truncate font-normal text-muted-foreground">
                    in {closedParts.parent}
                  </span>
                ) : null}
              </>
            ) : (
              <span
                className={cn(
                  "min-w-0 flex-1 truncate",
                  !triggerText && "text-muted-foreground",
                )}
              >
                {triggerText ?? placeholder}
              </span>
            )}
          </span>
          {showClearButton && (
            <span
              aria-label="Clear selection"
              className="inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-option text-muted-foreground opacity-80 transition-opacity hover:opacity-100"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                commit(null);
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              role="button"
            >
              <XIcon aria-hidden="true" className="size-3.5" />
            </span>
          )}
          {iconMode !== "never" && (
            <ChevronsUpDownIcon
              aria-hidden="true"
              className={cn(
                selectTriggerIconClassName,
                "shrink-0",
                selectIconVisibilityClassName(iconMode),
              )}
            />
          )}
        </PopoverTrigger>

        <PopoverContent
          align="start"
          className={cn(
            "cd-hierarchical-popup gap-0 overflow-hidden rounded-popover border-0 bg-popover p-0 text-popover-foreground shadow-popover",
            popupClassName,
          )}
          initialFocus={inputRef}
          sideOffset={4}
        >
          {/* Search row — first in DOM so it receives initial focus */}
          <div className="relative flex shrink-0 items-center border-b border-border">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute start-3 size-4 text-muted-foreground"
            />
            <input
              aria-activedescendant={activeDescendant}
              aria-autocomplete="list"
              aria-controls={listId}
              aria-expanded
              aria-label={searchPlaceholder}
              autoComplete="off"
              className="h-control-default w-full min-w-0 bg-transparent ps-9 pe-9 text-label text-foreground caret-foreground outline-none focus-visible:outline-none placeholder:text-muted-foreground selection:bg-primary/20 selection:text-foreground"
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
                className="absolute end-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-option text-muted-foreground opacity-80 outline-none transition-opacity hover:opacity-100"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                onMouseDown={(e) => e.preventDefault()}
                tabIndex={-1}
                type="button"
              >
                <XIcon aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Full-width Shopify-style Back bar while drilled into a branch */}
          {!leavesOnly && !searching && currentNode && (
            <button
              className="flex w-full shrink-0 cursor-pointer items-center gap-2 border-b border-border px-3 py-2 text-left text-label text-muted-foreground outline-none transition-colors hover:bg-surface-hover hover:text-foreground"
              onClick={goBack}
              onMouseDown={(e) => e.preventDefault()}
              tabIndex={-1}
              type="button"
            >
              <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{backText}</span>
            </button>
          )}

          {/* Non-selectable branch context band when selectableBranches is false */}
          {!leavesOnly && !searching && currentNode && !selectableBranches && (
            <div className="flex w-full shrink-0 items-center gap-2 border-b border-border bg-surface-secondary px-3 py-2 text-label font-medium text-muted-foreground">
              {currentNode.icon}
              <span className="min-w-0 flex-1 truncate">
                {currentNode.label}
              </span>
            </div>
          )}

          <div
            aria-label={searchPlaceholder}
            className="cd-combobox-list min-h-0 flex-1 scroll-py-1 space-y-0.5 overflow-y-auto overscroll-contain p-1"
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

              if (row.kind === "all") {
                return (
                  <div
                    key="all-option"
                    {...rowProps}
                    aria-selected={row.selected}
                    className="flex min-h-8 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected"
                    data-selected={row.selected ? "" : undefined}
                  >
                    <span className="min-w-0 flex-1 truncate">{row.label}</span>
                    {row.selected && (
                      <CheckIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-foreground"
                      />
                    )}
                  </div>
                );
              }

              if (row.kind === "suggested") {
                const isSelected = row.option.id === value;
                const prevRow = rows[i - 1];
                const isFirstSuggested = prevRow?.kind !== "suggested";
                const nextRow = rows[i + 1];
                const isLastSuggested = nextRow?.kind !== "suggested";
                return (
                  <React.Fragment key={`suggested-${row.option.id}`}>
                    {isFirstSuggested && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                        <SparklesIcon
                          aria-hidden="true"
                          className="size-3 text-ai"
                        />
                        <span>Recommended for this line</span>
                      </div>
                    )}
                    <div
                      {...rowProps}
                      aria-selected={isSelected}
                      className="flex min-h-8 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected"
                      data-selected={isSelected ? "" : undefined}
                    >
                      <span className="flex min-w-0 flex-1 flex-col text-left">
                        <span className="truncate font-medium">
                          {row.option.label}
                          {row.pathLabel && (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              in {row.pathLabel}
                            </span>
                          )}
                        </span>
                        {row.reason && (
                          <span className="truncate text-xs font-normal text-muted-foreground">
                            {row.reason}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        {row.badgeLabel && (
                          <Badge
                            variant={suggestionBadgeVariant(row.badgeLabel)}
                          >
                            {row.badgeLabel}
                          </Badge>
                        )}
                        {isSelected && (
                          <CheckIcon
                            aria-hidden="true"
                            className="size-4 text-foreground"
                          />
                        )}
                      </span>
                    </div>
                    {isLastSuggested && (
                      <div className="my-1 border-b border-border" />
                    )}
                  </React.Fragment>
                );
              }

              if (row.kind === "recent") {
                const isSelected = row.option.id === value;
                const prevRow = rows[i - 1];
                const isFirstRecent = prevRow?.kind !== "recent";
                const nextRow = rows[i + 1];
                const isLastRecent = nextRow?.kind !== "recent";
                return (
                  <React.Fragment key={`recent-${row.option.id}`}>
                    {isFirstRecent && (
                      <div className="px-2.5 py-1 text-xs font-medium text-muted-foreground">
                        Recently used
                      </div>
                    )}
                    <div
                      {...rowProps}
                      aria-selected={isSelected}
                      className="flex min-h-8 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected"
                      data-selected={isSelected ? "" : undefined}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {row.option.label}
                        {row.pathLabel && (
                          <span className="text-muted-foreground">
                            {" "}
                            in {row.pathLabel}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        {row.option.rightText && (
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {row.option.rightText}
                          </span>
                        )}
                        {isSelected && (
                          <CheckIcon
                            aria-hidden="true"
                            className="size-4 text-foreground"
                          />
                        )}
                      </span>
                    </div>
                    {isLastRecent && (
                      <div className="my-1 border-b border-border" />
                    )}
                  </React.Fragment>
                );
              }

              if (row.kind === "create") {
                return (
                  <div
                    key={`create-${row.query}`}
                    {...rowProps}
                    aria-selected={false}
                    className="flex min-h-8 w-full cursor-pointer select-none items-center gap-2 rounded-option px-2.5 py-1.5 text-label font-medium text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover"
                  >
                    <PlusIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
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
              const isSelfRow = row.kind === "self";
              const isAncestorOfSelected =
                !isSelfRow && !isSelected && selectedAncestorIds.has(option.id);

              if (isSelfRow) {
                const selfLabel = selectParentLabel
                  ? selectParentLabel(option)
                  : option.label;
                return (
                  <div
                    key={`self-${option.id}`}
                    {...rowProps}
                    aria-disabled={option.disabled || undefined}
                    aria-selected={isSelected}
                    className={cn(
                      "-mx-1 -mt-1 mb-1 flex min-h-9 cursor-pointer select-none items-center justify-between gap-2 border-b border-border bg-surface-secondary px-3 py-2 text-label font-medium text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected",
                      option.disabled && "pointer-events-none opacity-40",
                    )}
                    data-selected={isSelected ? "" : undefined}
                  >
                    {indicatorPosition === "start" && (
                      <span className="inline-flex size-4 shrink-0 items-center justify-center">
                        {isSelected && <CheckIcon aria-hidden="true" />}
                      </span>
                    )}
                    {option.icon}
                    <span className="min-w-0 flex-1 truncate">{selfLabel}</span>
                    {indicatorPosition === "end" && isSelected && (
                      <CheckIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-foreground"
                      />
                    )}
                  </div>
                );
              }

              const description = row.description;
              const inlineContext = row.inlineContext;

              return (
                <div
                  key={`${row.kind}-${option.id}`}
                  {...rowProps}
                  aria-disabled={option.disabled || undefined}
                  aria-selected={isSelected}
                  title={option.disabledReason ?? undefined}
                  className={cn(
                    "flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground transition-colors hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected",
                    description ? "min-h-10 items-start py-2" : "min-h-8",
                    option.disabled && "pointer-events-none opacity-40",
                  )}
                  data-selected={isSelected ? "" : undefined}
                >
                  {indicatorPosition === "start" && (
                    <span
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center",
                        description && "mt-0.5",
                      )}
                    >
                      {isSelected && <CheckIcon aria-hidden="true" />}
                    </span>
                  )}
                  {option.icon}
                  <span className="flex min-w-0 flex-1 flex-col text-left">
                    <span className="truncate font-normal">
                      {option.label}
                      {inlineContext && (
                        <span className="text-muted-foreground">
                          {" "}
                          {inlineContext}
                        </span>
                      )}
                    </span>
                    {description && (
                      <span className="truncate text-xs font-normal text-muted-foreground">
                        {description}
                      </span>
                    )}
                  </span>
                  {(indicatorPosition === "end" && isSelected) ||
                  isAncestorOfSelected ||
                  row.drill ||
                  option.rightText ||
                  option.badge ||
                  (option.disabled && option.disabledReason) ? (
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5",
                        description && "mt-0.5",
                      )}
                    >
                      {option.disabled && option.disabledReason && (
                        <span className="text-xs text-muted-foreground">
                          {option.disabledReason}
                        </span>
                      )}
                      {!option.disabled && option.rightText && (
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {option.rightText}
                        </span>
                      )}
                      {option.badge && (
                        <Badge variant={option.badge.variant ?? "neutral"}>
                          {option.badge.label}
                        </Badge>
                      )}
                      {indicatorPosition === "end" && isSelected && (
                        <CheckIcon
                          aria-hidden="true"
                          className="size-4 text-foreground"
                        />
                      )}
                      {isAncestorOfSelected && (
                        <span
                          aria-hidden="true"
                          className="size-1.5 rounded-full bg-foreground/60"
                        />
                      )}
                      {row.drill && (
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-4 text-muted-foreground"
                        />
                      )}
                    </span>
                  ) : null}
                </div>
              );
            })}

            {truncated && (
              <div className="px-2.5 py-2 text-xs text-muted-foreground">
                Showing the first {maxResults} of {resultCount}. Keep typing to
                narrow it down.
              </div>
            )}
          </div>

          {footerAction && (
            <div
              data-combobox-footer=""
              className="relative z-10 shrink-0 border-t border-border bg-popover p-1.5"
            >
              <button
                className="flex min-h-8 w-full cursor-pointer select-none items-center gap-2 rounded-option px-2.5 py-1.5 text-left text-label font-medium text-primary outline-none transition-colors hover:bg-surface-hover"
                onClick={() => {
                  setOpen(false);
                  footerAction.onClick();
                }}
                onMouseDown={(e) => e.preventDefault()}
                type="button"
              >
                {footerAction.icon ?? (
                  <PlusIcon aria-hidden="true" className="size-4 shrink-0" />
                )}
                <span className="truncate">{footerAction.label}</span>
              </button>
            </div>
          )}

          <div aria-live="polite" className="sr-only" role="status">
            {searching || leavesOnly
              ? `${resultCount} ${resultCount === 1 ? "result" : "results"}`
              : ""}
          </div>
        </PopoverContent>
      </Popover>
    </span>
  );
}
