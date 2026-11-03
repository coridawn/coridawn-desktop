"use client";

import * as React from "react";
import {
  SearchIcon,
  ChevronRightIcon,
  CheckIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface CategoryTreeItem {
  id: string;
  name: string;
  children?: string[];
}

export const OFFICIAL_CATEGORIES: CategoryTreeItem[] = [
  {
    id: "apparel",
    name: "Apparel & Accessories",
    children: ["Clothing", "Shoes & Footwear", "Jewelry & Watches", "Handbags & Wallets"],
  },
  {
    id: "electricals",
    name: "Electricals & Hardware",
    children: ["Wires & Cables", "Switches & Circuit Breakers", "Lighting & Fixtures", "Tools & Fasteners", "Pipes & Fittings"],
  },
  {
    id: "electronics",
    name: "Electronics & Computers",
    children: ["Smartphones & Accessories", "Computers & Laptops", "Monitors & Screens", "Audio & Video", "Power & Inverters"],
  },
  {
    id: "food",
    name: "Food, Beverages & FMCG",
    children: ["Grains & Cereals", "Packaged Foods & Biscuits", "Dairy & Oils", "Beverages & Water", "Personal Care & Soaps"],
  },
  {
    id: "furniture",
    name: "Furniture & Decor",
    children: ["Chairs & Seating", "Desks & Tables", "Shelving & Storage", "Office Furniture", "Home Decor"],
  },
  {
    id: "health",
    name: "Health & Pharma",
    children: ["Medicaments & Tablets", "Medical Supplies & PPE", "Vitamins & Supplements", "Diagnostics"],
  },
  {
    id: "office",
    name: "Office Supplies",
    children: ["Paper & Notebooks", "Cartons & Packaging", "Pens & Stationery", "Shipping Supplies"],
  },
  {
    id: "industrial",
    name: "Business & Industrial",
    children: ["Raw Materials & Steel Bars", "Machinery & Equipment", "Safety & Security", "Packaging & Containers"],
  },
  {
    id: "services",
    name: "Services & Consulting",
    children: ["IT & Software Development", "Accounting & Audit", "Legal & Statutory", "Logistics & Transport", "Maintenance & Repairs"],
  },
];

interface CategoryPickerPopoverProps {
  selectedCategory: string;
  onSelect: (category: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

export function CategoryPickerPopover({
  selectedCategory,
  onSelect,
  isOpen,
  onClose,
}: CategoryPickerPopoverProps) {
  const [search, setSearch] = React.useState("");
  const [activeParent, setActiveParent] = React.useState<CategoryTreeItem | null>(
    OFFICIAL_CATEGORIES[0] ?? null,
  );

  if (!isOpen) return null;

  const filteredCategories = OFFICIAL_CATEGORIES.filter((cat) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    if (cat.name.toLowerCase().includes(q)) return true;
    return cat.children?.some((child) => child.toLowerCase().includes(q));
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/20">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Select Product Category</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Standard commercial classification hierarchy for reporting and analytics.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label="Close category picker"
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        {/* Search Input */}
        <div className="border-b border-border px-4 py-2.5 bg-background">
          <div className="relative">
            <SearchIcon className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search all categories or sub-categories..."
              className="pl-9 h-9 text-xs"
              autoFocus
            />
          </div>
        </div>

        {/* 2-Pane Navigation */}
        <div className="grid grid-cols-2 divide-x divide-border overflow-y-auto min-h-[300px] max-h-[420px]">
          {/* Left: Parent Categories */}
          <div className="p-2 space-y-0.5">
            <span className="px-3 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Categories
            </span>
            {filteredCategories.map((cat) => {
              const isSelected = activeParent?.id === cat.id;
              return (
                <Button
                  key={cat.id}
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveParent(cat)}
                  className={cn(
                    "w-full justify-between px-3 h-8 text-xs font-medium rounded-lg transition-colors",
                    isSelected
                      ? "bg-primary/10 text-primary font-semibold hover:bg-primary/15"
                      : "text-foreground hover:bg-surface-secondary",
                  )}
                >
                  <span className="truncate">{cat.name}</span>
                  <ChevronRightIcon className="size-3.5 shrink-0 opacity-60" />
                </Button>
              );
            })}
          </div>

          {/* Right: Sub-categories / Specifics */}
          <div className="p-2 space-y-0.5 bg-muted/10">
            <span className="px-3 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Sub-categories
            </span>

            {activeParent && (
              <>
                {/* Option to select top-level itself */}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onSelect(activeParent.name);
                    onClose();
                  }}
                  className={cn(
                    "w-full justify-between px-3 h-8 text-xs font-semibold rounded-lg transition-colors border border-border/50 bg-card mb-2",
                    selectedCategory === activeParent.name && "border-primary text-primary",
                  )}
                >
                  <span>All {activeParent.name}</span>
                  {selectedCategory === activeParent.name && (
                    <CheckIcon className="size-3.5 text-primary shrink-0" />
                  )}
                </Button>

                {/* Sub items */}
                {activeParent.children?.map((sub) => {
                  const isCurrent = selectedCategory === sub;
                  return (
                    <Button
                      key={sub}
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onSelect(sub);
                        onClose();
                      }}
                      className={cn(
                        "w-full justify-between px-3 h-8 text-xs font-medium rounded-lg transition-colors",
                        isCurrent
                          ? "bg-primary/10 text-primary font-semibold hover:bg-primary/15"
                          : "text-foreground hover:bg-surface-secondary",
                      )}
                    >
                      <span className="truncate">{sub}</span>
                      {isCurrent && <CheckIcon className="size-3.5 text-primary shrink-0" />}
                    </Button>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-5 py-3 bg-muted/20 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            Current: <strong className="text-foreground">{selectedCategory}</strong>
          </span>
          <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
