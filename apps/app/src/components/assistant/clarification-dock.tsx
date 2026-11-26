"use client";

import * as React from "react";
import type { CopilotClarificationPayload } from "@indisoftpro/ai";
import { sanitizeToolSlugLeakage } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { HelpCircleIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface ClarificationDockProps {
  clarification: CopilotClarificationPayload;
  onSelect: (naturalText: string) => void;
  onDismiss: () => void;
  disabled?: boolean;
  className?: string;
}

export function ClarificationDock({
  clarification,
  onSelect,
  onDismiss,
  disabled = false,
  className,
}: ClarificationDockProps) {
  const [selectedIdx, setSelectedIdx] = React.useState<number | null>(null);
  const [customText, setCustomText] = React.useState("");

  React.useEffect(() => {
    setSelectedIdx(null);
    setCustomText("");
  }, [clarification.question]);

  const submitChoice = React.useCallback(
    (idx: number) => {
      if (disabled) return;
      const opt = clarification.options[idx];
      if (!opt) return;
      const clean = sanitizeToolSlugLeakage(opt.promptValue || opt.label).trim();
      if (!clean) return;
      onSelect(clean);
    },
    [clarification.options, disabled, onSelect],
  );

  // Number-key shortcut (1..9) when user isn't actively typing inside an input/textarea
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const num = Number.parseInt(e.key, 10);
      if (num >= 1 && num <= clarification.options.length) {
        e.preventDefault();
        setSelectedIdx(num - 1);
        submitChoice(num - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clarification.options.length, disabled, submitChoice]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    if (customText.trim()) {
      onSelect(sanitizeToolSlugLeakage(customText.trim()));
      return;
    }
    if (selectedIdx !== null) {
      submitChoice(selectedIdx);
    }
  };

  return (
    <Card
      data-testid="copilot-clarification-dock"
      className={cn(
        "gap-2.5 border-ai/30 bg-card p-3 shadow-popover transition-colors",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <HelpCircleIcon
            className="mt-0.5 size-4 shrink-0 text-ai"
            aria-hidden="true"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-sm font-medium text-foreground">
              {sanitizeToolSlugLeakage(clarification.question)}
            </p>
            {clarification.contextHint && (
              <p className="text-xs text-muted-foreground">
                {sanitizeToolSlugLeakage(clarification.contextHint)}
              </p>
            )}
          </div>
        </div>
        {clarification.dismissible !== false && (
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Dismiss question"
            onClick={onDismiss}
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-1.5">
        {clarification.options.map((opt, idx) => {
          const isChosen = selectedIdx === idx;
          return (
            <Button
              key={opt.id ?? `${opt.label}-${idx}`}
              type="button"
              size="sm"
              variant={isChosen ? "secondary" : "tertiary"}
              disabled={disabled}
              data-testid={`clarification-option-${idx + 1}`}
              onClick={() => {
                setSelectedIdx(idx);
                submitChoice(idx);
              }}
              className="w-full justify-start text-left font-normal"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold tabular-nums text-foreground">
                {idx + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                <span className="text-sm font-medium text-foreground">
                  {sanitizeToolSlugLeakage(opt.label)}
                </span>
                {opt.description && (
                  <span className="text-xs text-muted-foreground">
                    {sanitizeToolSlugLeakage(opt.description)}
                  </span>
                )}
              </span>
            </Button>
          );
        })}

        {clarification.allowCustomInput !== false && (
          <div className="flex items-center gap-2 pt-1">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold tabular-nums text-muted-foreground">
              {clarification.options.length + 1}
            </span>
            <Input
              value={customText}
              onChange={(e) => {
                setCustomText(e.target.value);
                if (selectedIdx !== null) setSelectedIdx(null);
              }}
              placeholder="Type your answer..."
              size="sm"
              className="flex-1"
              aria-label="Custom clarification answer"
              disabled={disabled}
            />
            {clarification.dismissible !== false && (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={onDismiss}
                disabled={disabled}
              >
                Dismiss
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={disabled || (!customText.trim() && selectedIdx === null)}
            >
              Submit ↵
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}
