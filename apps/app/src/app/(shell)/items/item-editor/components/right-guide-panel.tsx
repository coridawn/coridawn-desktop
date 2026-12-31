"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CheckCircle2Icon,
  CircleDashed2Icon,
  CornerDownRightIcon,
} from "@coridawn/ui/components/ui/icons";
import type { ItemTabId } from "@coridawn/contracts";
import { useOptionalShell } from "@/components/shell/shell-context";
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
  const { state, dispatch } = useItemEditor();
  const { data, activeTab, activeGuideStepId } = state;
  const shell = useOptionalShell();
  const [showAllFields, setShowAllFields] = React.useState(false);

  const isCaPro = shell?.workspaceMode === "ca_pro";
  const advancedMode = Boolean(isCaPro || showAllFields);

  const isService = data.itemType === "service";

  // Calculate completion per step — only mark complete when user provides real data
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
        cardAnchorId: "card-pricing",
        parentId: "basic-details",
        isCompleted: gstTaxCompleted,
      },
      {
        id: "inventory-settings",
        label: "Inventory Settings",
        tabId: "inventory",
        isCompleted: Boolean(
          isService
            ? data.name?.trim()
            : data.reorderLevel || data.maxStockLevel,
        ),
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
        cardAnchorId: "card-units",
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

  const completedCount = steps.filter((s) => s.isCompleted).length;
  const totalCount = steps.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const [expanded, setExpanded] = React.useState(false);

  return (
    <div className="flex w-full flex-col gap-3">
      {/* Sleek compact readiness meter */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption font-medium text-foreground tabular-nums">
            {completedCount}/{totalCount} essentials ready
          </span>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-2 text-caption text-muted-foreground hover:text-foreground"
          >
            {expanded ? "Hide" : "Show"}
          </Button>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
          <div
            className="h-full rounded-full bg-success transition-[width] duration-normal ease-standard motion-reduce:transition-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Collapsible jump links */}
      {expanded && (
        <div className="flex w-full flex-col gap-0.5">
          {steps.map((step) => {
            const isSelected = selectedStepId === step.id;

            return (
              <Button
                key={step.id}
                onClick={() => handleStepClick(step)}
                variant="tertiary"
                size="sm"
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-2 text-left text-caption font-medium transition-colors outline-none [&>span]:w-full",
                  step.parentId && "pl-4",
                  isSelected && "bg-surface-secondary text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {step.parentId && (
                    <CornerDownRightIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  )}
                  <span
                    className={cn(
                      "truncate pr-2",
                      step.isCompleted && "text-muted-foreground",
                    )}
                  >
                    {step.label}
                  </span>
                </span>

                {step.isCompleted ? (
                  <CheckCircle2Icon
                    aria-hidden="true"
                    className="ml-auto size-5 shrink-0 text-success"
                  />
                ) : (
                  <CircleDashed2Icon
                    aria-hidden="true"
                    className="ml-auto size-5 shrink-0 text-muted-foreground"
                  />
                )}
              </Button>
            );
          })}
        </div>
      )}

      {!isCaPro && (
        <Button
          type="button"
          variant="tertiary"
          size="sm"
          onClick={() => setShowAllFields((prev) => !prev)}
          className="w-full justify-start px-2 text-caption text-muted-foreground hover:text-foreground"
        >
          {showAllFields
            ? "Hide advanced fields"
            : "Show all accounting & controlling fields"}
        </Button>
      )}
    </div>
  );
}
