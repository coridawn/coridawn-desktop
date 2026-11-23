"use client";

import * as React from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  EditIcon,
  GripVerticalIcon,
  StarFilledIcon,
  TrashIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { ResolvedFavorite } from "@/lib/nav-favorites";
import { getNavIcon } from "../nav-icons";
import { useFavorites } from "../favorites-context";

function SortableStarredRow({
  item,
  index,
  total,
  onMove,
  onRename,
  onRemove,
}: {
  item: ResolvedFavorite;
  index: number;
  total: number;
  onMove: (index: number, delta: -1 | 1) => void;
  onRename: (targetKey: string, label: string | null) => Promise<void>;
  onRemove: (targetKey: string) => Promise<void>;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.targetKey });

  const [editing, setEditing] = React.useState(false);
  const [draftLabel, setDraftLabel] = React.useState(
    item.customLabel ?? item.label,
  );

  React.useEffect(() => {
    setDraftLabel(item.customLabel ?? item.label);
  }, [item.customLabel, item.label]);

  const Icon = getNavIcon(item.icon);

  const commitRename = async () => {
    setEditing(false);
    const trimmed = draftLabel.trim().slice(0, 32);
    if (trimmed === item.defaultLabel || trimmed === "") {
      await onRename(item.targetKey, null);
    } else if (trimmed !== item.customLabel) {
      await onRename(item.targetKey, trimmed);
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      data-starred-manager-row={item.targetKey}
      onKeyDown={(e) => {
        if (e.altKey && e.key === "ArrowUp") {
          e.preventDefault();
          onMove(index, -1);
        } else if (e.altKey && e.key === "ArrowDown") {
          e.preventDefault();
          onMove(index, 1);
        }
      }}
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-sm",
        isDragging && "z-20 opacity-85 shadow-md",
      )}
    >
      <Button
        type="button"
        variant="tertiary"
        size="icon"
        aria-label={`Drag to reorder ${item.label}`}
        className="size-6 shrink-0 cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVerticalIcon className="size-3.5" aria-hidden="true" />
      </Button>

      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-secondary text-foreground">
        <Icon className="size-4" aria-hidden={true} />
      </span>

      <div className="flex min-w-0 flex-1 flex-col">
        {editing ? (
          <div className="flex items-center gap-1.5">
            <Input
              size="sm"
              value={draftLabel}
              maxLength={32}
              autoFocus
              aria-label={`Rename ${item.defaultLabel}`}
              onChange={(e) => setDraftLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void commitRename();
                } else if (e.key === "Escape") {
                  setEditing(false);
                  setDraftLabel(item.customLabel ?? item.label);
                }
              }}
              className="h-7 text-xs"
            />
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Save label"
              onClick={() => void commitRename()}
            >
              <CheckIcon className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Cancel rename"
              onClick={() => {
                setEditing(false);
                setDraftLabel(item.customLabel ?? item.label);
              }}
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate font-medium text-foreground">
              {item.label}
            </span>
            {item.customLabel && (
              <span className="truncate text-xs text-muted-foreground">
                ({item.defaultLabel})
              </span>
            )}
          </div>
        )}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {item.parentLabel && <span>{item.parentLabel}</span>}
          {item.status === "hidden_simple_mode" && (
            <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-600 dark:text-amber-400">
              Hidden in Simple mode
            </span>
          )}
          {item.status === "missing" && (
            <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-destructive">
              Removed item
            </span>
          )}
          {item.status === "no_access" && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
              No access
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <Button
          type="button"
          variant="tertiary"
          size="icon"
          disabled={index === 0}
          aria-label={`Move ${item.label} up`}
          onClick={() => onMove(index, -1)}
        >
          <ArrowUpIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="tertiary"
          size="icon"
          disabled={index === total - 1}
          aria-label={`Move ${item.label} down`}
          onClick={() => onMove(index, 1)}
        >
          <ArrowDownIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="tertiary"
          size="icon"
          aria-label={`Rename ${item.label}`}
          onClick={() => setEditing(true)}
        >
          <EditIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="tertiary"
          size="icon"
          aria-label={`Remove ${item.label} from Starred`}
          onClick={() => void onRemove(item.targetKey)}
          className="text-muted-foreground hover:text-destructive"
        >
          <TrashIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export function StarredManagerModal(): React.ReactElement | null {
  const {
    allFavorites,
    starredManagerOpen,
    setStarredManagerOpen,
    reorderStars,
    renameStar,
    removeStar,
    announce,
  } = useFavorites();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleMove = React.useCallback(
    (index: number, delta: -1 | 1) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= allFavorites.length) return;
      const movedItem = allFavorites[index];
      const next = arrayMove(allFavorites, index, targetIndex);
      if (movedItem) {
        announce(
          `Moved ${movedItem.label} to position ${targetIndex + 1} of ${next.length}`,
        );
      }
      void reorderStars(next.map((f) => f.targetKey));
    },
    [allFavorites, reorderStars, announce],
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = allFavorites.findIndex((f) => f.targetKey === active.id);
    const newIndex = allFavorites.findIndex((f) => f.targetKey === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const movedItem = allFavorites[oldIndex];
    const next = arrayMove(allFavorites, oldIndex, newIndex);
    if (movedItem) {
      announce(
        `Moved ${movedItem.label} to position ${newIndex + 1} of ${next.length}`,
      );
    }
    void reorderStars(next.map((f) => f.targetKey));
  };

  return (
    <Dialog open={starredManagerOpen} onOpenChange={setStarredManagerOpen}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <StarFilledIcon
              className="size-4 text-amber-500"
              aria-hidden="true"
            />
            <span>Manage Starred</span>
          </DialogTitle>
          <DialogDescription>
            Drag rows or press Alt+Up / Alt+Down to reorder your shortcuts (max
            15). Rename any shortcut with a custom label up to 32 characters.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-96 overflow-y-auto py-2">
          {allFavorites.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              You have not starred any pages yet. Click the star icon next to a
              page title or press Alt+Shift+S on any screen.
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={allFavorites.map((f) => f.targetKey)}
                strategy={verticalListSortingStrategy}
              >
                <div className="flex flex-col gap-2">
                  {allFavorites.map((item, idx) => (
                    <SortableStarredRow
                      key={item.targetKey}
                      item={item}
                      index={idx}
                      total={allFavorites.length}
                      onMove={handleMove}
                      onRename={renameStar}
                      onRemove={removeStar}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStarredManagerOpen(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
