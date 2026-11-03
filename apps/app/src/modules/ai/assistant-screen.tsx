"use client";

import * as React from "react";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  MicIcon,
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { AnswerCard, type ToolTrace } from "./answer-card";
import {
  attachBillDraftAction,
  deleteChatAction,
  renameChatAction,
} from "@/app/(shell)/assistant/actions";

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

type LiveStep = {
  tool: string;
  label: string;
  status: "running" | "done" | "failed";
  elapsedMs?: number;
};

const QUICK_PROMPTS = [
  "Who owes me the most?",
  "What were my sales this month?",
  "Top 5 items by sales",
  "Which items are low in stock?",
  "How much GST is payable this period?",
];

const SLASH_COMMANDS = [
  { cmd: "/report", label: "Run report", fill: "Show trial balance report" },
  { cmd: "/party", label: "Party statement", fill: "Who owes me the most?" },
  { cmd: "/item", label: "Top items", fill: "Top 5 items by sales" },
  { cmd: "/stock", label: "Stock position", fill: "Which items are low in stock?" },
];

export function AssistantScreen({
  chat,
  messages: initialMessages,
  history: initialHistory,
  canWrite,
}: {
  chat: AssistantChat | null;
  messages: AssistantMessage[];
  history: AssistantHistory[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<AssistantMessage[]>(initialMessages);
  const [history, setHistory] = useState<AssistantHistory[]>(initialHistory);
  const [activeChatId, setActiveChatId] = useState<string | null>(chat?.id ?? null);
  const [question, setQuestion] = useState(searchParams?.get("q") ?? "");
  const [scope, setScope] = useState<"company" | "all">(chat?.scope ?? "company");
  const [pending, setPending] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [shareCopied, setShareCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const streamContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    setHistory(initialHistory);
  }, [initialHistory]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPending(false);
    setStatusLabel(null);
  };

  const submit = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || pending) return;
    setPending(true);
    setError(null);
    setStatusLabel("Thinking");
    setLiveSteps([]);
    setStreamingText("");
    setLiveAnnouncement("Assistant is working on your question.");

    const userMsgId = `user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        content: clean,
        envelope: null,
        traces: [],
      },
    ]);
    setQuestion("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/assistant/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: activeChatId ?? undefined,
          question: clean,
          scopeMode: scope,
          streamDelayMs: reducedMotion ? 10 : 45,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errJson = await response.json().catch(() => null);
        throw new Error(errJson?.error ?? "Assistant request failed.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const eventMatch = /^event:\s*(.+)$/m.exec(frame);
          const dataMatch = /^data:\s*(.+)$/m.exec(frame);
          if (!eventMatch?.[1] || !dataMatch?.[1]) continue;
          const eventType = eventMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]);

          if (eventType === "status") {
            setStatusLabel(payload.label ?? "Thinking");
            if (payload.chatId) setActiveChatId(payload.chatId);
          } else if (eventType === "step") {
            setLiveSteps((prev) => {
              const existingIdx = prev.findIndex((s) => s.tool === payload.tool);
              if (existingIdx >= 0) {
                const copy = [...prev];
                copy[existingIdx] = payload;
                return copy;
              }
              return [...prev, payload];
            });
          } else if (eventType === "token") {
            if (reducedMotion) {
              setStreamingText(payload.text ?? "");
            } else {
              window.requestAnimationFrame(() => {
                setStreamingText(payload.text ?? "");
              });
            }
          } else if (eventType === "result") {
            const newChatId = payload.chatId as string;
            setActiveChatId(newChatId);
            setMessages((prev) => [
              ...prev,
              {
                id: payload.messageId ?? `assistant-${Date.now()}`,
                role: "assistant",
                content: payload.envelope.skeleton,
                envelope: payload.envelope,
                traces: payload.traces ?? [],
              },
            ]);
            setStreamingText("");
            setStatusLabel(null);
            setLiveAnnouncement(`Assistant answered: ${payload.envelope.skeleton}`);
          } else if (eventType === "error") {
            setError(payload.error ?? "Assistant error.");
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Could not reach Assistant.");
      }
    } finally {
      setPending(false);
      setStatusLabel(null);
      abortRef.current = null;
    }
  };

  const openFilePicker = () => {
    if (typeof document === "undefined") return;
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/*,application/pdf";
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      setPending(true);
      setError(null);
      setStatusLabel("Reading bill image…");
      try {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result ?? "");
            const comma = result.indexOf(",");
            resolve(comma >= 0 ? result.slice(comma + 1) : result);
          };
          reader.onerror = () => reject(new Error("Could not read file."));
          reader.readAsDataURL(file);
        });
        const outcome = await attachBillDraftAction({
          fileName: file.name,
          mimeType: file.type || "image/png",
          base64Data,
        });
        if (!outcome.ok) {
          setError(outcome.error);
        } else {
          await submit(`Show my recent purchase entries (${outcome.summary})`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to attach bill.");
      } finally {
        setPending(false);
        setStatusLabel(null);
      }
    };
    picker.click();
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

  const lastUserMessage = [...messages].reverse().find((m) => m.role === "user")?.content ?? null;

  const editLastMessage = () => {
    if (!lastUserMessage || pending) return;
    setQuestion(lastUserMessage);
  };

  const shareConversation = async () => {
    if (typeof window === "undefined") return;
    const url = activeChatId
      ? `${window.location.origin}/assistant/${activeChatId}`
      : `${window.location.origin}/assistant`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
    } catch {
      setShareCopied(false);
    }
  };

  const handleRenameChat = async (id: string) => {
    if (!renameText.trim()) {
      setRenamingId(null);
      return;
    }
    await renameChatAction({ chatId: id, title: renameText.trim() });
    setHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, title: renameText.trim() } : item)),
    );
    setRenamingId(null);
  };

  const handleDeleteChat = async (id: string) => {
    await deleteChatAction({ chatId: id });
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (activeChatId === id) {
      setActiveChatId(null);
      setMessages([]);
      router.push("/assistant");
    }
  };

  const filteredHistory = history.filter((h) =>
    h.title.toLowerCase().includes(historySearch.trim().toLowerCase()),
  );

  const showSlashMenu = question.startsWith("/");
  const headerTitle = chat?.title ?? "Top performing items by sales revenue";

  return (
    <div className="flex min-h-[calc(100svh-64px)] w-full flex-col justify-between bg-frame-bg text-frame-text">
      {/* Screen-reader live region announcing finished answers (D7) */}
      <div
        aria-live="polite"
        aria-atomic="true"
        data-testid="assistant-live-region"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      {/* Top Bar inside Assistant full-frame view (Twin 02) */}
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-foreground truncate">
            {headerTitle}
          </h1>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => setHistoryOpen((prev) => !prev)}
            data-testid="assistant-history-toggle"
          >
            History ({history.length})
          </Button>
          {activeChatId && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={shareConversation}
              aria-label="Share conversation link inside business"
            >
              {shareCopied ? "Link copied" : "Share"}
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            aria-label="New conversation"
            size="icon-xs"
            variant="ghost"
            onClick={() => {
              setActiveChatId(null);
              setMessages([]);
              setQuestion("");
              router.push("/assistant");
            }}
            className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <EditIcon className="size-4" />
          </Button>
          <Button
            aria-label="Collapse to side panel"
            size="icon-xs"
            variant="ghost"
            render={<Link href="/dashboard" />}
            className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <ExternalLinkIcon className="size-4" />
          </Button>
          <Button
            aria-label="Close assistant"
            size="icon-xs"
            variant="ghost"
            render={<Link href="/" />}
            className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </div>

      {/* Collapsible History Drawer / Rail (D6) */}
      {historyOpen && (
        <div
          data-testid="assistant-history-rail"
          className="mx-auto w-full max-w-[680px] border-b border-border bg-surface-subdued px-4 py-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <Input
              aria-label="Search conversation history"
              placeholder="Search past conversations…"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="h-7 max-w-xs text-xs"
            />
            <span className="text-xs text-muted-foreground">
              Scoped to this business
            </span>
          </div>
          {filteredHistory.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">
              No saved conversations match your search.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-48 overflow-y-auto">
              {filteredHistory.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-card px-3 py-1.5 border border-border"
                >
                  {renamingId === item.id ? (
                    <div className="flex flex-1 items-center gap-1.5">
                      <Input
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="h-7 text-xs"
                        aria-label="Conversation title"
                      />
                      <Button
                        type="button"
                        size="xs"
                        variant="solid"
                        onClick={() => handleRenameChat(item.id)}
                      >
                        Save
                      </Button>
                    </div>
                  ) : (
                    <Link
                      href={`/assistant/${item.id}`}
                      className="flex-1 truncate text-xs font-medium text-foreground hover:underline"
                    >
                      {item.title}
                    </Link>
                  )}
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Rename ${item.title}`}
                      onClick={() => {
                        setRenamingId(item.id);
                        setRenameText(item.title);
                      }}
                    >
                      <EditIcon className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => handleDeleteChat(item.id)}
                    >
                      <TrashIcon className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Centered Stream Column (Twin 02: 680px centered column) */}
      <div
        ref={streamContainerRef}
        className="mx-auto flex w-full max-w-[680px] flex-1 flex-col gap-5 px-4 py-4"
      >
        {messages.length === 0 && !pending ? (
          <>
            {/* User bubble right-aligned (Twin 02) */}
            <div className="ms-auto rounded-2xl bg-surface-secondary px-4 py-2 text-sm font-medium text-foreground">
              Yes please
            </div>

            {/* Assistant analysis text + Working card (Twin 02) */}
            <div className="space-y-3 text-sm leading-relaxed text-foreground">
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
                className="flex min-h-[168px] w-full flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-8"
              >
                <div className="flex items-center gap-2.5 text-sm font-semibold text-ai">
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
                  className="size-7 rounded-lg text-muted-foreground hover:text-foreground border-transparent"
                >
                  <CopyIcon className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Mark helpful"
                  className="size-7 rounded-lg text-muted-foreground hover:text-foreground border-transparent"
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
                  disabled={pending}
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
                  className="ms-auto flex items-center gap-2 max-w-[80%]"
                  key={message.id}
                >
                  <div className="rounded-2xl bg-surface-secondary px-4 py-2 text-foreground text-sm font-medium">
                    {message.content}
                  </div>
                </div>
              ) : message.envelope ? (
                <AnswerCard
                  envelope={message.envelope}
                  key={message.id}
                  messageId={message.id}
                  onRetry={submit}
                  question={previousQuestion(messages, message.id)}
                  traces={message.traces}
                />
              ) : null,
            )}
          </div>
        )}

        {/* Live Streaming Status + Step Chips + Incremental Prose Reveal (D6) */}
        {pending && (
          <div
            data-slot="card"
            data-testid="assistant-streaming-card"
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ai">
                <Spinner className="size-4 text-ai" aria-hidden="true" />
                <span data-testid="assistant-thinking-status">
                  {statusLabel ?? "Thinking"}
                </span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={stopGeneration}
                data-testid="assistant-stop-btn"
              >
                Stop
              </Button>
            </div>

            {liveSteps.length > 0 && (
              <div
                data-testid="assistant-live-steps"
                className="flex flex-wrap items-center gap-1.5"
              >
                {liveSteps.map((step) => (
                  <Badge
                    key={step.tool}
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                  >
                    {step.status === "done" ? (
                      <CheckIcon className="size-3 text-success" />
                    ) : (
                      <Spinner className="size-3 text-ai" />
                    )}
                    <span>{step.label}</span>
                    {typeof step.elapsedMs === "number" && (
                      <span className="tabular-nums text-muted-foreground">
                        {step.elapsedMs}ms
                      </span>
                    )}
                  </Badge>
                ))}
              </div>
            )}

            {streamingText && (
              <p
                data-testid="assistant-streaming-bubble"
                className="text-sm leading-relaxed text-foreground transition-opacity duration-150"
              >
                {streamingText}
              </p>
            )}
          </div>
        )}

        {lastUserMessage && !pending && (
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={editLastMessage}
              data-testid="assistant-edit-last-btn"
            >
              <EditIcon className="size-3.5" />
              <span>Edit last question</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => submit(lastUserMessage)}
              data-testid="assistant-regenerate-btn"
            >
              <RefreshCwIcon className="size-3.5" />
              <span>Regenerate</span>
            </Button>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
          >
            {error}
          </p>
        )}
      </div>

      {/* Pinned Bottom Composer Card (Twin 02: 680px centered rounded-2xl composer) */}
      <div className="mx-auto w-full max-w-[680px] px-4 pb-5 pt-2">
        {showSlashMenu && (
          <div
            data-testid="assistant-slash-menu"
            className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-2"
          >
            <span className="px-2 text-xs font-medium text-muted-foreground">
              Commands:
            </span>
            {SLASH_COMMANDS.map((item) => (
              <Button
                key={item.cmd}
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => setQuestion(item.fill)}
              >
                <span className="font-semibold">{item.cmd}</span>
                <span className="text-muted-foreground">{item.label}</span>
              </Button>
            ))}
          </div>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit(question);
          }}
          className="rounded-2xl border border-border bg-card px-4 pt-3 pb-2.5 focus-within:border-border-strong"
        >
          <Input
            aria-label="Ask about your books"
            disabled={pending}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(question);
              }
            }}
            placeholder="Work with Assistant (type / for commands)"
            value={question}
            className="h-9 border-0! bg-transparent px-0 text-sm text-foreground shadow-none! ring-0! focus-visible:ring-0! focus-visible:border-transparent! placeholder:text-muted-foreground"
          />

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex size-7 items-center justify-center rounded-full bg-ai/15 text-ai">
                <SparklesIcon className="size-4" />
              </div>

              {/* Scope Switch Pill (D2: "This business" vs "All my businesses") */}
              <Button
                type="button"
                size="xs"
                variant="secondary"
                data-testid="assistant-scope-toggle"
                onClick={() =>
                  setScope((prev) => (prev === "company" ? "all" : "company"))
                }
                aria-label="Toggle business scope"
                className="h-7 rounded-full px-3 text-xs font-medium"
              >
                {scope === "all" ? "All my businesses" : "This business"}
              </Button>

              {!canWrite && (
                <span className="text-muted-foreground text-xs">
                  Read-only access (drafts disabled)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Attach bill image or PDF"
                disabled={!canWrite || pending}
                onClick={openFilePicker}
                className="size-7 rounded-full text-foreground hover:bg-surface-secondary border-transparent"
              >
                <PlusIcon className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={toggleVoice}
                disabled={pending}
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
                  disabled={pending}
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
