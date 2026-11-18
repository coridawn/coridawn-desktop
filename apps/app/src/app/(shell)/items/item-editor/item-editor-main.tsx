"use client";

import React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  SparklesIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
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

export function ItemEditorMain() {
  const { state, restoreDraft, discardDraft } = useItemEditor();
  const { activeTab, draftAvailable, saveError } = state;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col bg-background">
      {/* Unsaved draft banner if available */}
      {draftAvailable && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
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
              variant="outline"
              size="xs"
              onClick={discardDraft}
            >
              Discard
            </Button>
            <Button
              type="button"
              size="xs"
              onClick={restoreDraft}
            >
              Restore draft
            </Button>
          </div>
        </div>
      )}

      {/* Global save error banner if any */}
      {saveError && (
        <div className="flex items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          <TriangleAlertIcon className="size-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Main body: container-responsive layout with Form on Left and Guide Panel on Right (stacks when Indi panel opens) */}
      <div className="flex-1 px-4 py-4 @3xl/main:px-6 @5xl/main:px-13">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 @5xl/main:flex-row">
          {/* Main content area */}
          <main className="min-w-0 flex-1">
            {activeTab === "overview" && <OverviewTab />}
            {activeTab === "sales" && <SalesTab />}
            {activeTab === "purchasing" && <PurchasingTab />}
            {activeTab === "accounting" && <AccountingTab />}
            {activeTab === "inventory" && <InventoryTab />}
            {activeTab === "tax" && <TaxTab />}
            {activeTab === "variants" && <VariantsBomTab />}
            {activeTab === "compliance" && <ComplianceTab />}
            {activeTab === "additional" && <AdditionalTab />}
          </main>

          {/* Right Guide Panel: stays side-docked when container >= 1024px, docks cleanly below when Indi is open */}
          <div className="w-full shrink-0 @5xl/main:w-80">
            <div className="sticky top-6">
              <RightGuidePanel />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
