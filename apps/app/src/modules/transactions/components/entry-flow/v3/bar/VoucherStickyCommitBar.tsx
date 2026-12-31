"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { ChevronDownIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { formatInr } from "../../indian-states";

export interface VoucherStickyCommitBarProps {
  itemCount: number;
  taxableAmount: string;
  taxAmount: string;
  grandTotal: string;
  isSavingDraft?: boolean;
  isPosting?: boolean;
  disableSaveDraft?: boolean;
  showSaveDraft?: boolean;
  showPostOptions?: boolean;
  canPost?: boolean;
  primaryActionLabel?: string;
  postTooltip?: string;
  onSaveDraft?: () => void;
  onPost: (options?: {
    andPrint?: boolean;
    andSend?: boolean;
    andNew?: boolean;
  }) => void;
  className?: string;
}

/**
 * Single authoritative sticky bottom commit bar for Voucher Studio edit workspaces.
 * Shows live INR breakdown on the left and sole Save draft + Post split CTA on the right.
 */
export function VoucherStickyCommitBar({
  itemCount,
  taxableAmount,
  taxAmount,
  grandTotal,
  isSavingDraft = false,
  isPosting = false,
  disableSaveDraft = false,
  showSaveDraft = true,
  showPostOptions = true,
  canPost = true,
  primaryActionLabel = "Post Invoice",
  postTooltip = "Post voucher to books (Ctrl + Enter)",
  onSaveDraft,
  onPost,
  className,
}: VoucherStickyCommitBarProps) {
  return (
    <div
      role="region"
      aria-label="Voucher commit bar"
      className={cn(
        "sticky bottom-0 z-30 flex h-14 w-full shrink-0 items-center justify-between gap-3 border-t border-border bg-card/95 px-4 backdrop-blur-sm sm:px-6 voucher-no-print",
        className,
      )}
    >
      {/* Left: Live scannable financial breakdown */}
      <div className="flex min-w-0 items-center gap-2 overflow-hidden text-xs text-muted-foreground sm:gap-3">
        <span className="hidden shrink-0 tabular-nums sm:inline">
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </span>
        <span
          aria-hidden="true"
          className="hidden h-3.5 w-px shrink-0 bg-border sm:inline-block"
        />
        <span className="hidden shrink-0 tabular-nums md:inline">
          Taxable{" "}
          <strong className="font-medium text-foreground">
            {formatInr(taxableAmount)}
          </strong>
        </span>
        <span
          aria-hidden="true"
          className="hidden h-3.5 w-px shrink-0 bg-border md:inline-block"
        />
        <span className="hidden shrink-0 tabular-nums md:inline">
          GST{" "}
          <strong className="font-medium text-foreground">
            {formatInr(taxAmount)}
          </strong>
        </span>
        <span
          aria-hidden="true"
          className="hidden h-3.5 w-px shrink-0 bg-border md:inline-block"
        />
        <span className="inline-flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
          <span className="font-medium text-muted-foreground">Grand Total</span>
          <strong
            data-testid="sticky-bar-grand-total"
            className="text-base font-semibold tabular-nums text-foreground"
          >
            {formatInr(grandTotal)}
          </strong>
        </span>
      </div>

      {/* Right: Single authoritative commit actions */}
      <div className="flex shrink-0 items-center gap-2">
        {showSaveDraft && onSaveDraft && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            shape="control"
            loading={isSavingDraft}
            disabled={isSavingDraft || disableSaveDraft}
            onClick={onSaveDraft}
            className="whitespace-nowrap"
          >
            Save draft
          </Button>
        )}

        <div className="inline-flex items-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  shape="control"
                  loading={isPosting}
                  disabled={isPosting || !canPost}
                  onClick={() => onPost()}
                  className={cn(
                    "-mr-0.5 whitespace-nowrap",
                    showPostOptions && "rounded-s-control rounded-e-none",
                  )}
                  aria-label={primaryActionLabel}
                >
                  {primaryActionLabel}
                </Button>
              }
            />
            <TooltipPopup side="top">
              {canPost ? postTooltip : "Fix checklist issues to post"}
            </TooltipPopup>
          </Tooltip>

          {showPostOptions && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isPosting}
                    aria-label="More posting options"
                    className="rounded-e-control rounded-s-none border-s border-primary-foreground/20 px-2"
                  >
                    <ChevronDownIcon className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" side="top" className="w-48">
                <DropdownMenuItem
                  onClick={() => onPost({ andPrint: true })}
                  disabled={!canPost}
                >
                  Post &amp; Print PDF
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onPost({ andSend: true })}
                  disabled={!canPost}
                >
                  Post &amp; Share
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onPost({ andNew: true })}
                  disabled={!canPost}
                >
                  Post &amp; New
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  );
}
