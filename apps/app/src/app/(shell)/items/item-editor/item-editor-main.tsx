"use client";

import React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  SparklesIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { AssistantPanel } from "./components/assistant-panel";
import { EditorHeader } from "./components/editor-header";
import { OverviewTab } from "./components/overview-tab";
import { TabNavigation } from "./components/tab-navigation";
import { AccountingTab } from "./components/tabs/accounting-tab";
import { AdditionalTab } from "./components/tabs/additional-tab";
import { ComplianceTab } from "./components/tabs/compliance-tab";
import { InventoryTab } from "./components/tabs/inventory-tab";
import { PurchasingTab } from "./components/tabs/purchasing-tab";
import { SalesTab } from "./components/tabs/sales-tab";
import { TaxTab } from "./components/tabs/tax-tab";
import { VariantsBomTab } from "./components/tabs/variants-bom-tab";
import { useItemEditor } from "./context/item-context";

export function ItemEditorMain() {
  const { state, restoreDraft, discardDraft } = useItemEditor();
  const { activeTab, assistantOpen, draftAvailable, saveError } = state;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col bg-background">
      {/* Sticky top action bar */}
      <EditorHeader />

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
              size="sm"
              onClick={discardDraft}
              className="h-6 text-[11px]"
            >
              Discard
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={restoreDraft}
              className="h-6 text-[11px]"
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

      {/* Secondary horizontal tab navigation */}
      <TabNavigation />

      {/* Main body: 12-column responsive layout */}
      <div className="flex-1 p-4 lg:p-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 lg:flex-row">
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

          {/* Right assistant panel */}
          {assistantOpen && (
            <div className="w-full shrink-0 lg:w-80">
              <div className="sticky top-[7rem]">
                <AssistantPanel />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
