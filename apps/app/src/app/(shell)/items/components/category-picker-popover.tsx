"use client";

import * as React from "react";
import {
  SearchIcon,
  ChevronRightIcon,
  CheckIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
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
    name: "Professional & IT Services",
    children: ["IT & Software Development", "Management Consulting", "Accounting & Audit", "Legal Advisory", "Logistics & GTA"],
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
  const [activeParent, setActiveParent] = React.useState<CategoryTreeItem | null>(null);

  if (!isOpen) return null;

  const filteredCategories = search.trim()
    ? OFFICIAL_CATEGORIES.filter((cat) => {
        const matchesParent = cat.name.toLowerCase().includes(search.toLowerCase());
        const matchesChild = cat.children?.some((ch) =>
          ch.toLowerCase().includes(search.toLowerCase()),
        );
        return matchesParent || matchesChild;
      })
    : OFFICIAL_CATEGORIES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search categories"
        className="relative w-full max-w-md rounded-2xl border border-border bg-card p-4 shadow-2xl space-y-3 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header & Search */}
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <h3 className="text-xs font-semibold text-foreground">Select Category</h3>
          <button
            type="button"
            onClick={onClose}
            className="size-6 rounded-md hover:bg-surface-secondary text-text-secondary hover:text-foreground flex items-center justify-center cursor-pointer"
          >
            <XIcon className="size-3.5" />
          </button>
        </div>

        {/* Search input with search icon */}
        <div className="relative">
          <SearchIcon className="size-3.5 absolute left-3 top-2.5 text-text-secondary pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setActiveParent(null);
            }}
            placeholder="Search categories..."
            autoFocus
            className="w-full h-8 pl-8 pr-3 text-xs bg-surface-secondary/70 border border-border rounded-lg text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Tree navigation / list */}
        <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
          {activeParent ? (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveParent(null)}
                className="w-full text-left px-2.5 py-1.5 text-2xs font-semibold text-primary hover:underline cursor-pointer flex items-center gap-1"
              >
                ← Back to all categories
              </button>
              <div className="px-2.5 py-1 text-2xs font-semibold uppercase tracking-wider text-text-secondary">
                {activeParent.name}
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelect(activeParent.name);
                  onClose();
                }}
                className={cn(
                  "w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer flex items-center justify-between transition-colors",
                  selectedCategory === activeParent.name
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-surface-secondary text-foreground",
                )}
              >
                <span>All {activeParent.name}</span>
                {selectedCategory === activeParent.name && <CheckIcon className="size-3" />}
              </button>
              {activeParent.children?.map((child) => (
                <button
                  key={child}
                  type="button"
                  onClick={() => {
                    onSelect(`${activeParent.name} > ${child}`);
                    onClose();
                  }}
                  className={cn(
                    "w-full text-left px-3 py-1.5 rounded-lg text-xs cursor-pointer flex items-center justify-between transition-colors",
                    selectedCategory === `${activeParent.name} > ${child}`
                      ? "bg-primary text-primary-foreground font-medium"
                      : "hover:bg-surface-secondary text-foreground",
                  )}
                >
                  <span>{child}</span>
                  {selectedCategory === `${activeParent.name} > ${child}` && (
                    <CheckIcon className="size-3" />
                  )}
                </button>
              ))}
            </div>
          ) : (
            filteredCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  if (cat.children && cat.children.length > 0) {
                    setActiveParent(cat);
                  } else {
                    onSelect(cat.name);
                    onClose();
                  }
                }}
                className={cn(
                  "w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer flex items-center justify-between transition-colors",
                  selectedCategory.startsWith(cat.name)
                    ? "bg-surface-secondary font-semibold text-foreground"
                    : "hover:bg-surface-secondary/70 text-foreground",
                )}
              >
                <span>{cat.name}</span>
                <ChevronRightIcon className="size-3 text-text-secondary" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
