"use client";

import * as React from "react";
import {
  HierarchicalCombobox,
  type HierarchicalOption,
} from "@indisoftpro/ui/components/ui/hierarchical-combobox";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface GodownOption {
  id: string;
  name: string;
  location?: string | null;
  allowDirectStock?: boolean;
  isActive?: boolean;
  parentId?: string | null;
  hierarchyPath?: string | null;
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
  onCreateNew?: (initialText: string) => void;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

function buildGodownTree(
  godowns: readonly GodownOption[],
): HierarchicalOption<GodownOption>[] {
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

  const visited = new Set<string>();
  const toNode = (g: GodownOption): HierarchicalOption<GodownOption> => {
    visited.add(g.id);
    const childRows = (byParent.get(g.id) ?? []).filter(
      (c) => !visited.has(c.id),
    );
    const children = childRows.map(toNode);
    const isContainer = g.allowDirectStock === false;
    return {
      id: g.id,
      label: g.name,
      description:
        isContainer && children.length > 0
          ? "Group / Container"
          : (g.location ?? g.hierarchyPath ?? undefined),
      // Keep branches expandable when they have children; selectableBranches={false} blocks picking branches.
      disabled: children.length === 0 && isContainer,
      data: g,
      children: children.length > 0 ? children : undefined,
    };
  };

  return roots.map(toNode);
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

  const treeOptions = React.useMemo(
    () => (hasHierarchy ? buildGodownTree(activeGodowns) : []),
    [hasHierarchy, activeGodowns],
  );

  const flatDirectOptions = React.useMemo<ComboboxOption<GodownOption>[]>(
    () =>
      activeGodowns
        .filter((g) => g.allowDirectStock !== false || g.id === value)
        .map((g) => ({
          id: g.id,
          label: g.name,
          subtitle: g.location ?? null,
          meta: g,
        })),
    [activeGodowns, value],
  );

  if (hasHierarchy) {
    return (
      <HierarchicalCombobox<GodownOption>
        id={id}
        aria-label="Select godown"
        options={treeOptions}
        value={value ?? null}
        selectableBranches={false}
        clearable={allowClear}
        placeholder={placeholder}
        searchPlaceholder="Search godowns…"
        emptyText="No direct-stock godowns found"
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
      ariaLabel="Select godown"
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
