"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { ActionBar, type ActionBarProps } from "./bar/ActionBar";
import { Desk } from "./canvas/Desk";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { Button } from "@coridawn/ui/components/ui/button";
import { SlidersIcon, ChevronLeftIcon } from "@coridawn/ui/components/ui/icons";

export interface EntryStudioProps extends Omit<ActionBarProps, "className"> {
  children: React.ReactNode;
  railContent: React.ReactNode;
  /** Optional Shopify Customizer-style left panel (`48px` rail + `300px` contextual inspector). */
  leftSidebar?: React.ReactNode;
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  templateId?: string;
  assistantTrigger?: React.ReactNode;
  isMobileStacked?: boolean;
  primaryPendingLabel?: string;
  postTooltip?: string;
  importAction?: React.ReactNode;
  entryModeControl?: React.ReactNode;
  mobileFormContent?: React.ReactNode;
  customCanvas?: React.ReactNode;
  className?: string;
}

export function EntryStudio({
  title,
  onBack,
  status,
  saveStatus,
  lastSavedAt,
  reviewIssues,
  hasAttemptedSubmit,
  onFixWithIndi,
  fixableCount,
  isPosting,
  isSavingDraft,
  canPost,
  onSaveDraft,
  onPost,
  onOpenTemplates,
  onOpenCustomizePdf,
  paperMode,
  onPaperModeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  inspectMode,
  onToggleInspectMode,
  onOpenShortcuts,
  onPrintPreview,
  onDeleteDraft,
  onChangeVoucherType,
  showSaveDraft,
  disableSaveDraft,
  showPostOptions,
  primaryActionLabel,
  primaryPendingLabel,
  postTooltip,
  importAction,
  entryModeControl,
  onReplayTour,
  children,
  railContent,
  leftSidebar,
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  templateId = "modern-gst-a4",
  assistantTrigger: _assistantTrigger,
  isMobileStacked: _isMobileStacked = false,
  mobileFormContent,
  customCanvas,
  className,
}: EntryStudioProps) {
  const [isFocusMode, setIsFocusMode] = React.useState(false);
  const [railCollapsed, setRailCollapsed] = React.useState(false);
  const [mobileRailOpen, setMobileRailOpen] = React.useState(false);

  // Toggle Focus Mode (collapses navigation + rail for maximum desk space)
  const toggleFocusMode = () => {
    setIsFocusMode((prev) => !prev);
  };

  // Keyboard shortcut 'F' for Focus Mode
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "f" || e.key === "F") {
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (
          activeTag === "input" ||
          activeTag === "textarea" ||
          activeTag === "select"
        ) {
          return;
        }
        e.preventDefault();
        setIsFocusMode((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div
      data-studio-frame="v3"
      className={cn(
        "flex h-full w-full flex-col overflow-hidden bg-background",
        className,
      )}
    >
      {/* 56px Single-Row Action Bar */}
      <ActionBar
        title={title}
        onBack={onBack}
        status={status}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        reviewIssues={reviewIssues}
        hasAttemptedSubmit={hasAttemptedSubmit}
        onFixWithIndi={onFixWithIndi}
        fixableCount={fixableCount}
        isPosting={isPosting}
        isSavingDraft={isSavingDraft}
        canPost={canPost}
        onSaveDraft={onSaveDraft}
        onPost={onPost}
        onOpenTemplates={onOpenTemplates}
        onOpenCustomizePdf={onOpenCustomizePdf}
        paperMode={paperMode}
        onPaperModeChange={onPaperModeChange}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        inspectMode={inspectMode}
        onToggleInspectMode={onToggleInspectMode}
        onToggleFocusMode={toggleFocusMode}
        isFocusMode={isFocusMode}
        onToggleRail={() => setRailCollapsed((prev) => !prev)}
        railCollapsed={railCollapsed}
        onReplayTour={onReplayTour}
        onOpenShortcuts={onOpenShortcuts}
        onPrintPreview={onPrintPreview}
        onDeleteDraft={onDeleteDraft}
        onChangeVoucherType={onChangeVoucherType}
        showSaveDraft={showSaveDraft}
        disableSaveDraft={disableSaveDraft}
        showPostOptions={showPostOptions}
        primaryActionLabel={primaryActionLabel}
        primaryPendingLabel={primaryPendingLabel}
        postTooltip={postTooltip}
        importAction={importAction}
        entryModeControl={entryModeControl}
      />

      {/* Main Studio Viewport (Remaining Height) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden print:overflow-visible">
        {/* Mobile View (< 768px): Stacked Cards Form */}
        {mobileFormContent && (
          <div className="flex md:hidden flex-1 flex-col overflow-y-auto overflow-x-hidden w-full bg-background">
            {React.isValidElement(mobileFormContent)
              ? React.cloneElement(
                  mobileFormContent as React.ReactElement<{
                    onOpenSettings?: () => void;
                  }>,
                  { onOpenSettings: () => setMobileRailOpen(true) },
                )
              : mobileFormContent}
          </div>
        )}

        {/* Optional Left Customizer Panel (48px activity rail + 300px contextual inspector) */}
        {!isFocusMode && leftSidebar && (
          <div className="hidden xl:flex h-full shrink-0 voucher-no-print">
            {leftSidebar}
          </div>
        )}

        {/* Desktop / Tablet Viewport: Paper Desk (or custom canvas for fallback entry form) */}
        <div
          className={cn(
            "relative min-h-0 min-w-0 flex-1 overflow-hidden print:overflow-visible",
            mobileFormContent ? "hidden md:flex" : "flex",
          )}
        >
          {customCanvas ? (
            <div className="flex h-full w-full flex-col overflow-hidden">
              <div className="min-h-0 flex-1 overflow-y-auto">
                {customCanvas}
              </div>
            </div>
          ) : (
            <Desk
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={onPageChange}
              templateId={templateId}
            >
              {children}
            </Desk>
          )}
        </div>

        {/* Desktop Sticky Rail (only when not replaced by leftSidebar) */}
        {!isFocusMode && !leftSidebar && (
          <aside
            data-testid="settings-rail"
            aria-label="Document settings inspector"
            className={cn(
              "hidden xl:flex shrink-0 flex-col border-l border-border-subdued bg-card transition-colors duration-200 voucher-no-print",
              railCollapsed ? "w-14 items-center py-3" : "w-90 overflow-hidden",
            )}
          >
            {railCollapsed ? (
              <div className="flex flex-col items-center gap-3">
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                  onClick={() => setRailCollapsed(false)}
                  aria-label="Expand settings rail"
                >
                  <ChevronLeftIcon />
                </Button>
              </div>
            ) : (
              <div className="flex h-full w-full flex-col overflow-hidden">
                <div className="flex-1 overflow-hidden">{railContent}</div>
              </div>
            )}
          </aside>
        )}

        {/* Tablet Drawer Trigger (< 1280px, hidden on mobile when mobileFormContent provides inline trigger) */}
        <div
          className={cn(
            "absolute right-3 top-3 z-30 xl:hidden voucher-no-print",
            mobileFormContent && "hidden md:block",
          )}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setMobileRailOpen(true)}
            className="h-8 gap-1.5 rounded-full bg-surface/90 px-3 text-xs shadow-sm backdrop-blur-md"
          >
            <SlidersIcon className="size-3.5" />
            <span>Settings</span>
          </Button>
        </div>

        {/* Mobile / Tablet Sheet Drawer */}
        <Sheet open={mobileRailOpen} onOpenChange={setMobileRailOpen}>
          <SheetContent
            side="right"
            className="w-[340px] sm:w-[400px] overflow-y-auto p-4 space-y-4"
          >
            <SheetHeader className="pb-2">
              <SheetTitle className="text-sm font-semibold">
                Settings & Rules
              </SheetTitle>
            </SheetHeader>
            {railContent}
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
