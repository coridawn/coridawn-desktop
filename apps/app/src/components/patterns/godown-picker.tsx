"use client";

import * as React from "react";
import {
  HierarchicalCombobox,
  type HierarchicalLeafContext,
  type HierarchicalOption,
} from "@coridawn/ui/components/ui/hierarchical-combobox";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface GodownOption {
  id: string;
  name: string;
  location?: string | null;
  allowDirectStock?: boolean;
  isActive?: boolean;
  isDefault?: boolean;
  parentId?: string | null;
  hierarchyPath?: string | null;
  stateCode?: string | null;
  city?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
}

export interface GodownPickerProps {
  id?: string;
  godowns: readonly GodownOption[];
  value: string | null | undefined;
  onValueChange: (godownId: string, godown: GodownOption | null) => void;
  placeholder?: string;
  allowClear?: boolean;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  aiSuggested?: boolean;
  suggested?: {
    id: string;
    confidenceLabel?: string;
    reason?: string;
  } | null;
  leavesOnly?: boolean;
  leafContext?: HierarchicalLeafContext;
  onCreateNew?: (initialText: string) => void;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

function buildGodownTree(godowns: readonly GodownOption[]): {
  options: HierarchicalOption<GodownOption>[];
  hasContainerOnlyBranches: boolean;
} {
  const byParent = new Map<string, GodownOption[]>();
  const idSet = new Set(godowns.map((g) => g.id));
  const roots: GodownOption[] = [];

  for (const g of godowns) {
    const pid = g.parentId && idSet.has(g.parentId) ? g.parentId : null;
    if (!pid) {
      roots.push(g);
    } else {
      const list = byParent.get(pid) ?? [];
      list.push(g);
      byParent.set(pid, list);
    }
  }

  let allParentsContainerOnly = true;
  let sawParent = false;
  const visited = new Set<string>();
  const toNode = (g: GodownOption): HierarchicalOption<GodownOption> => {
    visited.add(g.id);
    const childRows = (byParent.get(g.id) ?? []).filter(
      (c) => !visited.has(c.id),
    );
    const children = childRows.map(toNode);
    const isContainer = g.allowDirectStock === false;
    if (children.length > 0) {
      sawParent = true;
      if (!isContainer) allParentsContainerOnly = false;
    }
    return {
      id: g.id,
      label: g.name,
      description:
        isContainer && children.length > 0
          ? "Group / Container"
          : (g.location ?? g.city ?? g.hierarchyPath ?? undefined),
      keywords: [g.city, g.location, g.stateCode].filter((v): v is string =>
        Boolean(v && v.trim()),
      ),
      disabled: children.length === 0 && isContainer,
      disabledReason:
        children.length === 0 && isContainer ? "Container only" : undefined,
      data: g,
      children: children.length > 0 ? children : undefined,
    };
  };

  return {
    options: roots.map(toNode),
    hasContainerOnlyBranches: sawParent && allParentsContainerOnly,
  };
}

export function GodownPicker({
  id,
  godowns,
  value,
  onValueChange,
  placeholder = "Select godown…",
  allowClear = false,
  loading = false,
  disabled = false,
  invalid = false,
  aiSuggested = false,
  suggested = null,
  leavesOnly,
  leafContext = "parent",
  onCreateNew,
  size,
  className,
}: GodownPickerProps): React.ReactElement {
  const activeGodowns = React.useMemo(
    () => godowns.filter((g) => g.isActive !== false),
    [godowns],
  );

  const hasHierarchy = React.useMemo(
    () =>
      activeGodowns.some(
        (g) => Boolean(g.parentId) || g.allowDirectStock === false,
      ),
    [activeGodowns],
  );

  const { options: treeOptions, hasContainerOnlyBranches } = React.useMemo(
    () =>
      hasHierarchy
        ? buildGodownTree(activeGodowns)
        : { options: [], hasContainerOnlyBranches: false },
    [hasHierarchy, activeGodowns],
  );

  const flatDirectOptions = React.useMemo<ComboboxOption<GodownOption>[]>(
    () =>
      activeGodowns
        .filter((g) => g.allowDirectStock !== false || g.id === value)
        .map((g) => ({
          id: g.id,
          label: g.name,
          subtitle: g.location ?? g.city ?? null,
          meta: g,
        })),
    [activeGodowns, value],
  );

  const selectedGodownName = React.useMemo(
    () => (value ? activeGodowns.find((g) => g.id === value)?.name : undefined),
    [activeGodowns, value],
  );
  const accessibleLabel = selectedGodownName
    ? `${selectedGodownName}, godown`
    : "Select godown";

  if (hasHierarchy) {
    const useLeavesOnly = leavesOnly ?? hasContainerOnlyBranches;
    return (
      <HierarchicalCombobox<GodownOption>
        id={id}
        aria-label={accessibleLabel}
        options={treeOptions}
        value={value ?? null}
        showPathInTrigger
        leavesOnly={useLeavesOnly}
        leafContext={leafContext}
        leafLayout="inline"
        selectableBranches={false}
        clearable={allowClear}
        placeholder={placeholder}
        searchPlaceholder="Search godowns…"
        emptyText="No direct-stock godowns found"
        rootLabel="godowns"
        suggestion={
          suggested
            ? {
                id: suggested.id,
                badgeLabel: suggested.confidenceLabel ?? "AI",
                reason: suggested.reason,
              }
            : null
        }
        onValueChange={(nextId, opt) =>
          onValueChange(nextId ?? "", opt?.data ?? null)
        }
        onCreate={onCreateNew}
        disabled={disabled}
        invalid={invalid}
        ai={aiSuggested}
        size={size === "xs" ? "sm" : size}
        className={className}
      />
    );
  }

  return (
    <EntityCombobox<GodownOption>
      id={id}
      ariaLabel={accessibleLabel}
      options={flatDirectOptions}
      value={value}
      onValueChange={(nextId, opt) => onValueChange(nextId, opt?.meta ?? null)}
      placeholder={placeholder}
      searchPlaceholder="Search godowns…"
      entityNoun="godown"
      entityPlural="godowns"
      recentsKey="godown"
      onCreateNew={onCreateNew}
      allowClear={allowClear}
      loading={loading}
      disabled={disabled}
      invalid={invalid}
      aiSuggested={aiSuggested}
      className={className}
    />
  );
}
