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
import { TextShimmer } from "@indisoftpro/ui/components/ui/text-shimmer";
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
      <div className="relative rounded-2xl text-ai bg-ai-surface/60 p-3 flex items-center gap-2 text-xs">
        <SparklesIcon className="size-4 shrink-0" />
        <TextShimmer className="font-medium">
          Analyzing title & description for GST HSN/SAC statutory codes...
        </TextShimmer>
      </div>
    );
  }

  if (hasApplied && onUndo) {
    return <div></div>;
  }

  if (suggestions.length === 0) return null;

  const top = suggestions[0];
  if (!top) return null;

  return (
    <div className="relative rounded-2xl text-ai bg-ai-surface/60 p-1.5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center px-1.5 py-0.5 justify-between gap-3">
        {/* Left: Sparkle icon + suggestion highlight */}
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span className="flex shrink-0 items-center justify-center">
            <SparklesIcon weight="fill" className="size-4.5" />
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold">
              <span>AI Suggested</span>
              <span className="rounded bg-ai/12 px-1 py-0.5 font-semibold">
                {top.isService ? "SAC" : "HSN"} {top.code}
              </span>
              <span className="text-foreground">({top.gstRate}% GST Slab)</span>
              {top.unit && (
                <span className="text-text-secondary">Unit: {top.unit}</span>
              )}
            </div>

            <p className="text-2xs truncate text-muted-foreground wrap-break-word line-clamp-2 mt-0.5">
              {top.description}
            </p>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <Button
            size="sm"
            variant="ai-solid"
            onClick={() => onApply(top)}
            className="rounded-md"
          >
            <CheckIcon strokeWidth={2} className="size-4" />
            <span>Apply suggestion</span>
          </Button>
        </div>
      </div>

      {/* Alternative matches popover */}
      <div className="mt-3 bg-white shadow-sm rounded-lg p-2">
        <span className="text-2xs font-medium text-muted-foreground">
          Alternative Matched Codes
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 mt-1.5 gap-2">
          {suggestions.slice(1, 4).map((alt) => (
            <Button
              key={alt.code}
              variant="outline"
              size="sm"
              onClick={() => {
                onApply(alt);
                setShowPicker(false);
              }}
              className="w-full text-left p-2.5 h-auto justify-between rounded-md bg-white border-border text-xs"
            >
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5">
                  <span className="flex gap-1 font-semibold text-foreground">
                    {alt.isService ? "SAC" : "HSN"}{" "}
                    <p className="underline">{alt.code}</p>
                  </span>
                  <span className="text-muted-foreground font-medium text-3xs">
                    (GST rate {alt.gstRate}%)
                  </span>
                </div>
                <p className="text-3xs truncate text-muted-foreground wrap-break-word line-clamp-2 mt-0.5">
                  {alt.description}
                </p>
              </div>
              <span className="text-2xs font-semibold text-primary shrink-0">
                Use
              </span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
