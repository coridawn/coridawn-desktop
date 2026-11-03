"use client";

import * as React from "react";
import {
  SearchIcon,
  CheckIcon,
  PlusIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add optional master views"
        className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-4 shadow-2xl space-y-3 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <div>
            <h3 className="text-xs font-semibold text-foreground">Add or Remove Master Views</h3>
            <p className="text-2xs text-text-secondary">
              Personalize your workspace. Adding views expands tabs without losing any data.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="size-6 rounded-md hover:bg-surface-secondary text-text-secondary hover:text-foreground flex items-center justify-center cursor-pointer"
          >
            <XIcon className="size-3.5" />
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <SearchIcon className="size-3.5 absolute left-3 top-2.5 text-text-secondary pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search views (e.g. Variants, BOM, Accounting)..."
            autoFocus
            className="w-full h-8 pl-8 pr-3 text-xs bg-surface-secondary/70 border border-border rounded-lg text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Views List */}
        <div className="max-h-80 overflow-y-auto space-y-1 pr-1">
          {filteredViews.map((v) => {
            const isActive = activeViews.includes(v.id);
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onToggleView(v.id)}
                className={cn(
                  "w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3",
                  isActive
                    ? "bg-primary/5 border-primary/40 text-foreground"
                    : "border-border hover:bg-surface-secondary/70 text-foreground",
                )}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">{v.label}</span>
                    {isActive && (
                      <span className="rounded-full bg-primary/15 text-primary px-2 py-0.2 text-3xs font-semibold">
                        Added
                      </span>
                    )}
                  </div>
                  <p className="text-2xs text-text-secondary leading-tight truncate">
                    {v.description}
                  </p>
                </div>
                <div
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-lg border transition-all",
                    isActive
                      ? "bg-primary border-primary text-primary-foreground shadow-xs"
                      : "border-border bg-card text-text-secondary",
                  )}
                >
                  {isActive ? <CheckIcon className="size-3.5" /> : <PlusIcon className="size-3.5" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
