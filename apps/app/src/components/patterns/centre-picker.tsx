"use client";

import * as React from "react";
import { BuildingIcon, StoreIcon } from "@coridawn/ui/components/ui/icons";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  HierarchicalCombobox,
  buildHierarchicalOptions,
  type HierarchicalLeafContext,
  type HierarchicalOption,
} from "@coridawn/ui/components/ui/hierarchical-combobox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import type {
  CostCentreRow,
  CostCentreType,
  ProfitCentreRow,
} from "@coridawn/services/cpc";
import {
  createCostCentreAction,
  createProfitCentreAction,
} from "@/app/(shell)/accounting/cpc-actions";

export interface CentrePickerSuggestion {
  id: string;
  confidenceLabel: string; // e.g., "Rule", "History", "AI · High"
  reason?: string;
}

export interface CentrePickerNaState {
  isNa: boolean;
  label?: string; // defaults to "N/A (Resale Stock)"
  reason?: string;
  onAllowOverride?: () => void;
}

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
  defaultProfitCentreId?: string | null;
  lifecycleState?: string | null;
}

function availabilityForDate(
  item: SelectableCentreItem,
  postingDate?: string,
): { selectable: boolean; reason?: string } {
  if (item.isSystem) return { selectable: true };
  if (item.status === "blocked") {
    return { selectable: false, reason: "Blocked" };
  }
  if (item.status === "closed") {
    return { selectable: false, reason: "Closed" };
  }
  if (item.lifecycleState && item.lifecycleState.toUpperCase() !== "ACTIVE") {
    return {
      selectable: false,
      reason:
        item.lifecycleState.toUpperCase() === "LOCKED" ? "Locked" : "Inactive",
    };
  }
  if (postingDate) {
    if (item.validFrom && postingDate < item.validFrom) {
      return { selectable: false, reason: `From ${item.validFrom}` };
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

function buildCentreTree(
  items: readonly SelectableCentreItem[],
  postingDate?: string,
): HierarchicalOption<SelectableCentreItem>[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const childrenByParentId = new Map<string, SelectableCentreItem[]>();

  for (const item of items) {
    if (
      !item.parentId ||
      item.parentId === item.id ||
      !byId.has(item.parentId)
    ) {
      continue;
    }
    const list = childrenByParentId.get(item.parentId) ?? [];
    list.push(item);
    childrenByParentId.set(item.parentId, list);
  }

  const visited = new Set<string>();
  const toNode = (
    item: SelectableCentreItem,
    ancestors: Set<string>,
  ): HierarchicalOption<SelectableCentreItem> => {
    visited.add(item.id);
    const nextAncestors = new Set(ancestors).add(item.id);
    const childRows = (childrenByParentId.get(item.id) ?? [])
      .filter((child) => !nextAncestors.has(child.id))
      .map((child) => toNode(child, nextAncestors));
    const avail = availabilityForDate(item, postingDate);
    const keywords = [item.code, item.fullPathLabel].filter((v): v is string =>
      Boolean(v && v.trim()),
    );
    return {
      id: item.id,
      label: item.name,
      ...(keywords.length ? { keywords } : {}),
      ...(item.code ? { rightText: item.code } : {}),
      disabled: !avail.selectable,
      disabledReason: avail.reason,
      data: item,
      ...(childRows.length ? { children: childRows } : {}),
    };
  };

  const roots = items.filter(
    (item) =>
      !item.parentId || item.parentId === item.id || !byId.has(item.parentId),
  );
  const tree = roots.map((r) => toNode(r, new Set()));
  for (const item of items) {
    if (!visited.has(item.id)) tree.push(toNode(item, new Set()));
  }
  return tree;
}

interface SharedCentrePickerProps {
  dimension: "cost_centre" | "profit_centre";
  items: SelectableCentreItem[];
  value: string | null;
  onChange: (id: string | null, item: SelectableCentreItem | null) => void;
  postingDate?: string;
  placeholder?: string;
  suggested?: CentrePickerSuggestion | null;
  suggestions?: CentrePickerSuggestion[];
  naState?: CentrePickerNaState | null;
  canCreate?: boolean;
  onCreated?: (item: SelectableCentreItem) => void;
  allowClear?: boolean;
  disabled?: boolean;
  size?: "xs" | "sm" | "default";
  categoryId?: string | null;
  ariaLabel?: string;
  excludeIds?: Set<string>;
  aiSuggested?: boolean;
  leavesOnly?: boolean;
  leafContext?: HierarchicalLeafContext;
  showPathInTrigger?: boolean;
  fallbackLabel?: string | null;
  className?: string;
}

function SharedCentrePicker({
  dimension,
  items,
  value,
  onChange,
  postingDate,
  placeholder,
  suggested,
  suggestions,
  naState,
  canCreate = false,
  onCreated,
  allowClear = true,
  disabled = false,
  size = "sm",
  categoryId,
  ariaLabel,
  excludeIds,
  aiSuggested = false,
  leavesOnly = false,
  leafContext = "path",
  showPathInTrigger = true,
  fallbackLabel = null,
  className,
}: SharedCentrePickerProps) {
  const [recentIds, setRecentIds] = React.useState<string[]>([]);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newCode, setNewCode] = React.useState("");
  const [newParentId, setNewParentId] = React.useState<string>("");
  const [newType, setNewType] = React.useState<CostCentreType>("other");
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setRecentIds(readRecentIds(dimension));
  }, [dimension]);

  const visibleItems = React.useMemo(
    () => (excludeIds ? items.filter((i) => !excludeIds.has(i.id)) : items),
    [items, excludeIds],
  );

  const treeOptions = React.useMemo(
    () => buildCentreTree(visibleItems, postingDate),
    [visibleItems, postingDate],
  );

  const parentTreeOptions = React.useMemo(
    () =>
      buildHierarchicalOptions(
        items
          .filter((i) => !i.isSystem && i.depth < 6)
          .map((i) => ({
            id: i.id,
            name: i.name,
            parentId: i.parentId,
            code: i.code,
            fullPath: i.fullPathLabel,
          })),
      ),
    [items],
  );

  const handleOpenChange = (open: boolean) => {
    if (open) {
      setRecentIds(readRecentIds(dimension));
    }
  };

  const handleSelect = (
    nextId: string | null,
    option: HierarchicalOption<SelectableCentreItem> | null,
  ) => {
    const item = option?.data ?? null;
    if (item) {
      const check = availabilityForDate(item, postingDate);
      if (!check.selectable) return;
      recordRecentId(dimension, item.id);
    }
    onChange(nextId, item);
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
          defaultProfitCentreId: res.data.defaultProfitCentreId,
        };
        onCreated?.(created);
        recordRecentId(dimension, created.id);
        onChange(created.id, created);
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
        recordRecentId(dimension, created.id);
        onChange(created.id, created);
        setCreateOpen(false);
        setNewName("");
        setNewCode("");
      }
    } finally {
      setSaving(false);
    }
  };

  const Icon = dimension === "cost_centre" ? BuildingIcon : StoreIcon;

  if (naState?.isNa && !value) {
    const naLabel = naState.label?.trim() || "N/A (Resale Stock)";
    const naReason =
      naState.reason?.trim() ||
      "Inventory purchases for resale are excluded from Cost Centres by default";

    return (
      <div className="inline-flex min-w-0 items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                className="inline-flex min-w-0 cursor-default items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                tabIndex={0}
              />
            }
          >
            <Badge
              variant="secondary"
              className="max-w-full truncate font-normal text-muted-foreground"
            >
              {naLabel}
            </Badge>
          </TooltipTrigger>
          <TooltipPopup>{naReason}</TooltipPopup>
        </Tooltip>
        {naState.onAllowOverride && !disabled && (
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            onClick={naState.onAllowOverride}
          >
            Override
          </Button>
        )}
      </div>
    );
  }

  const comboboxSize = size === "xs" ? "xs" : size === "sm" ? "sm" : "md";

  return (
    <>
      <HierarchicalCombobox<SelectableCentreItem>
        ai={aiSuggested}
        aria-label={
          ariaLabel ??
          (dimension === "cost_centre"
            ? "Select cost centre"
            : "Select profit centre")
        }
        className={className}
        clearable={allowClear}
        disabled={disabled}
        emptyText="No matching centres found."
        fallbackLabel={
          fallbackLabel ?? (value ? "Inactive / Archived centre" : null)
        }
        footerAction={
          canCreate
            ? {
                label:
                  dimension === "cost_centre"
                    ? "New cost centre"
                    : "New profit centre",
                onClick: () => setCreateOpen(true),
              }
            : null
        }
        leafContext={leafContext}
        leavesOnly={leavesOnly}
        leadingIcon={
          <Icon
            aria-hidden="true"
            className={
              size === "xs"
                ? "size-3 text-muted-foreground"
                : "size-3.5 text-muted-foreground"
            }
          />
        }
        onOpenChange={handleOpenChange}
        onValueChange={handleSelect}
        options={treeOptions}
        placeholder={
          placeholder ??
          (dimension === "cost_centre"
            ? "Choose cost centre…"
            : "Choose profit centre…")
        }
        recentIds={recentIds}
        rootLabel={
          dimension === "cost_centre" ? "cost centres" : "profit centres"
        }
        searchPlaceholder={
          dimension === "cost_centre"
            ? "Search cost centres by name or code…"
            : "Search profit centres by name or code…"
        }
        showPathInTrigger={showPathInTrigger}
        size={comboboxSize}
        suggestion={
          suggested
            ? {
                id: suggested.id,
                badgeLabel: suggested.confidenceLabel,
                reason: suggested.reason,
              }
            : null
        }
        suggestions={
          suggestions?.length
            ? suggestions.map((s) => ({
                id: s.id,
                badgeLabel: s.confidenceLabel,
                reason: s.reason,
              }))
            : undefined
        }
        value={value}
      />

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
          <form onSubmit={handleQuickCreate} className="flex flex-col">
            <DialogPanel className="flex flex-col gap-3">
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
                <HierarchicalCombobox
                  clearable
                  options={parentTreeOptions}
                  placeholder="Top level"
                  searchPlaceholder="Search parent centre…"
                  showPathInTrigger
                  size="sm"
                  value={newParentId || null}
                  onValueChange={(nextId) => setNewParentId(nextId ?? "")}
                />
              </div>
              {createError && (
                <p role="alert" className="text-xs text-destructive">
                  {createError}
                </p>
              )}
            </DialogPanel>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving} loading={saving}>
                Create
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
