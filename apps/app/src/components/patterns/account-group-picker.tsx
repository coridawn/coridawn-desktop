"use client";

import {
  useCallback,
  useEffect,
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
import {
  ArrowUpDownIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ListTreeIcon,
  PlusIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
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
  ai = false,
  className,
}: AccountGroupPickerProps) {
  const router = useRouter();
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
      // Match name, full path, or nature; include ancestor chain and auto-expand matches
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
      if (entry?.hasChildren && expandedIds.has(entry.group.id)) {
        e.preventDefault();
        toggleExpand(entry.group.id);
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

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="secondary"
            size="sm"
            aria-label={ariaLabel}
            disabled={disabled}
            data-ai={ai ? "true" : undefined}
            data-testid={id ? `${id}-trigger` : "account-group-picker"}
            className={cn(
              "w-full justify-between gap-2 font-normal text-left",
              ai && "bg-ai-field-bg shadow-input-ai",
              className,
            )}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <ListTreeIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
              {selectedGroup ? (
                <span className="truncate text-foreground">
                  {selectedGroup.path || selectedGroup.name}
                </span>
              ) : allowAllOption && value === "" ? (
                <span className="truncate text-foreground">
                  {allOptionLabel}
                </span>
              ) : (
                <span className="truncate text-muted-foreground">
                  {placeholder}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {selectedGroup && (
                <Badge
                  variant={natureBadgeVariant(selectedGroup.nature)}
                  size="xs"
                >
                  {natureLabel(selectedGroup.nature)}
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
        className="w-(--anchor-width) min-w-80 p-0"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <SearchIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            aria-label="Search account groups"
            aria-controls={id ? `${id}-listbox` : "account-group-listbox"}
            aria-activedescendant={
              visibleEntries[focusedIndex]
                ? `${id ?? "ag"}-opt-${visibleEntries[focusedIndex].group.id}`
                : undefined
            }
            placeholder="Search groups or path…"
            size="sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setFocusedIndex(0);
            }}
            className="border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
          />
        </div>

        <div
          id={id ? `${id}-listbox` : "account-group-listbox"}
          role="listbox"
          aria-label={ariaLabel}
          className="max-h-64 overflow-y-auto p-1.5 flex flex-col gap-0.5"
        >
          {allowAllOption && !search.trim() && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                onValueChange("", null);
                setOpen(false);
              }}
              className={cn(
                "w-full justify-between px-2.5 text-left text-xs font-normal",
                !value && "bg-muted font-medium",
              )}
            >
              <span>{allOptionLabel}</span>
              {!value && (
                <CheckIcon
                  aria-hidden="true"
                  className="size-3.5 text-primary"
                />
              )}
            </Button>
          )}

          {visibleEntries.length === 0 ? (
            <div className="px-3 py-5 text-center text-xs text-muted-foreground">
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
                  id={`${id ?? "ag"}-opt-${group.id}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-expanded={hasChildren ? isExpanded : undefined}
                  aria-level={depth + 1}
                  style={{ paddingLeft: `${depth * 14 + 6}px` }}
                  className={cn(
                    "flex items-center justify-between gap-1.5 rounded-md pr-2 py-1 text-xs transition-colors cursor-pointer",
                    isSelected
                      ? "bg-primary/10 text-foreground font-medium"
                      : isFocused
                        ? "bg-muted text-foreground"
                        : "text-foreground hover:bg-muted/70",
                  )}
                  onMouseEnter={() => setFocusedIndex(idx)}
                  onClick={() => {
                    onValueChange(group.id, group);
                    setOpen(false);
                  }}
                >
                  <div className="flex min-w-0 items-center gap-1">
                    {!search.trim() && hasChildren ? (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label={
                          isExpanded
                            ? `Collapse ${group.name}`
                            : `Expand ${group.name}`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(group.id);
                        }}
                        className="size-5 shrink-0 text-muted-foreground hover:bg-background"
                      >
                        {isExpanded ? (
                          <ChevronDownIcon className="size-3.5" />
                        ) : (
                          <ChevronRightIcon className="size-3.5" />
                        )}
                      </Button>
                    ) : (
                      <span className="size-5 shrink-0" />
                    )}
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate">{group.name}</span>
                      {(search.trim() || depth > 0) && (
                        <span className="truncate text-xs text-muted-foreground">
                          {group.path}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge variant={natureBadgeVariant(group.nature)} size="xs">
                      {natureLabel(group.nature)}
                    </Badge>
                    {isSelected && (
                      <CheckIcon
                        aria-hidden="true"
                        className="size-3.5 text-primary"
                      />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {allowCreateGroup && (
          <div className="border-t border-border p-2">
            {!creatingOpen ? (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={openInlineCreate}
                className="w-full justify-start gap-1.5 text-primary"
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                New group
              </Button>
            ) : (
              <div
                className="flex flex-col gap-2 rounded-md bg-muted/50 p-2.5"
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
                <div className="flex items-center justify-between">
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
                  <Label htmlFor="inline-new-group-name" className="text-xs">
                    Group name
                  </Label>
                  <Input
                    ref={newNameRef}
                    id="inline-new-group-name"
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
                  <Label htmlFor="inline-new-group-parent" className="text-xs">
                    Parent group
                  </Label>
                  <div
                    id="inline-new-group-parent"
                    className="max-h-28 overflow-y-auto rounded-md border border-border bg-surface p-1 flex flex-col gap-0.5"
                  >
                    {activeGroups.map((pg) => (
                      <Button
                        key={pg.id}
                        type="button"
                        variant="tertiary"
                        size="sm"
                        onClick={() => setNewParentId(pg.id)}
                        className={cn(
                          "w-full justify-between gap-2 px-2 text-left text-xs font-normal",
                          newParentId === pg.id && "bg-primary/10 font-medium",
                        )}
                      >
                        <span className="truncate">{pg.path || pg.name}</span>
                        <Badge
                          variant={natureBadgeVariant(pg.nature)}
                          size="xs"
                        >
                          {natureLabel(pg.nature)}
                        </Badge>
                      </Button>
                    ))}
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
