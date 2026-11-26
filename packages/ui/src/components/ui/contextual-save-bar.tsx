"use client";

import * as React from "react";
import { Alert, AlertAction, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckCircle2Icon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface ContextualSaveBarProps {
  dirty: boolean;
  saving?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  message?: string;
  savedMessage?: string;
  justSaved?: boolean;
  saveLabel?: string;
  discardLabel?: string;
  savingLabel?: string;
  saveError?: string | null;
  onSave: () => void | Promise<unknown>;
  onDiscard: () => void;
  warnOnUnload?: boolean;
  enableKeyboardShortcut?: boolean;
  className?: string;
}

/**
 * Polaris v2 contextual save bar: slides/fades in when the form has unsaved edits,
 * binds Cmd/Ctrl+S to save, warns on accidental navigation when dirty, and exposes
 * an accessible live status region plus inline retry on failure.
 */
export function ContextualSaveBar({
  dirty,
  saving = false,
  disabled = false,
  disabledReason,
  message = "Unsaved changes",
  savedMessage = "All changes saved",
  justSaved = false,
  saveLabel = "Save",
  discardLabel = "Discard",
  savingLabel = "Saving…",
  saveError,
  onSave,
  onDiscard,
  warnOnUnload = true,
  enableKeyboardShortcut = true,
  className,
}: ContextualSaveBarProps): React.ReactElement | null {
  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;

  React.useEffect(() => {
    if (!enableKeyboardShortcut || !dirty || disabled || saving) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void onSaveRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dirty, disabled, saving, enableKeyboardShortcut]);

  React.useEffect(() => {
    if (!warnOnUnload || !dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty, warnOnUnload]);

  const visible = dirty || saving || Boolean(saveError) || justSaved;
  if (!visible) return null;

  return (
    <div
      data-slot="contextual-save-bar"
      role="status"
      aria-live="polite"
      className={cn(
        "sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-xs transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity",
        className,
      )}
    >
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-2 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
            {justSaved && !dirty && !saving ? (
              <>
                <CheckCircle2Icon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-success"
                />
                <span>{savedMessage}</span>
              </>
            ) : (
              <>
                <TriangleAlertIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-warning"
                />
                <span>{saving ? savingLabel : message}</span>
              </>
            )}
          </div>

          {(dirty || saving || saveError) && (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={saving}
                onClick={onDiscard}
              >
                {discardLabel}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={saving}
                disabled={disabled || saving}
                disabledReason={disabledReason}
                onClick={() => void onSave()}
                data-testid="contextual-save-button"
              >
                {saving ? savingLabel : saveLabel}
              </Button>
            </div>
          )}
        </div>

        {saveError ? (
          <Alert variant="error">
            <AlertDescription className="text-xs">{saveError}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => void onSave()}
              >
                Retry
              </Button>
            </AlertAction>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}
