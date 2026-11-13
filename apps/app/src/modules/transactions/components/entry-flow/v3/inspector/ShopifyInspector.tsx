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
  { id: "document", label: "Document", icon: FileTextIcon, shortcut: "Alt+1" },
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
        "flex h-full w-full max-w-full flex-col overflow-hidden bg-slate-50/70 dark:bg-zinc-950/70",
        className,
      )}
    >
      {/* Segmented Sticky Header (Shopify-Style 5-Tab Bar) */}
      <div className="sticky top-0 z-10 shrink-0 border-b border-slate-200/90 bg-white/90 p-2 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/90">
        <div
          role="tablist"
          aria-label="Document settings inspector tabs"
          className="grid grid-cols-5 gap-1 rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-950/80"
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
                  "flex h-8 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-0.5 text-[10px] font-medium transition-colors",
                  isSelected
                    ? "bg-white text-blue-600 shadow-2xs dark:bg-zinc-800 dark:text-blue-400"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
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
