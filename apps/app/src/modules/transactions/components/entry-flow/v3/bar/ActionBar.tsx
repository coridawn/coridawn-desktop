"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import { Tooltip, TooltipTrigger, TooltipPopup } from "@indisoftpro/ui/components/ui/tooltip";
import {
  ChevronDownIcon,
  MoreHorizontalIcon,
  FileTextIcon,
  PrinterIcon,
  KeyIcon,
  ViewIcon,
  HelpCircleIcon,
  TrashIcon,
  Loader2Icon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { StatusPill } from "./StatusPill";
import { ReviewPopover, type ReviewIssue } from "./ReviewPopover";
import type { VoucherStatus } from "../tokens";

export type SaveStatus = "clean" | "saved" | "saving" | "dirty" | "error";

export interface ActionBarProps {
  title: string;
  status: VoucherStatus;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  reviewIssues: ReviewIssue[];
  isPosting: boolean;
  isSavingDraft: boolean;
  canPost: boolean;
  onSaveDraft: () => void;
  onPost: (options?: { andSend?: boolean; andNew?: boolean; andPrint?: boolean }) => void;
  onOpenTemplates?: () => void;
  onToggleFocusMode?: () => void;
  isFocusMode?: boolean;
  onToggleRail?: () => void;
  railCollapsed?: boolean;
  onReplayTour?: () => void;
  onOpenShortcuts?: () => void;
  onPrintPreview?: () => void;
  viewMode?: "paper" | "form";
  onViewModeChange?: (mode: "paper" | "form") => void;
  onDeleteDraft?: () => void;
  onChangeVoucherType?: () => void;
  className?: string;
}

export function ActionBar({
  title,
  status,
  saveStatus,
  lastSavedAt,
  reviewIssues,
  isPosting,
  isSavingDraft,
  canPost,
  onSaveDraft,
  onPost,
  onOpenTemplates,
  onToggleFocusMode,
  isFocusMode = false,
  onToggleRail,
  railCollapsed = false,
  onReplayTour,
  onOpenShortcuts,
  onPrintPreview,
  onDeleteDraft,
  onChangeVoucherType,
  viewMode = "paper",
  onViewModeChange,
  className,
}: ActionBarProps) {
  const [reviewOpen, setReviewOpen] = React.useState(false);

  const handlePostClick = () => {
    if (!canPost || reviewIssues.some((i) => i.type === "blocking")) {
      setReviewOpen(true);
    }
    onPost();
  };

  const saveStatusText = React.useMemo(() => {
    if (saveStatus === "saving") return "Saving...";
    if (saveStatus === "dirty") return "Unsaved changes";
    if (lastSavedAt) return `Saved ${lastSavedAt}`;
    return "Saved";
  }, [saveStatus, lastSavedAt]);

  return (
    <header
      role="banner"
      aria-label="Studio action bar"
      className={cn(
        "sticky top-0 z-40 flex h-14 w-full items-center justify-between border-b border-border bg-surface px-4 sm:px-6 shadow-2xs voucher-no-print",
        className,
      )}
    >
      {/* Left: Document title + Status Pill + Autosave status */}
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        <StatusPill status={status} />
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span
            className={cn(
              "size-1.5 rounded-full transition-colors",
              saveStatus === "saving" && "bg-warning animate-pulse",
              saveStatus === "dirty" && "bg-warning",
              saveStatus === "saved" && "bg-success",
              saveStatus === "error" && "bg-destructive",
            )}
          />
          <span className="tabular-nums text-caption">{saveStatusText}</span>
        </div>
      </div>

      {/* Right: View Toggle + Review Popover + Templates + More menu + Save Draft + Primary Post */}
      <div className="flex items-center gap-2">
        {onViewModeChange && (
          <div
            role="radiogroup"
            aria-label="Document view mode"
            className="hidden sm:inline-flex items-center rounded-lg border border-border bg-muted p-0.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onViewModeChange("paper")}
              className={cn(
                "h-7 gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                viewMode === "paper"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              aria-checked={viewMode === "paper"}
              role="radio"
            >
              <FileTextIcon className="size-3.5" />
              <span>Paper</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onViewModeChange("form")}
              className={cn(
                "h-7 gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                viewMode === "form"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              aria-checked={viewMode === "form"}
              role="radio"
            >
              <SlidersIcon className="size-3.5" />
              <span>Form</span>
            </Button>
          </div>
        )}

        <ReviewPopover
          issues={reviewIssues}
          open={reviewOpen}
          onOpenChange={setReviewOpen}
        />

        {onOpenTemplates && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenTemplates}
            className="h-8 gap-1.5 rounded-lg px-2.5 text-xs font-medium text-foreground hover:text-muted-foreground"
          >
            <FileTextIcon className="size-3.5" />
            <span>Templates</span>
          </Button>
        )}

        {/* Action Bar More Menu (⋯) */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                aria-label="More voucher actions"
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            {onToggleRail && (
              <DropdownMenuItem onClick={onToggleRail}>
                <span>{railCollapsed ? "Expand settings rail" : "Collapse settings rail"}</span>
              </DropdownMenuItem>
            )}
            {onToggleFocusMode && (
              <DropdownMenuItem onClick={onToggleFocusMode}>
                <ViewIcon className="mr-2 size-4" />
                <span>{isFocusMode ? "Exit focus mode" : "Focus mode (F)"}</span>
              </DropdownMenuItem>
            )}
            {onChangeVoucherType && (
              <DropdownMenuItem onClick={onChangeVoucherType}>
                <span>Change voucher type</span>
              </DropdownMenuItem>
            )}
            {onPrintPreview && (
              <DropdownMenuItem onClick={onPrintPreview}>
                <PrinterIcon className="mr-2 size-4" />
                <span>Print preview (Ctrl P)</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {onOpenShortcuts && (
              <DropdownMenuItem onClick={onOpenShortcuts}>
                <KeyIcon className="mr-2 size-4" />
                <span>Shortcuts (?)</span>
              </DropdownMenuItem>
            )}
            {onReplayTour && (
              <DropdownMenuItem onClick={onReplayTour}>
                <HelpCircleIcon className="mr-2 size-4" />
                <span>Replay guided tour</span>
              </DropdownMenuItem>
            )}
            {onDeleteDraft && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onDeleteDraft}
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                >
                  <TrashIcon className="mr-2 size-4" />
                  <span>Delete draft</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="mx-1 h-4 w-px bg-border" />

        {/* Save Draft Secondary Action */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onSaveDraft}
          disabled={isSavingDraft}
          className="min-h-[44px] sm:min-h-0 sm:h-8 h-11 min-w-[44px] rounded-lg px-3 text-xs font-medium text-foreground hover:bg-muted"
        >
          {isSavingDraft ? (
            <>
              <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <span>Save draft</span>
          )}
        </Button>

        {/* Primary Post Action — Unified segmented button with no stray seams (D18) */}
        <div className="inline-flex min-h-[44px] sm:min-h-0 items-stretch -space-x-px rounded-lg overflow-hidden shadow-xs bg-info">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={handlePostClick}
                  disabled={isPosting}
                  className={cn(
                    "min-h-[44px] sm:min-h-0 sm:h-8 h-11 min-w-[44px] rounded-none border-none shadow-none px-4 text-xs font-semibold text-primary-foreground transition-colors",
                    canPost
                      ? "bg-info hover:bg-info/90 active:bg-info/80"
                      : "bg-info hover:bg-info/90 opacity-95",
                  )}
                  aria-label="Post voucher to double-entry ledgers"
                >
                  {isPosting ? (
                    <>
                      <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                      <span>Posting...</span>
                    </>
                  ) : (
                    <span>Post</span>
                  )}
                </Button>
              }
            />
            <TooltipPopup>
              {canPost ? "Post entry to books (Ctrl Enter)" : "Fix review issues to post"}
            </TooltipPopup>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={isPosting}
                  className="min-h-[44px] sm:min-h-0 sm:h-8 h-11 min-w-[32px] sm:w-8 rounded-none border-l border-primary-foreground/25 shadow-none bg-info px-1.5 text-primary-foreground hover:bg-info/90"
                  aria-label="More posting options"
                >
                  <ChevronDownIcon className="size-3.5" />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => onPost({ andSend: true })} disabled={!canPost}>
                <span>Post & send</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onPost({ andPrint: true })} disabled={!canPost}>
                <span>Post & print</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onPost({ andNew: true })} disabled={!canPost}>
                <span>Post & new</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
