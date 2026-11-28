"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { ScrollArea } from "@indisoftpro/ui/components/ui/scroll-area";
import {
  renderSelectDot,
  selectIconVisibilityClassName,
  selectTriggerIconClassName,
  selectTriggerVariants,
  type SelectDotProp,
  type SelectIconMode,
} from "@indisoftpro/ui/components/ui/select";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  ListTreeIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  controlAriaDataProps,
  normalizeControlVariant,
  type ControlSize,
  type ControlVariant,
} from "@indisoftpro/ui/lib/control-styles";
import { cn } from "@indisoftpro/ui/lib/utils";
import { createAccountGroupAction } from "@/app/(shell)/accounts/actions";

export type PickerGroupItem = Pick<
  AccountGroupRow,
  | "id"
  | "name"
  | "parentId"
  | "nature"
  | "normalBalance"
  | "reservedKey"
  | "isPartyGroup"
  | "path"
  | "archivedAt"
>;

export function natureLabel(nature: string): string {
  switch (nature.toLowerCase()) {
    case "asset":
      return "Assets";
    case "liability":
      return "Liabilities";
    case "equity":
      return "Capital";
    case "income":
      return "Income";
    case "expense":
      return "Expenses";
    default:
      return "Other";
  }
}

export function natureBadgeVariant(
  nature: string,
):
  | "info-light"
  | "warning-light"
  | "primary-light"
  | "success-light"
  | "caution-light"
  | "neutral" {
  switch (nature.toLowerCase()) {
    case "asset":
      return "info-light";
    case "liability":
      return "warning-light";
    case "equity":
      return "primary-light";
    case "income":
      return "success-light";
    case "expense":
      return "caution-light";
    default:
      return "neutral";
  }
}

interface TreeEntry {
  group: PickerGroupItem;
  depth: number;
  hasChildren: boolean;
}

export interface AccountGroupPickerProps {
  groups: PickerGroupItem[];
  value: string | null | undefined;
  onValueChange: (groupId: string, group: PickerGroupItem | null) => void;
  subtreeRootKey?: "sundry_debtors" | "sundry_creditors";
  excludedGroupIds?: readonly string[];
  allowAllOption?: boolean;
  allOptionLabel?: string;
  allowCreateGroup?: boolean;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  onGroupCreated?: (created: {
    id: string;
    name: string;
    nature: string;
    path: string;
  }) => void;
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  loading?: boolean;
  /** Optional leading status dot or custom icon. Defaults to ListTreeIcon. */
  dot?: SelectDotProp;
  /** Chevron visibility. Defaults to "hover" for ghost/inline, else "always". */
  icon?: SelectIconMode;
  ai?: boolean;
  className?: string;
}

const EMPTY_EXCLUDED_IDS: readonly string[] = [];

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function resolveIconMode(
  icon: SelectIconMode | undefined,
  variant: ControlVariant | undefined,
): SelectIconMode {
  const normalized = normalizeControlVariant(variant);
  return (
    icon ??
    (normalized === "ghost" || normalized === "inline" ? "hover" : "always")
  );
}

export function AccountGroupPicker({
  groups,
  value,
  onValueChange,
  subtreeRootKey,
  excludedGroupIds = EMPTY_EXCLUDED_IDS,
  allowAllOption = false,
  allOptionLabel = "All account groups",
  allowCreateGroup = true,
  disabled = false,
  placeholder = "Choose account group…",
  id,
  ariaLabel = "Account group",
  onGroupCreated,
  size = "md",
  variant = "default",
  invalid,
  loading = false,
  dot,
  icon,
  ai = false,
  className,
}: AccountGroupPickerProps) {
  const router = useRouter();
  const generatedId = useId();
  const baseId = id ?? `ag-${generatedId}`;
  const listboxId = id ? `${id}-listbox` : `${baseId}-listbox`;
  const newNameId = `${baseId}-new-group-name`;
  const newParentIdAttr = `${baseId}-new-group-parent`;

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newParentId, setNewParentId] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [optimisticGroups, setOptimisticGroups] = useState<PickerGroupItem[]>(
    [],
  );
  const [isPending, startTransition] = useTransition();

  const searchRef = useRef<HTMLInputElement | null>(null);
  const newNameRef = useRef<HTMLInputElement | null>(null);
  const prevOpenRef = useRef(false);
  const prevSubtreeRef = useRef(subtreeRootKey);

  // Merge server groups with optimistically created groups until router.refresh() arrives
  const mergedGroups = useMemo(() => {
    if (optimisticGroups.length === 0) return groups;
    const seen = new Set(groups.map((g) => g.id));
    const extras = optimisticGroups.filter((g) => !seen.has(g.id));
    return extras.length === 0 ? groups : [...groups, ...extras];
  }, [groups, optimisticGroups]);

  // Content-stable key so callers passing fresh array literals never retrigger memos/effects
  const excludedKey =
    excludedGroupIds.length === 0
      ? ""
      : [...excludedGroupIds].sort().join("\0");

  const excludedSet = useMemo(
    () => (excludedKey ? new Set(excludedKey.split("\0")) : new Set<string>()),
    [excludedKey],
  );

  const activeGroups = useMemo(() => {
    const nonArchived = mergedGroups.filter(
      (g) => !g.archivedAt && !excludedSet.has(g.id),
    );
    if (!subtreeRootKey) return nonArchived;
    const root = nonArchived.find((g) => g.reservedKey === subtreeRootKey);
    if (!root) return nonArchived;

    const allowed = new Set<string>([root.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const g of nonArchived) {
        if (g.parentId && allowed.has(g.parentId) && !allowed.has(g.id)) {
          allowed.add(g.id);
          grew = true;
        }
      }
    }
    return nonArchived.filter((g) => allowed.has(g.id));
  }, [mergedGroups, excludedSet, subtreeRootKey]);

  const byId = useMemo(
    () => new Map(activeGroups.map((g) => [g.id, g])),
    [activeGroups],
  );

  const childrenMap = useMemo(() => {
    const map = new Map<string, PickerGroupItem[]>();
    for (const g of activeGroups) {
      const pKey = g.parentId && byId.has(g.parentId) ? g.parentId : "__root__";
      const list = map.get(pKey) ?? [];
      list.push(g);
      map.set(pKey, list);
    }
    return map;
  }, [activeGroups, byId]);

  // Latest-value refs so open-transition effect reads fresh tree without re-firing on array identity churn
  const childrenMapRef = useRef(childrenMap);
  childrenMapRef.current = childrenMap;
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const valueRef = useRef(value);
  valueRef.current = value;
  const creatingOpenRef = useRef(creatingOpen);
  creatingOpenRef.current = creatingOpen;

  // Reset search/create state when subtreeRootKey switches (e.g. Customer <-> Supplier)
  useEffect(() => {
    if (prevSubtreeRef.current !== subtreeRootKey) {
      prevSubtreeRef.current = subtreeRootKey;
      setSearch("");
      setCreatingOpen(false);
      setCreateError(null);
      setNewName("");
    }
  }, [subtreeRootKey]);

  // Expand roots + selected ancestor chain and focus search ONLY on open false -> true transition
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (!open) {
      if (wasOpen) {
        setCreatingOpen(false);
        setCreateError(null);
        setSearch("");
      }
      return;
    }

    if (wasOpen) return;

    const currentChildren = childrenMapRef.current;
    const currentById = byIdRef.current;
    const currentValue = valueRef.current;

    const nextExpanded = new Set<string>();
    for (const root of currentChildren.get("__root__") ?? []) {
      nextExpanded.add(root.id);
    }
    let cur = currentValue ? currentById.get(currentValue) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.parentId) nextExpanded.add(cur.parentId);
      cur = cur.parentId ? currentById.get(cur.parentId) : undefined;
    }

    setExpandedIds((prev) =>
      setsEqual(prev, nextExpanded) ? prev : nextExpanded,
    );
    setFocusedIndex((prev) => (prev === 0 ? prev : 0));

    const timer = window.setTimeout(() => {
      if (!creatingOpenRef.current) {
        searchRef.current?.focus();
      }
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Focus inline "Group name" input when inline create form opens
  useEffect(() => {
    if (!creatingOpen) return;
    const timer = window.setTimeout(() => {
      newNameRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [creatingOpen]);

  const visibleEntries = useMemo<TreeEntry[]>(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const matchedIds = new Set<string>();
      for (const g of activeGroups) {
        if (
          g.name.toLowerCase().includes(q) ||
          g.path.toLowerCase().includes(q) ||
          g.nature.toLowerCase().includes(q)
        ) {
          matchedIds.add(g.id);
        }
      }
      if (matchedIds.size === 0) return [];

      const includedIds = new Set<string>(matchedIds);
      for (const id of matchedIds) {
        let cur = byId.get(id);
        const seen = new Set<string>();
        while (cur && !seen.has(cur.id)) {
          seen.add(cur.id);
          includedIds.add(cur.id);
          cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        }
      }

      const flat: TreeEntry[] = [];
      const walkFiltered = (parentKey: string, depth: number) => {
        for (const node of childrenMap.get(parentKey) ?? []) {
          if (!includedIds.has(node.id)) continue;
          const kids = (childrenMap.get(node.id) ?? []).filter((k) =>
            includedIds.has(k.id),
          );
          flat.push({ group: node, depth, hasChildren: kids.length > 0 });
          if (kids.length > 0) {
            walkFiltered(node.id, depth + 1);
          }
        }
      };
      walkFiltered("__root__", 0);
      return flat;
    }

    const flat: TreeEntry[] = [];
    const walk = (parentKey: string, depth: number) => {
      for (const node of childrenMap.get(parentKey) ?? []) {
        const kids = childrenMap.get(node.id) ?? [];
        flat.push({ group: node, depth, hasChildren: kids.length > 0 });
        if (kids.length > 0 && expandedIds.has(node.id)) {
          walk(node.id, depth + 1);
        }
      }
    };
    walk("__root__", 0);
    return flat;
  }, [activeGroups, byId, childrenMap, expandedIds, search]);

  // Keep focusedIndex clamped when collapsing branches or filtering
  useEffect(() => {
    if (visibleEntries.length === 0) return;
    if (focusedIndex >= visibleEntries.length) {
      setFocusedIndex(visibleEntries.length - 1);
    }
  }, [focusedIndex, visibleEntries.length]);

  // Keep keyboard-focused option scrolled into view
  useEffect(() => {
    if (!open || creatingOpen) return;
    const entry = visibleEntries[focusedIndex];
    if (!entry) return;
    const optionEl = document.getElementById(`${baseId}-opt-${entry.group.id}`);
    optionEl?.scrollIntoView?.({ block: "nearest" });
  }, [baseId, creatingOpen, focusedIndex, open, visibleEntries]);

  const selectedGroup = useMemo(
    () =>
      (value ? byId.get(value) : undefined) ??
      mergedGroups.find((g) => g.id === value) ??
      null,
    [byId, mergedGroups, value],
  );

  const toggleExpand = useCallback((groupId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (creatingOpen) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setCreatingOpen(false);
        setCreateError(null);
        window.setTimeout(() => searchRef.current?.focus(), 0);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((prev) =>
        Math.min(prev + 1, Math.max(0, visibleEntries.length - 1)),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusedIndex(Math.max(0, visibleEntries.length - 1));
    } else if (e.key === "ArrowRight") {
      const entry = visibleEntries[focusedIndex];
      if (entry?.hasChildren && !expandedIds.has(entry.group.id)) {
        e.preventDefault();
        toggleExpand(entry.group.id);
      }
    } else if (e.key === "ArrowLeft") {
      const entry = visibleEntries[focusedIndex];
      if (!entry) return;
      if (entry.hasChildren && expandedIds.has(entry.group.id)) {
        e.preventDefault();
        toggleExpand(entry.group.id);
      } else if (entry.group.parentId) {
        const parentIdx = visibleEntries.findIndex(
          (item) => item.group.id === entry.group.parentId,
        );
        if (parentIdx !== -1) {
          e.preventDefault();
          setFocusedIndex(parentIdx);
        }
      }
    } else if (e.key === "Enter") {
      const entry = visibleEntries[focusedIndex];
      if (entry) {
        e.preventDefault();
        onValueChange(entry.group.id, entry.group);
        setOpen(false);
      }
    }
  };

  const duplicateGroupName = useMemo(() => {
    const trimmed = newName.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      mergedGroups.find((g) => g.name.trim().toLowerCase() === trimmed)?.name ??
      null
    );
  }, [mergedGroups, newName]);

  const openInlineCreate = () => {
    setCreateError(null);
    setNewName(search.trim());
    const defaultParent =
      (value && byId.has(value) ? value : null) ?? activeGroups[0]?.id ?? "";
    setNewParentId(defaultParent);
    setCreatingOpen(true);
  };

  const handleCreateGroup = () => {
    const trimmed = newName.trim();
    if (!trimmed || !newParentId) {
      setCreateError("Enter a group name and choose its parent group.");
      return;
    }
    if (duplicateGroupName) {
      setCreateError(`Account group "${duplicateGroupName}" already exists.`);
      return;
    }
    setCreateError(null);
    const parent = byId.get(newParentId);
    startTransition(async () => {
      const res = await createAccountGroupAction({
        name: trimmed,
        parentId: newParentId,
        nature: parent?.nature,
      });
      if (!res.ok) {
        setCreateError(res.error);
        return;
      }
      const createdItem: PickerGroupItem = {
        id: res.data.id,
        name: trimmed,
        parentId: newParentId,
        nature: res.data.nature,
        normalBalance: parent?.normalBalance ?? null,
        reservedKey: null,
        isPartyGroup: parent?.isPartyGroup ?? false,
        path: parent ? `${parent.path} › ${trimmed}` : res.data.path,
        archivedAt: null,
      };
      setOptimisticGroups((prev) =>
        prev.some((g) => g.id === createdItem.id)
          ? prev
          : [...prev, createdItem],
      );
      setExpandedIds((prev) => {
        const next = new Set(prev);
        next.add(newParentId);
        return next;
      });
      onGroupCreated?.({
        id: createdItem.id,
        name: createdItem.name,
        nature: createdItem.nature,
        path: createdItem.path,
      });
      onValueChange(createdItem.id, createdItem);
      setCreatingOpen(false);
      setNewName("");
      setSearch("");
      setOpen(false);
      router.refresh();
    });
  };

  // Trigger parity with SelectTrigger / ComboboxButton
  const iconMode = resolveIconMode(icon, variant);
  const ariaData = controlAriaDataProps({ invalid, ai });
  const isAllSelected = allowAllOption && value === "";
  const isPlaceholder = !selectedGroup && !isAllSelected;
  const triggerLeading =
    dot != null ? (
      renderSelectDot(dot)
    ) : (
      <ListTreeIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    );
  const activeOptionId = visibleEntries[focusedIndex]
    ? `${baseId}-opt-${visibleEntries[focusedIndex].group.id}`
    : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            aria-label={ariaLabel}
            aria-controls={open ? listboxId : undefined}
            aria-invalid={ariaData["aria-invalid"]}
            disabled={disabled}
            data-ai={ariaData["data-ai"]}
            data-placeholder={isPlaceholder ? "" : undefined}
            data-slot="combobox-button"
            data-testid={id ? `${id}-trigger` : "account-group-picker"}
            className={cn(
              selectTriggerVariants({ size, variant }),
              "min-w-0",
              className,
            )}
          >
            <span
              aria-hidden="true"
              className="inline-flex shrink-0 items-center [&_svg:not([class*='size-'])]:size-4"
            >
              {triggerLeading}
            </span>
            <span className="min-w-0 flex-1 truncate text-start in-data-placeholder:text-muted-foreground">
              {selectedGroup
                ? selectedGroup.path || selectedGroup.name
                : isAllSelected
                  ? allOptionLabel
                  : placeholder}
            </span>
            {selectedGroup && (
              <Badge
                variant={natureBadgeVariant(selectedGroup.nature)}
                size="xs"
                className="shrink-0"
              >
                {natureLabel(selectedGroup.nature)}
              </Badge>
            )}
            {loading ? (
              <Loader2Icon
                aria-hidden="true"
                className={cn(selectTriggerIconClassName, "animate-spin")}
              />
            ) : (
              iconMode !== "never" && (
                <ChevronsUpDownIcon
                  aria-hidden="true"
                  className={cn(
                    selectTriggerIconClassName,
                    selectIconVisibilityClassName(iconMode),
                  )}
                />
              )
            )}
          </Button>
        }
      />

      <PopoverPopup
        align="start"
        className="flex min-w-[max(var(--anchor-width,20rem),20rem)] max-w-(--available-width) flex-col overflow-hidden p-0"
        onKeyDown={handleKeyDown}
      >
        <div
          className="relative flex shrink-0 items-center border-b border-border"
          data-slot="combobox-search"
        >
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute inset-s-3 size-4 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            type="text"
            aria-label="Search account groups"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            placeholder="Search groups or path…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setFocusedIndex(0);
            }}
            className="h-control-default w-full min-w-0 bg-transparent ps-9 pe-9 text-label text-foreground outline-none placeholder:text-text-disabled"
          />
          {search && (
            <Button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearch("");
                setFocusedIndex(0);
                searchRef.current?.focus();
              }}
              className="absolute inset-e-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-control text-muted-foreground opacity-80 outline-none transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-interactive/40"
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>

        <ScrollArea
          className="max-h-64"
          overscrollContain
          scrollbarGutter
          scrollFade
        >
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="flex flex-col gap-0.5 p-1 in-data-has-overflow-y:pe-3"
          >
            {allowAllOption && !search.trim() && (
              <Button
                type="button"
                role="option"
                aria-selected={!value}
                data-selected={!value ? "" : undefined}
                onClick={() => {
                  onValueChange("", null);
                  setOpen(false);
                }}
                className={cn(
                  "flex min-h-7 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-start text-label text-foreground outline-none transition-colors",
                  "hover:bg-surface-hover focus-visible:bg-surface-hover data-selected:bg-surface-selected",
                )}
              >
                <span className="min-w-0 flex-1 truncate">
                  {allOptionLabel}
                </span>
                {!value && (
                  <CheckIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-foreground"
                  />
                )}
              </Button>
            )}

            {visibleEntries.length === 0 ? (
              <div className="px-3 py-5 text-center text-label text-muted-foreground">
                No matching account groups.
              </div>
            ) : (
              visibleEntries.map((entry, idx) => {
                const { group, depth, hasChildren } = entry;
                const isSelected = value === group.id;
                const isExpanded =
                  Boolean(search.trim()) || expandedIds.has(group.id);
                const isFocused = idx === focusedIndex;

                return (
                  <div
                    key={group.id}
                    id={`${baseId}-opt-${group.id}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-expanded={hasChildren ? isExpanded : undefined}
                    aria-level={depth + 1}
                    data-highlighted={isFocused ? "" : undefined}
                    data-selected={isSelected ? "" : undefined}
                    style={{
                      paddingInlineStart: `${depth * 0.875 + 0.375}rem`,
                    }}
                    className={cn(
                      "relative flex min-h-7 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option py-1.5 pe-2.5 text-label text-foreground outline-none transition-colors",
                      "hover:bg-surface-hover data-highlighted:bg-surface-hover data-selected:bg-surface-selected",
                    )}
                    onMouseEnter={() => setFocusedIndex(idx)}
                    onClick={() => {
                      onValueChange(group.id, group);
                      setOpen(false);
                    }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-1">
                      {!search.trim() && hasChildren ? (
                        <Button
                          type="button"
                          aria-label={
                            isExpanded
                              ? `Collapse ${group.name}`
                              : `Expand ${group.name}`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(group.id);
                          }}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                        >
                          {isExpanded ? (
                            <ChevronDownIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          ) : (
                            <ChevronRightIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          )}
                        </Button>
                      ) : (
                        <span aria-hidden="true" className="size-5 shrink-0" />
                      )}
                      <div className="flex min-w-0 flex-1 flex-col text-start font-normal">
                        <span className="truncate">{group.name}</span>
                        {(search.trim() || depth > 0) && (
                          <span className="truncate text-xs font-normal text-muted-foreground">
                            {group.path}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge
                        variant={natureBadgeVariant(group.nature)}
                        size="xs"
                      >
                        {natureLabel(group.nature)}
                      </Badge>
                      {isSelected && (
                        <CheckIcon
                          aria-hidden="true"
                          className="size-4 text-foreground"
                        />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>

        {allowCreateGroup && (
          <div className="border-t border-border p-1">
            {!creatingOpen ? (
              <Button
                type="button"
                onClick={openInlineCreate}
                className={cn(
                  "flex min-h-7 w-full cursor-pointer select-none items-center gap-2 rounded-option px-2.5 py-1.5 text-start text-label font-medium text-primary outline-none transition-colors",
                  "hover:bg-surface-hover focus-visible:bg-surface-hover",
                )}
              >
                <PlusIcon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">New group</span>
              </Button>
            ) : (
              <div
                className="m-1 flex flex-col gap-2 rounded-option bg-surface-subdued p-2.5"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setCreatingOpen(false);
                    setCreateError(null);
                    window.setTimeout(() => searchRef.current?.focus(), 0);
                  }
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Create sub-group
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Inherits parent nature
                  </span>
                </div>
                {(createError || duplicateGroupName) && (
                  <p role="alert" className="text-xs text-destructive">
                    {createError ??
                      `Account group "${duplicateGroupName}" already exists.`}
                  </p>
                )}
                <div className="flex flex-col gap-1">
                  <Label htmlFor={newNameId} className="text-xs">
                    Group name
                  </Label>
                  <Input
                    ref={newNameRef}
                    id={newNameId}
                    size="sm"
                    placeholder="e.g. Export Debtors"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (createError) setCreateError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.stopPropagation();
                        if (
                          !isPending &&
                          newName.trim() &&
                          newParentId &&
                          !duplicateGroupName
                        ) {
                          handleCreateGroup();
                        }
                      }
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={newParentIdAttr} className="text-xs">
                    Parent group
                  </Label>
                  <div
                    id={newParentIdAttr}
                    className="flex max-h-28 flex-col gap-0.5 overflow-y-auto rounded-control border border-border bg-surface p-1"
                  >
                    {activeGroups.map((pg) => {
                      const isParentSelected = newParentId === pg.id;
                      return (
                        <Button
                          key={pg.id}
                          type="button"
                          data-selected={isParentSelected ? "" : undefined}
                          onClick={() => setNewParentId(pg.id)}
                          className={cn(
                            "flex min-h-7 w-full cursor-pointer items-center justify-between gap-2 rounded-option px-2 py-1 text-start text-xs text-foreground outline-none transition-colors",
                            "hover:bg-surface-hover focus-visible:bg-surface-hover data-selected:bg-surface-selected data-selected:font-medium",
                          )}
                        >
                          <span className="min-w-0 flex-1 truncate">
                            {pg.path || pg.name}
                          </span>
                          <Badge
                            variant={natureBadgeVariant(pg.nature)}
                            size="xs"
                            className="shrink-0"
                          >
                            {natureLabel(pg.nature)}
                          </Badge>
                        </Button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isPending}
                    onClick={() => {
                      setCreatingOpen(false);
                      setCreateError(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      isPending ||
                      !newName.trim() ||
                      !newParentId ||
                      Boolean(duplicateGroupName)
                    }
                    onClick={handleCreateGroup}
                    loading={isPending}
                  >
                    Create
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
