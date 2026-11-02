"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  ArrowRightIcon,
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
      className="flex h-full w-80 shrink-0 flex-col border-s bg-card"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <SparklesIcon
          aria-hidden="true"
          weight="fill"
          className="size-4 text-ai"
        />
        <span className="font-semibold text-sm">AI assistant</span>
        <Badge variant="outline">Connected</Badge>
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
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {turns.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-2 text-center">
            <SparklesIcon
              aria-hidden="true"
              weight="fill"
              className="size-8 text-ai"
            />
            <p className="font-semibold">How can I help with your books?</p>
            <p className="text-muted-foreground text-xs">
              Answers use your books. Any entry the assistant prepares is only a
              draft until you review it.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div className="flex flex-col gap-3" key={turn.id}>
              <p className="ms-auto max-w-[90%] rounded-lg bg-primary px-3 py-2 text-primary-foreground text-sm">
                {turn.question}
              </p>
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
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner aria-hidden="true" />
            Reading your books…
          </div>
        ) : null}
        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <form
        className="flex flex-col gap-2 border-t p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(preset ?? question);
        }}
      >
        <Textarea
          aria-label="Ask the AI assistant"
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
          placeholder="Ask a question about your books…"
          rows={3}
          value={preset ?? question}
        />
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((suggestion) => (
            <Button
              disabled={pending}
              key={suggestion}
              onClick={() => submit(suggestion)}
              size="xs"
              type="button"
              variant="chunky"
            >
              {suggestion}
            </Button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button
            render={
              <Link href={chatId ? `/assistant/${chatId}` : "/assistant"} />
            }
            size="xs"
            variant="ghost"
          >
            Open full assistant
          </Button>
          <Button
            disabled={pending || (preset ?? question).trim() === ""}
            size="sm"
            type="submit"
          >
            <ArrowRightIcon aria-hidden="true" className="size-4" />
            Ask
          </Button>
        </div>
      </form>
    </aside>
  );
}
