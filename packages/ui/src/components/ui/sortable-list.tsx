"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DraggableAttributes,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "../../lib/utils";

export interface SortableItemBase {
  id: string;
}

export interface SortableItemRenderContext {
  attributes: DraggableAttributes;
  listeners: Record<string, unknown> | undefined;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
  isDragging: boolean;
  index: number;
}

export interface SortableListProps<T extends SortableItemBase> {
  items: readonly T[];
  onReorder: (nextItems: T[], activeId: string, overId: string) => void;
  renderItem: (item: T, ctx: SortableItemRenderContext) => React.ReactNode;
  renderOverlay?: (item: T) => React.ReactNode;
  className?: string;
  itemClassName?: string;
  disabled?: boolean;
}

function SortableRow<T extends SortableItemBase>({
  item,
  index,
  renderItem,
  className,
  disabled,
}: {
  item: T;
  index: number;
  renderItem: (item: T, ctx: SortableItemRenderContext) => React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: transition ?? "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)",
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-sortable-item={item.id}
      data-dragging={isDragging ? "true" : undefined}
      className={cn(
        "relative touch-pan-y motion-reduce:transition-none",
        isDragging && "z-20 opacity-35",
        className,
      )}
    >
      {renderItem(item, {
        attributes,
        listeners,
        setActivatorNodeRef,
        isDragging,
        index,
      })}
    </div>
  );
}

/**
 * Universal realtime drag-and-drop vertical sortable list built on @dnd-kit.
 * Provides live sibling displacement while dragging, floating DragOverlay preview,
 * pointer distance activation, and full keyboard accessibility.
 */
export function SortableList<T extends SortableItemBase>({
  items,
  onReorder,
  renderItem,
  renderOverlay,
  className,
  itemClassName,
  disabled = false,
}: SortableListProps<T>): React.ReactElement {
  const [activeId, setActiveId] = React.useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const activeItem = React.useMemo(
    () => (activeId ? (items.find((i) => i.id === activeId) ?? null) : null),
    [activeId, items],
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((item) => item.id === String(active.id));
    const newIndex = items.findIndex((item) => item.id === String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    const next = arrayMove([...items], oldIndex, newIndex);
    onReorder(next, String(active.id), String(over.id));
  };

  const handleDragCancel = () => {
    setActiveId(null);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext
        items={items.map((item) => item.id)}
        strategy={verticalListSortingStrategy}
      >
        <div
          data-sortable-list="true"
          className={cn("flex flex-col", className)}
        >
          {items.map((item, index) => (
            <SortableRow
              key={item.id}
              item={item}
              index={index}
              renderItem={renderItem}
              className={itemClassName}
              disabled={disabled}
            />
          ))}
        </div>
      </SortableContext>

      {renderOverlay &&
        typeof document !== "undefined" &&
        createPortal(
          <DragOverlay
            dropAnimation={{
              duration: 180,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            }}
            style={{ zIndex: 9999 }}
          >
            {activeItem ? (
              <div className="cursor-grabbing rounded-xl bg-card shadow-popover ring-1 ring-primary/25">
                {renderOverlay(activeItem)}
              </div>
            ) : null}
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}
