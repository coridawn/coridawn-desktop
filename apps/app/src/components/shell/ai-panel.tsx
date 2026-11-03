"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
  PlusIcon,
  SparklesIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { AnswerCard, type ToolTrace } from "@/modules/ai/answer-card";
import { askAction } from "@/app/(shell)/assistant/actions";
import { useAiPanel } from "./ai-panel-context";

const suggestions = [
  "What were my sales this month?",
  "Who owes me the most?",
  "Which items are low in stock?",
];

type PanelTurn = {
  id: string;
  question: string;
  envelope: AnswerEnvelope;
  traces: ToolTrace[];
};

/**
 * Right Assistant Panel (FS-1 Contract — Twin 09/10):
 * - Separate white rounded frame beside the main frame (23.5% width, 5px gap)
 * - Header: Avatar mark, title ("Assistant"), and three round icon buttons (New, Expand, Close)
 * - Message stream and composer at the bottom
 */
export function AiPanel() {
  const { open, preset, setOpen, clearPreset } = useAiPanel();
  const [question, setQuestion] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(raw: string) {
    const clean = raw.trim();
    if (!clean || pending) return;
    setError(null);
    clearPreset();
    setQuestion(clean);
    const turnId = Date.now();
    startTransition(async () => {
      try {
        const result = await askAction({
          chatId: chatId ?? undefined,
          question: clean,
        });
        if (!result.ok) {
          setError(result.error);
          if (result.error === "That conversation is not available.") {
            setChatId(null);
            setTurns([]);
          }
          return;
        }
        setChatId(result.chatId);
        setQuestion("");
        setTurns((current) => [
          ...current,
          {
            id: `${turnId}-${current.length}`,
            question: clean,
            envelope: result.answer.envelope,
            traces: result.answer.runs.map((run, index) => ({
              id: `${result.chatId}-${current.length}-${index}`,
              tool: run.tool,
              status: run.status,
              error: run.error,
            })),
          },
        ]);
      } catch (reason) {
        setError(
          reason instanceof Error ? reason.message : "The assistant failed.",
        );
      }
    });
  }

  if (!open) return null;

  return (
    <aside
      aria-label="AI assistant"
      data-ai-panel=""
      data-state="open"
      className="flex h-full w-[23.5%] min-w-[320px] max-w-[460px] shrink-0 flex-col overflow-hidden rounded-[var(--radius-frame)] bg-frame-bg text-frame-text transition-all z-10"
    >
      {/* Header with title and three round icon buttons */}
      <div className="flex h-[52px] items-center justify-between border-b border-border px-4 py-2 bg-frame-bg">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex size-8 items-center justify-center rounded-full bg-ai/10 text-ai shrink-0">
            <SparklesIcon className="size-4" weight="fill" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-sm leading-tight text-foreground truncate">
              Assistant
            </span>
            <span className="text-2xs text-muted-foreground leading-tight truncate">
              Accounting assistant
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* New chat */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="New chat"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => {
                    setChatId(null);
                    setTurns([]);
                    setQuestion("");
                  }}
                  className="size-8 rounded-full bg-surface-secondary text-foreground hover:bg-muted"
                >
                  <PlusIcon className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>New chat</TooltipPopup>
          </Tooltip>

          {/* Expand to full page */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Expand to full page"
                  size="icon-sm"
                  variant="ghost"
                  render={
                    <Link href={chatId ? `/assistant/${chatId}` : "/assistant"} />
                  }
                  className="size-8 rounded-full bg-surface-secondary text-foreground hover:bg-muted"
                >
                  <ExternalLinkIcon className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>Full page assistant</TooltipPopup>
          </Tooltip>

          {/* Close */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Close assistant"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => setOpen(false)}
                  className="size-8 rounded-full bg-surface-secondary text-foreground hover:bg-muted"
                >
                  <XIcon className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>Close (Ctrl+J)</TooltipPopup>
          </Tooltip>
        </div>
      </div>

      {/* Message scroll area */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {turns.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-ai/10 text-ai">
              <SparklesIcon
                aria-hidden="true"
                weight="fill"
                className="size-7 text-ai"
              />
            </div>
            <p className="font-semibold text-base text-foreground">
              How can I help with your books?
            </p>
            <p className="text-muted-foreground text-xs max-w-xs leading-relaxed">
              Answers use your actual accounting records. Any entry prepared is saved only as a draft until you review it.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div className="flex flex-col gap-3" key={turn.id}>
              <div className="ms-auto max-w-[85%] rounded-2xl bg-surface-secondary px-3.5 py-2 text-foreground text-sm border border-border">
                {turn.question}
              </div>
              <AnswerCard
                envelope={turn.envelope}
                onRetry={submit}
                question={turn.question}
                traces={turn.traces}
              />
            </div>
          ))
        )}
        {pending ? (
          <div className="flex items-center gap-2 text-muted-foreground text-xs py-2">
            <Spinner aria-hidden="true" className="size-3.5" />
            Reading your books…
          </div>
        ) : null}
        {error ? (
          <p className="text-destructive text-xs py-1" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {/* Composer */}
      <form
        className="flex flex-col gap-2.5 border-t border-border p-3 bg-frame-bg"
        onSubmit={(event) => {
          event.preventDefault();
          submit(preset ?? question);
        }}
      >
        <Textarea
          aria-label="Ask Assistant"
          disabled={pending}
          maxLength={500}
          onChange={(event) => {
            setQuestion(event.target.value);
            if (preset !== null) clearPreset();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit(preset ?? question);
            }
          }}
          placeholder="Ask anything about your sales, stock or taxes…"
          rows={2}
          value={preset ?? question}
          className="resize-none text-xs rounded-xl"
        />
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((suggestion) => (
              <Button
                disabled={pending}
                key={suggestion}
                onClick={() => submit(suggestion)}
                size="xs"
                type="button"
                variant="secondary"
                className="rounded-full text-2xs h-7 px-3 text-foreground"
              >
                {suggestion}
              </Button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            render={<Link href={chatId ? `/assistant/${chatId}` : "/assistant"} />}
            size="xs"
            variant="ghost"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Open full assistant
          </Button>
          <Button
            disabled={pending || (preset ?? question).trim() === ""}
            size="sm"
            type="submit"
            variant="solid"
            className="h-8 text-xs px-3.5 rounded-full"
          >
            <ArrowRightIcon aria-hidden="true" className="size-3.5 mr-1" />
            Ask
          </Button>
        </div>
      </form>
    </aside>
  );
}
