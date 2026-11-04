"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { useRouter } from "next/navigation";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Menu,
  MenuPopup,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  BookOpenIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { ItemTabId } from "@indisoftpro/contracts";
import { useItemEditor } from "../context/item-context";

interface StepItem {
  id: string;
  label: string;
  tabId: ItemTabId;
  cardAnchorId?: string;
  isCompleted: boolean;
  isAdvancedOnly?: boolean;
}

export function RightGuidePanel() {
  const router = useRouter();
  const { state, dispatch, saveForm } = useItemEditor();
  const { data, activeTab, isSaving } = state;

  const [advancedMode, setAdvancedMode] = React.useState(false);
  const [activeStepId, setActiveStepId] =
    React.useState<string>("basic-details");

  const isService = data.itemType === "service";

  // Calculate completion per step
  const steps: StepItem[] = React.useMemo(() => {
    const list: StepItem[] = [
      {
        id: "basic-details",
        label: "Basic Details",
        tabId: "overview",
        cardAnchorId: "card-identity",
        isCompleted: Boolean(data.name?.trim() && data.stockGroupId),
      },
      {
        id: "unit-of-measure",
        label: "Unit of Measure",
        tabId: "overview",
        cardAnchorId: "card-units",
        isCompleted: Boolean(data.unitId),
      },
      {
        id: "pricing",
        label: "Pricing",
        tabId: "overview",
        cardAnchorId: "card-pricing",
        isCompleted: Boolean(data.sellingPrice || data.buyingPrice),
      },
      {
        id: "gst-tax",
        label: "GST & Tax",
        tabId: "overview",
        cardAnchorId: "card-gst",
        isCompleted: Boolean(data.hsnSac && data.gstRate),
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

  React.useEffect(() => {
    // If active step doesn't match current activeTab, find a matching step
    const currentStep = steps.find((s) => s.id === activeStepId);
    if (!currentStep || currentStep.tabId !== activeTab) {
      const match = steps.find((s) => s.tabId === activeTab);
      if (match) {
        setActiveStepId(match.id);
      }
    }
  }, [activeTab, steps, activeStepId]);

  const handleStepClick = (step: StepItem) => {
    setActiveStepId(step.id);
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
    <aside className="w-full shrink-0 lg:w-80 flex flex-col gap-3">
      {/* Top Bar: Advanced Mode Switch matching image 1 */}
      <div className="flex items-center justify-end gap-2 text-xs font-medium text-foreground select-none pr-1">
        <span>Advanced mode</span>
        <Switch
          checked={advancedMode}
          onCheckedChange={setAdvancedMode}
          aria-label="Toggle advanced mode"
        />
      </div>

      {/* Guide Card matching image 1 */}
      <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
        {/* Header */}
        <div className="relative mb-3 flex items-center justify-between pb-2 border-b border-border/50">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-foreground">
              {advancedMode ? "Advanced Guide" : "Basic Guide"}
            </span>
          </div>

          <div className="flex size-7 items-center justify-center rounded-lg bg-sky-100 text-sky-600 dark:bg-sky-950/70 dark:text-sky-400">
            <BookOpenIcon className="size-4" />
          </div>
        </div>

        {/* Steps List */}
        <div className="flex flex-col gap-1">
          {steps.map((step) => {
            const isSelected = activeStepId === step.id;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => handleStepClick(step)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors outline-none",
                  isSelected
                    ? "bg-muted font-semibold text-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                <span className="truncate pr-2">{step.label}</span>

                {step.isCompleted ? (
                  <CheckCircleIcon className="size-4.5 shrink-0" />
                ) : (
                  <CircleDashedIcon className="size-4.5 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* Split Action Save Button matching image 1 */}
        <div className="mt-4 pt-3 border-t border-border/60">
          <div className="flex w-full items-center rounded-lg bg-foreground text-background shadow-sm overflow-hidden">
            <Button
              type="button"
              onClick={() => saveForm()}
              disabled={isSaving}
              className="flex-1 rounded-none border-0 bg-transparent text-background hover:bg-foreground/90 font-medium text-xs h-9 justify-center"
            >
              {isSaving ? "Saving..." : "Save & Publish"}
            </Button>

            <div className="h-5 w-px bg-background/20" />

            <Menu>
              <MenuTrigger
                className="flex h-9 w-9 items-center justify-center border-0 bg-transparent text-background hover:bg-foreground/90 outline-none cursor-pointer"
                aria-label="More save options"
              >
                <ChevronDownIcon className="size-4" />
              </MenuTrigger>
              <MenuPopup
                align="end"
                side="top"
                sideOffset={6}
                className="w-48 z-50"
              >
                <MenuItem onClick={() => saveForm()}>Save & Publish</MenuItem>
                <MenuItem onClick={() => saveForm({ stayOnPage: true })}>
                  Save as Draft
                </MenuItem>
                <MenuItem onClick={() => saveForm({ addAnother: true })}>
                  Save & Add Another
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  variant="destructive"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Discard changes and return to items list?",
                      )
                    ) {
                      router.push("/items");
                    }
                  }}
                >
                  Discard Changes
                </MenuItem>
              </MenuPopup>
            </Menu>
          </div>
        </div>
      </div>
    </aside>
  );
}
