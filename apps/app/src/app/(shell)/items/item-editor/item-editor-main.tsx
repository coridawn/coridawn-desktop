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
import { FormPage, FormPageHeader } from "@coridawn/ui/components/ui/form-page";
import {
  InspectorKeyValueRow,
  InspectorRail,
  InspectorSection,
} from "@coridawn/ui/components/ui/inspector-rail";
import {
  ChoiceCard,
  ChoiceCardGroup,
} from "@coridawn/ui/components/ui/progressive-well";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Label } from "@coridawn/ui/components/ui/label";
import { PackageIcon, SparklesIcon } from "@coridawn/ui/components/ui/icons";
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
import { MasterPickerCombobox } from "./components/master-picker-combobox";
import { useItemEditor } from "./context/item-context";
import {
  saveGodownAction,
  saveStockCategoryAction,
  saveStockGroupAction,
} from "../actions";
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
    missingMasters,
    skippedMissingKeys,
    toggleMissingMaster,
  } = useItemEditor();
  const { activeTab, draftAvailable, saveError, data, errors } = state;

  const suggestedGroupMaster = missingMasters.find(
    (m) => m.kind === "stock_group",
  );
  const suggestedGroupKey = suggestedGroupMaster
    ? `stock_group:${suggestedGroupMaster.name.toLowerCase()}`
    : null;
  const groupAutoCreateActive = Boolean(
    isNew &&
    data.itemType === "stock" &&
    !data.stockGroupId &&
    suggestedGroupMaster &&
    suggestedGroupKey &&
    !skippedMissingKeys.has(suggestedGroupKey),
  );

  const suggestedCategoryMaster = missingMasters.find(
    (m) => m.kind === "stock_category",
  );
  const suggestedCategoryKey = suggestedCategoryMaster
    ? `stock_category:${suggestedCategoryMaster.name.toLowerCase()}`
    : null;
  const categoryAutoCreateActive = Boolean(
    isNew &&
    data.itemType !== "service" &&
    !data.stockCategoryId &&
    suggestedCategoryMaster &&
    suggestedCategoryKey &&
    !skippedMissingKeys.has(suggestedCategoryKey),
  );

  const suggestedGodownMaster = missingMasters.find((m) => m.kind === "godown");
  const suggestedGodownKey = suggestedGodownMaster
    ? `godown:${suggestedGodownMaster.name.toLowerCase()}`
    : null;
  const godownAutoCreateActive = Boolean(
    isNew &&
    data.itemType === "stock" &&
    !data.defaultGodownId &&
    suggestedGodownMaster &&
    suggestedGodownKey &&
    !skippedMissingKeys.has(suggestedGodownKey),
  );

  const [groups, setGroups] = React.useState(bundle.groups);
  const [categories, setCategories] = React.useState(bundle.categories);
  const [godowns, setGodowns] = React.useState(bundle.godowns);

  React.useEffect(() => {
    setGroups(bundle.groups);
  }, [bundle.groups]);
  React.useEffect(() => {
    setCategories(bundle.categories);
  }, [bundle.categories]);
  React.useEffect(() => {
    setGodowns(bundle.godowns);
  }, [bundle.godowns]);

  const selectedUnit = bundle.units.find((u) => u.id === data.unitId);
  const directGodowns = React.useMemo(
    () => godowns.filter((g) => g.isActive && g.allowDirectStock !== false),
    [godowns],
  );

  const handleCreateStockGroup = React.useCallback(
    async (name: string, extra?: Record<string, string | number>) => {
      const parentId =
        extra?.parentId && String(extra.parentId).trim()
          ? String(extra.parentId)
          : null;
      const res = await saveStockGroupAction({ name, parentId });
      if (res.ok && res.data) {
        setGroups((prev) =>
          prev.some((g) => g.id === res.data.id) ? prev : [...prev, res.data],
        );
        dispatch({
          type: "SET_FIELD",
          field: "stockGroupId",
          value: res.data.id,
        });
        return res.data.id;
      }
      throw new Error(
        !res.ok && "error" in res && typeof res.error === "string"
          ? res.error
          : "Failed to create stock group",
      );
    },
    [dispatch],
  );

  const handleCreateCategory = React.useCallback(
    async (name: string, extra?: Record<string, string | number>) => {
      const parentId =
        extra?.parentId && String(extra.parentId).trim()
          ? String(extra.parentId)
          : null;
      const res = await saveStockCategoryAction({ name, parentId });
      if (res.ok && res.data) {
        setCategories((prev) =>
          prev.some((c) => c.id === res.data.id) ? prev : [...prev, res.data],
        );
        dispatch({
          type: "SET_FIELD",
          field: "stockCategoryId",
          value: res.data.id,
        });
        return res.data.id;
      }
      throw new Error(
        !res.ok && "error" in res && typeof res.error === "string"
          ? res.error
          : "Failed to create category",
      );
    },
    [dispatch],
  );

  const handleCreateGodown = React.useCallback(
    async (name: string, extra?: Record<string, string | number>) => {
      const parentId =
        extra?.parentId && String(extra.parentId).trim()
          ? String(extra.parentId)
          : null;
      const res = await saveGodownAction({
        name,
        parentId,
        allowDirectStock: true,
        isActive: true,
      });
      if (res.ok && res.data) {
        setGodowns((prev) =>
          prev.some((g) => g.id === res.data.id) ? prev : [...prev, res.data],
        );
        dispatch({
          type: "SET_FIELD",
          field: "defaultGodownId",
          value: res.data.id,
        });
        return res.data.id;
      }
      throw new Error(
        !res.ok && "error" in res && typeof res.error === "string"
          ? res.error
          : "Failed to create godown",
      );
    },
    [dispatch],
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

  const draftTimestamp = React.useMemo(() => {
    if (!draftAvailable) return null;
    return new Date(draftAvailable.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [draftAvailable]);

  return (
    <div className="flex min-h-0 flex-col bg-background">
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
              Auto-filled from barcode lookup. Review before saving.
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
          inlineActions={
            <ContextualSaveBar
              placement="inline"
              dirty={state.dirty}
              saving={state.isSaving}
              justSaved={justSaved}
              draftTimestamp={draftTimestamp}
              onRestoreDraft={draftAvailable ? restoreDraft : undefined}
              secondaryAction={
                isNew && state.dirty
                  ? {
                      label: "Save & new",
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
              message={isNew ? "Unsaved item" : m.formSystem.unsavedChanges}
              savedMessage={m.formSystem.saved}
              saveLabel={isNew ? "Save" : m.formSystem.save}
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
          }
        />

        <div className="@container w-full pl-4 sm:pl-6">
          <div className="grid grid-cols-1 gap-8 @[60rem]:grid-cols-[minmax(0,1fr)_20.5rem]">
            <div className="flex min-w-0 pt-4 flex-col gap-6">
              <ChoiceCardGroup columns={3} aria-label="Item type">
                <ChoiceCard
                  selected={data.itemType === "stock"}
                  onSelect={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "stock" })
                  }
                  media={
                    <Illustration
                      name="item-type-stock"
                      size="xs"
                      className="h-11 w-14"
                    />
                  }
                  title="Goods / Stock"
                  description="Tracked inventory"
                />
                <ChoiceCard
                  selected={data.itemType === "service"}
                  onSelect={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "service" })
                  }
                  media={
                    <Illustration
                      name="item-type-service"
                      size="xs"
                      className="h-11 w-14"
                    />
                  }
                  title="Service"
                  description="SAC & non-physical"
                />
                <ChoiceCard
                  selected={data.itemType === "non-stock"}
                  onSelect={() =>
                    dispatch({ type: "SET_ITEM_TYPE", itemType: "non-stock" })
                  }
                  media={
                    <Illustration
                      name="item-type-non-stock"
                      size="xs"
                      className="h-11 w-14"
                    />
                  }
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
                        aria-label="Status"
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
              </InspectorSection>

              <InspectorSection title="Product organization">
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="inspector-stock-group"
                      className="text-label font-medium text-foreground"
                    >
                      Stock group
                      {data.itemType === "stock" ? (
                        <span className="ml-0.5 text-destructive">*</span>
                      ) : null}
                    </Label>
                    <MasterPickerCombobox
                      id="inspector-stock-group"
                      label="Stock group"
                      size="sm"
                      className="w-full"
                      value={data.stockGroupId ?? null}
                      options={groups.map((g) => ({
                        id: g.id,
                        name: g.name,
                      }))}
                      placeholder="Select group"
                      searchPlaceholder="Search or add stock group…"
                      required={data.itemType === "stock"}
                      error={errors.stockGroupId}
                      pendingAutoCreate={
                        suggestedGroupMaster &&
                        suggestedGroupKey &&
                        data.itemType === "stock" &&
                        isNew
                          ? {
                              name: suggestedGroupMaster.name,
                              active: groupAutoCreateActive,
                              onDeactivate: () =>
                                toggleMissingMaster(suggestedGroupKey),
                            }
                          : undefined
                      }
                      onSelect={(id) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "stockGroupId",
                          value: id,
                        })
                      }
                      createTitle="Create stock group"
                      onCreate={handleCreateStockGroup}
                      createExtraFields={
                        groups.length > 0
                          ? [
                              {
                                key: "parentId",
                                label: "Parent group (optional)",
                                type: "select",
                                options: groups.map((g) => ({
                                  value: g.id,
                                  label: g.name,
                                })),
                              },
                            ]
                          : []
                      }
                    />
                    {errors.stockGroupId && !groupAutoCreateActive && (
                      <p className="text-xs font-medium text-destructive">
                        {errors.stockGroupId}
                      </p>
                    )}
                    {isNew &&
                      data.itemType === "stock" &&
                      !data.stockGroupId &&
                      suggestedGroupMaster &&
                      suggestedGroupKey &&
                      (groupAutoCreateActive ? (
                        <div className="flex items-start gap-1.5 text-caption leading-snug text-muted-foreground">
                          <SparklesIcon
                            className="mt-0.5 size-3.5 shrink-0 text-ai"
                            aria-hidden="true"
                          />
                          <span>
                            New group:{" "}
                            <strong className="font-medium text-foreground">
                              {suggestedGroupMaster.name}
                            </strong>{" "}
                            will be created automatically on save.{" "}
                            <Button
                              type="button"
                              variant="tertiary"
                              size="sm"
                              onClick={() =>
                                toggleMissingMaster(suggestedGroupKey)
                              }
                              className="h-auto px-1 py-0 text-caption font-medium text-primary hover:bg-transparent hover:underline"
                            >
                              Skip
                            </Button>
                          </span>
                        </div>
                      ) : (
                        <p className="text-caption leading-snug text-muted-foreground">
                          Auto-create skipped.{" "}
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onClick={() =>
                              toggleMissingMaster(suggestedGroupKey)
                            }
                            className="h-auto px-1 py-0 text-caption font-medium text-primary hover:bg-transparent hover:underline"
                          >
                            Use “{suggestedGroupMaster.name}”
                          </Button>
                        </p>
                      ))}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="inspector-stock-category"
                      className="text-label font-medium text-foreground"
                    >
                      Category
                    </Label>
                    <MasterPickerCombobox
                      id="inspector-stock-category"
                      label="Category"
                      size="sm"
                      className="w-full"
                      value={data.stockCategoryId ?? null}
                      options={categories.map((c) => ({
                        id: c.id,
                        name: c.name,
                      }))}
                      placeholder="None / General"
                      searchPlaceholder="Search or add category…"
                      pendingAutoCreate={
                        suggestedCategoryMaster &&
                        suggestedCategoryKey &&
                        data.itemType !== "service" &&
                        isNew
                          ? {
                              name: suggestedCategoryMaster.name,
                              active: categoryAutoCreateActive,
                              onDeactivate: () =>
                                toggleMissingMaster(suggestedCategoryKey),
                            }
                          : undefined
                      }
                      onSelect={(id) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "stockCategoryId",
                          value: id,
                        })
                      }
                      createTitle="Create category"
                      onCreate={handleCreateCategory}
                      createExtraFields={
                        categories.length > 0
                          ? [
                              {
                                key: "parentId",
                                label: "Parent category (optional)",
                                type: "select",
                                options: categories.map((c) => ({
                                  value: c.id,
                                  label: c.name,
                                })),
                              },
                            ]
                          : []
                      }
                    />
                    {isNew &&
                      data.itemType !== "service" &&
                      !data.stockCategoryId &&
                      suggestedCategoryMaster &&
                      suggestedCategoryKey &&
                      (categoryAutoCreateActive ? (
                        <div className="flex items-start gap-1.5 text-caption leading-snug text-muted-foreground">
                          <SparklesIcon
                            className="mt-0.5 size-3.5 shrink-0 text-ai"
                            aria-hidden="true"
                          />
                          <span>
                            New category:{" "}
                            <strong className="font-medium text-foreground">
                              {suggestedCategoryMaster.name}
                            </strong>{" "}
                            will be created automatically on save.{" "}
                            <Button
                              type="button"
                              variant="tertiary"
                              size="sm"
                              onClick={() =>
                                toggleMissingMaster(suggestedCategoryKey)
                              }
                              className="h-auto px-1 py-0 text-caption font-medium text-primary hover:bg-transparent hover:underline"
                            >
                              Skip
                            </Button>
                          </span>
                        </div>
                      ) : (
                        <p className="text-caption leading-snug text-muted-foreground">
                          Category auto-create skipped.{" "}
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onClick={() =>
                              toggleMissingMaster(suggestedCategoryKey)
                            }
                            className="h-auto px-1 py-0 text-caption font-medium text-primary hover:bg-transparent hover:underline"
                          >
                            Use “{suggestedCategoryMaster.name}”
                          </Button>
                        </p>
                      ))}
                  </div>

                  {data.itemType === "stock" && (
                    <div className="flex flex-col gap-1.5">
                      <Label
                        htmlFor="inspector-default-godown"
                        className="text-label font-medium text-foreground"
                      >
                        Default godown
                      </Label>
                      <MasterPickerCombobox
                        id="inspector-default-godown"
                        label="Godown"
                        size="sm"
                        className="w-full"
                        value={data.defaultGodownId ?? null}
                        options={directGodowns.map((g) => ({
                          id: g.id,
                          name: g.name,
                        }))}
                        placeholder="Main location"
                        searchPlaceholder="Search or add godown…"
                        pendingAutoCreate={
                          suggestedGodownMaster && suggestedGodownKey && isNew
                            ? {
                                name: suggestedGodownMaster.name,
                                active: godownAutoCreateActive,
                                onDeactivate: () =>
                                  toggleMissingMaster(suggestedGodownKey),
                              }
                            : undefined
                        }
                        onSelect={(id) =>
                          dispatch({
                            type: "SET_FIELD",
                            field: "defaultGodownId",
                            value: id,
                          })
                        }
                        createTitle="Create godown"
                        onCreate={handleCreateGodown}
                        createExtraFields={
                          godowns.length > 0
                            ? [
                                {
                                  key: "parentId",
                                  label: "Parent godown (optional)",
                                  type: "select",
                                  options: godowns.map((g) => ({
                                    value: g.id,
                                    label: g.name,
                                  })),
                                },
                              ]
                            : []
                        }
                      />
                      {isNew &&
                        !data.defaultGodownId &&
                        suggestedGodownMaster &&
                        suggestedGodownKey &&
                        godownAutoCreateActive && (
                          <p className="text-caption leading-snug text-muted-foreground">
                            New godown:{" "}
                            <strong className="font-medium text-foreground">
                              {suggestedGodownMaster.name}
                            </strong>{" "}
                            creates automatically on save.
                          </p>
                        )}
                    </div>
                  )}
                </div>
              </InspectorSection>

              <InspectorSection title="Summary">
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
