"use client";

import * as React from "react";
import {
  SparklesIcon,
  CheckIcon,
  XIcon,
  ChevronDownIcon,
  UndoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import type { HsnSuggestion } from "@indisoftpro/services/stock";

interface HsnSuggestionBannerProps {
  suggestions: HsnSuggestion[];
  isLoading: boolean;
  onApply: (suggestion: HsnSuggestion) => void;
  onDismiss: () => void;
  hasApplied: boolean;
  onUndo?: () => void;
}

export function HsnSuggestionBanner({
  suggestions,
  isLoading,
  onApply,
  onDismiss,
  hasApplied,
  onUndo,
}: HsnSuggestionBannerProps) {
  const [showPicker, setShowPicker] = React.useState(false);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2 text-xs text-foreground animate-pulse">
        <SparklesIcon className="size-4 text-primary shrink-0 animate-spin" />
        <span className="font-medium text-text-secondary">
          Analyzing title & description for GST HSN/SAC statutory codes...
        </span>
      </div>
    );
  }

  if (hasApplied && onUndo) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2 text-xs text-foreground">
        <div className="flex items-center gap-2">
          <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <CheckIcon className="size-3" />
          </span>
          <span className="font-medium">
            Smart GST autofill applied. Rates & HSN/SAC mapped from official CBIC master.
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={onUndo}
          className="flex items-center gap-1 text-2xs font-semibold text-text-secondary hover:text-foreground h-6 px-2 hover:bg-transparent"
        >
          <UndoIcon className="size-3" />
          <span>Undo autofill</span>
        </Button>
      </div>
    );
  }

  if (suggestions.length === 0) return null;

  const top = suggestions[0];
  if (!top) return null;

  return (
    <div className="relative rounded-xl border border-primary/25 bg-primary/5 p-3 sm:p-3.5 transition-all text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Left: Sparkle icon + suggestion highlight */}
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <SparklesIcon className="size-3.5" />
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
              <span>Suggested:</span>
              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary font-mono font-bold">
                {top.isService ? "SAC" : "HSN"} {top.code}
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="text-foreground">{top.gstRate}% GST Slab</span>
              {top.unit && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-text-secondary">Unit: {top.unit}</span>
                </>
              )}
            </div>

            <p className="text-[11px] text-text-secondary truncate max-w-xl mt-0.5">
              {top.description} {top.reason && `— ${top.reason}`}
            </p>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          {suggestions.length > 1 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowPicker(!showPicker)}
              className="h-7 text-xs gap-1 text-text-secondary hover:text-foreground"
            >
              <span>{suggestions.length} options</span>
              <ChevronDownIcon className="size-3" />
            </Button>
          )}

          <Button
            size="sm"
            onClick={() => onApply(top)}
            className="h-7 px-3 text-xs font-semibold shadow-2xs gap-1.5"
          >
            <CheckIcon className="size-3.5" />
            <span>Apply suggestion</span>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onDismiss}
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label="Dismiss suggestion"
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Alternative matches popover */}
      {showPicker && (
        <div className="mt-3 pt-3 border-t border-primary/15 space-y-2">
          <span className="text-2xs font-semibold text-muted-foreground uppercase tracking-wider block">
            Alternative Matched Codes:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {suggestions.slice(1, 4).map((alt) => (
              <Button
                key={alt.code}
                variant="outline"
                size="sm"
                onClick={() => {
                  onApply(alt);
                  setShowPicker(false);
                }}
                className="w-full text-left p-2.5 h-auto justify-between rounded-lg bg-card border-border hover:border-primary transition-all text-xs"
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-foreground">
                      {alt.isService ? "SAC" : "HSN"} {alt.code}
                    </span>
                    <span className="text-primary font-medium text-[11px]">{alt.gstRate}%</span>
                  </div>
                  <p className="text-text-secondary text-[11px] truncate mt-0.5">{alt.description}</p>
                </div>
                <span className="text-2xs font-semibold text-primary shrink-0">Use</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
