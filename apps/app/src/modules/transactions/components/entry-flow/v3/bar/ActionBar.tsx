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
  /** Controlled state for the Customize / Settings side panel (hidden by default). */
  settingsPanelOpen?: boolean;
  onToggleSettingsPanel?: () => void;
  onReplayTour?: () => void;
  onOpenShortcuts?: () => void;
  onPrintPreview?: () => void;
  onDeleteDraft?: () => void;
  onChangeVoucherType?: () => void;
  showSaveDraft?: boolean;
  disableSaveDraft?: boolean;
  showPostOptions?: boolean;
  hideCommitActions?: boolean;
  voucherNumberBadge?: React.ReactNode;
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
  settingsPanelOpen = false,
  onToggleSettingsPanel,
  onReplayTour,
  onOpenShortcuts,
  onPrintPreview,
  onDeleteDraft,
  onChangeVoucherType,
  showSaveDraft = true,
  disableSaveDraft = false,
  showPostOptions = true,
  hideCommitActions = false,
  voucherNumberBadge,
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
        {voucherNumberBadge}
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
      </div>

      {/* Center: Clean 3-option Studio Mode Switcher (Edit | Preview | Template) */}
      {paperMode && onPaperModeChange && (
        <div
          role="group"
          aria-label="Studio mode"
          className="hidden items-center gap-0.5 rounded-lg bg-surface-secondary p-0.5 md:inline-flex"
        >
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            shape="control"
            onClick={() => {
              onPaperModeChange("a4");
              if (inspectMode && onToggleInspectMode) onToggleInspectMode();
              if (settingsPanelOpen && onToggleSettingsPanel) {
                onToggleSettingsPanel();
              }
            }}
            className={cn(
              "h-7 rounded-control px-3 text-label font-medium whitespace-nowrap",
              paperMode !== "preview" && !inspectMode
                ? "bg-card text-foreground shadow-100"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            shape="control"
            onClick={() => {
              onPaperModeChange("preview");
              if (inspectMode && onToggleInspectMode) onToggleInspectMode();
            }}
            className={cn(
              "h-7 rounded-control px-3 text-label font-medium whitespace-nowrap",
              paperMode === "preview"
                ? "bg-card text-foreground shadow-100"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Preview
          </Button>
          {(onOpenCustomizePdf || onToggleSettingsPanel) && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              shape="control"
              onClick={() => {
                if (paperMode === "preview") onPaperModeChange("a4");
                if (onOpenCustomizePdf) onOpenCustomizePdf();
                else if (onToggleSettingsPanel) onToggleSettingsPanel();
                if (!inspectMode && onToggleInspectMode) onToggleInspectMode();
              }}
              className={cn(
                "h-7 rounded-control px-3 text-label font-medium whitespace-nowrap",
                paperMode !== "preview" && inspectMode
                  ? "bg-card text-foreground shadow-100"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Template
            </Button>
          )}
        </div>
      )}

      {/* Right: Utility actions ONLY (single-source commit actions live in bottom sticky bar when hideCommitActions=true) */}
      <div className="flex shrink-0 items-center gap-1.5">
        {importAction}
        <ReviewPopover
          issues={reviewIssues}
          hasAttemptedSubmit={hasAttemptedSubmit}
          open={reviewOpen}
          onOpenChange={setReviewOpen}
          onFixWithIndi={onFixWithIndi}
          fixableCount={fixableCount}
        />

        {!hideCommitActions && showSaveDraft && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            shape="control"
            onClick={onSaveDraft}
            loading={isSavingDraft}
            disabled={isSavingDraft || disableSaveDraft}
            className="whitespace-nowrap"
          >
            Save draft
          </Button>
        )}

        {!hideCommitActions && (
          <div className="inline-flex items-center">
            {/* Primary Post Action — Unified segmented button with no stray seams (D18) */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    shape="control"
                    onClick={handlePostClick}
                    loading={isPosting}
                    disabled={isPosting || !canPost}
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
                      className="rounded-e-control rounded-s-none px-2"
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
                    <span>Post &amp; send</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onPost({ andPrint: true })}
                    disabled={!canPost}
                  >
                    <span>Post &amp; print</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onPost({ andNew: true })}
                    disabled={!canPost}
                  >
                    <span>Post &amp; new</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}

        {/* Secondary Actions Menu (⋯) — Keeps top bar calm and collision-free */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                shape="control"
                className="size-8 text-muted-foreground hover:text-foreground"
                aria-label="More voucher actions"
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-60">
            {paperMode && onPaperModeChange && (
              <>
                <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                  Paper format
                </div>
                <div className="flex gap-1 px-2 pb-1.5">
                  {(
                    [
                      { id: "a4", label: "A4" },
                      { id: "a5", label: "A5" },
                      { id: "thermal-80", label: "80mm" },
                    ] as const
                  ).map((fmt) => (
                    <Button
                      key={fmt.id}
                      type="button"
                      variant="tertiary"
                      size="sm"
                      shape="control"
                      onClick={() => onPaperModeChange(fmt.id)}
                      className={cn(
                        "h-7 flex-1 rounded-md border px-2 py-1 text-xs font-medium",
                        paperMode === fmt.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-foreground hover:bg-surface-hover",
                      )}
                    >
                      {fmt.label}
                    </Button>
                  ))}
                </div>
                <DropdownMenuSeparator />
              </>
            )}
            {entryModeControl && (
              <>
                <div className="px-2 py-1.5">{entryModeControl}</div>
                <DropdownMenuSeparator />
              </>
            )}
            {onOpenCustomizePdf && (
              <DropdownMenuItem onClick={onOpenCustomizePdf}>
                <PaletteIcon className="mr-2 size-4" aria-hidden="true" />
                <span>Customize layout &amp; PDF</span>
              </DropdownMenuItem>
            )}
            {onOpenTemplates && (
              <DropdownMenuItem onClick={onOpenTemplates}>
                <FileTextIcon className="mr-2 size-4" aria-hidden="true" />
                <span>Templates</span>
              </DropdownMenuItem>
            )}
            {onPrintPreview && (
              <DropdownMenuItem onClick={onPrintPreview}>
                <PrinterIcon className="mr-2 size-4" aria-hidden="true" />
                <span>Print preview (Ctrl P)</span>
              </DropdownMenuItem>
            )}
            {(onUndo || onRedo) && (
              <>
                <DropdownMenuSeparator />
                {onUndo && (
                  <DropdownMenuItem disabled={!canUndo} onClick={onUndo}>
                    <UndoIcon className="mr-2 size-4" aria-hidden="true" />
                    <span>Undo style change</span>
                  </DropdownMenuItem>
                )}
                {onRedo && (
                  <DropdownMenuItem disabled={!canRedo} onClick={onRedo}>
                    <RedoIcon className="mr-2 size-4" aria-hidden="true" />
                    <span>Redo style change</span>
                  </DropdownMenuItem>
                )}
              </>
            )}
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
                <ViewIcon className="mr-2 size-4" aria-hidden="true" />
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
            <DropdownMenuSeparator />
            {onOpenShortcuts && (
              <DropdownMenuItem onClick={onOpenShortcuts}>
                <KeyIcon className="mr-2 size-4" aria-hidden="true" />
                <span>Shortcuts (?)</span>
              </DropdownMenuItem>
            )}
            {onReplayTour && (
              <DropdownMenuItem onClick={onReplayTour}>
                <HelpCircleIcon className="mr-2 size-4" aria-hidden="true" />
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
                  <TrashIcon className="mr-2 size-4" aria-hidden="true" />
                  <span>Delete draft</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
