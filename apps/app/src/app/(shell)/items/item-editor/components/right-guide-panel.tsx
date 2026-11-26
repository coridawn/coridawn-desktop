"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Menu,
  MenuPopup,
  MenuItem,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CircleDashed2Icon,
  CornerDownRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { ItemTabId } from "@indisoftpro/contracts";
import { useItemEditor } from "../context/item-context";

interface StepItem {
  id: string;
  label: string;
  tabId: ItemTabId;
  cardAnchorId?: string;
  parentId?: string;
  isCompleted: boolean;
  isAdvancedOnly?: boolean;
}

export function RightGuidePanel() {
  const { state, dispatch, saveForm, duplicateCheck } = useItemEditor();
  const { data, activeTab, activeGuideStepId, isSaving } = state;

  const [advancedMode, setAdvancedMode] = React.useState(false);

  const isService = data.itemType === "service";

  // Calculate completion per step
  const steps: StepItem[] = React.useMemo(() => {
    const unitOfMeasureCompleted = Boolean(data.unitId);
    const pricingCompleted = Boolean(data.sellingPrice || data.buyingPrice);
    const gstTaxCompleted = Boolean(data.hsnSac && data.gstRate);

    const list: StepItem[] = [
      {
        id: "basic-details",
        label: "Basic Details",
        tabId: "overview",
        cardAnchorId: "card-identity",
        isCompleted: Boolean(
          data.name?.trim() &&
          data.stockGroupId &&
          unitOfMeasureCompleted &&
          pricingCompleted &&
          gstTaxCompleted,
        ),
      },
      {
        id: "unit-of-measure",
        label: "Unit of Measure",
        tabId: "overview",
        cardAnchorId: "card-units",
        parentId: "basic-details",
        isCompleted: unitOfMeasureCompleted,
      },
      {
        id: "pricing",
        label: "Pricing",
        tabId: "overview",
        cardAnchorId: "card-pricing",
        parentId: "basic-details",
        isCompleted: pricingCompleted,
      },
      {
        id: "gst-tax",
        label: "GST & Tax",
        tabId: "overview",
        cardAnchorId: "card-gst",
        parentId: "basic-details",
        isCompleted: gstTaxCompleted,
      },
      {
        id: "inventory-settings",
        label: "Inventory Settings",
        tabId: "inventory",
        isCompleted: Boolean(isService || data.trackInventory !== undefined),
      },
      {
        id: "reorder-levels",
        label: "Reorder & Stock Levels",
        tabId: "inventory",
        isCompleted: Boolean(data.reorderLevel),
      },
      {
        id: "opening-balance",
        label: "Opening Balance",
        tabId: "overview",
        cardAnchorId: "card-pricing",
        isCompleted: (() => {
          try {
            return new Decimal(data.openingQuantity || "0").gt(0);
          } catch {
            return false;
          }
        })(),
      },
      {
        id: "ledger-mappings",
        label: "Ledger Mappings",
        tabId: "accounting",
        isCompleted: Boolean(data.incomeAccountId || data.expenseAccountId),
      },
      {
        id: "physical-details",
        label: "Physical Details",
        tabId: "compliance",
        isCompleted: Boolean(data.barcode || data.mpn || data.brand),
      },
      {
        id: "tags-flags",
        label: "Tags & Flags",
        tabId: "additional",
        isCompleted: Boolean(
          (data.tags && data.tags.length > 0) ||
          (data.attachments && data.attachments.length > 0),
        ),
      },
    ];

    if (advancedMode) {
      list.push(
        {
          id: "sales-tab",
          label: "Sales & Customers",
          tabId: "sales",
          isCompleted: Boolean(data.salespersonId || data.minSalesQty),
          isAdvancedOnly: true,
        },
        {
          id: "purchasing-tab",
          label: "Purchasing & Suppliers",
          tabId: "purchasing",
          isCompleted: Boolean(
            data.preferredSupplierId ||
            (data.suppliers && data.suppliers.length > 0),
          ),
          isAdvancedOnly: true,
        },
        {
          id: "variants-bom-tab",
          label: "Variants & BOM",
          tabId: "variants",
          isCompleted: Boolean(
            (data.variants && data.variants.length > 0) ||
            (data.bomComponents && data.bomComponents.length > 0),
          ),
          isAdvancedOnly: true,
        },
        {
          id: "compliance-tab",
          label: "Statutory Compliance",
          tabId: "compliance",
          isCompleted: Boolean(
            data.countryOfOrigin && data.eInvoiceApplicable !== undefined,
          ),
          isAdvancedOnly: true,
        },
        {
          id: "tax-tab",
          label: "Detailed Tax & ITC",
          tabId: "tax",
          isCompleted: Boolean(data.gstRate && data.taxability),
          isAdvancedOnly: true,
        },
      );
    }

    return list;
  }, [data, isService, advancedMode]);

  const activeStep = steps.find((step) => step.id === activeGuideStepId);
  const selectedStepId =
    activeStep?.tabId === activeTab
      ? activeGuideStepId
      : (steps.find((step) => step.tabId === activeTab)?.id ??
        activeGuideStepId);

  const handleStepClick = (step: StepItem) => {
    dispatch({ type: "SET_ACTIVE_GUIDE_STEP", stepId: step.id });
    if (activeTab !== step.tabId) {
      dispatch({ type: "SET_ACTIVE_TAB", tab: step.tabId });
    }

    if (step.cardAnchorId && step.tabId === "overview") {
      setTimeout(() => {
        const el = document.getElementById(step.cardAnchorId!);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    }
  };

  return (
    <aside className="w-full shrink-0 @5xl/main:w-80 x-mt-7.5 flex flex-col gap-3">
      <div className="space-y-1 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2 w-full">
          <span className="text-label text-muted-foreground">Status</span>

          <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium capitalize text-foreground">
            {data.status}
          </span>
        </div>
      </div>

      {/* Guide Card matching image 1 */}
      <div className="relative overflow-hidden rounded-2xl bg-card p-2 shadow">
        {/* Header */}
        <div className="relative mb-1 flex items-center justify-between py-1.5 px-2">
          <span className="font-semibold text-sm text-foreground">
            {advancedMode ? "Advanced Guide" : "Standard Guide"}
          </span>

          {/* Top Bar: Advanced Mode Switch matching image 1 */}
          <div className="flex items-center justify-end gap-2 text-xs font-medium text-foreground select-none pr-1">
            <span>Advanced mode</span>
            <Switch
              checked={advancedMode}
              onCheckedChange={setAdvancedMode}
              aria-label="Toggle advanced mode"
            />
          </div>
        </div>

        {/* Steps List */}
        <div className="flex flex-col gap-0.5 overflow-y-auto max-h-[calc(100vh-300px)] pr-1">
          {steps.map((step) => {
            const isSelected = selectedStepId === step.id;

            return (
              <Button
                key={step.id}
                onClick={() => handleStepClick(step)}
                variant="tertiary"
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-2 text-left text-label font-medium transition-colors outline-none",
                  step.parentId && "pl-4",
                  isSelected && "bg-muted",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {step.parentId && (
                    <CornerDownRightIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  )}
                  {step.isCompleted ? (
                    <del className="truncate text-muted-foreground pr-2">
                      {step.label}
                    </del>
                  ) : (
                    <span className="truncate pr-2">{step.label}</span>
                  )}
                </span>

                {step.isCompleted ? (
                  <CheckCircleIcon
                    weight="fill"
                    className="text-success size-5 shrink-0"
                  />
                ) : (
                  <CircleDashed2Icon className="size-5 text-muted-foreground shrink-0" />
                )}
              </Button>
            );
          })}
        </div>

        {/* Split Action Save Button matching image 1 */}
        <div className="mt-3">
          <div className="flex w-full items-center rounded-lg bg-foreground text-background shadow-(--p-shadow-100) overflow-hidden">
            <Button
              type="button"
              variant="tertiary"
              onClick={() => saveForm()}
              disabled={isSaving || !duplicateCheck.canSubmit}
              className="flex-1 rounded-none border-0 bg-transparent text-background hover:bg-foreground/90 font-medium text-xs h-9 justify-center"
              loading={isSaving}
            >
              Save & Publish
            </Button>

            <Menu>
              <MenuTrigger
                className="flex size-9 items-center justify-center border-0 bg-transparent text-background hover:bg-foreground/90 outline-none cursor-pointer"
                aria-label="More save options"
              >
                <ChevronDownIcon className="inset-0 size-4" />
              </MenuTrigger>
              <MenuPopup
                align="end"
                side="top"
                sideOffset={6}
                className="w-48 z-50"
              >
                <MenuItem onClick={() => saveForm({ stayOnPage: true })}>
                  Save as Draft
                </MenuItem>
                <MenuItem onClick={() => saveForm({ addAnother: true })}>
                  Save & Add Another
                </MenuItem>
              </MenuPopup>
            </Menu>
          </div>
        </div>
      </div>
    </aside>
  );
}
