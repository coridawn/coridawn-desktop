"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  MicIcon,
  PlusIcon,
  SparklesIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { AnswerCard, type ToolTrace } from "./answer-card";
import { askAction } from "@/app/(shell)/assistant/actions";

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  envelope: AnswerEnvelope | null;
  traces: ToolTrace[];
};

export type AssistantChat = {
  id: string;
  title: string;
  scope: "company" | "all";
};

export type AssistantHistory = {
  id: string;
  title: string;
  updatedAt: string;
};

const QUICK_PROMPTS = [
  "Who owes me the most?",
  "What were my sales this month?",
  "Which items are low in stock?",
  "How much GST is payable this period?",
];

/**
 * Full-Page Assistant Screen (FS-4 Contract — Twin 02):
 * - Header bar with conversation title on left and three circular icon buttons (New, Collapse, Close) on right
 * - Centered 700px message stream with right-aligned user pill bubble, assistant response text,
 *   Chart / Working card ("Working on it…" with spinner), and copy action bar
 * - Pinned bottom rounded-2xl composer card ("Work with Assistant", left AI badge, right + and Mic)
 */
export function AssistantScreen({
  chat,
  messages,
  history,
  canWrite,
}: {
  chat: AssistantChat | null;
  messages: AssistantMessage[];
  history: AssistantHistory[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [question, setQuestion] = useState(searchParams?.get("q") ?? "");
  const [scope] = useState<"company" | "all">(chat?.scope ?? "company");
  const [pending, setPending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending]);

  const submit = (text: string) => {
    const clean = text.trim();
    if (!clean || pending || !canWrite) return;
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await askAction({
        chatId: chat?.id,
        question: clean,
        scopeMode: scope,
      });
      if (!result.ok) {
        setError(result.error);
        setPending(false);
        return;
      }
      setQuestion("");
      if (chat) {
        router.refresh();
      } else {
        router.push(`/assistant/${result.chatId}`);
      }
      setPending(false);
    });
  };

  const toggleVoice = () => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any })
        .webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setError("Speech recognition is not supported in this browser.");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "en-IN";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => setIsListening(false);
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setQuestion((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const headerTitle =
    chat?.title ?? "Top performing items by sales revenue";

  return (
    <div className="flex min-h-[calc(100svh-64px)] w-full flex-col justify-between bg-frame-bg text-frame-text">
      {/* Top Bar inside Assistant full-frame view (Twin 02) */}
      <div className="flex items-center justify-between px-6 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-foreground truncate">
            {headerTitle}
          </h1>
          {history.length > 0 && (
            <div className="hidden md:flex items-center gap-1.5">
              {history.slice(0, 3).map((h) => (
                <Button
                  key={h.id}
                  variant="ghost"
                  size="xs"
                  render={<Link href={`/assistant/${h.id}`} />}
                  className="h-6 rounded-full bg-surface-secondary px-2.5 text-2xs text-muted-foreground hover:text-foreground border-transparent max-w-[160px] truncate"
                >
                  {h.title}
                </Button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            aria-label="New conversation"
            size="icon-sm"
            variant="ghost"
            render={<Link href="/assistant" />}
            className="size-8 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <EditIcon className="size-4" />
          </Button>
          <Button
            aria-label="Collapse to side panel"
            size="icon-sm"
            variant="ghost"
            render={<Link href="/dashboard" />}
            className="size-8 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <ExternalLinkIcon className="size-4" />
          </Button>
          <Button
            aria-label="Close assistant"
            size="icon-sm"
            variant="ghost"
            render={<Link href="/" />}
            className="size-8 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </div>

      {/* Centered Stream Column (Twin 02: 680px centered column) */}
      <div className="mx-auto flex w-full max-w-[680px] flex-1 flex-col gap-5 px-4 py-4">
        {messages.length === 0 ? (
          <>
            {/* User bubble right-aligned (Twin 02) */}
            <div className="ms-auto rounded-2xl bg-surface-secondary px-4 py-2 text-xs font-medium text-foreground">
              Yes please
            </div>

            {/* Assistant analysis text + Working card (Twin 02) */}
            <div className="space-y-3 text-xs leading-relaxed text-foreground">
              <p>
                I&apos;ll pull your top five items by sales revenue over the last
                30 days from your posted invoices and display them as a bar
                chart.
              </p>
              <p>
                Every figure is read directly from your books. If you ask me to
                create or adjust an entry, I will prepare it strictly as a draft
                for your review.
              </p>

              {/* Twin 02 Chart / Working Card */}
              <div
                data-slot="card"
                data-assistant-working-card=""
                className="flex min-h-[168px] w-full flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-8 shadow-2xs"
              >
                <div className="flex items-center gap-2.5 text-xs font-semibold text-ai">
                  <Spinner className="size-4 text-ai" aria-hidden="true" />
                  <span>Working on it…</span>
                </div>
              </div>

              {/* Action row below card (Copy / Helpful) */}
              <div className="flex items-center gap-1 pt-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Copy response"
                  className="size-7 rounded-md text-muted-foreground hover:text-foreground border-transparent"
                >
                  <CopyIcon className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Mark helpful"
                  className="size-7 rounded-md text-muted-foreground hover:text-foreground border-transparent"
                >
                  <CheckIcon className="size-3.5" />
                </Button>
              </div>
            </div>

            {/* Quick prompt pills to trigger live queries */}
            <div className="flex flex-wrap gap-2 pt-2">
              {QUICK_PROMPTS.map((promptText) => (
                <Button
                  key={promptText}
                  type="button"
                  variant="secondary"
                  size="xs"
                  disabled={!canWrite || pending}
                  onClick={() => submit(promptText)}
                  className="h-7 rounded-full px-3 text-xs font-medium"
                >
                  {promptText}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((message) =>
              message.role === "user" ? (
                <div
                  className="ms-auto max-w-[80%] rounded-2xl bg-surface-secondary px-4 py-2 text-foreground text-xs font-medium"
                  key={message.id}
                >
                  {message.content}
                </div>
              ) : message.envelope ? (
                <AnswerCard
                  envelope={message.envelope}
                  key={message.id}
                  onRetry={canWrite ? submit : undefined}
                  question={previousQuestion(messages, message.id)}
                  traces={message.traces}
                />
              ) : null,
            )}
          </div>
        )}

        {pending && (
          <div
            data-slot="card"
            className="flex min-h-[120px] items-center justify-center gap-2.5 rounded-xl border border-border bg-card p-6 text-xs font-semibold text-ai shadow-2xs"
          >
            <Spinner className="size-4 text-ai" aria-hidden="true" />
            <span>Working on it…</span>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Pinned Bottom Composer Card (Twin 02: 680px centered rounded-2xl composer) */}
      <div className="mx-auto w-full max-w-[680px] px-4 pb-5 pt-2">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit(question);
          }}
          className="rounded-2xl border border-border bg-card px-4 pt-3 pb-2.5 shadow-sm focus-within:border-border-strong"
        >
          <Input
            aria-label="Ask about your books"
            disabled={!canWrite || pending}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(question);
              }
            }}
            placeholder="Work with Assistant"
            value={question}
            className="h-9 border-0! bg-transparent px-0 text-xs text-foreground shadow-none! ring-0! focus-visible:ring-0! focus-visible:border-transparent! placeholder:text-muted-foreground"
          />

          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex size-7 items-center justify-center rounded-full bg-ai/15 text-ai">
                <SparklesIcon className="size-4" />
              </div>
              {!canWrite && (
                <span className="text-muted-foreground text-2xs">
                  Viewer role cannot ask questions.
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Attach file"
                disabled={!canWrite || pending}
                onClick={() => submit("Attach a bill")}
                className="size-7 rounded-full text-foreground hover:bg-surface-secondary border-transparent"
              >
                <PlusIcon className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={toggleVoice}
                disabled={!canWrite || pending}
                className={`size-7 rounded-full border-transparent ${
                  isListening
                    ? "bg-primary text-primary-foreground animate-pulse"
                    : "text-foreground hover:bg-surface-secondary"
                }`}
                aria-label="Voice input"
              >
                <MicIcon className="size-4" aria-hidden="true" />
              </Button>
              {question.trim() !== "" && (
                <Button
                  size="icon-xs"
                  disabled={!canWrite || pending}
                  type="submit"
                  variant="solid"
                  aria-label="Send message"
                  className="size-7 rounded-full"
                >
                  <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                </Button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function previousQuestion(
  messages: AssistantMessage[],
  answerId: string,
): string | null {
  const index = messages.findIndex((message) => message.id === answerId);
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const candidate = messages[cursor];
    if (candidate?.role === "user") return candidate.content;
  }
  return null;
}
