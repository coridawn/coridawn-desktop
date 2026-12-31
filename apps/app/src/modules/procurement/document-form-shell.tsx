"use client";

import type * as React from "react";
import Link from "next/link";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import { ArrowLeftIcon, PrinterIcon } from "@coridawn/ui/components/ui/icons";

export interface DocumentFormTabDef {
  value: string;
  label: string;
  count?: number;
}

export interface DocumentFormShellProps {
  backHref: string;
  backLabel: string;
  documentNumber: string;
  statusLabel: string;
  statusVariant?:
    | "success-light"
    | "warning-light"
    | "info-light"
    | "destructive-light"
    | "secondary";
  badges?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  onPrintPreview?: () => void;
  printLabel?: string;
  onSaveDraft?: () => void;
  saveDraftLabel?: string;
  saveDraftDisabled?: boolean;
  primaryAction?: React.ReactNode;
  tabs: readonly DocumentFormTabDef[];
  activeTab: string;
  onTabChange: (tab: string) => void;
  alert?: React.ReactNode;
  stickyFooter?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Canonical shared shell for structured procurement & accounting document editors
 * (Purchase Order, Purchase Bill, GRN, Debit Note, Sales Order, Quotation).
 * Guarantees identical header anatomy, button order, underline tab bar, and spacing.
 */
export function DocumentFormShell({
  backHref,
  backLabel,
  documentNumber,
  statusLabel,
  statusVariant = "secondary",
  badges,
  secondaryActions,
  onPrintPreview,
  printLabel = "Print / Preview",
  onSaveDraft,
  saveDraftLabel = "Save draft",
  saveDraftDisabled = false,
  primaryAction,
  tabs,
  activeTab,
  onTabChange,
  alert,
  stickyFooter,
  children,
  className,
}: DocumentFormShellProps) {
  return (
    <div
      data-slot="document-form-shell"
      className={cn(
        "flex flex-col gap-4",
        stickyFooter ? "pb-0" : "pb-12",
        className,
      )}
    >
      <Tabs value={activeTab} onValueChange={onTabChange}>
        {/* Sticky Document Header, Action Bar & Underline Tab Bar */}
        <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-2.5 bg-frame-bg px-4 pt-3 sm:-mx-6 sm:px-6 print:static print:mx-0 print:px-0 print:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                shape="control"
                render={<Link href={backHref} />}
              >
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                {backLabel}
              </Button>
              <h1 className="text-sm font-semibold tabular-nums text-foreground">
                {documentNumber}
              </h1>
              <Badge variant={statusVariant}>{statusLabel}</Badge>
              {badges}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {secondaryActions}
              {onPrintPreview && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  shape="control"
                  onClick={onPrintPreview}
                >
                  <PrinterIcon className="size-4" aria-hidden="true" />
                  {printLabel}
                </Button>
              )}
              {!stickyFooter && onSaveDraft && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={saveDraftDisabled}
                  onClick={onSaveDraft}
                >
                  {saveDraftLabel}
                </Button>
              )}
              {!stickyFooter && primaryAction}
            </div>
          </div>

          {/* Canonical Underline Tab Bar with Live Line-Count Badges */}
          <TabsList
            variant="underline"
            className="w-full justify-start border-b border-border print:hidden"
          >
            {tabs.map((tab) => (
              <TabsTab key={tab.value} value={tab.value}>
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span className="ml-1.5 rounded-full bg-surface-secondary px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
                    {tab.count}
                  </span>
                )}
              </TabsTab>
            ))}
          </TabsList>
        </div>

        {alert}

        {children}
      </Tabs>
      {stickyFooter && (
        <div className="-mx-4 mt-2 sm:-mx-6 print:hidden">{stickyFooter}</div>
      )}
    </div>
  );
}
