"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { SparklesIcon, XIcon, ArrowRightIcon } from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "./ai-panel-context";

const SUGGESTIONS = [
  "Draft a sales invoice for Sharma Traders",
  "Explain this month's gross profit margin",
  "Find customers with overdue balances",
  "Kitna GST pay karna banta hai?",
];

export function AiPanel(): React.ReactElement | null {
  const { open, preset, setOpen } = useAiPanel();
  const [localInput, setLocalInput] = React.useState<string | null>(null);
  const input = localInput ?? preset ?? "";

  if (!open) return null;

  return (
    <aside
      aria-label="Assistant panel"
      className="flex h-full w-full sm:w-[360px] lg:w-[35%] lg:max-w-[440px] shrink-0 flex-col border-s border-border bg-card animate-in slide-in-from-right duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <SparklesIcon className="size-4 text-accent-purple" />
          <span className="font-semibold text-sm text-foreground">Assistant</span>
        </div>
        <Button
          aria-label="Close assistant panel"
          onClick={() => setOpen(false)}
          size="icon-xs"
          variant="ghost"
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between overflow-y-auto p-4 gap-4">
        <div className="space-y-4">
          <div className="rounded-md border border-border bg-tint/40 p-3.5 space-y-1.5">
            <p className="font-medium text-xs text-foreground">
              How can I help with your books?
            </p>
            <p className="text-xs text-muted-foreground leading-normal">
              Ask in plain English or Hinglish. AI creates drafts for your review and never posts directly without approval.
            </p>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Suggested queries
            </span>
            <div className="flex flex-col gap-1.5">
              {SUGGESTIONS.map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="ghost"
                  className="justify-start text-left h-auto py-2 px-2.5 text-xs text-foreground border border-border bg-surface hover:border-primary/50 whitespace-normal"
                  onClick={() => setLocalInput(suggestion)}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {/* Composer */}
        <div className="space-y-2 border-t border-border pt-3">
          <Textarea
            aria-label="Ask assistant"
            placeholder="Type your question or transaction details…"
            value={input}
            onChange={(e) => setLocalInput(e.target.value)}
            className="min-h-[72px] text-xs resize-none"
          />
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="chunky"
              disabled={!input.trim()}
              className="gap-1.5"
            >
              <span>Ask</span>
              <ArrowRightIcon className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
}
