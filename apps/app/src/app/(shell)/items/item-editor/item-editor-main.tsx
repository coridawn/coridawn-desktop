"use client";

import React from "react";
import Decimal from "decimal.js";
import { getMessages, isLocale } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { ContextualSaveBar } from "@coridawn/ui/components/ui/contextual-save-bar";
import {
  FormPage,
  FormPageHeader,
} from "@coridawn/ui/components/ui/form-page";
import {
  InspectorKeyValueRow,
  InspectorRail,
  InspectorSection,
} from "@coridawn/ui/components/ui/inspector-rail";
import {
  ChoiceCard,
  ChoiceCardGroup,
} from "@coridawn/ui/components/ui/progressive-well";
import {
  BoxesIcon,
  FileTextIcon,
  PackageIcon,
} from "@coridawn/ui/components/ui/icons";
import { OverviewTab } from "./components/overview-tab";
import { AccountingTab } from "./components/tabs/accounting-tab";
import { AdditionalTab } from "./components/tabs/additional-tab";
import { ComplianceTab } from "./components/tabs/compliance-tab";
import { InventoryTab } from "./components/tabs/inventory-tab";
import { PurchasingTab } from "./components/tabs/purchasing-tab";
import { SalesTab } from "./components/tabs/sales-tab";
import { TaxTab } from "./components/tabs/tax-tab";
import { VariantsBomTab } from "./components/tabs/variants-bom-tab";
import { RightGuidePanel } from "./components/right-guide-panel";
import { useItemEditor } from "./context/item-context";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";

const ITEM_STATUSES = [
  { value: "active", label: "Active", tone: "success" as const },
  { value: "draft", label: "Draft", tone: "warning" as const },
  { value: "archived", label: "Archived", tone: "neutral" as const },
];

export function ItemEditorMain() {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale);
  const {
    state,
    dispatch,
    bundle,
    isNew,
    restoreDraft,
    discardDraft,
    saveForm,
    resetForm,
    justSaved,
    duplicateCheck,
    barcodeLookupLoading,
    barcodeAutofillBanner,
    dismissBarcodeAutofillBanner,
  } = useItemEditor();
  const { activeTab, draftAvailable, saveError, data } = state;

  const selectedUnit = bundle.units.find((u) => u.id === data.unitId);
  const selectedGroup = bundle.groups.find((g) => g.id === data.stockGroupId);
  const selectedCategory = bundle.categories.find(
    (c) => c.id === data.stockCategoryId,
  );
  const groupSelectItems = React.useMemo(() => {
    const items = bundle.groups.map((g) => ({
      value: g.id,
      label: g.name,
    }));
    if (
      data.stockGroupId &&
      !items.some((item) => item.value === data.stockGroupId)
    ) {
      items.push({
        value: data.stockGroupId,
        label: selectedGroup?.name || "Selected group",
      });
    }
    return items;
  }, [bundle.groups, data.stockGroupId, selectedGroup]);
  const categorySelectItems = React.useMemo(() => {
    const items = [
      { value: "__none__", label: "None / General" },
      ...bundle.categories.map((c) => ({
        value: c.id,
        label: c.name,
      })),
    ];
    if (
      data.stockCategoryId &&
      !items.some((item) => item.value === data.stockCategoryId)
    ) {
      items.push({
        value: data.stockCategoryId,
        label: selectedCategory?.name || "Selected category",
      });
    }
    return items;
  }, [bundle.categories, data.stockCategoryId, selectedCategory]);

  const marginSummary = React.useMemo(() => {
    try {
      const sell = data.sellingPrice ? new Decimal(data.sellingPrice) : null;
      const buy = data.buyingPrice ? new Decimal(data.buyingPrice) : null;
      if (!sell || !buy || sell.lte(0)) return null;
      const profit = sell.minus(buy);
      const pct = profit.div(sell).times(100);
      return {
        profit: profit.toFixed(2),
        pct: pct.toFixed(1),
        positive: profit.gte(0),
      };
    } catch {
      return null;
    }
  }, [data.sellingPrice, data.buyingPrice]);

  const draftTimestamp = React.useMemo(() => {
    if (!draftAvailable) return null;
    return new Date(draftAvailable.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [draftAvailable]);

  return (
    <div className="flex min-h-0 flex-col bg-background">
      <ContextualSaveBar
        dirty={state.dirty}
        saving={state.isSaving}
        justSaved={justSaved}
        draftTimestamp={draftTimestamp}
        onRestoreDraft={draftAvailable ? restoreDraft : undefined}
        secondaryAction={
          isNew && state.dirty
            ? {
                label: "Save & add another",
                onClick: () => saveForm({ addAnother: true }),
                disabled: !duplicateCheck.canSubmit,
              }
            : undefined
        }
        disabled={!duplicateCheck.canSubmit}
        disabledReason={
          duplicateCheck.hard.length > 0
            ? "Resolve duplicate match before saving."
            : undefined
        }
        message={
          isNew
            ? "Unsaved item"
            : m.formSystem.unsavedChanges
        }
        savedMessage={m.formSystem.saved}
        saveLabel={isNew ? "Save item" : m.formSystem.save}
        discardLabel={m.formSystem.discard}
        savingLabel={m.formSystem.saving}
        saveError={saveError}
        onSave={() => saveForm({ stayOnPage: !isNew })}
        onDiscard={() => {
          if (draftAvailable && !state.dirty) {
            discardDraft();
          } else {
            resetForm();
          }
        }}
      />

      {/* Auto-filled from barcode lookup banner */}
      {barcodeLookupLoading && (
        <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
          <Alert variant="info">
            <AlertDescription>
              Looking up barcode metadata and suggested HSN/UOM…
            </AlertDescription>
          </Alert>
        </div>
      )}
      {!barcodeLookupLoading && barcodeAutofillBanner.show && (
        <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
          <Alert variant="info">
            <AlertDescription>
              Auto-filled from barcode lookup — review before saving.
              {barcodeAutofillBanner.gs1Country
                ? ` (${barcodeAutofillBanner.gs1Country})`
                : ""}
            </AlertDescription>
            <AlertAction>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={dismissBarcodeAutofillBanner}
              >
                Dismiss
              </Button>
            </AlertAction>
          </Alert>
        </div>
      )}

      <FormPage>
        <FormPageHeader
          backHref="/items"
          backLabel="Items"
          parentIcon={
            <PackageIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          }
          title={data.name.trim() || (isNew ? "New item" : "Edit item")}
          subtitle={
            isNew
              ? "Configure identity, GST classification, units, and pricing."
              : "Update catalog details, alternate units, and statutory GST rules."
          }
        />

        <div className="@container w-full">
          <div className="grid grid-cols-1 gap-8 @[60rem]:grid-cols-[minmax(0,1fr)_20.5rem]">
            <div className="flex min-w-0 flex-col gap-6">
              <ChoiceCardGroup columns={3} aria-label="Item type">
                <ChoiceCard
                  selected={data.itemType === "stock"}
                  onSelect={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "stock" })
                  }
                  icon={<PackageIcon className="size-4" />}
                  title="Goods / Stock"
                  description="Tracked inventory"
                />
                <ChoiceCard
                  selected={data.itemType === "service"}
                  onSelect={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "service" })
                  }
                  icon={<FileTextIcon className="size-4" />}
                  title="Service"
                  description="SAC & non-physical"
                />
                <ChoiceCard
                  selected={data.itemType === "non-stock"}
                  onSelect={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "non-stock" })
                  }
                  icon={<BoxesIcon className="size-4" />}
                  title="Non-stock"
                  description="Consumable / charge"
                />
              </ChoiceCardGroup>

              {activeTab === "overview" && <OverviewTab />}
              {activeTab === "sales" && <SalesTab />}
              {activeTab === "purchasing" && <PurchasingTab />}
              {activeTab === "accounting" && <AccountingTab />}
              {activeTab === "inventory" && <InventoryTab />}
              {activeTab === "tax" && <TaxTab />}
              {activeTab === "variants" && <VariantsBomTab />}
              {activeTab === "compliance" && <ComplianceTab />}
              {activeTab === "additional" && <AdditionalTab />}
            </div>

            <InspectorRail>
              <InspectorSection title="Publishing">
                <InspectorKeyValueRow
                  label="Status"
                  control={
                    <Select
                      items={ITEM_STATUSES.map(({ value, label }) => ({
                        value,
                        label,
                      }))}
                      onValueChange={(value) => {
                        if (value) {
                          dispatch({
                            type: "SET_FIELD",
                            field: "status",
                            value,
                          });
                        }
                      }}
                      value={data.status}
                    >
                      <SelectTrigger
                        size="sm"
                        variant="pill"
                        dot={
                          ITEM_STATUSES.find(
                            (status) => status.value === data.status,
                          )?.tone
                        }
                        className="w-32"
                        id="item-status"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        {ITEM_STATUSES.map((status) => (
                          <SelectItem key={status.value} value={status.value}>
                            {status.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  }
                />
                <InspectorKeyValueRow
                  label="Stock group"
                  control={
                    bundle.groups.length > 0 ? (
                      <Select
                        items={groupSelectItems}
                        value={data.stockGroupId ?? ""}
                        onValueChange={(value) => {
                          dispatch({
                            type: "SET_FIELD",
                            field: "stockGroupId",
                            value: value || null,
                          });
                        }}
                      >
                        <SelectTrigger
                          size="sm"
                          className="w-40"
                          id="inspector-stock-group"
                          aria-label="Stock group"
                        >
                          <SelectValue placeholder="Select group" />
                        </SelectTrigger>
                        <SelectPopup>
                          {groupSelectItems.map((group) => (
                            <SelectItem key={group.value} value={group.value}>
                              {group.label}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    ) : (
                      <span className="truncate text-label text-muted-foreground">
                        {selectedGroup?.name ?? "—"}
                      </span>
                    )
                  }
                />
                <InspectorKeyValueRow
                  label="Category"
                  control={
                    bundle.categories.length > 0 ? (
                      <Select
                        items={categorySelectItems}
                        value={data.stockCategoryId ?? "__none__"}
                        onValueChange={(value) => {
                          dispatch({
                            type: "SET_FIELD",
                            field: "stockCategoryId",
                            value: !value || value === "__none__" ? null : value,
                          });
                        }}
                      >
                        <SelectTrigger
                          size="sm"
                          className="w-40"
                          id="inspector-stock-category"
                          aria-label="Category"
                        >
                          <SelectValue placeholder="None / General" />
                        </SelectTrigger>
                        <SelectPopup>
                          {categorySelectItems.map((category) => (
                            <SelectItem
                              key={category.value}
                              value={category.value}
                            >
                              {category.label}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    ) : (
                      <span className="truncate text-label text-muted-foreground">
                        {selectedCategory?.name ?? "—"}
                      </span>
                    )
                  }
                />
                <InspectorKeyValueRow
                  label="Base unit"
                  control={
                    <span className="text-label font-medium text-foreground">
                      {selectedUnit
                        ? selectedUnit.symbol || selectedUnit.name
                        : "—"}
                    </span>
                  }
                />
                <InspectorKeyValueRow
                  label="GST rate"
                  control={
                    <span className="text-label font-medium text-foreground tabular-nums">
                      {data.gstRate ? `${data.gstRate}%` : "—"}
                    </span>
                  }
                />
                {marginSummary ? (
                  <InspectorKeyValueRow
                    label="Gross margin"
                    control={
                      <Badge
                        variant={
                          marginSummary.positive
                            ? "success-light"
                            : "warning-light"
                        }
                      >
                        ₹{marginSummary.profit} ({marginSummary.pct}%)
                      </Badge>
                    }
                  />
                ) : null}
              </InspectorSection>

              <InspectorSection title="Setup readiness">
                <RightGuidePanel />
              </InspectorSection>
            </InspectorRail>
          </div>
        </div>
      </FormPage>
    </div>
  );
}
