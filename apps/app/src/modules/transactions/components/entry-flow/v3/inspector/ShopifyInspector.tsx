"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  FileTextIcon,
  CreditCardIcon,
  ScaleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { DocumentTab, type DocumentTabProps } from "./DocumentTab";
import { CollectTab, type CollectTabProps } from "./CollectTab";
import { BooksTab, type BooksTabProps } from "./BooksTab";
import type { RemindTabProps } from "./RemindTab";
import type { StyleTabProps } from "./StyleTab";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";

export type InspectorTabId = "books" | "document" | "collect";

const ALL_TAB_DEFS: readonly {
  id: InspectorTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut: string;
  salesOnly?: boolean;
}[] = [
  { id: "books", label: "Books & CPC", icon: ScaleIcon, shortcut: "Alt+1" },
  {
    id: "document",
    label: "Document",
    icon: FileTextIcon,
    shortcut: "Alt+2",
  },
  {
    id: "collect",
    label: "Collect",
    icon: CreditCardIcon,
    shortcut: "Alt+3",
    salesOnly: true,
  },
] as const;

const STORAGE_KEY = "isp_voucher_inspector_tab";

export interface ShopifyInspectorProps {
  flow: EntryFlow;
  documentProps: Omit<DocumentTabProps, "className">;
  collectProps: Omit<CollectTabProps, "className">;
  remindProps?: Omit<RemindTabProps, "className">;
  booksProps: Omit<BooksTabProps, "className">;
  styleProps?: Omit<StyleTabProps, "className">;
  className?: string;
}

export function ShopifyInspector({
  flow,
  documentProps,
  collectProps,
  booksProps,
  className,
}: ShopifyInspectorProps) {
  const isSalesFlow = flow.id === "sale";
  const tabDefs = React.useMemo(
    () => ALL_TAB_DEFS.filter((t) => !t.salesOnly || isSalesFlow),
    [isSalesFlow],
  );
  const [activeTab, setActiveTab] = React.useState<InspectorTabId>("books");

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "books" || saved === "document") {
        setActiveTab(saved);
      } else if (saved === "collect" && isSalesFlow) {
        setActiveTab("collect");
      } else {
        setActiveTab("books");
      }
    } catch {
      // Ignore localStorage errors (e.g. private browsing)
    }
  }, [isSalesFlow]);

  const effectiveTab: InspectorTabId =
    activeTab === "collect" && !isSalesFlow ? "books" : activeTab;

  const handleSelectTab = React.useCallback((tabId: InspectorTabId) => {
    setActiveTab(tabId);
    try {
      localStorage.setItem(STORAGE_KEY, tabId);
    } catch {
      // Ignore
    }
  }, []);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.key === "1") {
          e.preventDefault();
          handleSelectTab("books");
        } else if (e.key === "2") {
          e.preventDefault();
          handleSelectTab("document");
        } else if (e.key === "3" && isSalesFlow) {
          e.preventDefault();
          handleSelectTab("collect");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleSelectTab, isSalesFlow]);

  return (
    <div
      data-inspector-root="true"
      className={cn(
        "flex h-full w-full max-w-full flex-col overflow-hidden",
        className,
      )}
    >
      {/* Calm 2- or 3-Tab Contextual Inspector Header */}
      <div className="sticky top-0 z-10 shrink-0 border-b border-border/70">
        <div
          role="tablist"
          aria-label="Document settings inspector tabs"
          className={cn(
            "grid gap-1 p-2",
            tabDefs.length === 3 ? "grid-cols-3" : "grid-cols-2",
          )}
        >
          {tabDefs.map((tab) => {
            const Icon = tab.icon;
            const isSelected = effectiveTab === tab.id;

            return (
              <Button
                key={tab.id}
                type="button"
                role="tab"
                id={`inspector-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls={`inspector-panel-${tab.id}`}
                variant="tertiary"
                size="sm"
                onClick={() => handleSelectTab(tab.id)}
                title={`${tab.label} (${tab.shortcut})`}
                className={cn(
                  "flex min-w-0 items-center justify-center gap-1.5 rounded-control px-2 py-1.5 text-label font-medium whitespace-nowrap transition-colors",
                  isSelected
                    ? "bg-surface text-foreground shadow-container"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Tab Panel Content (Scrollable & Clipping-Proof) */}
      <div
        role="tabpanel"
        id={`inspector-panel-${effectiveTab}`}
        aria-labelledby={`inspector-tab-${effectiveTab}`}
        className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-3 flex flex-col gap-4"
      >
        {effectiveTab === "books" && <BooksTab {...booksProps} flow={flow} />}
        {effectiveTab === "document" && <DocumentTab {...documentProps} />}
        {effectiveTab === "collect" && isSalesFlow && (
          <CollectTab {...collectProps} />
        )}
      </div>
    </div>
  );
}
