"use client";

import * as React from "react";
import {
  SparklesIcon,
  CheckIcon,
  XIcon,
  ChevronDownIcon,
  ArrowRightIcon,
  UndoIcon,
  InfoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import type { HsnSuggestion } from "@indisoftpro/services/stock";
import { cn } from "@indisoftpro/ui/lib/utils";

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
  const [previewSuggestion, setPreviewSuggestion] = React.useState<HsnSuggestion | null>(null);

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
        <button
          type="button"
          onClick={onUndo}
          className="flex items-center gap-1 text-2xs font-semibold text-text-secondary hover:text-foreground cursor-pointer transition-colors"
        >
          <UndoIcon className="size-3" />
          <span>Undo autofill</span>
        </button>
      </div>
    );
  }

  if (suggestions.length === 0) return null;

  const top = suggestions[0];
  if (!top) return null;

  return (
    <div className="relative rounded-xl border border-primary/30 bg-surface-secondary/70 p-3 shadow-2xs transition-all">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Left: Suggestion Headline & Details */}
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
            <SparklesIcon className="size-3.5" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-foreground">
                Suggested: HSN/SAC {top.code}
              </span>
              <span className="rounded-full bg-card border border-border px-2 py-0.2 text-3xs font-semibold text-foreground">
                {top.gstRate}% GST
              </span>
              {top.unit && (
                <span className="rounded-full bg-card border border-border px-2 py-0.2 text-3xs font-semibold text-foreground">
                  Unit: {top.unit}
                </span>
              )}
              <span className="text-3xs text-text-secondary font-medium">
                ({Math.round(top.confidence * 100)}% match)
              </span>
            </div>
            <p className="text-2xs text-text-secondary truncate max-w-xl">
              {top.reason} • {top.description}
            </p>
          </div>
        </div>

        {/* Right: Actions (Apply, Choose another, Dismiss) */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <Button
            type="button"
            size="xs"
            variant="default"
            onClick={() => onApply(top)}
            className="h-7 text-xs px-3 font-semibold cursor-pointer shadow-xs"
          >
            Apply
          </Button>

          {suggestions.length > 1 && (
            <div className="relative">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => setShowPicker(!showPicker)}
                className="h-7 text-xs px-2 cursor-pointer flex items-center gap-1"
              >
                <span>Choose another</span>
                <ChevronDownIcon className="size-3" />
              </Button>

              {/* Suggestions popover */}
              {showPicker && (
                <div className="absolute right-0 top-8 z-50 w-80 rounded-xl border border-border bg-card p-2 shadow-xl space-y-1">
                  <div className="px-2 py-1 text-2xs font-semibold uppercase tracking-wider text-text-secondary">
                    Alternative GST Candidates
                  </div>
                  {suggestions.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => {
                        onApply(s);
                        setShowPicker(false);
                      }}
                      className="w-full text-left p-2 rounded-lg hover:bg-surface-secondary transition-colors cursor-pointer space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                        <span>Code {s.code} ({s.gstRate}% GST)</span>
                        <span className="text-3xs text-text-secondary font-normal">
                          {Math.round(s.confidence * 100)}% match
                        </span>
                      </div>
                      <p className="text-2xs text-text-secondary line-clamp-2">
                        {s.description}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            title="Dismiss suggestions"
            onClick={onDismiss}
            className="size-7 rounded-md hover:bg-card text-text-secondary hover:text-foreground flex items-center justify-center cursor-pointer transition-colors"
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
