"use client";

import * as React from "react";
import {
  BuildingIcon,
  CheckIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  InfoIcon,
  PlusIcon,
  SearchIcon,
  StoreIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";
import type {
  CostCentreRow,
  CostCentreType,
  ProfitCentreRow,
} from "@indisoftpro/services/cpc";
import {
  createCostCentreAction,
  createProfitCentreAction,
} from "@/app/(shell)/accounting/cpc-actions";

export interface SelectableCentreItem {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  fullPathLabel: string;
  depth: number;
  status: "active" | "blocked" | "closed";
  validFrom: string | null;
  validTo: string | null;
  isSystem?: boolean;
}

const DEPTH_PAD_CLASS: Record<number, string> = {
  1: "pl-2",
  2: "pl-5",
  3: "pl-8",
  4: "pl-11",
  5: "pl-14",
  6: "pl-16",
};

function availabilityForDate(
  item: SelectableCentreItem,
  postingDate?: string,
): { selectable: boolean; reason?: string } {
  if (item.isSystem) return { selectable: true };
  if (item.status === "blocked") {
    return { selectable: false, reason: "Blocked for new postings" };
  }
  if (item.status === "closed") {
    return { selectable: false, reason: "Closed" };
  }
  if (postingDate) {
    if (item.validFrom && postingDate < item.validFrom) {
      return { selectable: false, reason: `Valid from ${item.validFrom}` };
    }
    if (item.validTo && postingDate > item.validTo) {
      return { selectable: false, reason: `Expired ${item.validTo}` };
    }
  }
  return { selectable: true };
}

function readRecentIds(dimension: "cost_centre" | "profit_centre"): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`isp_recent_${dimension}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x) => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function recordRecentId(
  dimension: "cost_centre" | "profit_centre",
  id: string,
) {
  if (typeof window === "undefined") return;
  try {
    const existing = readRecentIds(dimension).filter((x) => x !== id);
    window.localStorage.setItem(
      `isp_recent_${dimension}`,
      JSON.stringify([id, ...existing].slice(0, 5)),
    );
  } catch {
    // ignore storage failures
  }
}

interface SharedCentrePickerProps {
  dimension: "cost_centre" | "profit_centre";
  items: SelectableCentreItem[];
  value: string | null;
  onChange: (id: string | null, item: SelectableCentreItem | null) => void;
  postingDate?: string;
  placeholder?: string;
  suggested?: { id: string; confidenceLabel: string } | null;
  canCreate?: boolean;
  onCreated?: (item: SelectableCentreItem) => void;
  allowClear?: boolean;
  disabled?: boolean;
  size?: "sm" | "default";
  categoryId?: string | null;
  ariaLabel?: string;
  excludeIds?: Set<string>;
}

function SharedCentrePicker({
  dimension,
  items,
  value,
  onChange,
  postingDate,
  placeholder,
  suggested,
  canCreate = false,
  onCreated,
  allowClear = true,
  disabled = false,
  size = "sm",
  categoryId,
  ariaLabel,
  excludeIds,
}: SharedCentrePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [recentIds, setRecentIds] = React.useState<string[]>([]);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newCode, setNewCode] = React.useState("");
  const [newParentId, setNewParentId] = React.useState<string>("");
  const [newType, setNewType] = React.useState<CostCentreType>("other");
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setRecentIds(readRecentIds(dimension));
      setQuery("");
    }
  }, [open, dimension]);

  const visibleItems = React.useMemo(
    () => (excludeIds ? items.filter((i) => !excludeIds.has(i.id)) : items),
    [items, excludeIds],
  );

  const selected = React.useMemo(
    () => items.find((i) => i.id === value) ?? null,
    [items, value],
  );

  const suggestedItem = React.useMemo(
    () =>
      suggested
        ? (visibleItems.find((i) => i.id === suggested.id) ?? null)
        : null,
    [visibleItems, suggested],
  );

  const recentItems = React.useMemo(
    () =>
      recentIds
        .map((id) => visibleItems.find((i) => i.id === id))
        .filter((x): x is SelectableCentreItem => Boolean(x))
        .filter((x) => availabilityForDate(x, postingDate).selectable),
    [recentIds, visibleItems, postingDate],
  );

  const filteredItems = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visibleItems;
    return visibleItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        i.fullPathLabel.toLowerCase().includes(q),
    );
  }, [visibleItems, query]);

  const handleSelect = (item: SelectableCentreItem | null) => {
    if (item) {
      const check = availabilityForDate(item, postingDate);
      if (!check.selectable) return;
      recordRecentId(dimension, item.id);
    }
    onChange(item ? item.id : null, item);
    setOpen(false);
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setCreateError("Enter a name.");
      return;
    }
    setSaving(true);
    setCreateError(null);
    try {
      if (dimension === "cost_centre") {
        const res = await createCostCentreAction({
          categoryId: categoryId ?? null,
          parentId: newParentId || null,
          code: newCode.trim() || null,
          name: newName.trim(),
          type: newType,
        });
        if (!res.ok) {
          setCreateError(res.error);
          return;
        }
        const created: SelectableCentreItem = {
          id: res.data.id,
          parentId: res.data.parentId,
          code: res.data.code,
          name: res.data.name,
          fullPathLabel: res.data.fullPathLabel,
          depth: res.data.depth,
          status: res.data.status,
          validFrom: res.data.validFrom,
          validTo: res.data.validTo,
        };
        onCreated?.(created);
        handleSelect(created);
        setCreateOpen(false);
        setNewName("");
        setNewCode("");
      } else {
        const res = await createProfitCentreAction({
          parentId: newParentId || null,
          code: newCode.trim() || null,
          name: newName.trim(),
        });
        if (!res.ok) {
          setCreateError(res.error);
          return;
        }
        const created: SelectableCentreItem = {
          id: res.data.id,
          parentId: res.data.parentId,
          code: res.data.code,
          name: res.data.name,
          fullPathLabel: res.data.fullPathLabel,
          depth: res.data.depth,
          status: res.data.status,
          validFrom: res.data.validFrom,
          validTo: res.data.validTo,
          isSystem: res.data.isSystem,
        };
        onCreated?.(created);
        handleSelect(created);
        setCreateOpen(false);
        setNewName("");
        setNewCode("");
      }
    } finally {
      setSaving(false);
    }
  };

  const Icon = dimension === "cost_centre" ? BuildingIcon : StoreIcon;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          aria-label={
            ariaLabel ??
            (dimension === "cost_centre"
              ? "Select cost centre"
              : "Select profit centre")
          }
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-control border border-input bg-card px-2.5 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            size === "sm" ? "h-8" : "h-9",
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <Icon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {selected ? (
              <span className="truncate font-medium text-foreground">
                {selected.fullPathLabel}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">
                {placeholder ??
                  (dimension === "cost_centre"
                    ? "Choose cost centre…"
                    : "Choose profit centre…")}
              </span>
            )}
          </span>
          <ChevronsUpDownIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </PopoverTrigger>

        <PopoverContent align="start" className="w-80 max-w-[90vw] p-0">
          <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-2">
            <SearchIcon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                dimension === "cost_centre"
                  ? "Search cost centres by name or code…"
                  : "Search profit centres by name or code…"
              }
              className="h-7 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
              autoFocus
            />
            {allowClear && value && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Clear selection"
                onClick={() => handleSelect(null)}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5 flex flex-col gap-1">
            {!query.trim() && suggestedItem && (
              <div className="flex flex-col gap-0.5 pb-1 border-b border-border/60">
                <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                  Suggested
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSelect(suggestedItem)}
                  className="w-full justify-between gap-2 px-2 text-left font-normal"
                >
                  <span className="truncate font-medium text-foreground">
                    {suggestedItem.fullPathLabel}
                  </span>
                  <Badge variant="info-light">
                    {suggested?.confidenceLabel}
                  </Badge>
                </Button>
              </div>
            )}

            {!query.trim() && recentItems.length > 0 && (
              <div className="flex flex-col gap-0.5 pb-1 border-b border-border/60">
                <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                  Recently used
                </div>
                {recentItems.map((item) => (
                  <Button
                    key={`recent-${item.id}`}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleSelect(item)}
                    className="w-full justify-between gap-2 px-2 text-left font-normal"
                  >
                    <span className="truncate text-foreground">
                      {item.fullPathLabel}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {item.code}
                    </span>
                  </Button>
                ))}
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                No matching centres found.
              </div>
            ) : (
              filteredItems.map((item) => {
                const avail = availabilityForDate(item, postingDate);
                const isSelected = item.id === value;
                const depthPad = query.trim()
                  ? "pl-2"
                  : (DEPTH_PAD_CLASS[item.depth] ?? "pl-2");
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!avail.selectable}
                    title={avail.reason ?? item.fullPathLabel}
                    onClick={() => handleSelect(item)}
                    className={cn(
                      "w-full justify-between gap-2 pr-2 text-left font-normal",
                      depthPad,
                      isSelected && "bg-muted font-medium",
                    )}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      {!query.trim() && item.depth > 1 && (
                        <ChevronRightIcon
                          className="size-3 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">
                        {query.trim() ? item.fullPathLabel : item.name}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {!avail.selectable && avail.reason && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <InfoIcon className="size-3" aria-hidden="true" />
                          {avail.reason}
                        </span>
                      )}
                      {item.code && avail.selectable && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {item.code}
                        </span>
                      )}
                      {isSelected && (
                        <CheckIcon
                          className="size-3.5 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </Button>
                );
              })
            )}
          </div>

          {canCreate && (
            <div className="border-t border-border p-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-1.5 text-primary"
                onClick={() => {
                  setOpen(false);
                  setCreateOpen(true);
                }}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                {dimension === "cost_centre"
                  ? "New cost centre"
                  : "New profit centre"}
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dimension === "cost_centre"
                ? "New cost centre"
                : "New profit centre"}
            </DialogTitle>
            <DialogDescription>
              {dimension === "cost_centre"
                ? "Track where money is spent across departments, projects, or jobs."
                : "Track which part of the business earns revenue and margin."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickCreate} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="quick-cc-name">Name</Label>
              <Input
                id="quick-cc-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={
                  dimension === "cost_centre"
                    ? "e.g. Machining"
                    : "e.g. Retail Store"
                }
                autoFocus
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quick-cc-code">Code (optional)</Label>
                <Input
                  id="quick-cc-code"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Auto-suggested"
                />
              </div>
              {dimension === "cost_centre" && (
                <div className="flex flex-col gap-1.5">
                  <Label>Type</Label>
                  <Select
                    value={newType}
                    onValueChange={(v) =>
                      setNewType((v as CostCentreType) ?? "other")
                    }
                  >
                    <SelectTrigger size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="production">Production</SelectItem>
                      <SelectItem value="service">Service</SelectItem>
                      <SelectItem value="administration">
                        Administration
                      </SelectItem>
                      <SelectItem value="selling">Selling</SelectItem>
                      <SelectItem value="project">Project</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Parent (optional)</Label>
              <Select
                value={newParentId || "__none__"}
                onValueChange={(v) =>
                  setNewParentId(v === "__none__" ? "" : (v ?? ""))
                }
              >
                <SelectTrigger size="sm">
                  <SelectValue placeholder="Top level" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Top level</SelectItem>
                  {items
                    .filter((i) => !i.isSystem && i.depth < 6)
                    .map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.fullPathLabel}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {createError && (
              <p role="alert" className="text-xs text-destructive">
                {createError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export function CostCentrePicker({
  costCentres,
  ...rest
}: Omit<SharedCentrePickerProps, "dimension" | "items"> & {
  costCentres: CostCentreRow[] | SelectableCentreItem[];
}) {
  return (
    <SharedCentrePicker dimension="cost_centre" items={costCentres} {...rest} />
  );
}

export function ProfitCentrePicker({
  profitCentres,
  ...rest
}: Omit<SharedCentrePickerProps, "dimension" | "items"> & {
  profitCentres: ProfitCentreRow[] | SelectableCentreItem[];
}) {
  return (
    <SharedCentrePicker
      dimension="profit_centre"
      items={profitCentres}
      {...rest}
    />
  );
}
