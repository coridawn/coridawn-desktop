"use client";

import * as React from "react";
import {
  ChevronDownIcon,
  PlusIcon,
  XIcon,
  ChevronsUpDownIcon,
  StoreIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

const LayersIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>
);

interface RightRailProps {
  status: "active" | "draft" | "unlisted";
  onStatusChange: (status: "active" | "draft" | "unlisted") => void;
  category: string;
  onOpenCategoryPicker: () => void;
  itemType: "stock" | "service" | "non-stock";
  onItemTypeChange: (type: "stock" | "service" | "non-stock") => void;
  vendor: string;
  onVendorChange: (vendor: string) => void;
  invoiceTemplate: string;
  onInvoiceTemplateChange: (template: string) => void;
  collections: string[];
  onAddCollection: (col: string) => void;
  onRemoveCollection: (col: string) => void;
  tags: string[];
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  vendorOptions: string[];
  className?: string;
}

export function RightRail({
  status,
  onStatusChange,
  category,
  onOpenCategoryPicker,
  itemType,
  onItemTypeChange,
  vendor,
  onVendorChange,
  invoiceTemplate,
  onInvoiceTemplateChange,
  collections,
  onAddCollection,
  onRemoveCollection,
  tags,
  onAddTag,
  onRemoveTag,
  vendorOptions,
  className,
}: RightRailProps) {
  const [newTagInput, setNewTagInput] = React.useState("");
  const [showTagInput, setShowTagInput] = React.useState(false);
  const [newCollectionInput, setNewCollectionInput] = React.useState("");
  const [showCollectionInput, setShowCollectionInput] = React.useState(false);

  const handleAddTag = () => {
    const trimmed = newTagInput.trim();
    if (trimmed && !tags.includes(trimmed)) {
      onAddTag(trimmed);
      setNewTagInput("");
      setShowTagInput(false);
    }
  };

  const handleAddCollection = () => {
    const trimmed = newCollectionInput.trim();
    if (trimmed && !collections.includes(trimmed)) {
      onAddCollection(trimmed);
      setNewCollectionInput("");
      setShowCollectionInput(false);
    }
  };

  return (
    <aside className={cn("space-y-4", className)}>
      {/* 1. Status Section Card (matching Shopify reference) */}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-2xs">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground">Status</label>
          <div className="relative">
            <select
              aria-label="Item status"
              value={status}
              onChange={(e) => onStatusChange(e.target.value as any)}
              className="w-full h-9 rounded-lg border border-border bg-card px-3 pr-8 text-xs font-medium text-foreground appearance-none cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="unlisted">Unlisted</option>
            </select>
            <ChevronsUpDownIcon className="size-3.5 absolute right-2.5 top-2.5 text-text-secondary pointer-events-none" />
          </div>
          <p className="text-2xs text-text-secondary pt-0.5">
            {status === "active" && "Active: sells via all selected channels and invoices."}
            {status === "draft" && "Draft: not visible to sales staff or customers."}
            {status === "unlisted" && "Unlisted: accessible by direct link or manual voucher selection only."}
          </p>
        </div>

        <div className="pt-2 border-t border-border/80 space-y-2 text-xs">
          <div className="flex items-center justify-between text-text-secondary">
            <span>Publishing channels</span>
            <span className="font-medium text-foreground">All channels</span>
          </div>
          <div className="flex items-center justify-between text-text-secondary">
            <span>B2B catalogs</span>
            <span className="font-medium text-foreground">No catalogs</span>
          </div>
        </div>
      </div>

      {/* 2. Organization Card (label-left, value-right rhythm) */}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3.5 shadow-2xs">
        <h3 className="text-xs font-semibold text-foreground">Product Organization</h3>

        {/* Category: Label left, Select ↕ right */}
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-text-secondary shrink-0">Category</span>
          <button
            type="button"
            onClick={onOpenCategoryPicker}
            className="flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 transition-colors max-w-[180px] truncate cursor-pointer"
          >
            <span className="truncate">{category || "Select"}</span>
            <ChevronsUpDownIcon className="size-3.5 shrink-0 text-text-secondary" />
          </button>
        </div>

        {/* Type: Label left, Value right */}
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-text-secondary shrink-0">Type</span>
          <div className="relative">
            <select
              aria-label="Item type"
              value={itemType}
              onChange={(e) => onItemTypeChange(e.target.value as any)}
              className="text-xs font-semibold bg-transparent text-foreground border-0 pr-5 appearance-none cursor-pointer focus:outline-none text-right"
            >
              <option value="stock">Stock Item</option>
              <option value="service">Service</option>
              <option value="non-stock">Non-stock Item</option>
            </select>
            <ChevronsUpDownIcon className="size-3 absolute right-0 top-1 text-text-secondary pointer-events-none" />
          </div>
        </div>

        {/* Vendor: Label left, Value right */}
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-text-secondary shrink-0">Vendor</span>
          <div className="relative">
            <select
              aria-label="Vendor"
              value={vendor}
              onChange={(e) => onVendorChange(e.target.value)}
              className="text-xs font-semibold bg-transparent text-foreground border-0 pr-5 appearance-none cursor-pointer focus:outline-none text-right"
            >
              {vendorOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronsUpDownIcon className="size-3 absolute right-0 top-1 text-text-secondary pointer-events-none" />
          </div>
        </div>

        {/* Invoice template: Label left, Value right */}
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-text-secondary shrink-0">Theme template</span>
          <div className="relative">
            <select
              aria-label="Invoice template"
              value={invoiceTemplate}
              onChange={(e) => onInvoiceTemplateChange(e.target.value)}
              className="text-xs font-semibold bg-transparent text-foreground border-0 pr-5 appearance-none cursor-pointer focus:outline-none text-right"
            >
              <option value="standard">Default product</option>
              <option value="b2b">B2B Wholesale</option>
              <option value="tax_invoice">GST Tax Invoice</option>
              <option value="retail">Retail POS Slip</option>
            </select>
            <ChevronsUpDownIcon className="size-3 absolute right-0 top-1 text-text-secondary pointer-events-none" />
          </div>
        </div>

        <div className="h-px bg-border/80" />

        {/* Collections / Item groups */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-text-secondary">Collections</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {collections.map((col) => (
              <span
                key={col}
                className="inline-flex items-center gap-1 rounded-md bg-surface-secondary border border-border px-2 py-0.5 text-2xs font-medium text-foreground"
              >
                <span>{col}</span>
                <button
                  type="button"
                  title={`Remove collection ${col}`}
                  onClick={() => onRemoveCollection(col)}
                  className="size-3 text-text-secondary hover:text-foreground cursor-pointer"
                >
                  <XIcon className="size-2.5" />
                </button>
              </span>
            ))}
          </div>

          {showCollectionInput ? (
            <div className="flex items-center gap-1 pt-1">
              <input
                type="text"
                value={newCollectionInput}
                onChange={(e) => setNewCollectionInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddCollection()}
                placeholder="New collection name"
                autoFocus
                className="h-7 w-full px-2 text-xs bg-surface-secondary/70 border border-border rounded-md text-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCollection}
                className="h-7 px-2 bg-primary text-primary-foreground text-xs rounded-md font-medium cursor-pointer"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setShowCollectionInput(false)}
                className="h-7 px-1 text-xs text-text-secondary hover:text-foreground cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowCollectionInput(true)}
              className="inline-flex items-center gap-1 text-xs text-primary font-medium hover:underline cursor-pointer pt-0.5"
            >
              <PlusIcon className="size-3" />
              <span>Add collections</span>
            </button>
          )}
        </div>

        <div className="h-px bg-border/80" />

        {/* Tags */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-text-secondary">Tags</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-md bg-surface-secondary border border-border px-2 py-0.5 text-2xs font-medium text-foreground"
              >
                <span>{t}</span>
                <button
                  type="button"
                  title={`Remove tag ${t}`}
                  onClick={() => onRemoveTag(t)}
                  className="size-3 text-text-secondary hover:text-foreground cursor-pointer"
                >
                  <XIcon className="size-2.5" />
                </button>
              </span>
            ))}
          </div>

          {showTagInput ? (
            <div className="flex items-center gap-1 pt-1">
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddTag()}
                placeholder="Enter tag"
                autoFocus
                className="h-7 w-full px-2 text-xs bg-surface-secondary/70 border border-border rounded-md text-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="h-7 px-2 bg-primary text-primary-foreground text-xs rounded-md font-medium cursor-pointer"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setShowTagInput(false)}
                className="h-7 px-1 text-xs text-text-secondary hover:text-foreground cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowTagInput(true)}
              className="inline-flex items-center gap-1 text-xs text-primary font-medium hover:underline cursor-pointer pt-0.5"
            >
              <PlusIcon className="size-3" />
              <span>Add tags</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
