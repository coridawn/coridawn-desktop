"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  CurrencyInput,
  DateField,
  NumericInput,
} from "@coridawn/ui/components/patterns";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { ContextualSaveBar } from "@coridawn/ui/components/ui/contextual-save-bar";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardCollapsible,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import {
  FormPage,
  FormPageAside,
  FormPageGrid,
  FormPageHeader,
  FormPageMain,
} from "@coridawn/ui/components/ui/form-page";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { HierarchicalCombobox } from "@coridawn/ui/components/ui/hierarchical-combobox";
import { Input } from "@coridawn/ui/components/ui/input";
import { MultiSelect } from "@coridawn/ui/components/ui/multi-select";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { Toggle } from "@coridawn/ui/components/ui/toggle";
import { ToggleGroup } from "@coridawn/ui/components/ui/toggle-group";
import { HSN_CHOICES, STOCK_GROUP_TREE } from "./workbench-data";

type SaveBarMode = "clean" | "dirty" | "saving" | "saved" | "error";

export function WorkbenchFormsSection() {
  const [saveMode, setSaveMode] = React.useState<SaveBarMode>("dirty");
  const [itemName, setItemName] = React.useState(
    "Brass Diya Gift Box (Set of 4)",
  );
  const [groupId, setGroupId] = React.useState<string | null>("grp-decor");
  const [gstSlab, setGstSlab] = React.useState("12");
  const [sellingRate, setSellingRate] = React.useState<string | null>("640.00");
  const [reorderQty, setReorderQty] = React.useState<string | null>("40");
  const [openingDate, setOpeningDate] = React.useState("2026-04-01");
  const [notes, setNotes] = React.useState(
    "Packed in 4-piece velvet gift box; eligible for Diwali corporate gifting.",
  );
  const [trackBatch, setTrackBatch] = React.useState(true);
  const [isActive, setIsActive] = React.useState(true);
  const [valuationMethod, setValuationMethod] = React.useState<string[]>([
    "fifo",
  ]);
  const [selectedHsns, setSelectedHsns] = React.useState<string[]>([
    "83062990",
  ]);

  return (
    <div className="flex flex-col gap-6">
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>
                Polaris v2 FormPage + FormCard + ContextualSaveBar
              </FrameTitle>
              <FrameDescription>
                Two-column master layout with interactive ContextualSaveBar
                state switcher (Clean, Dirty, Saving, Saved, Error).
              </FrameDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["clean", "dirty", "saving", "saved", "error"] as const).map(
                (mode) => (
                  <Button
                    key={mode}
                    size="sm"
                    variant={saveMode === mode ? "primary" : "secondary"}
                    onClick={() => setSaveMode(mode)}
                  >
                    {mode}
                  </Button>
                ),
              )}
            </div>
          </div>
        </FrameHeader>
        <FramePanel className="bg-surface-secondary/50 p-3 sm:p-4">
          <FormPage className="px-0 py-0">
            <FormPageHeader
              title="Edit Stock Item"
              subtitle="SKU-AR-101 · Finished Goods"
              badge={<Badge variant="success-light">Active</Badge>}
              projectToTopBar={false}
              actions={
                <Button size="sm" variant="secondary">
                  Duplicate Item
                </Button>
              }
              primaryAction={
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setSaveMode("saved")}
                >
                  Save
                </Button>
              }
            />
            <FormPageGrid>
              <FormPageMain>
                <FormCard>
                  <FormCardHeader
                    title="Basic Details"
                    description="Canonical item name, stock group hierarchy, and notes."
                  />
                  <FormCardBody className="flex flex-col gap-4">
                    <Field>
                      <FieldLabel>Item Name</FieldLabel>
                      <Input
                        value={itemName}
                        onChange={(e) => {
                          setItemName(e.target.value);
                          setSaveMode("dirty");
                        }}
                      />
                      <FieldDescription>
                        Printed on tax invoices and e-Way bills.
                      </FieldDescription>
                    </Field>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field>
                        <FieldLabel>Stock Group</FieldLabel>
                        <HierarchicalCombobox
                          options={STOCK_GROUP_TREE}
                          value={groupId}
                          onValueChange={(nextId) => {
                            setGroupId(nextId);
                            setSaveMode("dirty");
                          }}
                          placeholder="Choose stock group…"
                        />
                      </Field>
                      <Field>
                        <FieldLabel>GST Rate Slab</FieldLabel>
                        <Select
                          value={gstSlab}
                          onValueChange={(v) => {
                            if (v) {
                              setGstSlab(v);
                              setSaveMode("dirty");
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value="0">0% Exempt</SelectItem>
                            <SelectItem value="5">5% GST</SelectItem>
                            <SelectItem value="12">12% GST</SelectItem>
                            <SelectItem value="18">18% GST</SelectItem>
                            <SelectItem value="28">28% GST</SelectItem>
                          </SelectPopup>
                        </Select>
                      </Field>
                    </div>

                    <Field>
                      <FieldLabel>Description / Packing Notes</FieldLabel>
                      <Textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => {
                          setNotes(e.target.value);
                          setSaveMode("dirty");
                        }}
                      />
                    </Field>
                  </FormCardBody>
                </FormCard>

                <FormCard>
                  <FormCardHeader
                    title="Pricing & Reorder"
                    description="Decimal-safe CurrencyInput, NumericInput, and DateField."
                  />
                  <FormCardBody className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field>
                      <FieldLabel>Selling Rate (INR)</FieldLabel>
                      <CurrencyInput
                        value={sellingRate}
                        onChange={(v) => {
                          setSellingRate(v);
                          setSaveMode("dirty");
                        }}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Reorder Level</FieldLabel>
                      <NumericInput
                        value={reorderQty}
                        onChange={(v) => {
                          setReorderQty(v);
                          setSaveMode("dirty");
                        }}
                        maxDecimals={0}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Opening Stock As Of</FieldLabel>
                      <DateField
                        value={openingDate}
                        onChange={(v) => {
                          setOpeningDate(v);
                          setSaveMode("dirty");
                        }}
                      />
                    </Field>
                  </FormCardBody>
                </FormCard>
              </FormPageMain>

              <FormPageAside>
                <FormCard>
                  <FormCardHeader title="Inventory Controls" />
                  <FormCardBody className="flex flex-col gap-3">
                    <label className="flex items-center justify-between gap-3 text-sm">
                      <span>Active in sales & purchases</span>
                      <Switch
                        checked={isActive}
                        onCheckedChange={setIsActive}
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={trackBatch}
                        onCheckedChange={(v) => setTrackBatch(Boolean(v))}
                      />
                      <span>Track batch & expiry dates</span>
                    </label>
                  </FormCardBody>
                </FormCard>

                <FormCardCollapsible
                  title="Valuation & HSN Tags"
                  description="Collapsible secondary card"
                  defaultOpen
                >
                  <div className="flex flex-col gap-3">
                    <Field>
                      <FieldLabel>Valuation Method</FieldLabel>
                      <ToggleGroup
                        value={valuationMethod}
                        onValueChange={(next) => {
                          if (next.length > 0) setValuationMethod(next);
                        }}
                      >
                        <Toggle value="fifo">FIFO</Toggle>
                        <Toggle value="weighted">Weighted Avg</Toggle>
                      </ToggleGroup>
                    </Field>
                    <Field>
                      <FieldLabel>Mapped HSN Codes</FieldLabel>
                      <MultiSelect
                        options={HSN_CHOICES}
                        value={selectedHsns}
                        onChange={setSelectedHsns}
                        placeholder="Select HSN…"
                      />
                    </Field>
                  </div>
                </FormCardCollapsible>
              </FormPageAside>
            </FormPageGrid>

            <ContextualSaveBar
              dirty={
                saveMode === "dirty" ||
                saveMode === "saving" ||
                saveMode === "error"
              }
              saving={saveMode === "saving"}
              justSaved={saveMode === "saved"}
              saveError={
                saveMode === "error"
                  ? "SKU-AR-101 conflicts with an archived item. Rename or restore."
                  : null
              }
              warnOnUnload={false}
              enableKeyboardShortcut={false}
              onSave={() => setSaveMode("saved")}
              onDiscard={() => setSaveMode("clean")}
            />
          </FormPage>
        </FramePanel>
      </Frame>

      <Frame>
        <FrameHeader>
          <FrameTitle>
            Input Validation States (Default, Disabled, Error)
          </FrameTitle>
          <FrameDescription>
            Reference states for text, currency, and select controls.
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field>
            <FieldLabel>Default with Helper</FieldLabel>
            <Input defaultValue="27AAACB1234F1Z5" />
            <FieldDescription>15-character GSTIN format.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel>Disabled Control</FieldLabel>
            <Input defaultValue="Bhiwandi Hub (Locked)" disabled />
            <FieldDescription>
              Locked after opening balance post.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel>Error State</FieldLabel>
            <Input defaultValue="8306" aria-invalid />
            <FieldError>HSN must be 6 or 8 digits for GST filing.</FieldError>
          </Field>
        </FramePanel>
      </Frame>
    </div>
  );
}
