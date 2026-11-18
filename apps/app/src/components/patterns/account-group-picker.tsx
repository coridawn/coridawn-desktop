"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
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
): "info-light" | "warning-light" | "primary-light" | "success-light" | "caution-light" | "neutral" {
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
  excludedGroupIds?: string[];
  allowAllOption?: boolean;
  allOptionLabel?: string;
  allowCreateGroup?: boolean;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  onGroupCreated?: (created: { id: string; name: string; nature: string; path: string }) => void;
  className?: string;
}

export function AccountGroupPicker({
  groups,
  value,
  onValueChange,
  subtreeRootKey,
  excludedGroupIds = [],
  allowAllOption = false,
  allOptionLabel = "All account groups",
  allowCreateGroup = true,
  disabled = false,
  placeholder = "Choose account group…",
  id,
  ariaLabel = "Account group",
  onGroupCreated,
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
  const [isPending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement | null>(null);

  const excludedSet = useMemo(() => new Set(excludedGroupIds), [excludedGroupIds]);

  const activeGroups = useMemo(() => {
    const nonArchived = groups.filter((g) => !g.archivedAt && !excludedSet.has(g.id));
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
  }, [groups, excludedSet, subtreeRootKey]);

  const childrenMap = useMemo(() => {
    const map = new Map<string, PickerGroupItem[]>();
    const activeIds = new Set(activeGroups.map((g) => g.id));
    for (const g of activeGroups) {
      const pKey = g.parentId && activeIds.has(g.parentId) ? g.parentId : "__root__";
      const list = map.get(pKey) ?? [];
      list.push(g);
      map.set(pKey, list);
    }
    return map;
  }, [activeGroups]);

  // Expand top-level and ancestor chain of selected value when opening
  useEffect(() => {
    if (!open) {
      setCreatingOpen(false);
      setCreateError(null);
      return;
    }
    const nextExpanded = new Set<string>();
    for (const root of childrenMap.get("__root__") ?? []) {
      nextExpanded.add(root.id);
    }
    const byId = new Map(activeGroups.map((g) => [g.id, g]));
    let cur = value ? byId.get(value) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.parentId) nextExpanded.add(cur.parentId);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    setExpandedIds(nextExpanded);
    setFocusedIndex(0);
    setTimeout(() => searchRef.current?.focus(), 20);
  }, [open, activeGroups, childrenMap, value]);

  const visibleEntries = useMemo<TreeEntry[]>(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const matches = activeGroups.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.path.toLowerCase().includes(q) ||
          g.nature.toLowerCase().includes(q),
      );
      return matches.map((g) => ({
        group: g,
        depth: 0,
        hasChildren: (childrenMap.get(g.id)?.length ?? 0) > 0,
      }));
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
  }, [activeGroups, childrenMap, expandedIds, search]);

  const selectedGroup = useMemo(
    () => activeGroups.find((g) => g.id === value) ?? groups.find((g) => g.id === value) ?? null,
    [activeGroups, groups, value],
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
    if (creatingOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((prev) =>
        Math.min(prev + 1, Math.max(0, visibleEntries.length - 1)),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((prev) => Math.max(0, prev - 1));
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

  const openInlineCreate = () => {
    setCreateError(null);
    setNewName(search.trim());
    const defaultParent =
      (value && activeGroups.some((g) => g.id === value) ? value : null) ??
      activeGroups[0]?.id ??
      "";
    setNewParentId(defaultParent);
    setCreatingOpen(true);
  };

  const handleCreateGroup = () => {
    if (!newName.trim() || !newParentId) {
      setCreateError("Enter a group name and choose its parent group.");
      return;
    }
    setCreateError(null);
    const parent = activeGroups.find((g) => g.id === newParentId);
    startTransition(async () => {
      const res = await createAccountGroupAction({
        name: newName.trim(),
        parentId: newParentId,
        nature: parent?.nature,
      });
      if (!res.ok) {
        setCreateError(res.error);
        return;
      }
      const createdItem: PickerGroupItem = {
        id: res.data.id,
        name: newName.trim(),
        parentId: newParentId,
        nature: res.data.nature,
        normalBalance: parent?.normalBalance ?? null,
        reservedKey: null,
        isPartyGroup: parent?.isPartyGroup ?? false,
        path: parent ? `${parent.path} › ${newName.trim()}` : res.data.path,
        archivedAt: null,
      };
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
            variant="outline"
            size="sm"
            aria-label={ariaLabel}
            disabled={disabled}
            data-testid={id ? `${id}-trigger` : "account-group-picker"}
            className={cn(
              "w-full justify-between gap-2 font-normal text-left",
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
                <span className="truncate text-foreground">{allOptionLabel}</span>
              ) : (
                <span className="truncate text-muted-foreground">
                  {placeholder}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {selectedGroup && (
                <Badge variant={natureBadgeVariant(selectedGroup.nature)} size="xs">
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
        className="w-[var(--anchor-width)] min-w-80 p-0"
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
          role="listbox"
          aria-label={ariaLabel}
          className="max-h-64 overflow-y-auto p-1.5 flex flex-col gap-0.5"
        >
          {allowAllOption && !search.trim() && (
            <Button
              type="button"
              variant="ghost"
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
              {!value && <CheckIcon aria-hidden="true" className="size-3.5 text-primary" />}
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
              const isExpanded = expandedIds.has(group.id);
              const isFocused = idx === focusedIndex;

              return (
                <div
                  key={group.id}
                  role="option"
                  aria-selected={isSelected}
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
                        variant="ghost"
                        size="icon-xs"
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
                      <CheckIcon aria-hidden="true" className="size-3.5 text-primary" />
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
                variant="ghost"
                size="sm"
                onClick={openInlineCreate}
                className="w-full justify-start gap-1.5 text-primary"
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                New group
              </Button>
            ) : (
              <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">
                    Create sub-group
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Inherits parent nature
                  </span>
                </div>
                {createError && (
                  <p role="alert" className="text-xs text-destructive">
                    {createError}
                  </p>
                )}
                <div className="flex flex-col gap-1">
                  <Label htmlFor="inline-new-group-name" className="text-xs">
                    Group name
                  </Label>
                  <Input
                    id="inline-new-group-name"
                    size="sm"
                    placeholder="e.g. Export Debtors"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="inline-new-group-parent" className="text-xs">
                    Parent group
                  </Label>
                  <div className="max-h-28 overflow-y-auto rounded-md border border-border bg-surface p-1 flex flex-col gap-0.5">
                    {activeGroups.map((pg) => (
                      <Button
                        key={pg.id}
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setNewParentId(pg.id)}
                        className={cn(
                          "w-full justify-between gap-2 px-2 text-left text-xs font-normal",
                          newParentId === pg.id && "bg-primary/10 font-medium",
                        )}
                      >
                        <span className="truncate">{pg.path || pg.name}</span>
                        <Badge variant={natureBadgeVariant(pg.nature)} size="xs">
                          {natureLabel(pg.nature)}
                        </Badge>
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => setCreatingOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    disabled={isPending || !newName.trim() || !newParentId}
                    onClick={handleCreateGroup}
                  >
                    {isPending ? "Creating…" : "Create"}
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
