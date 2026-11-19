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
import {
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ChevronDownIcon,
  MoreHorizontalIcon,
  FileTextIcon,
  PrinterIcon,
  KeyIcon,
  ViewIcon,
  HelpCircleIcon,
  TrashIcon,
  LoaderIcon,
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
  onFixWithIndi?: () => void;
  fixableCount?: number;
  isPosting: boolean;
  isSavingDraft: boolean;
  canPost: boolean;
  onSaveDraft: () => void;
  onPost: (options?: {
    andSend?: boolean;
    andNew?: boolean;
    andPrint?: boolean;
  }) => void;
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
  showSaveDraft?: boolean;
  disableSaveDraft?: boolean;
  showPostOptions?: boolean;
  primaryActionLabel?: string;
  primaryPendingLabel?: string;
  postTooltip?: string;
  className?: string;
}

export function ActionBar({
  title,
  status,
  saveStatus,
  lastSavedAt,
  reviewIssues,
  onFixWithIndi,
  fixableCount = 0,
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
  showSaveDraft = true,
  disableSaveDraft = false,
  showPostOptions = true,
  primaryActionLabel = "Post",
  primaryPendingLabel = "Posting...",
  postTooltip,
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
        "sticky top-0 z-40 flex h-14 w-full items-center justify-between bg-surface px-4 sm:px-6 shadow-section voucher-no-print",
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
            className="hidden sm:inline-flex h-[var(--control-h-compact)] items-center gap-0.5 rounded-full border-0 bg-secondary p-0.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onViewModeChange("paper")}
              className={cn(
                "h-6 gap-1 rounded-full px-3 text-label font-medium transition-colors",
                viewMode === "paper"
                  ? "bg-surface text-foreground shadow-100"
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
                "h-6 gap-1 rounded-full px-3 text-label font-medium transition-colors",
                viewMode === "form"
                  ? "bg-surface text-foreground shadow-100"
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
          onFixWithIndi={onFixWithIndi}
          fixableCount={fixableCount}
        />

        {onOpenTemplates && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenTemplates}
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
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground"
                aria-label="More voucher actions"
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            {onToggleRail && (
              <DropdownMenuItem onClick={onToggleRail}>
                <span>
                  {railCollapsed
                    ? "Expand settings rail"
                    : "Collapse settings rail"}
                </span>
              </DropdownMenuItem>
            )}
            {onToggleFocusMode && (
              <DropdownMenuItem onClick={onToggleFocusMode}>
                <ViewIcon className="mr-2 size-4" />
                <span>
                  {isFocusMode ? "Exit focus mode" : "Focus mode (F)"}
                </span>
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

        {showSaveDraft && (
          <>
            <div className="mx-1 h-4 w-px bg-border" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onSaveDraft}
              disabled={isSavingDraft || disableSaveDraft}
            >
              {isSavingDraft ? (
                <>
                  <LoaderIcon className="mr-1.5 size-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save draft</span>
              )}
            </Button>
          </>
        )}

        <div className="inline-flex items-center">
          {/* Primary Post Action — Unified segmented button with no stray seams (D18) */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="solid"
                  size="sm"
                  onClick={handlePostClick}
                  disabled={isPosting || !canPost}
                  className={cn(
                    showPostOptions && "rounded-s-full rounded-e-none",
                  )}
                  aria-label={primaryActionLabel}
                >
                  {isPosting ? (
                    <>
                      <LoaderIcon className="mr-1.5 size-3.5 animate-spin" />
                      <span>{primaryPendingLabel}</span>
                    </>
                  ) : (
                    <span>{primaryActionLabel}</span>
                  )}
                </Button>
              }
            />
            <TooltipPopup>
              {canPost
                ? (postTooltip ?? "Post entry to books (Ctrl Enter)")
                : "Fix review issues to post"}
            </TooltipPopup>
          </Tooltip>

          {showPostOptions && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="solid"
                    size="sm"
                    disabled={isPosting}
                    aria-label="More posting options"
                    className="rounded-e-full rounded-s-none border-s border-primary-foreground/20 px-2"
                  >
                    <ChevronDownIcon className="size-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => onPost({ andSend: true })}
                  disabled={!canPost}
                >
                  <span>Post & send</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onPost({ andPrint: true })}
                  disabled={!canPost}
                >
                  <span>Post & print</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onPost({ andNew: true })}
                  disabled={!canPost}
                >
                  <span>Post & new</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </header>
  );
}
