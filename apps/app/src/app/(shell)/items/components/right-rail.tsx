"use client";

import * as React from "react";
import {
  PlusIcon,
  XIcon,
  ChevronsUpDownIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";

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
    <div className={cn("space-y-4", className)}>
      {/* 1. Status Card (Shopify-authentic dropdown with explanations under each) */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-2 shadow-xs">
        <label className="text-xs font-semibold text-foreground block">Status</label>
        <Select value={status} onValueChange={(val) => onStatusChange(val as "active" | "draft" | "unlisted")}>
          <SelectTrigger className="w-full text-xs">
            <SelectValue placeholder="Select status" />
          </SelectTrigger>
          <SelectPopup className="w-72">
            <SelectItem value="active" className="text-xs py-2">
              <div>
                <span className="font-semibold text-foreground">Active</span>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Available for sales quotes, billing, POS, and storefronts.
                </p>
              </div>
            </SelectItem>
            <SelectItem value="draft" className="text-xs py-2">
              <div>
                <span className="font-semibold text-foreground">Draft</span>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Hidden from sales and invoices. Still being configured.
                </p>
              </div>
            </SelectItem>
            <SelectItem value="unlisted" className="text-xs py-2">
              <div>
                <span className="font-semibold text-foreground">Unlisted</span>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Accessible by direct SKU / catalog reference only.
                </p>
              </div>
            </SelectItem>
          </SelectPopup>
        </Select>
      </div>

      {/* 2. Publishing & Channels Card */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Sales Channels</span>
          <span className="text-[11px] text-primary font-medium">Manage</span>
        </div>
        <div className="space-y-1.5 text-xs text-text-secondary">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />
            <span className="text-foreground font-medium">Online Store & Invoicing</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />
            <span className="text-foreground font-medium">Point of Sale (POS)</span>
          </div>
        </div>
      </div>

      {/* 3. Product Organization Card (Category, Type, Vendor, Template as label-left, value-right) */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
        <h3 className="text-xs font-semibold text-foreground border-b border-border/80 pb-2">
          Product Organization
        </h3>

        {/* Category: Label-left, Value-right with Chevrons */}
        <div className="flex items-center justify-between gap-3 text-xs py-1">
          <span className="text-muted-foreground font-medium shrink-0">Category</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenCategoryPicker}
            className="flex items-center gap-1.5 text-foreground hover:text-primary max-w-[190px] truncate font-medium text-right h-7 px-2"
          >
            <span className="truncate">{category || "Uncategorized"}</span>
            <ChevronsUpDownIcon className="size-3 text-muted-foreground shrink-0" />
          </Button>
        </div>

        {/* Item Type: Stock, Service, Non-stock */}
        <div className="flex items-center justify-between gap-3 text-xs py-1">
          <span className="text-muted-foreground font-medium shrink-0">Type</span>
          <Select value={itemType} onValueChange={(val) => onItemTypeChange(val as "stock" | "service" | "non-stock")}>
            <SelectTrigger className="w-36 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="stock" className="text-xs">Stock Item</SelectItem>
              <SelectItem value="service" className="text-xs">Service</SelectItem>
              <SelectItem value="non-stock" className="text-xs">Non-stock Item</SelectItem>
            </SelectPopup>
          </Select>
        </div>

        {/* Vendor */}
        <div className="flex items-center justify-between gap-3 text-xs py-1">
          <span className="text-muted-foreground font-medium shrink-0">Vendor</span>
          <Select value={vendor} onValueChange={(val) => onVendorChange(val ?? "")}>
            <SelectTrigger className="w-36 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {vendorOptions.map((v) => (
                <SelectItem key={v} value={v} className="text-xs">
                  {v}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>

        {/* Invoice Template */}
        <div className="flex items-center justify-between gap-3 text-xs py-1">
          <span className="text-muted-foreground font-medium shrink-0">Template</span>
          <Select value={invoiceTemplate} onValueChange={(val) => onInvoiceTemplateChange(val ?? "")}>
            <SelectTrigger className="w-36 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="Standard Tax Invoice" className="text-xs">Standard Tax Invoice</SelectItem>
              <SelectItem value="Retail Thermal Receipt" className="text-xs">Retail Thermal Receipt</SelectItem>
              <SelectItem value="Export Bill of Supply" className="text-xs">Export Bill of Supply</SelectItem>
            </SelectPopup>
          </Select>
        </div>
      </div>

      {/* 4. Collections / Item Groups (Pill Chips with + Add) */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Collections</span>
          {!showCollectionInput && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowCollectionInput(true)}
              className="h-6 text-2xs text-primary gap-1 px-1.5"
            >
              <PlusIcon className="size-3" />
              <span>Add</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {collections.map((col) => (
            <span
              key={col}
              className="inline-flex items-center gap-1 rounded-full bg-surface-secondary border border-border px-2.5 py-0.5 text-xs text-foreground font-medium"
            >
              <span>{col}</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onRemoveCollection(col)}
                className="size-4 p-0 text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-2.5" />
              </Button>
            </span>
          ))}
        </div>

        {showCollectionInput && (
          <div className="flex items-center gap-1.5 pt-1">
            <Input
              value={newCollectionInput}
              onChange={(e) => setNewCollectionInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCollection();
                }
              }}
              placeholder="Collection name..."
              className="h-7 text-xs"
              autoFocus
            />
            <Button size="sm" onClick={handleAddCollection} className="h-7 px-2.5 text-xs">
              Add
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowCollectionInput(false)}
              className="size-7 text-muted-foreground"
            >
              <XIcon className="size-3" />
            </Button>
          </div>
        )}
      </div>

      {/* 5. Tags (Pill Chips with + Add) */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Tags</span>
          {!showTagInput && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowTagInput(true)}
              className="h-6 text-2xs text-primary gap-1 px-1.5"
            >
              <PlusIcon className="size-3" />
              <span>Add</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-muted/60 border border-border px-2.5 py-0.5 text-xs text-foreground font-medium"
            >
              <span>{tag}</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onRemoveTag(tag)}
                className="size-4 p-0 text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-2.5" />
              </Button>
            </span>
          ))}
        </div>

        {showTagInput && (
          <div className="flex items-center gap-1.5 pt-1">
            <Input
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddTag();
                }
              }}
              placeholder="Tag name..."
              className="h-7 text-xs"
              autoFocus
            />
            <Button size="sm" onClick={handleAddTag} className="h-7 px-2.5 text-xs">
              Add
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowTagInput(false)}
              className="size-7 text-muted-foreground"
            >
              <XIcon className="size-3" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
