"use client";

import * as React from "react";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowUpIcon,
  EditIcon,
  ExternalLinkIcon,
  MicIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@indisoftpro/ui/components/ui/input-group";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { AnswerCard, type ToolTrace } from "./answer-card";
import { StreamingText } from "@/components/assistant/streaming-text";
import { generateConversationTitle } from "@indisoftpro/ai";
import {
  Bubble,
  BubbleContent,
  Message,
  MessageContent,
} from "@/components/ai-elements/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ai-elements/message-scroller";
import { Reasoning } from "@/components/ai-elements/reasoning";
import {
  Suggestion,
  Suggestions,
} from "@/components/ai-elements/suggestion";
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

const ROTATING_STATUSES = [
  "Thinking…",
  "Tallying accounts…",
  "Checking GST schedules…",
  "Reconciling balances…",
  "Inspecting ledgers…",
  "Totting up figures…",
  "Balancing the books…",
];

const QUICK_PROMPTS = [
  "Show my sales for this FY",
  "Which items are low in stock?",
  "Who owes me money?",
  "Top 5 items by sales",
  "How much GST is payable this period?",
];

const SLASH_COMMANDS = [
  { cmd: "/report", label: "Run report", fill: "Show trial balance report" },
  { cmd: "/party", label: "Party statement", fill: "Who owes me the most?" },
  { cmd: "/item", label: "Top items", fill: "Top 5 items by sales" },
  {
    cmd: "/stock",
    label: "Stock position",
    fill: "Which items are low in stock?",
  },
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
  const [activeChatId, setActiveChatId] = useState<string | null>(
    chat?.id ?? null,
  );
  const [question, setQuestion] = useState(searchParams?.get("q") ?? "");
  const [scope, setScope] = useState<"company" | "all">(
    chat?.scope ?? "company",
  );
  const [pending, setPending] = useState(false);
  const [_statusLabel, setStatusLabel] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  const [statusIndex, setStatusIndex] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const msgSeqRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!pending) return;
    const interval = setInterval(() => {
      setStatusIndex((prev) => (prev + 1) % ROTATING_STATUSES.length);
    }, 1800);
    return () => clearInterval(interval);
  }, [pending]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setMessages(initialMessages);
    });
    return () => {
      cancelled = true;
    };
  }, [initialMessages]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setHistory(initialHistory);
    });
    return () => {
      cancelled = true;
    };
  }, [initialHistory]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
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

    msgSeqRef.current += 1;
    const userMsgId = `user-${msgSeqRef.current}`;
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
              const existingIdx = prev.findIndex(
                (s) => s.tool === payload.tool,
              );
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
            msgSeqRef.current += 1;
            const fallbackAssistantId = `assistant-${msgSeqRef.current}`;
            setMessages((prev) => [
              ...prev,
              {
                id: payload.messageId ?? fallbackAssistantId,
                role: "assistant",
                content: payload.envelope.skeleton,
                envelope: payload.envelope,
                traces: payload.traces ?? [],
              },
            ]);
            setStreamingText("");
            setStatusLabel(null);
            setLiveAnnouncement(
              `Assistant answered: ${payload.envelope.skeleton}`,
            );
          } else if (eventType === "error") {
            setError(payload.error ?? "Assistant error.");
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(
          err instanceof Error ? err.message : "Could not reach Assistant.",
        );
      }
    } finally {
      setPending(false);
      setStatusLabel(null);
      abortRef.current = null;
    }
  };

  const handleBillFile = async (file: File) => {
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

  const openFilePicker = () => {
    fileInputRef.current?.click();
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

  const lastUserMessage =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? null;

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
      prev.map((item) =>
        item.id === id ? { ...item, title: renameText.trim() } : item,
      ),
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
  const headerTitle =
    chat?.title ??
    (messages[0]?.content
      ? generateConversationTitle(messages[0].content)
      : "Munshi");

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
      <div className="flex items-center justify-between border-b border-border bg-card px-6 py-3">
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
            className="size-7 rounded-md bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <EditIcon className="size-4" />
          </Button>
          <Button
            aria-label="Collapse to side panel"
            size="icon-xs"
            variant="ghost"
            render={<Link href="/dashboard" />}
            className="size-7 rounded-md bg-surface-secondary text-foreground hover:bg-muted border-transparent"
          >
            <ExternalLinkIcon className="size-4" />
          </Button>
          <Button
            aria-label="Close assistant"
            size="icon-xs"
            variant="ghost"
            render={<Link href="/" />}
            className="size-7 rounded-md bg-surface-secondary text-foreground hover:bg-muted border-transparent"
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
      <MessageScrollerProvider>
        <MessageScroller className="mx-auto w-full max-w-[680px] flex-1">
          <MessageScrollerViewport className="px-4 py-4">
            <MessageScrollerContent className="gap-5">
              {messages.length === 0 && !pending ? (
                <div className="my-auto flex flex-col items-center justify-center gap-4 px-4 py-12 text-center">
                  <div className="max-w-md space-y-1.5">
                    <h2 className="text-xl font-semibold tracking-tight text-foreground">
                      How can I help with your books today?
                    </h2>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Ask questions about your sales, track overdue customer invoices,
                      check stock valuation, or generate draft accounting entries.
                    </p>
                  </div>
                  <Suggestions className="max-w-lg justify-center pt-2">
                    {QUICK_PROMPTS.map((promptText) => (
                      <Suggestion
                        key={promptText}
                        disabled={pending}
                        onClick={() => submit(promptText)}
                      >
                        {promptText}
                      </Suggestion>
                    ))}
                  </Suggestions>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {messages.map((message) => {
                    if (message.role === "user") {
                      return (
                        <MessageScrollerItem
                          key={message.id}
                          messageId={message.id}
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble align="end" variant="muted">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {message.content}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      );
                    }
                    if (!message.envelope) return null;
                    return (
                      <MessageScrollerItem
                        key={message.id}
                        messageId={message.id}
                      >
                        <Message>
                          <MessageContent>
                            <AnswerCard
                              envelope={message.envelope}
                              messageId={message.id}
                              onRetry={submit}
                              question={previousQuestion(messages, message.id)}
                              traces={message.traces}
                            />
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    );
                  })}
                </div>
              )}

              {pending && (
                <MessageScrollerItem messageId="assistant-pending" scrollAnchor>
                  <div
                    data-slot="trace"
                    data-testid="assistant-streaming-card"
                    className="flex flex-col gap-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-medium text-primary">
                      <Spinner className="size-4" aria-hidden="true" />
                      <span data-testid="assistant-thinking-status">
                        {ROTATING_STATUSES[statusIndex]}
                      </span>
                    </div>

                    {liveSteps.length > 0 && (
                      <Reasoning
                        steps={liveSteps.map((step) => ({
                          id: step.tool,
                          label: step.label,
                          elapsedMs: step.elapsedMs,
                          status: step.status,
                        }))}
                      />
                    )}

                    {streamingText && (
                      <div
                        data-testid="assistant-streaming-bubble"
                        className="text-sm leading-relaxed text-foreground transition-opacity duration-150"
                      >
                        <StreamingText text={streamingText} isStreaming />
                      </div>
                    )}
                  </div>
                </MessageScrollerItem>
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
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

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
        >
          <Input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            aria-label="Attach bill image or PDF file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (file) void handleBillFile(file);
            }}
          />
          <InputGroup className="rounded-xl bg-card shadow-(--p-shadow-100)">
            <InputGroupTextarea
              ref={textareaRef}
              aria-label="Ask about your books"
              className="min-h-9 max-h-40 resize-none px-1 pt-0.5"
              disabled={pending}
              maxLength={500}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  submit(question);
                }
              }}
              placeholder="Ask Munshi… (type / for commands)"
              value={question}
            />
            <InputGroupAddon
              align="block-end"
              className="flex w-full items-center justify-between gap-2 border-t border-border/60 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  data-testid="assistant-scope-toggle"
                  onClick={() =>
                    setScope((prev) =>
                      prev === "company" ? "all" : "company",
                    )
                  }
                  aria-label="Toggle business scope"
                  className="h-7 rounded-md px-3 text-xs font-medium"
                >
                  {scope === "all" ? "All my businesses" : "This business"}
                </Button>
                {!canWrite && (
                  <span className="truncate text-xs text-muted-foreground">
                    Read-only access
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Attach bill image or PDF"
                  disabled={!canWrite || pending}
                  onClick={openFilePicker}
                >
                  <PlusIcon className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={toggleVoice}
                  disabled={!canWrite || pending}
                  className={
                    isListening
                      ? "animate-pulse bg-primary text-primary-foreground"
                      : "text-foreground"
                  }
                  aria-label="Voice input"
                >
                  <MicIcon className="size-4" aria-hidden="true" />
                </Button>
                {pending ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="secondary"
                    onClick={stopGeneration}
                    aria-label="Stop generating"
                  >
                    <span className="size-2.5 rounded-2xs bg-foreground" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    size="icon-sm"
                    variant="primary"
                    disabled={!canWrite || !question.trim()}
                    aria-label="Send message"
                  >
                    <ArrowUpIcon className="size-4" />
                  </Button>
                )}
              </div>
            </InputGroupAddon>
          </InputGroup>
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
