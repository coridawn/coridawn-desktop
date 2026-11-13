"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  BuildingIcon,
  EyeIcon,
  FileTextIcon,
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
                Bal: {formatInr(selectedParty.balance)}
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

      {/* 3. Items Summary Card */}
      {blueprint.hasItems && (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Items ({items.length})
            </span>
            <span className="tabular-nums font-semibold text-zinc-800">
              {formatInr(totalAmount)}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {items.slice(0, 3).map((item, idx) => (
              <div key={idx} className="flex items-center justify-between py-2 text-xs">
                <span className="truncate font-medium text-zinc-700">
                  {item.description || `Item #${idx + 1}`}
                </span>
                <span className="tabular-nums text-zinc-900">
                  {item.quantity} × {formatInr(item.rate)}
                </span>
              </div>
            ))}
          </div>

          {items.length > 3 && (
            <span className="text-center text-[11px] text-zinc-500">
              +{items.length - 3} more items
            </span>
          )}
        </div>
      )}

      {/* 4. Total Amount Summary Card */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
        <span className="text-sm font-semibold text-zinc-700">Total Amount</span>
        <span className="tabular-nums text-xl font-bold text-zinc-900">
          {formatInr(totalAmount)}
        </span>
      </div>

      {/* 5. Mobile Sticky Bottom Action Bar */}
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
            className="h-9 px-3 text-xs"
          >
            Save Draft
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onPost}
            disabled={!canPost || isPosting}
            className="h-9 px-5 bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold"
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
