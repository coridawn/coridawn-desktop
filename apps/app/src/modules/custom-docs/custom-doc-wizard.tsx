"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { getMessages, isLocale } from "@coridawn/i18n";
import type { FlowAccount } from "@coridawn/services/transactions";
import {
  CUSTOM_COL_SPANS,
  CUSTOM_FIELD_TYPES,
  slugifyDocumentCode,
  STARTER_TEMPLATES,
  type CustomBaseVoucherType,
  type CustomColSpan,
  type CustomDocCategory,
  type CustomDocumentTypeRecord,
  type CustomFieldDef,
  type CustomFieldType,
  type CustomPostingRules,
} from "@coridawn/services/custom-document-types/schema";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { cn } from "@coridawn/ui/lib/utils";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  EyeIcon,
  GripVerticalIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";

const COL_SPAN_CLASS: Record<CustomColSpan, string> = {
  3: "col-span-12 md:col-span-3",
  4: "col-span-12 md:col-span-4",
  6: "col-span-12 md:col-span-6",
  8: "col-span-12 md:col-span-8",
  12: "col-span-12",
};

const FIELD_TYPE_META: Record<
  CustomFieldType,
  { label: string; defaultSpan: CustomColSpan; defaultLabel: string }
> = {
  text: { label: "Short text", defaultSpan: 6, defaultLabel: "Text field" },
  textarea: {
    label: "Long text",
    defaultSpan: 12,
    defaultLabel: "Notes / remarks",
  },
  number: { label: "Number", defaultSpan: 4, defaultLabel: "Quantity / count" },
  currency: {
    label: "Currency (₹)",
    defaultSpan: 6,
    defaultLabel: "Amount (₹)",
  },
  date: { label: "Date", defaultSpan: 6, defaultLabel: "Document date" },
  select: {
    label: "Dropdown select",
    defaultSpan: 6,
    defaultLabel: "Category",
  },
  account_picker: {
    label: "Ledger account",
    defaultSpan: 6,
    defaultLabel: "Ledger account",
  },
  party_picker: {
    label: "Party picker",
    defaultSpan: 6,
    defaultLabel: "Party",
  },
  item_table: {
    label: "Line-item table",
    defaultSpan: 12,
    defaultLabel: "Line items",
  },
  gst_block: {
    label: "GST block",
    defaultSpan: 6,
    defaultLabel: "GST summary",
  },
  tds_block: {
    label: "TDS block",
    defaultSpan: 6,
    defaultLabel: "TDS summary",
  },
  cost_centre: {
    label: "Cost centre",
    defaultSpan: 6,
    defaultLabel: "Cost centre",
  },
  file_upload: {
    label: "File upload",
    defaultSpan: 6,
    defaultLabel: "Attachment",
  },
  computed: {
    label: "Computed formula",
    defaultSpan: 6,
    defaultLabel: "Computed total",
  },
  checkbox: { label: "Checkbox", defaultSpan: 6, defaultLabel: "Confirmed" },
  divider: {
    label: "Section divider",
    defaultSpan: 12,
    defaultLabel: "Section header",
  },
};

function SortableFieldTile({
  field,
  isSelected,
  onSelect,
  onSpanChange,
  onDuplicate,
  onRemove,
}: {
  field: CustomFieldDef;
  isSelected: boolean;
  onSelect: () => void;
  onSpanChange: (span: CustomColSpan) => void;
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

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`wizard-field-${field.key}`}
      className={cn(
        COL_SPAN_CLASS[field.colSpan],
        isDragging && "z-20 opacity-80",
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
          "flex flex-col gap-2 rounded-lg border p-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isSelected
            ? "border-primary bg-primary/5 ring-1 ring-primary/40"
            : "border-border bg-surface hover:bg-surface-hover",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`Drag ${field.label}`}
              onClick={(e) => e.stopPropagation()}
              className="size-6 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
              {...attributes}
              {...listeners}
            >
              <GripVerticalIcon aria-hidden="true" className="size-3.5" />
            </Button>
            <span className="truncate text-xs font-semibold text-foreground">
              {field.label}
            </span>
            {field.required && (
              <span className="text-xs font-semibold text-destructive">*</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Badge variant="outline" size="xs">
              {field.colSpan}/12
            </Badge>
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`Duplicate ${field.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate();
              }}
              className="size-6"
            >
              <CopyIcon aria-hidden="true" className="size-3" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label={`Remove ${field.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="size-6 text-destructive"
            >
              <TrashIcon aria-hidden="true" className="size-3" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {FIELD_TYPE_META[field.type].label} · <code>{field.key}</code>
          </span>
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {CUSTOM_COL_SPANS.map((span) => (
              <Button
                key={span}
                type="button"
                size="sm"
                variant={field.colSpan === span ? "primary" : "tertiary"}
                aria-label={`Set ${field.label} width to ${span} columns`}
                onClick={() => onSpanChange(span)}
                className="h-6 px-1.5 text-xs tabular-nums"
              >
                {span}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CustomDocWizard({
  initialDoc,
  accounts,
}: {
  initialDoc?: CustomDocumentTypeRecord | null;
  accounts: FlowAccount[];
}) {
  const router = useRouter();
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubCustomDocs;

  const isEditing = Boolean(initialDoc);
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [saving, setSaving] = React.useState(false);

  // Step 1 state
  const [name, setName] = React.useState(
    initialDoc?.name ?? STARTER_TEMPLATES[0]!.name,
  );
  const [code, setCode] = React.useState(
    initialDoc?.code ?? STARTER_TEMPLATES[0]!.code,
  );
  const [codeTouched, setCodeTouched] = React.useState(Boolean(initialDoc));
  const [prefix, setPrefix] = React.useState(
    initialDoc?.prefix ?? STARTER_TEMPLATES[0]!.prefix,
  );
  const [description, setDescription] = React.useState(
    initialDoc?.description ?? STARTER_TEMPLATES[0]!.description,
  );
  const [category, setCategory] = React.useState<CustomDocCategory>(
    initialDoc?.category ?? STARTER_TEMPLATES[0]!.category,
  );
  const [baseVoucherType, setBaseVoucherType] =
    React.useState<CustomBaseVoucherType>(
      initialDoc?.baseVoucherType ?? STARTER_TEMPLATES[0]!.baseVoucherType,
    );

  // Step 2 state
  const [fields, setFields] = React.useState<CustomFieldDef[]>(
    initialDoc?.layoutJson.fields ?? STARTER_TEMPLATES[0]!.layoutJson.fields,
  );
  const [selectedFieldId, setSelectedFieldId] = React.useState<string | null>(
    (initialDoc?.layoutJson.fields ??
      STARTER_TEMPLATES[0]!.layoutJson.fields)[0]?.id ?? null,
  );

  // Step 3 state
  const [postingRules, setPostingRules] = React.useState<CustomPostingRules>(
    initialDoc?.postingRulesJson ?? STARTER_TEMPLATES[0]!.postingRulesJson,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const accountOptions = React.useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        label: a.name,
        subtitle: a.groupName ?? a.nature,
      })),
    [accounts],
  );

  const selectedField = React.useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  );

  const applyStarterTemplate = (templateId: string) => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setName(tpl.name);
    setCode(tpl.code);
    setCodeTouched(false);
    setPrefix(tpl.prefix);
    setDescription(tpl.description);
    setCategory(tpl.category);
    setBaseVoucherType(tpl.baseVoucherType);
    setFields(tpl.layoutJson.fields.map((f) => ({ ...f })));
    setSelectedFieldId(tpl.layoutJson.fields[0]?.id ?? null);
    setPostingRules({ ...tpl.postingRulesJson });
  };

  const resetBlankTemplate = () => {
    setName("");
    setCode("");
    setCodeTouched(false);
    setPrefix("CDOC");
    setDescription("");
    setCategory("accounting");
    setBaseVoucherType("journal");
    const defaultAmt: CustomFieldDef = {
      id: `fld-${Date.now()}`,
      key: "amount",
      label: "Amount (₹)",
      type: "currency",
      colSpan: 6,
      required: true,
      order: 0,
    };
    setFields([defaultAmt]);
    setSelectedFieldId(defaultAmt.id);
    setPostingRules({
      mode: "double_entry",
      defaultDebitAccountId: null,
      defaultCreditAccountId: null,
      amountFieldKey: "amount",
      allowAccountOverride: true,
    });
  };

  const handleAddField = (type: CustomFieldType) => {
    const meta = FIELD_TYPE_META[type];
    let idx = fields.length + 1;
    let candidateKey = `${type}_${idx}`;
    const existingKeys = new Set(fields.map((f) => f.key));
    while (existingKeys.has(candidateKey)) {
      idx += 1;
      candidateKey = `${type}_${idx}`;
    }
    const newField: CustomFieldDef = {
      id: `fld-${Date.now()}-${idx}`,
      key: candidateKey,
      label: meta.defaultLabel,
      type,
      colSpan: meta.defaultSpan,
      required: false,
      options: type === "select" ? ["Option A", "Option B"] : undefined,
      order: fields.length,
    };
    setFields((prev) => [...prev, newField]);
    setSelectedFieldId(newField.id);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setFields((items) => {
      const oldIndex = items.findIndex((i) => i.id === active.id);
      const newIndex = items.findIndex((i) => i.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return items;
      return arrayMove(items, oldIndex, newIndex).map((item, i) => ({
        ...item,
        order: i,
      }));
    });
  };

  const updateSelectedField = (patch: Partial<CustomFieldDef>) => {
    if (!selectedFieldId) return;
    setFields((prev) =>
      prev.map((f) => (f.id === selectedFieldId ? { ...f, ...patch } : f)),
    );
  };

  const handleDuplicateField = (field: CustomFieldDef) => {
    const existingKeys = new Set(fields.map((f) => f.key));
    let n = 2;
    let nextKey = `${field.key}_${n}`;
    while (existingKeys.has(nextKey)) {
      n += 1;
      nextKey = `${field.key}_${n}`;
    }
    const copy: CustomFieldDef = {
      ...field,
      id: `fld-${Date.now()}-${n}`,
      key: nextKey,
      label: `${field.label} (${n})`,
      order: fields.length,
    };
    setFields((prev) => [...prev, copy]);
    setSelectedFieldId(copy.id);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const normalizedFields = fields.map((f, i) => ({ ...f, order: i }));
      const payload = {
        name: name.trim(),
        code: code.trim().toLowerCase(),
        prefix: prefix.trim().toUpperCase(),
        description: description.trim() || null,
        category,
        baseVoucherType,
        numberingFormat: "{PREFIX}-{SEQ:4}",
        iconName: "file-text",
        layoutJson: {
          columns: 12 as const,
          fields: normalizedFields,
        },
        postingRulesJson: postingRules,
        status: "active" as const,
      };

      const url = isEditing
        ? `/api/custom-document-types/${initialDoc!.id}`
        : "/api/custom-document-types";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        item?: CustomDocumentTypeRecord;
      };
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Could not save document type",
          description: json.error ?? "Please verify all fields and try again.",
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: `Saved "${name.trim()}"`,
        description: `Ready to record ${prefix.trim().toUpperCase()} vouchers.`,
      });
      router.push("/settings/document-types");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-6">
      <SceneHeader
        variant="detail"
        title={isEditing ? m.editType : m.newType}
        description={m.subtitle}
        parentHref="/settings/document-types"
        parentLabel={m.title}
      />

      {/* 3-Step Indicator */}
      <FramePanel className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { n: 1, label: m.stepIdentity },
              { n: 2, label: m.stepLayout },
              { n: 3, label: m.stepPosting },
            ] as const
          ).map((item) => {
            const active = step === item.n;
            const complete = step > item.n;
            return (
              <Button
                key={item.n}
                type="button"
                size="sm"
                variant={
                  active ? "primary" : complete ? "secondary" : "tertiary"
                }
                onClick={() => setStep(item.n)}
              >
                {complete && (
                  <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
                )}
                <span className="truncate">{item.label}</span>
              </Button>
            );
          })}
        </div>
        <Badge variant="outline" size="xs">
          Step {step} of 3
        </Badge>
      </FramePanel>

      {/* STEP 1: Identity, Numbering & Starter Templates */}
      {step === 1 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <FramePanel className="flex flex-col gap-4 p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold text-foreground">
              Document identity &amp; numbering
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="cdoc-name">Document name</Label>
                <Input
                  id="cdoc-name"
                  size="sm"
                  value={name}
                  onChange={(e) => {
                    const next = e.target.value;
                    setName(next);
                    if (!codeTouched && !isEditing) {
                      setCode(slugifyDocumentCode(next));
                    }
                  }}
                  placeholder="e.g. Petty Cash Voucher"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cdoc-code">URL code</Label>
                <Input
                  id="cdoc-code"
                  size="sm"
                  value={code}
                  onChange={(e) => {
                    setCodeTouched(true);
                    setCode(e.target.value.toLowerCase());
                  }}
                  placeholder="petty-cash-voucher"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cdoc-prefix">Voucher prefix</Label>
                <Input
                  id="cdoc-prefix"
                  size="sm"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                  placeholder="PCV"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Category</Label>
                <Select
                  value={category}
                  onValueChange={(val) => {
                    if (val) setCategory(val as CustomDocCategory);
                  }}
                >
                  <SelectTrigger size="sm" aria-label="Document category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="accounting">Accounting</SelectItem>
                    <SelectItem value="inventory">Inventory</SelectItem>
                    <SelectItem value="memo">Memo</SelectItem>
                  </SelectPopup>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Underlying voucher type</Label>
                <Select
                  value={baseVoucherType}
                  onValueChange={(val) => {
                    if (val) setBaseVoucherType(val as CustomBaseVoucherType);
                  }}
                >
                  <SelectTrigger size="sm" aria-label="Base voucher type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="payment">Payment</SelectItem>
                    <SelectItem value="receipt">Receipt</SelectItem>
                    <SelectItem value="journal">Journal</SelectItem>
                    <SelectItem value="sales">Sales</SelectItem>
                    <SelectItem value="purchase">Purchase</SelectItem>
                  </SelectPopup>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="cdoc-desc">Description</Label>
                <Textarea
                  id="cdoc-desc"
                  size="sm"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short description shown in voucher launcher"
                />
              </div>
            </div>
          </FramePanel>

          <FramePanel className="flex flex-col gap-3 p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <SparklesIcon
                  aria-hidden="true"
                  className="size-4 text-primary"
                />
                <h2 className="text-sm font-semibold text-foreground">
                  {m.starterTemplates}
                </h2>
              </div>
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={resetBlankTemplate}
              >
                Blank
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Start with a ready-made accounting layout or clear fields to
              design from scratch.
            </p>
            <div className="flex flex-col gap-2">
              {STARTER_TEMPLATES.map((tpl) => {
                const selected = code === tpl.code;
                return (
                  <div
                    key={tpl.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => applyStarterTemplate(tpl.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        applyStarterTemplate(tpl.id);
                      }
                    }}
                    className={cn(
                      "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-primary/5"
                        : "border-border bg-surface hover:bg-surface-hover",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {tpl.name}
                      </span>
                      <Badge variant="outline" size="xs">
                        {tpl.prefix}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {tpl.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </FramePanel>
        </div>
      )}

      {/* STEP 2: 3-Pane @dnd-kit 12-Column Grid Builder */}
      {step === 2 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Palette */}
          <FramePanel className="flex flex-col gap-2 p-4 lg:col-span-3">
            <h2 className="text-sm font-semibold text-foreground">
              {m.fieldPalette}
            </h2>
            <p className="text-xs text-muted-foreground">
              Click any field type to add it to the 12-column canvas.
            </p>
            <div className="flex flex-col gap-1.5 pt-1">
              {CUSTOM_FIELD_TYPES.map((ft) => (
                <Button
                  key={ft}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleAddField(ft)}
                  className="justify-between"
                >
                  <span className="truncate">{FIELD_TYPE_META[ft].label}</span>
                  <PlusIcon aria-hidden="true" className="size-3.5 shrink-0" />
                </Button>
              ))}
            </div>
          </FramePanel>

          {/* Center 12-Column Sortable Canvas */}
          <FramePanel className="flex flex-col gap-3 p-4 lg:col-span-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {m.gridCanvas}
              </h2>
              <Badge variant="outline" size="xs">
                {fields.length} field{fields.length === 1 ? "" : "s"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Drag the grip handle or use arrow keys to reorder fields; pick 4,
              6, 8, or 12 columns per field.
            </p>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={fields.map((f) => f.id)}
                strategy={rectSortingStrategy}
              >
                <div
                  data-testid="wizard-grid-canvas"
                  className="grid grid-cols-12 gap-2.5 rounded-lg border border-dashed border-border bg-surface-secondary/40 p-3"
                >
                  {fields.map((field) => (
                    <SortableFieldTile
                      key={field.id}
                      field={field}
                      isSelected={field.id === selectedFieldId}
                      onSelect={() => setSelectedFieldId(field.id)}
                      onSpanChange={(span) =>
                        setFields((prev) =>
                          prev.map((f) =>
                            f.id === field.id ? { ...f, colSpan: span } : f,
                          ),
                        )
                      }
                      onDuplicate={() => handleDuplicateField(field)}
                      onRemove={() => {
                        setFields((prev) =>
                          prev.filter((f) => f.id !== field.id),
                        );
                        if (selectedFieldId === field.id) {
                          setSelectedFieldId(null);
                        }
                      }}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </FramePanel>

          {/* Right Field Inspector */}
          <FramePanel className="flex flex-col gap-3 p-4 lg:col-span-3">
            <h2 className="text-sm font-semibold text-foreground">
              {m.fieldInspector}
            </h2>
            {!selectedField ? (
              <p className="text-xs text-muted-foreground">
                Select any field card in the grid canvas to edit its label, key,
                required toggle, or options.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="insp-label">Field label</Label>
                  <Input
                    id="insp-label"
                    size="sm"
                    value={selectedField.label}
                    onChange={(e) =>
                      updateSelectedField({ label: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="insp-key">Field key</Label>
                  <Input
                    id="insp-key"
                    size="sm"
                    value={selectedField.key}
                    onChange={(e) =>
                      updateSelectedField({
                        key: e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9_]/g, "_"),
                      })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label>Column span</Label>
                  <div className="flex items-center gap-1">
                    {CUSTOM_COL_SPANS.map((span) => (
                      <Button
                        key={span}
                        type="button"
                        size="sm"
                        variant={
                          selectedField.colSpan === span
                            ? "primary"
                            : "secondary"
                        }
                        onClick={() => updateSelectedField({ colSpan: span })}
                      >
                        {span}
                      </Button>
                    ))}
                  </div>
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                  <span className="text-xs font-medium text-foreground">
                    Required field
                  </span>
                  <Switch
                    checked={selectedField.required}
                    onCheckedChange={(v) =>
                      updateSelectedField({ required: Boolean(v) })
                    }
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="insp-placeholder">Placeholder</Label>
                  <Input
                    id="insp-placeholder"
                    size="sm"
                    value={selectedField.placeholder ?? ""}
                    onChange={(e) =>
                      updateSelectedField({ placeholder: e.target.value })
                    }
                  />
                </div>
                {selectedField.type === "select" && (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="insp-options">
                      Options (comma separated)
                    </Label>
                    <Textarea
                      id="insp-options"
                      size="sm"
                      rows={3}
                      value={(selectedField.options ?? []).join(", ")}
                      onChange={(e) =>
                        updateSelectedField({
                          options: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )}
          </FramePanel>
        </div>
      )}

      {/* STEP 3: Accounting Posting Rules & Live Preview */}
      {step === 3 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <FramePanel className="flex flex-col gap-4 p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold text-foreground">
              Accounting posting rules
            </h2>
            <p className="text-xs text-muted-foreground">
              Configure default Debit and Credit accounts for balanced
              double-entry postings.
            </p>

            <div className="flex flex-col gap-1.5">
              <Label>{m.debitAccount}</Label>
              <EntityCombobox
                id="wizard-debit-account"
                ariaLabel={m.debitAccount}
                options={accountOptions}
                value={postingRules.defaultDebitAccountId}
                onValueChange={(nextId) =>
                  setPostingRules((prev) => ({
                    ...prev,
                    defaultDebitAccountId: nextId || null,
                  }))
                }
                placeholder="Select default debit account"
                entityNoun="account"
                entityPlural="accounts"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>{m.creditAccount}</Label>
              <EntityCombobox
                id="wizard-credit-account"
                ariaLabel={m.creditAccount}
                options={accountOptions}
                value={postingRules.defaultCreditAccountId}
                onValueChange={(nextId) =>
                  setPostingRules((prev) => ({
                    ...prev,
                    defaultCreditAccountId: nextId || null,
                  }))
                }
                placeholder="Select default credit account"
                entityNoun="account"
                entityPlural="accounts"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2.5">
              <span className="text-xs font-medium text-foreground">
                {m.allowOverride}
              </span>
              <Switch
                checked={postingRules.allowAccountOverride}
                onCheckedChange={(v) =>
                  setPostingRules((prev) => ({
                    ...prev,
                    allowAccountOverride: Boolean(v),
                  }))
                }
              />
            </label>
          </FramePanel>

          <FramePanel className="flex flex-col gap-4 p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <EyeIcon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
                <h2 className="text-sm font-semibold text-foreground">
                  Form preview — {name || "Untitled"} ({prefix || "CDOC"})
                </h2>
              </div>
              <Badge variant="info-light" size="xs">
                12-column grid
              </Badge>
            </div>

            <div className="grid grid-cols-12 gap-3 rounded-lg border border-border bg-surface-secondary/30 p-4">
              {fields.map((field) => (
                <div
                  key={field.id}
                  className={cn(
                    COL_SPAN_CLASS[field.colSpan],
                    "flex flex-col gap-1",
                  )}
                >
                  {field.type === "divider" ? (
                    <div className="border-b border-border pb-1 text-xs font-semibold text-foreground">
                      {field.label}
                    </div>
                  ) : field.type === "checkbox" ? (
                    <label className="flex items-center gap-2 pt-2 text-xs font-medium text-foreground">
                      <Checkbox checked={false} disabled />
                      <span>{field.label}</span>
                    </label>
                  ) : (
                    <>
                      <span className="text-xs font-medium text-foreground">
                        {field.label}
                        {field.required && (
                          <span className="ml-0.5 text-destructive">*</span>
                        )}
                      </span>
                      <div className="h-8 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-muted-foreground">
                        {field.placeholder || FIELD_TYPE_META[field.type].label}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </FramePanel>
        </div>
      )}

      {/* Footer Navigation */}
      <FramePanel className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          {step > 1 ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            >
              <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
              <span>Previous</span>
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              render={<Link href="/settings/document-types" />}
            >
              <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
              <span>Cancel</span>
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {step < 3 ? (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
            >
              <span>Next step</span>
              <ArrowRightIcon aria-hidden="true" className="size-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={saving || !name.trim() || !code.trim()}
              onClick={() => void handleSave()}
            >
              <CheckIcon aria-hidden="true" className="size-3.5" />
              <span className="truncate">{m.saveActivate}</span>
            </Button>
          )}
        </div>
      </FramePanel>
    </main>
  );
}
