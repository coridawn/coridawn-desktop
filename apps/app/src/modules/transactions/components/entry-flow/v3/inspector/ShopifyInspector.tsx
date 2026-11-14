"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  FileTextIcon,
  CreditCardIcon,
  AlarmClockIcon,
  ScaleIcon,
  PaletteIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { DocumentTab, type DocumentTabProps } from "./DocumentTab";
import { CollectTab, type CollectTabProps } from "./CollectTab";
import { RemindTab, type RemindTabProps } from "./RemindTab";
import { BooksTab, type BooksTabProps } from "./BooksTab";
import { StyleTab, type StyleTabProps } from "./StyleTab";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";

export type InspectorTabId = "document" | "collect" | "remind" | "books" | "style";

const TAB_DEFS: readonly {
  id: InspectorTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut: string;
}[] = [
  { id: "document", label: "Setup", icon: FileTextIcon, shortcut: "Alt+1" },
  { id: "collect", label: "Collect", icon: CreditCardIcon, shortcut: "Alt+2" },
  { id: "remind", label: "Remind", icon: AlarmClockIcon, shortcut: "Alt+3" },
  { id: "books", label: "Books", icon: ScaleIcon, shortcut: "Alt+4" },
  { id: "style", label: "Style", icon: PaletteIcon, shortcut: "Alt+5" },
] as const;

const STORAGE_KEY = "isp_voucher_inspector_tab";

export interface ShopifyInspectorProps {
  flow: EntryFlow;
  documentProps: Omit<DocumentTabProps, "className">;
  collectProps: Omit<CollectTabProps, "className">;
  remindProps: Omit<RemindTabProps, "className">;
  booksProps: Omit<BooksTabProps, "className">;
  styleProps: Omit<StyleTabProps, "className">;
  className?: string;
}

export function ShopifyInspector({
  flow: _flow,
  documentProps,
  collectProps,
  remindProps,
  booksProps,
  styleProps,
  className,
}: ShopifyInspectorProps) {
  const [activeTab, setActiveTab] = React.useState<InspectorTabId>("document");

  // Load persisted tab from localStorage
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (
        saved === "document" ||
        saved === "collect" ||
        saved === "remind" ||
        saved === "books" ||
        saved === "style"
      ) {
        setActiveTab(saved);
      }
    } catch {
      // Ignore localStorage errors (e.g. private browsing)
    }
  }, []);

  const handleSelectTab = (tabId: InspectorTabId) => {
    setActiveTab(tabId);
    try {
      localStorage.setItem(STORAGE_KEY, tabId);
    } catch {
      // Ignore
    }
  };

  // Keyboard shortcuts Alt+1 through Alt+5
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.key === "1") {
          e.preventDefault();
          handleSelectTab("document");
        } else if (e.key === "2") {
          e.preventDefault();
          handleSelectTab("collect");
        } else if (e.key === "3") {
          e.preventDefault();
          handleSelectTab("remind");
        } else if (e.key === "4") {
          e.preventDefault();
          handleSelectTab("books");
        } else if (e.key === "5") {
          e.preventDefault();
          handleSelectTab("style");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div
      data-inspector-root="true"
      className={cn(
        "flex h-full w-full max-w-full flex-col overflow-hidden bg-muted/70",
        className,
      )}
    >
      {/* Segmented Sticky Header (Shopify-Style 5-Tab Bar) */}
      <div className="sticky top-0 z-10 shrink-0 border-b border-border bg-surface/90 p-1.5 backdrop-blur-md">
        <div
          role="tablist"
          aria-label="Document settings inspector tabs"
          className="grid grid-cols-5 gap-0.5 rounded-lg border border-border bg-muted/80 p-0.5"
        >
          {TAB_DEFS.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;

            return (
              <Button
                key={tab.id}
                type="button"
                role="tab"
                id={`inspector-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls={`inspector-panel-${tab.id}`}
                variant="ghost"
                size="xs"
                onClick={() => handleSelectTab(tab.id)}
                title={`${tab.label} (${tab.shortcut})`}
                className={cn(
                  "flex h-9 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control px-1 py-1 text-caption font-medium transition-colors",
                  isSelected
                    ? "bg-surface text-info-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate max-w-full leading-none">{tab.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Tab Panel Content (Scrollable & Clipping-Proof) */}
      <div
        role="tabpanel"
        id={`inspector-panel-${activeTab}`}
        aria-labelledby={`inspector-tab-${activeTab}`}
        className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 space-y-4"
      >
        {activeTab === "document" && <DocumentTab {...documentProps} />}
        {activeTab === "collect" && <CollectTab {...collectProps} />}
        {activeTab === "remind" && <RemindTab {...remindProps} />}
        {activeTab === "books" && <BooksTab {...booksProps} />}
        {activeTab === "style" && <StyleTab {...styleProps} />}
      </div>
    </div>
  );
}
