"use client";

import * as React from "react";
import {
  SearchIcon,
  CheckIcon,
  PlusIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface OptionalViewDef {
  id: string;
  label: string;
  description: string;
  iconName?: string;
}

export const OPTIONAL_VIEWS: OptionalViewDef[] = [
  {
    id: "sales",
    label: "Sales",
    description: "Price lists, discounts, min/max sale quantities, and customer pricing",
  },
  {
    id: "purchasing",
    label: "Purchasing",
    description: "Preferred vendors, purchase cost, supplier lead time, and reorder MOQ",
  },
  {
    id: "accounting",
    label: "Accounting",
    description: "Valuation method (FIFO, Weighted Avg), COGS & Revenue ledger accounts",
  },
  {
    id: "stock-control",
    label: "Stock Control",
    description: "Batch tracking, serial numbers, expiry dates, and shelf-life monitoring",
  },
  {
    id: "variants",
    label: "Variants",
    description: "Size, color or material options, with per-variant prices and SKUs",
  },
  {
    id: "manufacturing",
    label: "Manufacturing",
    description: "Bill of Materials (BOM), component consumption, and scrap allowance",
  },
  {
    id: "compliance",
    label: "Compliance",
    description: "E-invoice & e-way bill applicability, country of origin, and import data",
  },
  {
    id: "identifiers",
    label: "Identifiers",
    description: "Barcodes, EAN/UPC, manufacturer part numbers (MPN), and brand",
  },
  {
    id: "attachments",
    label: "Attachments",
    description: "Technical spec sheets, compliance certificates, and safety documents",
  },
  {
    id: "custom-fields",
    label: "Custom Fields",
    description: "User-defined custom text, number, date, and dropdown attributes",
  },
  {
    id: "notes",
    label: "Notes & History",
    description: "Internal team notes and complete master modification audit trail",
  },
];

interface ViewPickerPopoverProps {
  activeViews: string[];
  onToggleView: (viewId: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

export function ViewPickerPopover({
  activeViews,
  onToggleView,
  isOpen,
  onClose,
}: ViewPickerPopoverProps) {
  const [search, setSearch] = React.useState("");

  if (!isOpen) return null;

  const filteredViews = OPTIONAL_VIEWS.filter(
    (v) =>
      v.label.toLowerCase().includes(search.toLowerCase()) ||
      v.description.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[80vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/20">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Add Optional Views</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Customize your item editor with specialized ERP views.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label="Close view picker"
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        {/* Search */}
        <div className="border-b border-border px-4 py-2.5 bg-background">
          <div className="relative">
            <SearchIcon className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search views (e.g. Sales, Accounting, Variants)..."
              className="pl-9 h-9 text-xs"
              autoFocus
            />
          </div>
        </div>

        {/* Views List */}
        <div className="p-2 overflow-y-auto space-y-1 max-h-[380px]">
          {filteredViews.map((view) => {
            const isActive = activeViews.includes(view.id);
            return (
              <Button
                key={view.id}
                variant="ghost"
                size="sm"
                onClick={() => onToggleView(view.id)}
                className={cn(
                  "w-full text-left p-3 h-auto justify-between rounded-lg border transition-all text-xs",
                  isActive
                    ? "border-primary/40 bg-primary/5 text-foreground hover:bg-primary/10"
                    : "border-transparent hover:bg-surface-secondary text-foreground",
                )}
              >
                <div className="space-y-0.5 min-w-0 pr-3">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">{view.label}</span>
                    {isActive && (
                      <span className="rounded bg-primary/20 text-primary px-1.5 py-0.2 text-[10px] font-medium">
                        Active tab
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground text-[11px] line-clamp-1">{view.description}</p>
                </div>

                <div className="shrink-0 flex items-center justify-center size-6 rounded-md border border-border bg-card">
                  {isActive ? (
                    <CheckIcon className="size-3.5 text-primary" />
                  ) : (
                    <PlusIcon className="size-3.5 text-muted-foreground" />
                  )}
                </div>
              </Button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="border-t border-border px-5 py-3 bg-muted/20 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            {activeViews.length} active optional views
          </span>
          <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
