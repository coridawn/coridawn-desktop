"use client";

import * as React from "react";
import {
  PlusIcon,
  XIcon,
  ChevronsUpDownIcon,
  CircleDashedIcon,
  HelpCircleIcon,
  CheckCircleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

type ItemStatus = "active" | "draft" | "unlisted";
type ItemKind = "stock" | "service" | "non-stock";
type RailTab = "setup" | "organize";

export interface RailStep {
  id: string;
  label: string;
  done: boolean;
  /** Part of the optional "Advanced" group rather than the core checklist. */
  advanced?: boolean;
  hasAi?: boolean;
  hasError?: boolean;
}

export interface RailAdvancedView {
  id: string;
  label: string;
  enabled: boolean;
}

interface RightRailProps {
  // Mode
  mode?: "standard" | "advanced";

  // Setup checklist
  steps: RailStep[];
  activeStepId: string;
  onSelectStep: (id: string) => void;
  advancedViews: RailAdvancedView[];
  onToggleAdvancedView: (id: string) => void;

  // Organization
  status: ItemStatus;
  onStatusChange: (status: ItemStatus) => void;
  category: string;
  onOpenCategoryPicker: () => void;
  itemType: ItemKind;
  onItemTypeChange: (type: ItemKind) => void;
  vendor: string;
  onVendorChange: (vendor: string) => void;
  invoiceTemplate: string;
  onInvoiceTemplateChange: (template: string) => void;
  collections: string[];
  onAddCollection: (col: string) => void;
  onRemoveCollection: (col: string) => void;
  tags: string[];
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  vendorOptions: string[];

  // Save bar
  onSave: () => void;
  onSaveAndAddAnother: () => void;
  isPending?: boolean;
  isDirty?: boolean;

  className?: string;
}

/* -------------------------------------------------------------------------- */
/*  Small inline icons (no dependency on the shared icon set)                  */
/* -------------------------------------------------------------------------- */

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Shared class groups                                                        */
/* -------------------------------------------------------------------------- */

const focusRing =
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-blue-500/25";

/* -------------------------------------------------------------------------- */
/*  Building blocks                                                            */
/* -------------------------------------------------------------------------- */

function StepMarker({ done, hasError }: { done: boolean; hasError?: boolean }) {
  return (
    <div className="flex items-center justify-center size-4 aspect-square rounded-full">
      {done ? (
        <CheckCircleIcon weight="fill" className="text-success size-4.5" />
      ) : hasError ? (
        <HelpCircleIcon className="text-warning size-4" />
      ) : (
        <CircleDashedIcon className="text-muted-foreground size-4" />
      )}
    </div>
  );
}

function StepRow({
  step,
  active,
  onSelect,
}: {
  step: RailStep;
  active: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <li>
      <Button
        variant="ghost"
        id={`tab-${step.id}`}
        aria-controls={`panel-${step.id}`}
        aria-current={active ? "step" : undefined}
        onClick={() => onSelect(step.id)}
        className={cn(
          "flex h-9 w-full rounded-lg px-2 items-center text-left gap-2 text-sm font-medium",
          focusRing,
          active
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        )}
      >
        <StepMarker done={step.done} hasError={step.hasError} />
        <span className="flex-1 truncate">{step.label}</span>
        <span className="sr-only">
          {step.done ? "Completed" : "Not completed"}
        </span>
        {step.hasAi && (
          <span
            className="size-1.5 shrink-0 rounded-full bg-blue-600"
            title="Contains AI autofilled values"
          />
        )}
        {step.hasError && (
          <span
            className="size-1.5 shrink-0 rounded-full bg-destructive"
            title="Contains required fields"
          />
        )}
      </Button>
    </li>
  );
}

/** Label on the left, control on the right. */
function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 text-xs">
      <span className="shrink-0 font-medium text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

const selectTriggerClass = "h-8 w-44 text-xs";

/** Pill chips with an inline "+ Add" input (used for collections and tags). */
function ChipField({
  label,
  items,
  placeholder,
  onAdd,
  onRemove,
}: {
  label: string;
  items: string[];
  placeholder: string;
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  const [isAdding, setIsAdding] = React.useState(false);
  const [draft, setDraft] = React.useState("");

  const commit = () => {
    const value = draft.trim();
    if (!value || items.includes(value)) return;
    onAdd(value);
    setDraft("");
    setIsAdding(false);
  };

  const cancel = () => {
    setDraft("");
    setIsAdding(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          {label}
        </span>
        {!isAdding && (
          <Button
            onClick={() => setIsAdding(true)}
            className={cn(
              "flex h-6 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/8",
              focusRing,
            )}
          >
            <PlusIcon className="size-3" />
            Add
          </Button>
        )}
      </div>

      {items.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li
              key={item}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-muted/50 pl-2.5 pr-1 text-xs font-medium text-foreground"
            >
              <span className="max-w-32 truncate">{item}</span>
              <Button
                aria-label={`Remove ${item}`}
                onClick={() => onRemove(item)}
                className={cn(
                  "grid size-4 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground",
                  focusRing,
                )}
              >
                <XIcon className="size-2.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {isAdding && (
        <div className="flex items-center gap-1.5">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.stopPropagation();
                cancel();
              }
            }}
            placeholder={placeholder}
            aria-label={label}
            className="h-8 text-xs"
            autoFocus
          />
          <Button size="sm" onClick={commit} className="h-8 px-3 text-xs">
            Add
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cancel"
            onClick={cancel}
            className="size-8 text-muted-foreground"
          >
            <XIcon className="size-3" />
          </Button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Panels                                                                     */
/* -------------------------------------------------------------------------- */

function SetupPanel({
  steps,
  activeStepId,
  onSelectStep,
  advancedViews,
  onToggleAdvancedView,
  mode = "standard",
}: Pick<
  RightRailProps,
  | "steps"
  | "activeStepId"
  | "onSelectStep"
  | "advancedViews"
  | "onToggleAdvancedView"
  | "mode"
>) {
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const coreSteps = steps.filter((s) => !s.advanced);
  const extraSteps = steps.filter((s) => s.advanced);
  const enabledCount = advancedViews.filter((v) => v.enabled).length;

  return (
    <div className="space-y-3">
      <ul className="space-y-0.5">
        {coreSteps.map((step) => (
          <StepRow
            key={step.id}
            step={step}
            active={step.id === activeStepId}
            onSelect={onSelectStep}
          />
        ))}
      </ul>

      {mode === "advanced" && extraSteps.length > 0 && (
        <div className="space-y-1">
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/80">
            Advanced
          </p>
          <ul className="space-y-0.5">
            {extraSteps.map((step) => (
              <StepRow
                key={step.id}
                step={step}
                active={step.id === activeStepId}
                onSelect={onSelectStep}
              />
            ))}
          </ul>
        </div>
      )}

      {/* Accordion: optional features the user can switch on (visible in Advanced mode) */}
      {mode === "advanced" && (
        <div className="border-t border-border pt-2">
          <Button
            aria-expanded={advancedOpen}
            aria-controls="advanced-features"
            onClick={() => setAdvancedOpen((o) => !o)}
            className={cn(
              "flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted/60",
              focusRing,
            )}
          >
            <span>Advanced features</span>
            <span className="flex items-center gap-2 text-muted-foreground">
              <span className="text-xs font-normal">
                {enabledCount > 0 ? `${enabledCount} on` : "Optional"}
              </span>
              <ChevronDownIcon
                className={cn(
                  "size-4 transition-transform duration-200",
                  advancedOpen && "rotate-180",
                )}
              />
            </span>
          </Button>

          <div
            id="advanced-features"
            className={cn(
              "grid transition-[grid-template-rows] duration-200 ease-out",
              advancedOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="overflow-hidden">
              <div
                className={cn(
                  "grid grid-cols-2 gap-1.5 px-0.5 pb-1 pt-2",
                  !advancedOpen && "invisible",
                )}
              >
                {advancedViews.map((view) => (
                  <Button
                    key={view.id}
                    aria-pressed={view.enabled}
                    onClick={() => onToggleAdvancedView(view.id)}
                    className={cn(
                      "flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                      focusRing,
                      view.enabled
                        ? "border-foreground/70 bg-foreground/5 text-foreground"
                        : "border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    {view.enabled ? (
                      <CheckIcon className="size-3 shrink-0" />
                    ) : (
                      <PlusIcon className="size-3 shrink-0" />
                    )}
                    <span className="truncate">{view.label}</span>
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OrganizePanel({
  status,
  onStatusChange,
  category,
  onOpenCategoryPicker,
  itemType,
  onItemTypeChange,
  vendor,
  onVendorChange,
  invoiceTemplate,
  onInvoiceTemplateChange,
  collections,
  onAddCollection,
  onRemoveCollection,
  tags,
  onAddTag,
  onRemoveTag,
  vendorOptions,
}: Omit<
  RightRailProps,
  | "steps"
  | "activeStepId"
  | "onSelectStep"
  | "advancedViews"
  | "onToggleAdvancedView"
  | "onSave"
  | "onSaveAndAddAnother"
  | "isPending"
  | "isDirty"
  | "className"
>) {
  return (
    <div className="space-y-3">
      <div className="divide-y divide-border/70">
        <Row label="Status">
          <Select
            value={status}
            onValueChange={(val) => onStatusChange(val as ItemStatus)}
          >
            <SelectTrigger className={selectTriggerClass}>
              <SelectValue placeholder="Select status" />
            </SelectTrigger>
            <SelectPopup className="w-72">
              <SelectItem value="active" className="py-2 text-xs">
                <div>
                  <span className="font-semibold text-foreground">Active</span>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Available for sales quotes, billing, POS, and storefronts.
                  </p>
                </div>
              </SelectItem>
              <SelectItem value="draft" className="py-2 text-xs">
                <div>
                  <span className="font-semibold text-foreground">Draft</span>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Hidden from sales and invoices. Still being configured.
                  </p>
                </div>
              </SelectItem>
              <SelectItem value="unlisted" className="py-2 text-xs">
                <div>
                  <span className="font-semibold text-foreground">
                    Unlisted
                  </span>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Accessible by direct SKU / catalog reference only.
                  </p>
                </div>
              </SelectItem>
            </SelectPopup>
          </Select>
        </Row>

        <Row label="Category">
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenCategoryPicker}
            className="h-8 max-w-44 gap-1.5 px-2 text-xs font-medium text-foreground hover:text-primary"
          >
            <span className="truncate">{category || "Uncategorized"}</span>
            <ChevronsUpDownIcon className="size-3 shrink-0 text-muted-foreground" />
          </Button>
        </Row>

        <Row label="Type">
          <Select
            value={itemType}
            onValueChange={(val) => onItemTypeChange(val as ItemKind)}
          >
            <SelectTrigger className={selectTriggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="stock" className="text-xs">
                Stock Item
              </SelectItem>
              <SelectItem value="service" className="text-xs">
                Service
              </SelectItem>
              <SelectItem value="non-stock" className="text-xs">
                Non-stock Item
              </SelectItem>
            </SelectPopup>
          </Select>
        </Row>

        <Row label="Vendor">
          <Select
            value={vendor}
            onValueChange={(val) => onVendorChange(val ?? "")}
          >
            <SelectTrigger className={selectTriggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {vendorOptions.map((v) => (
                <SelectItem key={v} value={v} className="text-xs">
                  {v}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Row>

        <Row label="Template">
          <Select
            value={invoiceTemplate}
            onValueChange={(val) => onInvoiceTemplateChange(val ?? "")}
          >
            <SelectTrigger className={selectTriggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="Standard Tax Invoice" className="text-xs">
                Standard Tax Invoice
              </SelectItem>
              <SelectItem value="Retail Thermal Receipt" className="text-xs">
                Retail Thermal Receipt
              </SelectItem>
              <SelectItem value="Export Bill of Supply" className="text-xs">
                Export Bill of Supply
              </SelectItem>
            </SelectPopup>
          </Select>
        </Row>
      </div>

      <div className="space-y-4 border-t border-border pt-3">
        <ChipField
          label="Collections"
          items={collections}
          placeholder="Collection name..."
          onAdd={onAddCollection}
          onRemove={onRemoveCollection}
        />
        <ChipField
          label="Tags"
          items={tags}
          placeholder="Tag name..."
          onAdd={onAddTag}
          onRemove={onRemoveTag}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Right rail                                                                 */
/* -------------------------------------------------------------------------- */

const RAIL_TABS: { id: RailTab; label: string }[] = [
  { id: "setup", label: "Setup" },
  { id: "organize", label: "Organize" },
];

export function RightRail({
  mode = "standard",
  steps,
  activeStepId,
  onSelectStep,
  advancedViews,
  onToggleAdvancedView,
  onSave,
  onSaveAndAddAnother,
  isPending = false,
  isDirty = false,
  className,
  ...organize
}: RightRailProps) {
  const [tab, setTab] = React.useState<RailTab>("setup");

  const coreSteps = steps.filter((s) => !s.advanced);
  const doneCount = coreSteps.filter((s) => s.done).length;
  const percent = coreSteps.length
    ? Math.round((doneCount / coreSteps.length) * 100)
    : 0;

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs",
        className,
      )}
    >
      {/* Header + progress */}
      <div className="shrink-0 space-y-3 px-4 pb-3 pt-4">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-semibold text-foreground">Setup guide</h3>
          <span className="text-xs tabular-nums text-muted-foreground">
            {doneCount} of {coreSteps.length} complete
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={coreSteps.length}
          aria-valuenow={doneCount}
          className="h-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-foreground transition-[width] duration-300 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>

        {/* Segmented tabs */}
        <div
          role="tablist"
          aria-label="Item sidebar"
          className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5"
        >
          {RAIL_TABS.map(({ id, label }) => {
            const selected = tab === id;
            return (
              <Button
                key={id}
                role="tab"
                id={`rail-tab-${id}`}
                aria-selected={selected}
                aria-controls={`rail-panel-${id}`}
                onClick={() => setTab(id)}
                className={cn(
                  "h-7 rounded-md text-xs font-semibold transition-all",
                  focusRing,
                  selected
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Active panel (only scrolls as a fallback on very short viewports) */}
      <div
        role="tabpanel"
        id={`rail-panel-${tab}`}
        aria-labelledby={`rail-tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 scrollbar-none"
      >
        {tab === "setup" ? (
          <SetupPanel
            steps={steps}
            activeStepId={activeStepId}
            onSelectStep={onSelectStep}
            advancedViews={advancedViews}
            onToggleAdvancedView={onToggleAdvancedView}
            mode={mode}
          />
        ) : (
          <div className="px-1">
            <OrganizePanel {...organize} />
          </div>
        )}
      </div>

      {/* Pinned save bar */}
      <div className="shrink-0 space-y-2 border-t border-border bg-card p-3">
        <div className="flex gap-2">
          <Button
            variant="solid"
            onClick={onSave}
            disabled={isPending}
            className="h-9 flex-1 text-xs font-semibold"
          >
            {isPending ? "Saving…" : "Save item"}
          </Button>
          <Button
            variant="outline"
            onClick={onSaveAndAddAnother}
            disabled={isPending}
            className="h-9 flex-1 text-xs font-semibold"
          >
            Save &amp; add another
          </Button>
        </div>
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <span
            className={cn(
              "size-1.5 rounded-full",
              isDirty ? "bg-amber-500" : "bg-muted-foreground/40",
            )}
          />
          {isDirty ? "Unsaved changes" : "No changes"} · Ctrl S to save
        </p>
      </div>
    </div>
  );
}
