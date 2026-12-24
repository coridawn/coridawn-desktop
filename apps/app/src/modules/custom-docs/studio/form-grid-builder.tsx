"use client";

import * as React from "react";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  STUDIO_COL_SPANS,
  type StudioColSpan,
  type StudioFieldDef,
  type StudioFieldType,
} from "@coridawn/kernel/document-type-compiler";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CopyIcon,
  GripVerticalIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { FieldInspector } from "./field-inspector";

const GRID_SPAN_CLASS: Record<StudioColSpan, string> = {
  3: "col-span-12 sm:col-span-6 xl:col-span-3",
  4: "col-span-12 sm:col-span-6 xl:col-span-4",
  6: "col-span-12 sm:col-span-6",
  8: "col-span-12 sm:col-span-8",
  12: "col-span-12",
};

const FIELD_META: Record<
  StudioFieldType,
  {
    label: string;
    defaultSpan: StudioColSpan;
    group: "Basic" | "Accounting & Tax" | "Structure";
  }
> = {
  text: { label: "Short Text", defaultSpan: 6, group: "Basic" },
  textarea: { label: "Long Text", defaultSpan: 12, group: "Basic" },
  currency: { label: "Currency (₹)", defaultSpan: 4, group: "Basic" },
  number: { label: "Number", defaultSpan: 4, group: "Basic" },
  date: { label: "Date", defaultSpan: 4, group: "Basic" },
  select: { label: "Dropdown", defaultSpan: 6, group: "Basic" },
  checkbox: { label: "Checkbox", defaultSpan: 6, group: "Basic" },
  party_picker: {
    label: "Party Picker",
    defaultSpan: 6,
    group: "Accounting & Tax",
  },
  account_picker: {
    label: "Ledger Picker",
    defaultSpan: 6,
    group: "Accounting & Tax",
  },
  gst_block: {
    label: "Tax / GST Block",
    defaultSpan: 6,
    group: "Accounting & Tax",
  },
  tds_block: {
    label: "TDS Block",
    defaultSpan: 6,
    group: "Accounting & Tax",
  },
  cost_centre: {
    label: "Cost & Profit Centre",
    defaultSpan: 6,
    group: "Accounting & Tax",
  },
  item_table: {
    label: "Line-Item Table",
    defaultSpan: 12,
    group: "Structure",
  },
  file_upload: {
    label: "Receipt Upload",
    defaultSpan: 6,
    group: "Structure",
  },
  computed: {
    label: "Computed Formula",
    defaultSpan: 6,
    group: "Structure",
  },
  divider: {
    label: "Section Header",
    defaultSpan: 12,
    group: "Structure",
  },
};

function PaletteItem({
  type,
  onAdd,
}: {
  type: StudioFieldType;
  onAdd: (type: StudioFieldType) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${type}`,
    data: { fromPalette: true, fieldType: type },
  });

  return (
    <Button
      ref={setNodeRef}
      type="button"
      size="sm"
      variant="secondary"
      onClick={() => onAdd(type)}
      className={cn(
        "w-full justify-between text-left",
        isDragging && "opacity-50",
      )}
      {...attributes}
      {...listeners}
    >
      <span className="truncate">{FIELD_META[type].label}</span>
      <PlusIcon
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground"
      />
    </Button>
  );
}

function SortableFieldCard({
  field,
  isSelected,
  onSelect,
  onSpanChange,
  onDuplicate,
  onRemove,
}: {
  field: StudioFieldDef;
  isSelected: boolean;
  onSelect: () => void;
  onSpanChange: (span: StudioColSpan) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.id });

  // CRITICAL FIX: Always use CSS.Translate.toString (NEVER CSS.Transform.toString)
  // so mixed-span 3/4/6/8/12 grid items never squash or stretch while dragging!
  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`studio-field-${field.key}`}
      className={cn(
        GRID_SPAN_CLASS[field.colSpan],
        isDragging && "opacity-35",
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          "flex h-full flex-col justify-between gap-2 rounded-lg border p-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isSelected
            ? "border-primary bg-primary/5"
            : "border-border bg-surface hover:bg-surface-hover",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-1.5">
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`Drag ${field.label}`}
              onClick={(e) => e.stopPropagation()}
              className="mt-0.5 size-6 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
              {...attributes}
              {...listeners}
            >
              <GripVerticalIcon aria-hidden="true" className="size-3.5" />
            </Button>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="wrap-break-word text-xs font-semibold leading-snug text-foreground">
                {field.label}
                {field.required && (
                  <span className="ml-0.5 text-destructive">*</span>
                )}
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {field.key}
              </span>
            </div>
          </div>

          <Badge variant="outline" className="shrink-0 tabular-nums">
            {field.colSpan}/12
          </Badge>
        </div>

        {field.type === "item_table" && (
          <div className="flex flex-wrap gap-1 rounded bg-surface-secondary px-2 py-1.5 text-xs text-muted-foreground">
            {(field.columns ?? []).map((c) => (
              <span key={c.key} className="font-medium">
                {c.label}
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
          <div
            className="flex items-center gap-0.5"
            onClick={(e) => e.stopPropagation()}
          >
            {STUDIO_COL_SPANS.map((span) => (
              <Button
                key={span}
                type="button"
                size="sm"
                variant={field.colSpan === span ? "primary" : "tertiary"}
                aria-label={`Set ${field.label} width to ${span} columns`}
                onClick={() => onSpanChange(span)}
              >
                {span}
              </Button>
            ))}
          </div>

          <div
            className="flex items-center gap-0.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`Duplicate ${field.label}`}
              onClick={onDuplicate}
            >
              <CopyIcon aria-hidden="true" className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`Remove ${field.label}`}
              onClick={onRemove}
            >
              <TrashIcon aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CanvasDropZone({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: "studio-canvas-drop" });
  return (
    <div
      ref={setNodeRef}
      data-testid="studio-grid-canvas"
      className={cn(
        "grid min-h-64 grid-cols-12 content-start gap-2.5 rounded-lg p-3 transition-colors",
        isOver ? "bg-primary/10" : "bg-surface-secondary",
      )}
    >
      {children}
    </div>
  );
}

export function FormGridBuilder({
  fields,
  selectedFieldId,
  onSelectField,
  onFieldsChange,
}: {
  fields: StudioFieldDef[];
  selectedFieldId: string | null;
  onSelectField: (fieldId: string | null) => void;
  onFieldsChange: (next: StudioFieldDef[]) => void;
}) {
  const [paletteOpen, setPaletteOpen] = React.useState(true);
  const [activeDragId, setActiveDragId] = React.useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const selectedField = React.useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  );

  const activeField = React.useMemo(() => {
    if (!activeDragId || activeDragId.startsWith("palette:")) return null;
    return fields.find((f) => f.id === activeDragId) ?? null;
  }, [activeDragId, fields]);

  const activePaletteType = React.useMemo(() => {
    if (!activeDragId || !activeDragId.startsWith("palette:")) return null;
    return activeDragId.replace("palette:", "") as StudioFieldType;
  }, [activeDragId]);

  const addField = (type: StudioFieldType, insertAt?: number) => {
    const meta = FIELD_META[type];
    const existingKeys = new Set(fields.map((f) => f.key));
    let n = fields.length + 1;
    let key = `${type}_${n}`;
    while (existingKeys.has(key)) {
      n += 1;
      key = `${type}_${n}`;
    }
    const newField: StudioFieldDef = {
      id: `fld_${Date.now()}_${n}`,
      key,
      label: meta.label,
      type,
      colSpan: meta.defaultSpan,
      required: false,
      options: type === "select" ? ["Option A", "Option B"] : undefined,
      columns:
        type === "item_table"
          ? [
              { key: "item_name", label: "Item", type: "item_picker", width: "lg" },
              { key: "qty", label: "Qty", type: "qty", width: "sm" },
              { key: "rate", label: "Rate (₹)", type: "currency", width: "sm" },
              { key: "amount", label: "Amount (₹)", type: "computed", width: "md" },
            ]
          : undefined,
      order: fields.length,
      audience: "both",
    };
    const next = [...fields];
    if (insertAt !== undefined && insertAt >= 0 && insertAt <= next.length) {
      next.splice(insertAt, 0, newField);
    } else {
      next.push(newField);
    }
    onFieldsChange(next.map((f, i) => ({ ...f, order: i })));
    onSelectField(newField.id);
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    if (activeId.startsWith("palette:")) {
      const fType = activeId.replace("palette:", "") as StudioFieldType;
      const overIdx = fields.findIndex((f) => f.id === String(over.id));
      addField(fType, overIdx >= 0 ? overIdx : undefined);
      return;
    }

    if (active.id === over.id) return;
    const oldIndex = fields.findIndex((f) => f.id === active.id);
    const newIndex = fields.findIndex((f) => f.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    onFieldsChange(
      arrayMove(fields, oldIndex, newIndex).map((f, i) => ({ ...f, order: i })),
    );
  };

  const paletteGroups = ["Basic", "Accounting & Tax", "Structure"] as const;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-full min-h-0 flex-1 overflow-hidden">
        {/* Collapsible Field Palette */}
        <aside
          className={cn(
            "flex shrink-0 flex-col border-r border-border bg-surface transition-all duration-200",
            paletteOpen ? "w-48" : "w-11",
          )}
        >
          <div className="flex items-center justify-between border-b border-border px-2 py-2">
            {paletteOpen && (
              <span className="text-xs font-semibold text-foreground">
                Fields
              </span>
            )}
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={paletteOpen ? "Collapse palette" : "Expand palette"}
              onClick={() => setPaletteOpen((o) => !o)}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
          {paletteOpen && (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2">
              {paletteGroups.map((group) => (
                <div key={group} className="flex flex-col gap-1">
                  <span className="px-1 text-xs font-medium text-muted-foreground">
                    {group}
                  </span>
                  {(Object.keys(FIELD_META) as StudioFieldType[])
                    .filter((ft) => FIELD_META[ft].group === group)
                    .map((ft) => (
                      <PaletteItem key={ft} type={ft} onAdd={addField} />
                    ))}
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Center 12-Column Grid Canvas */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-page-bg p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-foreground">
                12-Column Form Canvas
              </span>
              <span className="text-xs text-muted-foreground">
                Drag handles to reorder or click width buttons (3, 4, 6, 8, 12)
              </span>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {fields.length} field{fields.length === 1 ? "" : "s"}
            </Badge>
          </div>

          <SortableContext
            items={fields.map((f) => f.id)}
            strategy={rectSortingStrategy}
          >
            <CanvasDropZone>
              {fields.length === 0 ? (
                <div className="col-span-12 flex flex-col items-center justify-center gap-2 py-12 text-center">
                  <span className="text-sm font-medium text-foreground">
                    Start building your form
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Click or drag any field from the left palette onto this
                    12-column canvas.
                  </span>
                </div>
              ) : (
                fields.map((field) => (
                  <SortableFieldCard
                    key={field.id}
                    field={field}
                    isSelected={field.id === selectedFieldId}
                    onSelect={() => onSelectField(field.id)}
                    onSpanChange={(colSpan) =>
                      onFieldsChange(
                        fields.map((f) =>
                          f.id === field.id ? { ...f, colSpan } : f,
                        ),
                      )
                    }
                    onDuplicate={() => {
                      const existingKeys = new Set(fields.map((f) => f.key));
                      let n = 2;
                      let nextKey = `${field.key}_${n}`;
                      while (existingKeys.has(nextKey)) {
                        n += 1;
                        nextKey = `${field.key}_${n}`;
                      }
                      const copy: StudioFieldDef = {
                        ...field,
                        id: `fld_${Date.now()}_${n}`,
                        key: nextKey,
                        label: `${field.label} (${n})`,
                        order: fields.length,
                      };
                      onFieldsChange([...fields, copy]);
                      onSelectField(copy.id);
                    }}
                    onRemove={() => {
                      onFieldsChange(
                        fields
                          .filter((f) => f.id !== field.id)
                          .map((f, i) => ({ ...f, order: i })),
                      );
                      if (selectedFieldId === field.id) onSelectField(null);
                    }}
                  />
                ))
              )}
            </CanvasDropZone>
          </SortableContext>
        </div>

        {/* Slide-Over Field Inspector */}
        {selectedField && (
          <div className="w-64 shrink-0 overflow-hidden">
            <FieldInspector
              field={selectedField}
              onChange={(patch) =>
                onFieldsChange(
                  fields.map((f) =>
                    f.id === selectedField.id ? { ...f, ...patch } : f,
                  ),
                )
              }
              onClose={() => onSelectField(null)}
              onRemove={() => {
                onFieldsChange(
                  fields
                    .filter((f) => f.id !== selectedField.id)
                    .map((f, i) => ({ ...f, order: i })),
                );
                onSelectField(null);
              }}
            />
          </div>
        )}
      </div>

      {/* Dedicated DragOverlay portal prevents any squashing/stretching */}
      <DragOverlay dropAnimation={null}>
        {activeField ? (
          <div className="flex w-56 flex-col gap-1 rounded-lg bg-surface p-3 shadow-popover">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                {activeField.label}
              </span>
              <Badge variant="info-light">{activeField.colSpan}/12</Badge>
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              {activeField.key}
            </span>
          </div>
        ) : activePaletteType ? (
          <div className="flex w-44 items-center justify-between rounded-lg bg-surface px-3 py-2 text-xs font-semibold text-foreground shadow-popover">
            <span>{FIELD_META[activePaletteType].label}</span>
            <PlusIcon aria-hidden="true" className="size-3.5 text-primary" />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
