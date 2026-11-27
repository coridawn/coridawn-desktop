"use client";

import React from "react";
import Decimal from "decimal.js";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ContextualSaveBar } from "@indisoftpro/ui/components/ui/contextual-save-bar";
import {
  FormCard,
  FormCardBody,
} from "@indisoftpro/ui/components/ui/form-card";
import {
  FormPage,
  FormPageAside,
  FormPageGrid,
  FormPageHeader,
  FormPageMain,
} from "@indisoftpro/ui/components/ui/form-page";
import { PackageIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@indisoftpro/ui/components/ui/segmented-control";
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
} from "@indisoftpro/ui/components/ui/select";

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
  } = useItemEditor();
  const { activeTab, draftAvailable, saveError, data } = state;

  const selectedUnit = bundle.units.find((u) => u.id === data.unitId);
  const selectedGroup = bundle.groups.find((g) => g.id === data.stockGroupId);
  const selectedCategory = bundle.categories.find(
    (c) => c.id === data.stockCategoryId,
  );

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

  return (
    <div className="flex min-h-0 flex-col bg-background">
      <ContextualSaveBar
        dirty={state.dirty}
        saving={state.isSaving}
        justSaved={justSaved}
        disabled={!duplicateCheck.canSubmit}
        disabledReason={
          duplicateCheck.hard.length > 0
            ? "Resolve duplicate match before saving."
            : undefined
        }
        message={m.formSystem.unsavedChanges}
        savedMessage={m.formSystem.saved}
        saveLabel={isNew ? "Save item" : m.formSystem.save}
        discardLabel={m.formSystem.discard}
        savingLabel={m.formSystem.saving}
        saveError={saveError}
        onSave={() => saveForm({ stayOnPage: !isNew })}
        onDiscard={resetForm}
      />

      {/* Unsaved draft recovery banner if available */}
      {draftAvailable && (
        <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
          <Alert variant="warning">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <SparklesIcon aria-hidden="true" className="size-4 shrink-0" />
                <span>
                  Unsaved draft from{" "}
                  <strong>
                    {new Date(draftAvailable.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </strong>{" "}
                  found for this item.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={discardDraft}
                >
                  {m.formSystem.discard}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={restoreDraft}
                >
                  Restore draft
                </Button>
              </div>
            </AlertDescription>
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
          badge={
            <Badge
              variant={
                data.itemType === "stock"
                  ? "info-light"
                  : data.itemType === "service"
                    ? "secondary"
                    : "neutral"
              }
              className="capitalize"
            >
              {data.itemType}
            </Badge>
          }
          metadata={
            <>
              {selectedGroup ? (
                <span>
                  Group: {selectedGroup.fullPath || selectedGroup.name}
                </span>
              ) : null}
              {selectedUnit ? (
                <span>
                  Base unit: {selectedUnit.symbol || selectedUnit.name}
                </span>
              ) : null}
              {data.gstRate ? <span>GST: {data.gstRate}%</span> : null}
            </>
          }
          actions={
            <>
              <SegmentedControl size="sm">
                <SegmentedControlItem
                  data-checked={data.itemType === "stock" ? "" : undefined}
                  onClick={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "stock" })
                  }
                >
                  Stock
                </SegmentedControlItem>
                <SegmentedControlItem
                  data-checked={data.itemType === "service" ? "" : undefined}
                  onClick={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "service" })
                  }
                >
                  Service
                </SegmentedControlItem>
                <SegmentedControlItem
                  data-checked={data.itemType === "non-stock" ? "" : undefined}
                  onClick={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "non-stock" })
                  }
                >
                  Non-stock
                </SegmentedControlItem>
              </SegmentedControl>
              {isNew ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={state.isSaving || !duplicateCheck.canSubmit}
                  onClick={() => void saveForm({ addAnother: true })}
                >
                  Save &amp; add another
                </Button>
              ) : null}
            </>
          }
          primaryAction={
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={state.isSaving}
              disabled={state.isSaving || !duplicateCheck.canSubmit}
              onClick={() => void saveForm()}
              data-testid="item-header-save"
            >
              {isNew ? "Save item" : m.formSystem.save}
            </Button>
          }
        />

        <FormPageGrid>
          <FormPageMain>
            {activeTab === "overview" && <OverviewTab />}
            {activeTab === "sales" && <SalesTab />}
            {activeTab === "purchasing" && <PurchasingTab />}
            {activeTab === "accounting" && <AccountingTab />}
            {activeTab === "inventory" && <InventoryTab />}
            {activeTab === "tax" && <TaxTab />}
            {activeTab === "variants" && <VariantsBomTab />}
            {activeTab === "compliance" && <ComplianceTab />}
            {activeTab === "additional" && <AdditionalTab />}
          </FormPageMain>

          <FormPageAside>
            <FormCard>
              <FormCardBody className="gap-3 shadow-none">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">Type</span>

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
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">Group</span>
                  <span className="truncate font-medium text-foreground">
                    {selectedGroup?.fullPath ||
                      selectedGroup?.name ||
                      "Not selected"}
                  </span>
                </div>
                {selectedCategory ? (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted-foreground">Category</span>
                    <span className="truncate font-medium text-foreground">
                      {selectedCategory.fullPath || selectedCategory.name}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2 text-sm tabular-nums">
                  <span className="text-muted-foreground">Alternate units</span>
                  <span className="font-medium text-foreground">
                    {data.unitConversions.length} configured
                  </span>
                </div>
                {marginSummary ? (
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-sm tabular-nums">
                    <span className="text-muted-foreground">Gross margin</span>
                    <Badge
                      variant={
                        marginSummary.positive
                          ? "success-light"
                          : "warning-light"
                      }
                    >
                      ₹{marginSummary.profit} ({marginSummary.pct}%)
                    </Badge>
                  </div>
                ) : null}
              </FormCardBody>
            </FormCard>

            <RightGuidePanel />
          </FormPageAside>
        </FormPageGrid>
      </FormPage>
    </div>
  );
}
