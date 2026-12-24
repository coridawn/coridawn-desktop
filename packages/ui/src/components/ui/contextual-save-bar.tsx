"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  useOptionalPageTopBar,
  useSyncTopBarSaveBar,
} from "@coridawn/ui/components/ui/page-top-bar";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
} from "@coridawn/ui/components/ui/icons";

export interface ContextualSaveBarProps {
  /** Whether the form has unsaved edits */
  dirty: boolean;
  /** Currently saving */
  saving?: boolean;
  /** Disable the save action (e.g. validation blocker) */
  disabled?: boolean;
  /** Reason shown when disabled */
  disabledReason?: string;
  /** Status label shown inside the floating save pill */
  message?: string;
  /** Confirmation text shown briefly after save completes */
  savedMessage?: string;
  /** True briefly after save completes */
  justSaved?: boolean;
  /** Override Save button text (keep concise single-line) */
  saveLabel?: string;
  /** Override Discard button text */
  discardLabel?: string;
  /** Legacy prop retained for compatibility; active buttons use a tone-matched spinner instead */
  savingLabel?: string;
  /** Error summary shown inside/beside the save pill when a save attempt fails */
  saveError?: string | null;
  /** Optional local draft timestamp string (e.g. "2:14 PM") to surface inside the pill when clean */
  draftTimestamp?: string | null;
  /** Restore the saved local draft */
  onRestoreDraft?: () => void;
  /** Optional secondary action shown inside the pill while dirty (e.g. "Save & add another") */
  secondaryAction?: {
    label: string;
    onClick: () => void | Promise<unknown>;
    disabled?: boolean;
  };
  /** Handler to commit changes */
  onSave: () => void | Promise<unknown>;
  /** Handler to discard unsaved edits */
  onDiscard: () => void;
  /**Warn before closing browser tab while dirty */
  warnOnUnload?: boolean;
  /** Support Cmd/Ctrl + S while dirty */
  enableKeyboardShortcut?: boolean;
  /** Placement: "top-bar" projects into the unified sticky Top Bar Center slot; "inline" renders in place (e.g. showcase) */
  placement?: "top-bar" | "inline";
  className?: string;
}

/**
 * ContextualSaveBar (Shopify Polaris Sept 2026 Floating Dark Pill):
 * Renders zero chrome when clean and projects a centered dark inverse pill into
 * the unified 52px Top Bar when dirty, saving, or reporting a save error.
 */
export function ContextualSaveBar({
  dirty,
  saving = false,
  disabled = false,
  disabledReason,
  message = "Unsaved changes",
  savedMessage = "Changes saved",
  justSaved = false,
  saveLabel = "Save",
  discardLabel = "Discard",
  saveError,
  draftTimestamp,
  onRestoreDraft,
  secondaryAction,
  onSave,
  onDiscard,
  warnOnUnload = true,
  enableKeyboardShortcut = true,
  placement = "top-bar",
  className,
}: ContextualSaveBarProps): React.ReactElement | null {
  const topBar = useOptionalPageTopBar();
  const hasDraftNotice = Boolean(draftTimestamp && !dirty && !saving);
  const isActive = Boolean(dirty || saving || saveError || hasDraftNotice);
  const visible = Boolean(
    dirty || saving || justSaved || saveError || hasDraftNotice,
  );

  useSyncTopBarSaveBar(placement === "top-bar" && isActive);

  React.useEffect(() => {
    if (!warnOnUnload || !dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [warnOnUnload, dirty]);

  React.useEffect(() => {
    if (!enableKeyboardShortcut || !dirty) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving && !disabled) {
          void onSave();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enableKeyboardShortcut, dirty, saving, disabled, onSave]);

  if (!visible) return null;

  const pill = (
    <div
      data-slot="contextual-save-bar"
      role="region"
      aria-label="Unsaved changes bar"
      className={cn(
        "pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full bg-invert py-1 pr-1 pl-3 text-invert-foreground shadow-floating-pill",
        "animate-in fade-in-0 zoom-in-95 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
        {justSaved && !dirty ? (
          <>
            <CheckCircle2Icon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-badge-success-solid"
            />
            <span className="truncate text-invert-foreground">
              {savedMessage}
            </span>
          </>
        ) : saveError ? (
          <>
            <AlertTriangleIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-badge-critical-solid"
            />
            <span
              className="max-w-44 truncate text-invert-foreground sm:max-w-60"
              title={saveError}
            >
              {saveError}
            </span>
          </>
        ) : hasDraftNotice ? (
          <span className="truncate text-invert-foreground">
            Draft from {draftTimestamp}
          </span>
        ) : (
          <span className="truncate text-invert-foreground">{message}</span>
        )}
      </div>

      {hasDraftNotice && (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={onDiscard}
            className="h-7 rounded-full bg-invert-hover px-3 text-xs font-medium text-invert-foreground hover:bg-chrome-hover hover:text-invert-foreground"
          >
            {discardLabel}
          </Button>
          {onRestoreDraft ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRestoreDraft}
              className="h-7 rounded-full bg-card px-3.5 text-xs font-semibold text-foreground shadow-button hover:bg-surface-secondary"
            >
              Restore
            </Button>
          ) : null}
        </div>
      )}

      {(dirty || saving || saveError) && (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            disabled={saving}
            onClick={onDiscard}
            className="h-7 rounded-full bg-invert-hover px-3 text-xs font-medium text-invert-foreground hover:bg-chrome-hover hover:text-invert-foreground"
          >
            {discardLabel}
          </Button>
          {secondaryAction ? (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              disabled={saving || secondaryAction.disabled}
              onClick={() => void secondaryAction.onClick()}
              className="h-7 rounded-full px-3 text-xs font-medium text-invert-foreground hover:bg-invert-hover hover:text-invert-foreground"
            >
              {secondaryAction.label}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={saving}
            disabled={saving || disabled}
            disabledReason={disabledReason}
            onClick={() => void onSave()}
            data-testid="contextual-save-button"
            className="h-7 rounded-full bg-card px-3.5 text-xs font-semibold text-foreground shadow-button hover:bg-surface-secondary disabled:bg-card/40 disabled:text-invert-muted"
          >
            {saveError ? "Retry" : saveLabel}
          </Button>
        </div>
      )}
    </div>
  );

  if (placement === "top-bar" && topBar?.centerEl) {
    return createPortal(
      <div className="flex max-w-full justify-center max-md:fixed max-md:inset-x-3 max-md:bottom-4 max-md:z-40">
        {pill}
      </div>,
      topBar.centerEl,
    );
  }

  if (placement === "inline") {
    return <div className="flex justify-center">{pill}</div>;
  }

  // Standalone fallback outside AppFrame
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-4">
      {pill}
    </div>
  );
}
