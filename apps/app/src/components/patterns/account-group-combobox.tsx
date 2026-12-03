"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  HierarchicalCombobox,
  buildHierarchicalOptions,
  type HierarchicalOption,
} from "@indisoftpro/ui/components/ui/hierarchical-combobox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Loader2Icon,
  ListTreeIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type {
  ControlSize,
  ControlVariant,
} from "@indisoftpro/ui/lib/control-styles";
import type {
  SelectDotProp,
  SelectIconMode,
} from "@indisoftpro/ui/components/ui/select";
import { createAccountGroupAction } from "@/app/(shell)/accounts/actions";

type AccountGroupOption = Pick<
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

type HierarchicalAccountGroupOption = AccountGroupOption & {
  fullPath: string;
};

const EMPTY_EXCLUDED_IDS: readonly string[] = [];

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

function addNatureBadges(
  options: HierarchicalOption<HierarchicalAccountGroupOption>[],
): HierarchicalOption<AccountGroupOption>[] {
  return options.map((option) => ({
    ...option,
    ...(option.data
      ? {
          badge: {
            label: natureLabel(option.data.nature),
            variant: natureBadgeVariant(option.data.nature),
          },
          keywords: [
            ...(option.keywords ?? []),
            option.data.nature,
            natureLabel(option.data.nature),
          ],
        }
      : {}),
    ...(option.children
      ? { children: addNatureBadges(option.children) }
      : {}),
  }));
}

export interface AccountGroupComboboxProps {
  groups: AccountGroupOption[];
  value: string | null | undefined;
  onValueChange: (
    groupId: string,
    group: AccountGroupOption | null,
  ) => void;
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
  dot?: SelectDotProp;
  icon?: SelectIconMode;
  ai?: boolean;
  className?: string;
}

export function AccountGroupCombobox({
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
}: AccountGroupComboboxProps) {
  const router = useRouter();
  const generatedId = useId();
  const baseId = id ?? `account-group-${generatedId}`;
  const nameInputId = `${baseId}-new-group-name`;
  const parentInputId = `${baseId}-new-group-parent`;
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newParentId, setNewParentId] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [optimisticGroups, setOptimisticGroups] = useState<AccountGroupOption[]>(
    [],
  );
  const [isPending, startTransition] = useTransition();
  const previousSubtreeRoot = useRef(subtreeRootKey);

  const mergedGroups = useMemo(() => {
    if (optimisticGroups.length === 0) return groups;
    const seen = new Set(groups.map((group) => group.id));
    const extras = optimisticGroups.filter((group) => !seen.has(group.id));
    return extras.length === 0 ? groups : [...groups, ...extras];
  }, [groups, optimisticGroups]);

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
      (group) => !group.archivedAt && !excludedSet.has(group.id),
    );
    if (!subtreeRootKey) return nonArchived;
    const root = nonArchived.find(
      (group) => group.reservedKey === subtreeRootKey,
    );
    if (!root) return nonArchived;

    const allowed = new Set<string>([root.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const group of nonArchived) {
        if (
          group.parentId &&
          allowed.has(group.parentId) &&
          !allowed.has(group.id)
        ) {
          allowed.add(group.id);
          grew = true;
        }
      }
    }
    return nonArchived.filter((group) => allowed.has(group.id));
  }, [excludedSet, mergedGroups, subtreeRootKey]);

  const activeGroupsById = useMemo(
    () => new Map(activeGroups.map((group) => [group.id, group])),
    [activeGroups],
  );
  const options = useMemo(
    () =>
      addNatureBadges(
        buildHierarchicalOptions(
          activeGroups.map((group) => ({
            ...group,
            fullPath: group.path,
          })),
        ),
      ),
    [activeGroups],
  );

  const duplicateGroupName = useMemo(() => {
    const trimmed = newName.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      mergedGroups.find((group) => group.name.trim().toLowerCase() === trimmed)
        ?.name ?? null
    );
  }, [mergedGroups, newName]);

  useEffect(() => {
    if (previousSubtreeRoot.current === subtreeRootKey) return;
    previousSubtreeRoot.current = subtreeRootKey;
    setCreating(false);
    setCreateError(null);
    setNewName("");
  }, [subtreeRootKey]);

  const openInlineCreate = (query = "") => {
    setCreateError(null);
    setNewName(query);
    const defaultParent =
      (value && activeGroupsById.has(value) ? value : null) ??
      activeGroups[0]?.id ??
      "";
    setNewParentId(defaultParent);
    setCreating(true);
  };

  const handleCreateGroup = () => {
    const trimmed = newName.trim();
    const parent = activeGroupsById.get(newParentId);
    if (!trimmed || !parent) {
      setCreateError("Enter a group name and choose its parent group.");
      return;
    }
    if (duplicateGroupName) {
      setCreateError(`Account group "${duplicateGroupName}" already exists.`);
      return;
    }
    setCreateError(null);
    startTransition(async () => {
      const res = await createAccountGroupAction({
        name: trimmed,
        parentId: newParentId,
        nature: parent.nature,
      });
      if (!res.ok) {
        setCreateError(res.error);
        return;
      }
      const createdGroup: AccountGroupOption = {
        id: res.data.id,
        name: trimmed,
        parentId: newParentId,
        nature: res.data.nature,
        normalBalance: parent.normalBalance,
        reservedKey: null,
        isPartyGroup: parent.isPartyGroup,
        path: `${parent.path} › ${trimmed}`,
        archivedAt: null,
      };
      setOptimisticGroups((previous) =>
        previous.some((group) => group.id === createdGroup.id)
          ? previous
          : [...previous, createdGroup],
      );
      onGroupCreated?.({
        id: createdGroup.id,
        name: createdGroup.name,
        nature: createdGroup.nature,
        path: createdGroup.path,
      });
      onValueChange(createdGroup.id, createdGroup);
      setCreating(false);
      setNewName("");
      router.refresh();
    });
  };

  return (
    <div className="flex min-w-0 flex-col">
      <HierarchicalCombobox<AccountGroupOption>
        ai={ai}
        allOption={
          allowAllOption
            ? {
                label: allOptionLabel,
                selected: value === "",
                onSelect: () => onValueChange("", null),
              }
            : null
        }
        aria-label={ariaLabel}
        className={className}
        disabled={disabled || loading}
        dot={dot}
        emptyText="No matching account groups."
        footerAction={
          allowCreateGroup
            ? {
                label: "New group",
                icon: <PlusIcon aria-hidden="true" className="size-4" />,
                onClick: () => openInlineCreate(),
              }
            : null
        }
        icon={icon}
        id={id}
        invalid={invalid}
        leadingIcon={
          loading ? (
            <Loader2Icon
              aria-hidden="true"
              className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none"
            />
          ) : (
            <ListTreeIcon
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
          )
        }
        onCreate={allowCreateGroup ? openInlineCreate : undefined}
        onValueChange={(groupId, option) => {
          if (groupId !== null) onValueChange(groupId, option?.data ?? null);
        }}
        options={options}
        placeholder={placeholder}
        searchPlaceholder="Search groups or path…"
        showPathInTrigger
        size={size}
        value={value ?? null}
        variant={variant}
      />

      {allowCreateGroup && creating && (
        <div className="mt-2 flex flex-col gap-3 rounded-control bg-surface-subdued p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground">
              Create sub-group
            </span>
            <span className="text-xs text-muted-foreground">
              Inherits parent nature
            </span>
          </div>
          {(createError || duplicateGroupName) && (
            <p role="alert" className="text-sm text-destructive">
              {createError ??
                `Account group "${duplicateGroupName}" already exists.`}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={nameInputId}>Group name</Label>
            <Input
              id={nameInputId}
              maxLength={120}
              placeholder="e.g. Export Debtors"
              value={newName}
              onChange={(event) => {
                setNewName(event.target.value);
                setCreateError(null);
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={parentInputId}>Parent group</Label>
            <HierarchicalCombobox<AccountGroupOption>
              aria-label="Parent account group"
              id={parentInputId}
              options={options}
              placeholder="Choose parent group…"
              searchPlaceholder="Search parent groups…"
              showPathInTrigger
              size="sm"
              value={newParentId || null}
              onValueChange={(groupId) => {
                setNewParentId(groupId ?? "");
                setCreateError(null);
              }}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isPending}
              onClick={() => {
                setCreating(false);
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
              loading={isPending}
              onClick={handleCreateGroup}
            >
              Create
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
