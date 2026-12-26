"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  MoreHorizontalIcon,
  FileTextIcon,
  PaletteIcon,
  PrinterIcon,
  KeyIcon,
  ViewIcon,
  HelpCircleIcon,
  TrashIcon,
  UndoIcon,
  RedoIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { StatusPill } from "./StatusPill";
import { ReviewPopover, type ReviewIssue } from "./ReviewPopover";
import type { VoucherStatus } from "../tokens";

export type SaveStatus = "clean" | "saved" | "saving" | "dirty" | "error";

export type StudioPaperMode = "a4" | "a5" | "thermal-80" | "preview";

export interface ActionBarProps {
  title: string;
  onBack?: () => void;
  status: VoucherStatus;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  reviewIssues: ReviewIssue[];
  hasAttemptedSubmit?: boolean;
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
  onOpenCustomizePdf?: () => void;
  paperMode?: StudioPaperMode;
  onPaperModeChange?: (mode: StudioPaperMode) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  inspectMode?: boolean;
  onToggleInspectMode?: () => void;
  onToggleFocusMode?: () => void;
  isFocusMode?: boolean;
  onToggleRail?: () => void;
  railCollapsed?: boolean;
  onReplayTour?: () => void;
  onOpenShortcuts?: () => void;
  onPrintPreview?: () => void;
  onDeleteDraft?: () => void;
  onChangeVoucherType?: () => void;
  showSaveDraft?: boolean;
  disableSaveDraft?: boolean;
  showPostOptions?: boolean;
  primaryActionLabel?: string;
  primaryPendingLabel?: string;
  postTooltip?: string;
  importAction?: React.ReactNode;
  entryModeControl?: React.ReactNode;
  className?: string;
}

export function ActionBar({
  title,
  onBack,
  status,
  saveStatus,
  lastSavedAt,
  reviewIssues,
  hasAttemptedSubmit = true,
  onFixWithIndi,
  fixableCount = 0,
  isPosting,
  isSavingDraft,
  canPost,
  onSaveDraft,
  onPost,
  onOpenTemplates,
  onOpenCustomizePdf,
  paperMode,
  onPaperModeChange,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  inspectMode = false,
  onToggleInspectMode,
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
  primaryPendingLabel: _primaryPendingLabel = "Posting...",
  postTooltip,
  importAction,
  entryModeControl,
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
        "sticky top-0 z-40 flex h-13 w-full items-center justify-between gap-2 border-b border-border-subdued bg-page-bg px-3 sm:px-4 voucher-no-print",
        className,
      )}
    >
      {/* Left: Back + Document title + Status Pill + Autosave status */}
      <div className="flex min-w-0 items-center gap-2.5">
        {onBack && (
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            shape="control"
            onClick={onBack}
            aria-label="Back to list"
            className="size-8 shrink-0"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </Button>
        )}
        <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        <StatusPill status={status} />
        <div className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
          <span
            className={cn(
              "size-1.5 rounded-full transition-colors",
              saveStatus === "saving" && "bg-warning animate-pulse",
              saveStatus === "dirty" && "bg-warning",
              saveStatus === "saved" && "bg-success",
              saveStatus === "error" && "bg-destructive",
            )}
          />
          <span className="tabular-nums text-caption whitespace-nowrap">
            {saveStatusText}
          </span>
        </div>
        {importAction}
      </div>

      {/* Center: Template switcher + Paper/Viewport Mode */}
      {paperMode && onPaperModeChange && (
        <div
          role="group"
          aria-label="Paper preview mode"
          className="hidden items-center gap-0.5 rounded-lg bg-surface-secondary p-0.5 lg:inline-flex"
        >
          {(
            [
              { id: "a4", label: "A4" },
              { id: "a5", label: "A5" },
              { id: "thermal-80", label: "80mm" },
              { id: "preview", label: "Preview" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onPaperModeChange(mode.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                paperMode === mode.id
                  ? "bg-card text-foreground shadow-100"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>
      )}

      {/* Right: Undo/Redo + Inspect + Mode toggle + Review Popover + Customize + Templates + Save Draft + Primary Post */}
      <div className="flex items-center gap-1.5">
        {(onUndo || onRedo) && (
          <div className="hidden items-center gap-0.5 sm:inline-flex">
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              shape="control"
              aria-label="Undo (Ctrl+Z)"
              disabled={!canUndo}
              onClick={onUndo}
              className="size-8"
            >
              <UndoIcon className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              shape="control"
              aria-label="Redo (Ctrl+Shift+Z)"
              disabled={!canRedo}
              onClick={onRedo}
              className="size-8"
            >
              <RedoIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
        {onToggleInspectMode && (
          <Button
            type="button"
            variant={inspectMode ? "secondary" : "tertiary"}
            size="sm"
            shape="control"
            onClick={onToggleInspectMode}
            className={cn(
              "hidden whitespace-nowrap md:inline-flex",
              inspectMode && "bg-primary/12 text-primary",
            )}
          >
            <ViewIcon className="size-3.5" aria-hidden="true" />
            <span>Inspect</span>
          </Button>
        )}
        {entryModeControl}
        <ReviewPopover
          issues={reviewIssues}
          hasAttemptedSubmit={hasAttemptedSubmit}
          open={reviewOpen}
          onOpenChange={setReviewOpen}
          onFixWithIndi={onFixWithIndi}
          fixableCount={fixableCount}
        />

        {onOpenCustomizePdf && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onOpenCustomizePdf}
            className="whitespace-nowrap"
          >
            <PaletteIcon className="size-3.5" aria-hidden="true" />
            <span>Customize PDF</span>
          </Button>
        )}

        {onOpenTemplates && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onOpenTemplates}
            className="whitespace-nowrap"
          >
            <FileTextIcon className="size-3.5" aria-hidden="true" />
            <span>Templates</span>
          </Button>
        )}

        {/* Action Bar More Menu (⋯) */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                className="text-muted-foreground hover:text-foreground"
                aria-label="More voucher actions"
              >
                <MoreHorizontalIcon />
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
              variant="secondary"
              size="sm"
              onClick={onSaveDraft}
              loading={isSavingDraft}
              disabled={isSavingDraft || disableSaveDraft}
            >
              Save draft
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
                  variant="primary"
                  size="sm"
                  onClick={handlePostClick}
                  loading={isPosting}
                  disabled={isPosting || !canPost}
                  className={cn(
                    "-mr-0.5",
                    showPostOptions && "rounded-s-full rounded-e-none",
                  )}
                  aria-label={primaryActionLabel}
                >
                  {primaryActionLabel}
                </Button>
              }
            />
            <TooltipPopup>
              {canPost
                ? (postTooltip ?? "Post entry to books (Ctrl + Enter)")
                : "Fix review issues to post"}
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
                    className="rounded-e-full rounded-s-none px-2"
                  >
                    <ChevronDownIcon />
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
