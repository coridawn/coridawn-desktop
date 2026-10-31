"use client";

import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { SparklesIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "./ai-panel-context";

const suggestions = [
  "Draft a sales invoice",
  "Explain this month's P&L",
  "Find unreconciled bank entries",
];

// Static shell: the AiProvider is wired in a later phase. AI may only create drafts.
export function AiPanel() {
  const { open, preset, setOpen } = useAiPanel();
  if (!open) return null;
  return (
    <aside
      aria-label="AI assistant"
      className="flex h-full w-80 shrink-0 flex-col border-s bg-card"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <SparklesIcon
          aria-hidden="true"
          weight="fill"
          className="size-4 text-ai"
        />
        <span className="font-semibold text-sm">AI assistant</span>
        <Badge variant="outline">Preview</Badge>
        <Button
          aria-label="Close AI panel"
          className="ms-auto"
          onClick={() => setOpen(false)}
          size="icon-sm"
          variant="ghost"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
        <SparklesIcon
          aria-hidden="true"
          weight="fill"
          className="size-8 text-ai"
        />
        <p className="font-semibold">How can I help with your books?</p>
        <p className="text-muted-foreground text-xs">
          Suggestions are saved as drafts. Nothing is posted until you review
          it.
        </p>
      </div>
      <div className="flex flex-col gap-2 border-t p-3">
        {preset && (
          <p className="text-muted-foreground text-xs">
            This question is queued. The assistant is not connected yet, so it
            cannot answer.
          </p>
        )}
        <Textarea
          aria-label="Ask the AI assistant"
          disabled
          placeholder="Ask a question or describe a voucher…"
          value={preset ?? ""}
        />
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <Button disabled key={s} size="xs" variant="chunky">
              {s}
            </Button>
          ))}
        </div>
      </div>
    </aside>
  );
}
