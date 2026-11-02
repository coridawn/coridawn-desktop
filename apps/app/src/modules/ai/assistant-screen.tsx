"use client";

import { useMemo, useState, useTransition, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  FileTextIcon,
  ArrowRightIcon,
  SparklesIcon,
  XIcon,
  PlusIcon,
  SearchIcon,
  MicIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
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

const SUGGESTIONS = [
  { text: "Who owes me the most?", category: "Receivables" },
  { text: "What were my sales this month?", category: "Sales" },
  { text: "Which items are low in stock?", category: "Inventory" },
  { text: "How much did I spend this month?", category: "Expenses" },
];

const SCOPE_ITEMS = [
  { value: "company", label: "This company" },
  { value: "all", label: "All my companies" },
];

function groupHistory(items: AssistantHistory[]) {
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthAgo = new Date(dayStart);
  monthAgo.setDate(monthAgo.getDate() - 30);
  const groups: Array<{ label: string; items: AssistantHistory[] }> = [
    { label: "Today", items: [] },
    { label: "Last 30 days", items: [] },
    { label: "Older", items: [] },
  ];
  for (const item of items) {
    const when = new Date(item.updatedAt);
    const index = when >= dayStart ? 0 : when >= monthAgo ? 1 : 2;
    groups[index]!.items.push(item);
  }
  return groups.filter((group) => group.items.length > 0);
}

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
  const [searchHistory, setSearchHistory] = useState("");
  const [scope, setScope] = useState<"company" | "all">(
    chat?.scope ?? "company",
  );
  const [pending, setPending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const filteredHistory = useMemo(() => {
    if (!searchHistory.trim()) return history;
    const q = searchHistory.toLowerCase();
    return history.filter((h) => h.title.toLowerCase().includes(q));
  }, [history, searchHistory]);

  const grouped = useMemo(
    () => groupHistory(filteredHistory),
    [filteredHistory],
  );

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
    interface SpeechInstance {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onstart: (() => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      onresult:
        | ((event: { results: Array<Array<{ transcript: string }>> }) => void)
        | null;
      start: () => void;
    }
    interface WinSpeech {
      SpeechRecognition?: new () => SpeechInstance;
      webkitSpeechRecognition?: new () => SpeechInstance;
    }
    const win = window as unknown as WinSpeech;
    const SpeechRecognition =
      win.SpeechRecognition || win.webkitSpeechRecognition;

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
      recognition.onresult = (event) => {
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

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
      {/* Left Conversations Rail */}
      <aside className="hidden lg:flex flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-card">
        <Button
          render={<Link href="/assistant" />}
          size="sm"
          primaryCta
          className="w-full justify-center gap-1.5"
        >
          <PlusIcon aria-hidden="true" className="size-4" />
          New conversation
        </Button>

        <div className="relative w-full">
          <SearchIcon
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={searchHistory}
            onChange={(e) => setSearchHistory(e.target.value)}
            placeholder="Search conversations..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="flex flex-col gap-3 max-h-[calc(100vh-280px)] overflow-y-auto pt-1">
          {grouped.length === 0 ? (
            <p className="px-2 py-4 text-xs text-muted-foreground text-center">
              No conversations found.
            </p>
          ) : (
            grouped.map((group) => (
              <div className="flex flex-col gap-1" key={group.label}>
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const isActive = item.id === chat?.id;
                  return (
                    <Link
                      className={`truncate rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                        isActive
                          ? "bg-surface-subdued text-foreground font-semibold border border-border"
                          : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      }`}
                      href={`/assistant/${item.id}`}
                      key={item.id}
                    >
                      {item.title}
                    </Link>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="border-t border-border pt-2 mt-auto">
          <Button
            render={<Link href="/reports/ai" />}
            size="sm"
            variant="ghost"
            className="w-full justify-start gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <FileTextIcon aria-hidden="true" className="size-3.5" />
            Saved AI reports
          </Button>
        </div>
      </aside>

      {/* Right Active Chat Stream */}
      <section className="flex min-w-0 flex-col gap-4">
        {chat ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
            <div className="flex items-center gap-2.5">
              <div className="flex size-7 items-center justify-center rounded-full bg-surface-subdued border border-border text-foreground">
                <SparklesIcon className="size-3.5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  {chat.title}
                </h2>
                <span className="text-[11px] text-text-secondary">
                  {chat.scope === "all"
                    ? "Auditing all companies"
                    : "Auditing this company"}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" size="sm">
                {chat.scope === "all" ? "All companies" : "This company"}
              </Badge>
              <Button
                render={<Link href="/assistant" />}
                size="xs"
                variant="outline"
              >
                Start fresh
              </Button>
            </div>
          </div>
        ) : null}

        {/* Empty / Greeting State */}
        {!chat && messages.length === 0 && (
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-card">
            <div className="flex size-10 items-center justify-center rounded-xl bg-surface-subdued border border-border text-foreground">
              <SparklesIcon className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">
                Ask Sidekick about your books
              </h2>
              <p className="text-xs text-text-secondary leading-relaxed max-w-prose">
                Sidekick reads your books, invoices, transactions, and GST tax
                slabs in real time. Every answer cites exact report sources.
                Sidekick only prepares drafts; it never posts without your
                explicit review.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 pt-2">
              {SUGGESTIONS.map((item) => (
                <div
                  key={item.text}
                  role="button"
                  tabIndex={0}
                  onClick={() => submit(item.text)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      submit(item.text);
                    }
                  }}
                  className="flex items-center justify-between p-3 rounded-lg border border-border bg-surface-subdued hover:bg-surface-hover cursor-pointer transition-colors text-left"
                >
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary block">
                      {item.category}
                    </span>
                    <span className="text-xs font-medium text-foreground block">
                      {item.text}
                    </span>
                  </div>
                  <ArrowRightIcon
                    className="size-3.5 text-text-secondary shrink-0"
                    aria-hidden="true"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex flex-col gap-4">
          {messages.map((message) =>
            message.role === "user" ? (
              <div
                className="ms-auto max-w-[80%] rounded-2xl bg-surface-subdued border border-border px-4 py-2.5 text-foreground text-xs shadow-xs leading-relaxed"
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

          {pending && (
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-4 shadow-card text-xs text-muted-foreground">
              <Spinner className="size-4" aria-hidden="true" />
              <span>Sidekick is reading your books and compiling answers…</span>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Floating Composer */}
        <form
          className="rounded-xl border border-border bg-card p-3 shadow-popover space-y-2 mt-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit(question);
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <div className="flex items-center gap-2">
              <Select
                items={SCOPE_ITEMS}
                value={scope}
                onValueChange={(value) => setScope(value as "company" | "all")}
                disabled={Boolean(chat) || !canWrite}
              >
                <SelectTrigger className="h-7 text-xs w-40" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="company">This company</SelectItem>
                  <SelectItem value="all">All my companies</SelectItem>
                </SelectPopup>
              </Select>
            </div>
            {!canWrite && (
              <span className="text-muted-foreground text-[11px]">
                Viewer role cannot ask questions.
              </span>
            )}
          </div>

          <Textarea
            aria-label="Ask about your books"
            disabled={!canWrite || pending}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(question);
              }
            }}
            placeholder="Ask Sidekick in English or Hinglish (e.g. is mahine kitna sale hua?)..."
            rows={2}
            value={question}
            className="text-xs resize-none border-0 focus-visible:ring-0 p-1"
          />

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={toggleVoice}
                disabled={!canWrite || pending}
                className={`size-7 rounded-full ${
                  isListening
                    ? "bg-primary text-primary-foreground animate-pulse"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                aria-label="Voice input"
              >
                <MicIcon className="size-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="flex items-center gap-2">
              {pending && (
                <Button
                  onClick={() => setPending(false)}
                  size="xs"
                  type="button"
                  variant="ghost"
                  className="h-7 text-xs"
                >
                  <XIcon aria-hidden="true" className="size-3 mr-1" />
                  Stop
                </Button>
              )}
              <Button
                size="sm"
                disabled={!canWrite || pending || question.trim() === ""}
                type="submit"
                className="h-7 px-3 text-xs gap-1.5"
                aria-label="Ask"
              >
                Ask
                <ArrowRightIcon aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          </div>
        </form>
      </section>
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
