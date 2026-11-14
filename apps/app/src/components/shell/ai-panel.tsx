"use client";

import * as React from "react";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { generateConversationTitle } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@indisoftpro/ui/components/ui/input-group";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ClockIcon,
  EditIcon,
  ExternalLinkIcon,
  MicIcon,
  PlusIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { AnswerCard, type ToolTrace } from "@/modules/ai/answer-card";
import { StreamingText } from "@/components/assistant/streaming-text";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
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
  listChatsAction,
  getChatAction,
  attachBillDraftAction,
} from "@/app/(shell)/assistant/actions";
import { useAiPanel } from "./ai-panel-context";

type PanelTurn = {
  id: string;
  question: string;
  envelope: AnswerEnvelope;
  traces: ToolTrace[];
};

type LiveStep = {
  tool: string;
  label: string;
  status: "running" | "done" | "failed";
  elapsedMs?: number;
};

type ChatHistoryItem = {
  id: string;
  title: string;
  updatedAt: string;
  scope: "company" | "all";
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

export function AiPanel() {
  const { open, preset, setOpen, clearPreset } = useAiPanel();
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<"company" | "all">("company");
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [pendingUserQuestion, setPendingUserQuestion] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  // View state: "chat" or "history" drawer
  const [panelView, setPanelView] = useState<"chat" | "history">("chat");
  const [historyList, setHistoryList] = useState<ChatHistoryItem[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [statusIndex, setStatusIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const turnIdRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const submitStateRef = useRef<{
    submit: (raw: string) => Promise<void>;
    pending: boolean;
  }>({
    submit: async () => {},
    pending: false,
  });

  // Global Ctrl+/ or Cmd+/ and Ctrl+J shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === "/" || e.key === "j" || e.key === "J")
      ) {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, setOpen]);

  async function handleAttachBill(file: File) {
    if (!file || pending) return;
    setError(null);
    setPending(true);
    setLiveSteps([
      {
        tool: "scan_document",
        label: `Scanning ${file.name}…`,
        status: "running",
      },
    ]);
    setStatusIndex(0);
    setPanelView("chat");
    setLiveAnnouncement(`Scanning bill document: ${file.name}`);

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
      setError(err instanceof Error ? err.message : "Failed to scan document.");
    } finally {
      setPending(false);
    }
  }

  // Rotate status message every 1800ms while pending
  useEffect(() => {
    if (!pending) return;
    const interval = setInterval(() => {
      setStatusIndex((prev) => (prev + 1) % ROTATING_STATUSES.length);
    }, 1800);
    return () => clearInterval(interval);
  }, [pending]);

  // If preset arrives while open, execute immediately
  useEffect(() => {
    if (preset && open && !submitStateRef.current.pending) {
      void submitStateRef.current.submit(preset);
    }
  }, [preset, open]);

  // Load chat history when switching to history view
  useEffect(() => {
    if (panelView !== "history") return;
    let cancelled = false;
    void Promise.resolve()
      .then(() => {
        if (!cancelled) setLoadingHistory(true);
        return listChatsAction();
      })
      .then((res) => {
        if (!cancelled && res.ok) setHistoryList(res.history);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [panelView]);

  const loadConversation = async (id: string) => {
    setLoadingHistory(true);
    try {
      const res = await getChatAction(id);
      if (res.ok && res.chat) {
        setChatId(res.chat.id);
        setChatTitle(res.chat.title);
        setScope(res.chat.scope);
        setTurns(
          res.chat.messages.map((m) => ({
            id: m.id,
            question: m.question,
            envelope: m.envelope,
            traces: m.traces ?? [],
          })),
        );
        setPanelView("chat");
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleStopGenerating = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setPending(false);
    setStreamingText("");
  };

  async function submit(raw: string) {
    const clean = raw.trim();
    if (!clean || pending) return;
    setError(null);
    clearPreset();
    setQuestion("");
    setPendingUserQuestion(clean);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setPending(true);
    setLiveSteps([]);
    setStreamingText("");
    setStatusIndex(0);
    setPanelView("chat");
    setLiveAnnouncement("Munshi is checking your records.");

    // Generate concise title from first message if not already titled
    if (!chatTitle) {
      setChatTitle(generateConversationTitle(clean));
    }

    const turnId = ++turnIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/assistant/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: chatId ?? undefined,
          question: clean,
          scopeMode: scope,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        setError(`Failed to answer (${response.status}): ${errorText}`);
        return;
      }

      if (!response.body) {
        setError("Streaming response is empty.");
        return;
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
            if (payload.chatId && !chatId) {
              setChatId(payload.chatId);
            }
          } else if (eventType === "step") {
            setLiveSteps((current) => {
              const existingIndex = current.findIndex(
                (s) => s.tool === payload.tool,
              );
              if (existingIndex >= 0) {
                const next = [...current];
                next[existingIndex] = payload;
                return next;
              }
              return [...current, payload];
            });
          } else if (eventType === "token") {
            setStreamingText(payload.text ?? "");
          } else if (eventType === "result") {
            setChatId(payload.chatId);
            setTurns((current) => [
              ...current,
              {
                id: `${turnId}-${current.length}`,
                question: clean,
                envelope: payload.envelope,
                traces: payload.traces ?? [],
              },
            ]);
            setPendingUserQuestion(null);
            setStreamingText("");
            setLiveAnnouncement(
              `Munshi answered: ${payload.envelope.skeleton}`,
            );
          } else if (eventType === "error") {
            setError(payload.error ?? "Assistant failed.");
          }
        }
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") {
        setLiveAnnouncement("Generation stopped.");
        return;
      }
      setError(
        reason instanceof Error ? reason.message : "The stream disconnected.",
      );
    } finally {
      setPending(false);
      setPendingUserQuestion(null);
      abortRef.current = null;
    }
  }

  useEffect(() => {
    submitStateRef.current = { submit, pending };
  });

  if (!open) return null;

  // Filter history items by search query
  const filteredHistory = historyList.filter((h) =>
    h.title.toLowerCase().includes(historySearch.toLowerCase().trim()),
  );

  return (
    <aside
      aria-label="Munshi AI assistant"
      data-ai-panel=""
      data-testid="ai-panel"
      data-state="open"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleAttachBill(file);
      }}
      className="fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col overflow-hidden rounded-none bg-frame-bg text-frame-text transition-colors shadow-(--p-shadow-container) sm:max-w-md md:relative md:inset-auto md:z-10 md:w-[23.5%] md:min-w-90 md:max-w-120 md:rounded-frame md:shadow-none"
    >
      <Input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleAttachBill(file);
        }}
        aria-label="Upload document"
      />

      {isDragging && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-card/90 backdrop-blur-sm border-2 border-primary/50 rounded-frame p-6 text-center animate-in fade-in">
          <UploadIcon className="size-10 text-primary mb-2" />
          <p className="text-sm font-medium text-foreground">
            Drop invoice or bill here
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Images or PDF up to 10MB to scan and create purchase draft
          </p>
        </div>
      )}

      <div
        aria-live="polite"
        aria-atomic="true"
        data-testid="ai-panel-live-region"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      {/* Header (Indisoftpro Assistant layout) */}
      <div className="flex h-13 items-center justify-between px-4 py-2 border-b border-border/40 bg-frame-bg shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {panelView === "history" ? (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setPanelView("chat")}
              aria-label="Back to chat"
              className="size-7 rounded-md text-foreground hover:bg-surface-secondary"
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setPanelView("history")}
              aria-label="View conversations history"
              className="size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary"
            >
              <ClockIcon className="size-3.5" />
            </Button>
          )}

          <span
            data-testid="ai-panel-title"
            className="font-semibold text-sm text-foreground truncate"
          >
            {panelView === "history"
              ? "Conversations"
              : chatTitle || "Munshi"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="New chat"
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => {
                    setChatId(null);
                    setChatTitle(null);
                    setTurns([]);
                    setQuestion("");
                    setStreamingText("");
                    setPanelView("chat");
                  }}
                  className="size-7 rounded-md bg-surface-secondary text-foreground hover:bg-muted border-transparent"
                >
                  <EditIcon className="size-3.5" />
                </Button>
              }
            />
            <TooltipPopup>New chat</TooltipPopup>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Expand to full page"
                  size="icon-xs"
                  variant="ghost"
                  render={
                    <Link
                      href={chatId ? `/assistant/${chatId}` : "/assistant"}
                    />
                  }
                  className="size-7 rounded-md bg-surface-secondary text-foreground hover:bg-muted border-transparent"
                >
                  <ExternalLinkIcon className="size-3.5" />
                </Button>
              }
            />
            <TooltipPopup>Full page assistant</TooltipPopup>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Close assistant"
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => setOpen(false)}
                  className="size-7 rounded-md bg-surface-secondary text-foreground hover:bg-muted border-transparent"
                >
                  <XIcon className="size-3.5" />
                </Button>
              }
            />
            <TooltipPopup>Close (Ctrl+J)</TooltipPopup>
          </Tooltip>
        </div>
      </div>

      {/* Main Body: either History List or AI Elements Conversation Stream */}
      {panelView === "history" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 gap-2">
          <Input
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search conversations…"
            className="h-8 text-xs"
            aria-label="Search conversations"
          />

          {loadingHistory ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Loading past conversations…
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No conversations found.
            </div>
          ) : (
            <div className="flex flex-col gap-1 pt-1">
              {filteredHistory.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => loadConversation(item.id)}
                  className="flex h-auto w-full flex-col items-start gap-0.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-surface-secondary"
                >
                  <span className="truncate font-medium text-foreground">
                    {item.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {item.updatedAt
                      ? new Date(item.updatedAt).toLocaleDateString("en-IN")
                      : "Recent"}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Conversation Stream (Assistant plain prose, user gray pill, zero canned text) */
        <MessageScrollerProvider>
          <MessageScroller className="flex-1">
            <MessageScrollerViewport className="px-3 py-4">
              <MessageScrollerContent>
                {turns.length === 0 && !pending && !pendingUserQuestion && (
                  <div className="my-auto flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
                    <p className="text-xs font-medium text-muted-foreground">
                      Ask Munshi anything about your books, sales, GST, or inventory.
                    </p>
                  </div>
                )}

                {turns.map((turn) => (
                  <MessageScrollerItem
                    key={turn.id}
                    messageId={turn.id}
                    scrollAnchor
                  >
                    <div className="flex flex-col gap-5">
                      <Message align="end">
                        <MessageContent>
                          <Bubble align="end" variant="muted">
                            <BubbleContent className="whitespace-pre-wrap">
                              {turn.question}
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                      <Message>
                        <MessageContent>
                          <AnswerCard
                            envelope={turn.envelope}
                            onRetry={submit}
                            question={turn.question}
                            traces={turn.traces}
                          />
                        </MessageContent>
                      </Message>
                    </div>
                  </MessageScrollerItem>
                ))}

                {pending && pendingUserQuestion && (
                  <MessageScrollerItem
                    messageId="pending-user-message"
                    scrollAnchor
                  >
                    <Message align="end">
                      <MessageContent>
                        <Bubble align="end" variant="muted">
                          <BubbleContent className="whitespace-pre-wrap">
                            {pendingUserQuestion}
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                )}

                {pending && (
                  <MessageScrollerItem
                    messageId="pending-assistant-message"
                    scrollAnchor
                  >
                    <Message>
                      <MessageContent>
                        <div
                          data-testid="assistant-working-state"
                          className="flex w-full flex-col gap-2.5 text-xs font-medium"
                        >
                          <div className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                            <Spinner className="size-4" aria-hidden="true" />
                            <span>
                              {liveSteps.length > 0 &&
                              liveSteps[liveSteps.length - 1]?.status === "running"
                                ? `${liveSteps[liveSteps.length - 1]?.label}…`
                                : ROTATING_STATUSES[statusIndex]}
                            </span>
                          </div>
                          {liveSteps.length > 0 && (
                            <Reasoning
                              steps={liveSteps.map((step) => ({
                                id: step.tool,
                                label: step.label,
                                elapsedMs: step.elapsedMs,
                                status:
                                  step.status === "failed" ? "failed" : step.status,
                              }))}
                            />
                          )}
                          {streamingText && (
                            <div className="pt-2 text-foreground">
                              <StreamingText
                                text={streamingText}
                                isStreaming
                              />
                            </div>
                          )}
                        </div>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                )}

                {error && (
                  <p className="py-1 text-xs text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      {/* Bottom Composer built with shadcn AI Elements */}
      <form
        className="bg-frame-bg p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          submit(preset ?? question);
        }}
      >
        <InputGroup>
          <InputGroupTextarea
            ref={textareaRef}
            value={preset ?? question}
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
            placeholder="Ask Munshi…"
            disabled={pending}
            maxLength={500}
            aria-label="Ask Assistant"
            className="min-h-9 max-h-40 px-1 pt-0.5"
          />
          <InputGroupAddon
            align="block-end"
            className="flex w-full items-center justify-between gap-2 border-t border-border/60 px-3 py-2"
          >
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() =>
                  setScope((prev) => (prev === "company" ? "all" : "company"))
                }
                aria-label="Toggle business scope"
                className="h-6 rounded-md px-2 text-xs font-medium"
              >
                {scope === "all" ? "All businesses" : "This business"}
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Attach bill or file"
                onClick={() => fileInputRef.current?.click()}
                className="size-7 rounded-md text-muted-foreground hover:bg-surface-secondary hover:text-foreground"
              >
                <PlusIcon className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Voice input"
                onClick={() => submit("Show this month's sales")}
                className="size-7 rounded-md text-muted-foreground hover:bg-surface-secondary hover:text-foreground"
              >
                <MicIcon className="size-3.5" />
              </Button>
              {pending ? (
                <Button
                  type="button"
                  onClick={handleStopGenerating}
                  aria-label="Stop generating"
                  size="icon-sm"
                  variant="secondary"
                >
                  <span className="size-2.5 rounded-2xs bg-foreground" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={(preset ?? question).trim() === ""}
                  aria-label="Send message"
                  size="icon-sm"
                  variant="primary"
                >
                  <ArrowRightIcon className="size-4" />
                </Button>
              )}
            </div>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </aside>
  );
}
