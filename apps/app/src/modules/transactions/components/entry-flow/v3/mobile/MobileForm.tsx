"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  BuildingIcon,
  EyeIcon,
  FileTextIcon,
  PlusIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Dialog, DialogPopup, DialogHeader, DialogTitle } from "@indisoftpro/ui/components/ui/dialog";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../indian-states";
import type { VoucherBlueprint } from "../blueprints/types";

export interface MobileFormProps {
  blueprint: VoucherBlueprint;
  voucherNumber: string;
  date: string;
  parties: FlowAccount[];
  selectedPartyId: string;
  onSelectPartyId: (id: string) => void;
  items: FlowLine[];
  onLinesChange?: (items: FlowLine[]) => void;
  onAddItem?: () => void;
  onOpenItemsModal?: () => void;
  totalAmount: string;
  paperPreview?: React.ReactNode;
  onOpenPaperPreview?: () => void;
  onOpenSettings?: () => void;
  onPost: () => void;
  onSaveDraft: () => void;
  isPosting: boolean;
  canPost: boolean;
  className?: string;
}

export function MobileForm({
  blueprint,
  voucherNumber,
  date: _date,
  parties,
  selectedPartyId,
  onSelectPartyId: _onSelectPartyId,
  items,
  onLinesChange,
  onAddItem,
  totalAmount,
  paperPreview,
  onOpenPaperPreview,
  onOpenSettings,
  onPost,
  onSaveDraft,
  isPosting,
  canPost,
  className,
}: MobileFormProps) {
  const selectedParty = parties.find((p) => p.id === selectedPartyId);
  const [previewOpen, setPreviewOpen] = React.useState(false);

  const handlePreviewClick = () => {
    if (onOpenPaperPreview) {
      onOpenPaperPreview();
    }
    setPreviewOpen(true);
  };

  const handleAddItem = () => {
    if (onAddItem) {
      onAddItem();
      return;
    }
    if (onLinesChange) {
      const newLine: FlowLine = {
        key: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        accountId: selectedPartyId || "",
        description: "",
        quantity: "1",
        rate: "0.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: null,
      };
      onLinesChange([...items, newLine]);
    }
  };

  return (
    <div className={cn("flex flex-col gap-3 p-3 pb-24 text-xs", className)}>
      {/* 1. Header Card: Voucher Type & Document Series */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <FileTextIcon className="size-4" />
          </div>
          <div className="flex flex-col">
            <span className="font-semibold text-zinc-900">{blueprint.defaultTitle}</span>
            <span className="tabular-nums text-[11px] text-zinc-500">{voucherNumber}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenSettings && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenSettings}
              className="h-8 gap-1 text-xs text-zinc-700"
            >
              <SlidersIcon className="size-3.5" />
              <span>Settings</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePreviewClick}
            className="h-8 gap-1.5 text-xs text-blue-600"
          >
            <EyeIcon className="size-3.5" />
            <span>Preview</span>
          </Button>
        </div>
      </div>

      {/* 2. Party Card */}
      {blueprint.partyRole !== "none" && (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {blueprint.partyLabel}
            </span>
            {selectedParty && (
              <span className="tabular-nums text-[11px] text-zinc-500">
                Balance: {formatInr(selectedParty.balance)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <BuildingIcon className="size-4 text-zinc-400" />
            <span className="font-medium text-zinc-800">
              {selectedParty ? selectedParty.name : `Select ${blueprint.partyLabel.toLowerCase()}...`}
            </span>
          </div>
        </div>
      )}

      {/* 3. Items Summary & Entry Card */}
      {blueprint.hasItems && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Items ({items.length})
            </span>
            <span className="tabular-nums font-semibold text-zinc-800">
              {formatInr(totalAmount)}
            </span>
          </div>

          {items.length > 0 && (
            <div className="divide-y divide-slate-100">
              {items.map((item, idx) => {
                const lineAmount = (Number(item.quantity || "1") * Number(item.rate || "0")).toFixed(2);
                return (
                  <div key={item.key || idx} className="flex flex-col gap-1 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="truncate font-medium text-zinc-800">
                        {item.description || (item.accountId ? "Stock Item" : `Item #${idx + 1}`)}
                      </span>
                      <span className="tabular-nums font-semibold text-zinc-900">
                        {formatInr(lineAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span>
                        {item.quantity} × {formatInr(item.rate)}
                      </span>
                      {onLinesChange && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            const updated = items.filter((_, i) => i !== idx);
                            onLinesChange(updated);
                          }}
                          className="text-red-500 hover:text-red-700 text-[11px] h-6 p-1 font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                          aria-label={`Remove item ${idx + 1}`}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add Item Action Button (44px min tap target) */}
          <Button
            type="button"
            variant="outline"
            onClick={handleAddItem}
            className="h-11 min-h-[44px] w-full gap-2 border-dashed border-slate-300 text-xs font-semibold text-blue-600 dark:border-zinc-700 dark:text-blue-400"
          >
            <PlusIcon className="size-4" />
            <span>Add Item</span>
          </Button>
        </div>
      )}

      {/* 4. Total Amount Summary Card */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
        <span className="text-sm font-semibold text-zinc-700">Total Amount</span>
        <span className="tabular-nums text-xl font-bold text-zinc-900">
          {formatInr(totalAmount)}
        </span>
      </div>

      {/* 5. Mobile Sticky Bottom Action Bar (44px min tap target) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 p-3.5 backdrop-blur-md">
        <div className="flex flex-col min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400">Total Due</span>
          <span className="tabular-nums text-base font-bold text-zinc-900 truncate">
            {formatInr(totalAmount)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSaveDraft}
            className="h-11 min-h-[44px] min-w-[44px] px-3.5 text-xs font-medium"
          >
            Save Draft
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onPost}
            disabled={!canPost || isPosting}
            className="h-11 min-h-[44px] min-w-[88px] px-5 bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold"
          >
            {isPosting ? "Posting..." : "Post"}
          </Button>
        </div>
      </div>

      {/* Paper Preview Dialog */}
      {paperPreview && (
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogPopup className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4">
            <DialogHeader className="pb-3 border-b">
              <DialogTitle className="text-sm font-semibold">
                {blueprint.defaultTitle} Preview
              </DialogTitle>
            </DialogHeader>
            <div className="py-4 flex justify-center bg-slate-100 dark:bg-zinc-900 rounded-lg p-2 overflow-x-auto">
              <div className="scale-[0.6] sm:scale-75 origin-top">
                {paperPreview}
              </div>
            </div>
          </DialogPopup>
        </Dialog>
      )}
    </div>
  );
}
