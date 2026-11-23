"use client";

import * as React from "react";
import type {
  EntryFlow,
  FlowLine,
} from "@indisoftpro/services/transactions/flows";
import {
  deleteEntryPresetAction,
  listEntryPresetsAction,
  saveEntryPresetAction,
  type EntryPresetRow,
} from "@/app/(shell)/vouchers/flow-actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import type { LineExtraMeta } from "./sections/items-section";
import type { InvoiceStyleConfig, LayoutTemplateId } from "./types";

export interface TemplatePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  flow: EntryFlow;
  styleConfig: InvoiceStyleConfig;
  onStyleConfigChange: (next: InvoiceStyleConfig) => void;
  currentItems: FlowLine[];
  currentLineMeta: Record<string, LineExtraMeta>;
  partyAccountId: string;
  taxInclusive: boolean;
  narration: string;
  terms: string;
  onApplyPreset: (
    preset: EntryPresetRow["payload"],
    mode: "replace" | "merge",
  ) => void;
}

const LAYOUT_TEMPLATES: ReadonlyArray<{
  id: LayoutTemplateId;
  name: string;
  badge: string;
  description: string;
}> = [
  {
    id: "modern-gst-a4",
    name: "Modern GST A4",
    badge: "Default",
    description:
      "FreshBooks-inspired borderless A4 invoice with clean inline fields and HSN summary.",
  },
  {
    id: "thermal-pos-80mm",
    name: "80mm Thermal POS Receipt",
    badge: "Counter POS",
    description:
      "Single-column 80mm roll layout optimised for counter thermal receipt printers.",
  },
  {
    id: "classic-tally-gst",
    name: "Classic Tally / Statutory GST Grid",
    badge: "GST Grid",
    description:
      "Bordered accounting grid with Seller/Buyer boxes, e-Way metadata, and declarations.",
  },
  {
    id: "minimal-service-proforma",
    name: "Minimalist Service / Proforma Quote",
    badge: "Services / SAC",
    description:
      "Editorial layout for consulting and agencies with Prepared For and Valid Until.",
  },
];

export function TemplatePickerDialog({
  open,
  onOpenChange,
  flow,
  styleConfig,
  onStyleConfigChange,
  currentItems,
  currentLineMeta,
  partyAccountId,
  taxInclusive,
  narration,
  terms,
  onApplyPreset,
}: TemplatePickerDialogProps) {
  const [activeTab, setActiveTab] = React.useState<
    "presets" | "layouts" | "save"
  >("presets");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [presets, setPresets] = React.useState<EntryPresetRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [pendingPreset, setPendingPreset] =
    React.useState<EntryPresetRow | null>(null);

  // Save new preset state
  const [presetName, setPresetName] = React.useState("");
  const [presetDesc, setPresetDesc] = React.useState("");
  const [pinPreset, setPinPreset] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listEntryPresetsAction(flow.id).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok) {
        setPresets(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [flow.id, open]);

  const hasNonBlankLines = React.useMemo(
    () =>
      currentItems.some(
        (l) => l.description.trim().length > 0 || Number(l.rate) > 0,
      ),
    [currentItems],
  );

  const filteredPresets = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        Boolean(p.description && p.description.toLowerCase().includes(q)),
    );
  }, [presets, searchQuery]);

  const handleSelectPreset = (preset: EntryPresetRow) => {
    if (hasNonBlankLines) {
      setPendingPreset(preset);
    } else {
      onApplyPreset(preset.payload, "replace");
      onOpenChange(false);
    }
  };

  const handleSaveCurrentAsPreset = async () => {
    if (!presetName.trim()) return;
    setSaving(true);
    setFeedback(null);

    const res = await saveEntryPresetAction({
      flowId: flow.id,
      name: presetName.trim(),
      description: presetDesc.trim() || null,
      isPinned: pinPreset,
      payload: {
        partyAccountId: partyAccountId || null,
        taxInclusive,
        narration,
        terms,
        templateId: styleConfig.templateId,
        lines: currentItems.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          rate: l.rate,
          discount: l.discount,
          stockItemId: l.stockItemId,
          taxRateId: l.taxRateId,
          hsnSac: currentLineMeta[l.key]?.hsnSac ?? "",
          unit: currentLineMeta[l.key]?.unit ?? "Nos",
        })),
      },
    });

    setSaving(false);
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }

    setPresets((prev) => [
      res.data,
      ...prev.filter((p) => p.id !== res.data.id),
    ]);
    setPresetName("");
    setPresetDesc("");
    setActiveTab("presets");
    setFeedback(`Saved preset "${res.data.name}".`);
  };

  const handleDeletePreset = async (id: string) => {
    const res = await deleteEntryPresetAction(id);
    if (res.ok) {
      setPresets((prev) => prev.filter((p) => p.id !== id));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Templates &amp; Entry Presets</DialogTitle>
          <DialogDescription>
            Apply a saved entry preset or switch the invoice print &amp; screen
            layout template.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant={activeTab === "presets" ? "secondary" : "tertiary"}
                size="sm"
                onClick={() => setActiveTab("presets")}
              >
                Entry Presets ({presets.length})
              </Button>
              <Button
                type="button"
                variant={activeTab === "layouts" ? "secondary" : "tertiary"}
                size="sm"
                onClick={() => setActiveTab("layouts")}
              >
                Document Layouts (4)
              </Button>
              <Button
                type="button"
                variant={activeTab === "save" ? "secondary" : "tertiary"}
                size="sm"
                onClick={() => setActiveTab("save")}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                <span>Save current as preset</span>
              </Button>
            </div>
            {feedback && <Badge variant="success-light">{feedback}</Badge>}
          </div>

          {/* Replace vs Merge confirmation bar when current form has lines */}
          {pendingPreset && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold text-foreground">
                  Apply preset &ldquo;{pendingPreset.name}&rdquo; to non-empty
                  entry?
                </span>
                <span className="text-muted-foreground">
                  Choose whether to replace existing line items or append the
                  preset rows.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onApplyPreset(pendingPreset.payload, "merge");
                    setPendingPreset(null);
                    onOpenChange(false);
                  }}
                >
                  Merge (Append rows)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onApplyPreset(pendingPreset.payload, "replace");
                    setPendingPreset(null);
                    onOpenChange(false);
                  }}
                >
                  Replace existing
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => setPendingPreset(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {activeTab === "presets" && (
            <div className="flex flex-col gap-3">
              <div className="relative">
                <SearchIcon
                  className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved presets by name or description…"
                  className="pl-8 text-xs"
                />
              </div>

              {loading ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  Loading saved presets…
                </div>
              ) : filteredPresets.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-solid border-border/70 bg-muted/15 py-8 text-center">
                  <SparklesIcon
                    className="size-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <div className="text-xs font-medium text-foreground">
                    No saved presets for {flow.noun} yet
                  </div>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    Fill in line items, GST rates, or standard terms on the
                    sheet and save them as a reusable 1-click preset.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveTab("save")}
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    <span>Save current entry as preset</span>
                  </Button>
                </div>
              ) : (
                <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1">
                  {filteredPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-card p-3"
                    >
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {preset.name}
                          </span>
                          {preset.isPinned && (
                            <Badge variant="info-light">Pinned</Badge>
                          )}
                          <Badge variant="secondary">
                            {preset.payload.lines.length} line(s)
                          </Badge>
                        </div>
                        {preset.description && (
                          <span className="text-xs text-muted-foreground">
                            {preset.description}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => handleSelectPreset(preset)}
                        >
                          Apply Preset
                        </Button>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          aria-label={`Delete preset ${preset.name}`}
                          onClick={() => handleDeletePreset(preset.id)}
                        >
                          <TrashIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "layouts" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {LAYOUT_TEMPLATES.map((tpl) => {
                const isSelected = styleConfig.templateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`flex flex-col justify-between gap-3 rounded-lg border p-3.5 ${
                      isSelected
                        ? "border-foreground bg-muted/30"
                        : "border-border/70 bg-card"
                    }`}
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {tpl.name}
                        </span>
                        <Badge
                          variant={isSelected ? "success-light" : "secondary"}
                        >
                          {isSelected ? "Active" : tpl.badge}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {tpl.description}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant={isSelected ? "secondary" : "secondary"}
                      size="sm"
                      onClick={() => {
                        onStyleConfigChange({
                          ...styleConfig,
                          templateId: tpl.id,
                          showUnitColumn: tpl.id !== "minimal",
                        });
                      }}
                    >
                      {isSelected ? "Selected Layout" : "Use this layout"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === "save" && (
            <div className="grid gap-3">
              <div className="grid gap-1">
                <Label htmlFor="preset-name" className="text-xs">
                  Preset Name *
                </Label>
                <Input
                  id="preset-name"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="e.g. Monthly Retainer + 18% IGST"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="preset-desc" className="text-xs">
                  Description (optional)
                </Label>
                <Input
                  id="preset-desc"
                  value={presetDesc}
                  onChange={(e) => setPresetDesc(e.target.value)}
                  placeholder="Saves current line items, GST rates, and terms"
                />
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={pinPreset}
                  onCheckedChange={(c) => setPinPreset(Boolean(c))}
                />
                <span>Pin this preset to the top of the list</span>
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  disabled={!presetName.trim() || saving}
                  onClick={handleSaveCurrentAsPreset}
                  loading={saving}
                >
                  Save Preset
                </Button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
