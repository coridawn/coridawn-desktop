"use client";

import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  formatToolLabel,
  generateConversationTitle,
  getStarterSuggestionsForRoute,
  type AnswerEnvelope,
} from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  Bubble,
  BubbleContent,
  Conversation,
  ConversationContent,
  ConversationItem,
  ConversationProvider,
  ConversationScrollButton,
  ConversationViewport,
  Message,
  MessageContent,
  PromptInput,
  Reasoning,
  Suggestion,
  Suggestions,
} from "@indisoftpro/ui/components/ai";
import {
  ChevronLeftIcon,
  ClockIcon,
  EditIcon,
  ExternalLinkIcon,
  SparklesIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { AnswerCard, type ToolTrace } from "@/modules/ai/answer-card";
import { StreamingText } from "@/components/assistant/streaming-text";
import {
  attachBillDraftAction,
  getChatAction,
  listChatsAction,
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
];

export function AiPanel() {
  const {
    open,
    preset,
    setOpen,
    clearPreset,
    contextEnabled,
    setContextEnabled,
    pageContext,
  } = useAiPanel();

  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<"company" | "all">("company");
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [pendingUserQuestion, setPendingUserQuestion] = useState<string | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [thinkingStatus, setThinkingStatus] = useState("Checking books…");
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(
    null,
  );
  const [modelMeta, setModelMeta] = useState<{
    speedLabel: string;
    isCloud: boolean;
  }>({
    speedLabel: "Indi Cloud",
    isCloud: true,
  });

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

  // Rotate working copy while streaming
  useEffect(() => {
    if (!pending) return;
    const interval = setInterval(() => {
      setStatusIndex((prev) => (prev + 1) % ROTATING_STATUSES.length);
    }, 1800);
    return () => clearInterval(interval);
  }, [pending]);

  // Execute preset prompt passed from Explain / Quick Ask buttons
  useEffect(() => {
    if (preset && open && !submitStateRef.current.pending) {
      void submitStateRef.current.submit(preset);
    }
  }, [preset, open]);

  // Fetch conversation history when drawer opens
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

  const starterSuggestions = useMemo(
    () => getStarterSuggestionsForRoute(pageContext.pathname, pageContext.query),
    [pageContext.pathname, pageContext.query],
  );

  const followUpSuggestions = useMemo(() => {
    if (turns.length === 0) return [];
    const last = turns[turns.length - 1];
    return (last?.envelope.chips ?? []).map((c) => c.label).filter(Boolean);
  }, [turns]);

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
    setPanelView("chat");
    setLiveAnnouncement(`Scanning document: ${file.name}`);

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
    setLastFailedQuestion(null);
    clearPreset();
    setQuestion("");
    setPendingUserQuestion(clean);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setPending(true);
    setThinkingStatus("Checking books…");
    setLiveSteps([]);
    setStreamingText("");
    setStatusIndex(0);
    setPanelView("chat");
    setLiveAnnouncement("Indi is analyzing your books.");

    if (!chatTitle) {
      setChatTitle(generateConversationTitle(clean));
    }

    const turnId = ++turnIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    let accumulatedStreamText = "";
    let receivedTextDelta = false;

    try {
      const response = await fetch("/api/assistant/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: chatId ?? undefined,
          question: clean,
          scopeMode: scope,
          includePageContext: contextEnabled,
          pageContext: contextEnabled ? pageContext : undefined,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        setLastFailedQuestion(clean);
        setError(`Indi couldn't respond right now (${response.status}).`);
        return;
      }

      if (!response.body) {
        setLastFailedQuestion(clean);
        setError("Streaming connection ended unexpectedly.");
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
          } else if (eventType === "thinking_status") {
            if (typeof payload.status === "string" && payload.status.trim()) {
              setThinkingStatus(payload.status);
            }
          } else if (eventType === "step") {
            if (payload.tool === "thinking") {
              if (typeof payload.label === "string" && payload.label.trim()) {
                setThinkingStatus(payload.label);
              }
              continue;
            }
            const humanLabel =
              typeof payload.label === "string" && payload.label && !payload.label.includes("_")
                ? payload.label
                : formatToolLabel(String(payload.tool ?? ""));
            const nextStep: LiveStep = {
              tool: String(payload.tool ?? "step"),
              label: humanLabel,
              status: payload.status === "failed" ? "failed" : payload.status === "done" ? "done" : "running",
              elapsedMs: typeof payload.elapsedMs === "number" ? payload.elapsedMs : undefined,
            };
            setLiveSteps((current) => {
              const existingIndex = current.findIndex(
                (s) => s.tool === nextStep.tool,
              );
              if (existingIndex >= 0) {
                const next = [...current];
                next[existingIndex] = nextStep;
                return next;
              }
              return [...current, nextStep];
            });
          } else if (eventType === "text_delta") {
            if (typeof payload.text === "string" && payload.text.length > 0) {
              receivedTextDelta = true;
              accumulatedStreamText += payload.text;
              setStreamingText(accumulatedStreamText);
            }
          } else if (eventType === "token") {
            if (!receivedTextDelta && typeof payload.text === "string") {
              accumulatedStreamText = payload.text;
              setStreamingText(accumulatedStreamText);
            }
          } else if (eventType === "result") {
            setChatId(payload.chatId);
            if (payload.envelope?.modelMeta) {
              setModelMeta(payload.envelope.modelMeta);
            }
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
              `Indi answered: ${payload.envelope?.skeleton ?? ""}`,
            );
          } else if (eventType === "error") {
            setLastFailedQuestion(clean);
            setError(payload.message ?? payload.error ?? "Assistant failed.");
          }
        }
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") {
        setLiveAnnouncement("Generation stopped.");
        return;
      }
      setLastFailedQuestion(clean);
      setError("The stream disconnected. Please retry.");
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

  const filteredHistory = historyList.filter((h) =>
    h.title.toLowerCase().includes(historySearch.toLowerCase().trim()),
  );

  return (
    <aside
      aria-label="Indi AI assistant"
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
      className="fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col overflow-hidden rounded-none bg-frame-bg text-frame-text transition-colors shadow-container sm:max-w-md md:relative md:inset-auto md:z-10 md:w-[24.5%] md:min-w-90 md:max-w-120 md:rounded-frame md:shadow-none"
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
        <div className="absolute inset-x-3 inset-y-3 z-50 flex flex-col items-center justify-center rounded-frame border border-primary/40 bg-card/95 p-6 text-center shadow-container">
          <UploadIcon className="mb-2 size-8 text-primary" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            Drop invoice or bill here
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Images or PDF up to 10MB to scan as a purchase draft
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

      {/* Streamlined 48px Header: History · Sparkle · Indi · Model pill · Actions */}
      <div className="flex shrink-0 flex-col border-b border-border/50 bg-frame-bg">
        <div className="flex h-12 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            {panelView === "history" ? (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={() => setPanelView("chat")}
                aria-label="Back to chat"
              >
                <ChevronLeftIcon className="size-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={() => setPanelView("history")}
                aria-label="View conversations history"
              >
                <ClockIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}

            <SparklesIcon
              aria-hidden="true"
              weight="fill"
              className="size-4 shrink-0 text-ai"
            />
            <span
              data-testid="ai-panel-title"
              className="truncate text-sm font-semibold text-foreground"
            >
              {panelView === "history"
                ? "Conversations"
                : chatTitle || "Indi"}
            </span>
            {panelView === "chat" && (
              <Badge
                variant="secondary"
                size="xs"
                data-testid="ai-model-speed-pill"
                className="gap-1.5"
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${
                    modelMeta.isCloud ? "bg-success" : "bg-muted-foreground"
                  }`}
                />
                <span>{modelMeta.speedLabel}</span>
              </Badge>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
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
                      setError(null);
                      setPanelView("chat");
                    }}
                  >
                    <EditIcon className="size-3.5" aria-hidden="true" />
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
                  >
                    <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipPopup>Open full workspace</TooltipPopup>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label="Close assistant"
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => setOpen(false)}
                  >
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipPopup>Close (Ctrl+J)</TooltipPopup>
            </Tooltip>
          </div>
        </div>

        {panelView === "chat" && (
          <div className="flex items-center justify-between gap-2 px-3 pb-2">
            <Button
              type="button"
              size="xs"
              variant={contextEnabled ? "secondary" : "outline"}
              data-testid="ai-page-context-toggle"
              aria-pressed={contextEnabled}
              onClick={() => setContextEnabled(!contextEnabled)}
              className="rounded-full text-xs"
            >
              <span>
                {contextEnabled
                  ? `Context: ${pageContext.pageTitle}`
                  : "Context off"}
              </span>
            </Button>
            {contextEnabled && pageContext.activeEntity && (
              <span className="truncate text-xs text-muted-foreground">
                {pageContext.activeEntity.name}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Body */}
      {panelView === "history" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
          <Input
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search conversations…"
            size="sm"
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
                  className="flex h-auto w-full flex-col items-start gap-0.5 rounded-control px-2.5 py-2 text-left text-xs transition-colors hover:bg-surface-secondary"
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
        <ConversationProvider>
          <Conversation className="flex-1">
            <ConversationViewport className="px-3 py-4">
              <ConversationContent>
                {turns.length === 0 && !pending && !pendingUserQuestion && (
                  <div
                    data-testid="indi-empty-state"
                    className="my-auto flex flex-col items-center justify-center gap-4 px-2 py-10 text-center"
                  >
                    <div className="flex size-10 items-center justify-center rounded-full bg-[var(--fill-secondary)] text-foreground">
                      <SparklesIcon
                        aria-hidden="true"
                        weight="fill"
                        className="size-5 text-ai"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-semibold text-foreground">
                        How can I help with {pageContext.pageTitle}?
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Ask Indi about your books, GST, inventory, or jump to any screen.
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {starterSuggestions.map((item) => (
                        <Suggestion
                          key={item}
                          onClick={() => void submit(item)}
                        >
                          {item}
                        </Suggestion>
                      ))}
                    </div>
                  </div>
                )}

                {turns.map((turn) => (
                  <ConversationItem
                    key={turn.id}
                    messageId={turn.id}
                    scrollAnchor
                  >
                    <div className="flex flex-col gap-4">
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
                  </ConversationItem>
                ))}

                {pending && pendingUserQuestion && (
                  <ConversationItem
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
                  </ConversationItem>
                )}

                {pending && (
                  <ConversationItem
                    messageId="pending-assistant-message"
                    scrollAnchor
                  >
                    <Message>
                      <MessageContent>
                        <div
                          data-testid="assistant-working-state"
                          className="flex w-full flex-col gap-2 text-xs font-medium"
                        >
                          {liveSteps.length > 0 ? (
                            <Reasoning
                              isStreaming
                              steps={liveSteps.map((step) => ({
                                id: step.tool,
                                label: step.label,
                                elapsedMs: step.elapsedMs,
                                status:
                                  step.status === "failed" ? "failed" : step.status,
                              }))}
                            />
                          ) : (
                            <div className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                              <Spinner className="size-3.5" aria-hidden="true" />
                              <span>{thinkingStatus || ROTATING_STATUSES[statusIndex]}</span>
                            </div>
                          )}
                          {streamingText && (
                            <div
                              data-testid="assistant-streaming-bubble"
                              className="pt-0.5 text-foreground"
                            >
                              <StreamingText text={streamingText} isStreaming />
                            </div>
                          )}
                        </div>
                      </MessageContent>
                    </Message>
                  </ConversationItem>
                )}

                {error && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-2 rounded-control border border-badge-critical-border bg-badge-critical px-3 py-2 text-xs text-badge-critical-foreground"
                  >
                    <span>{error}</span>
                    {lastFailedQuestion && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => void submit(lastFailedQuestion)}
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                )}
              </ConversationContent>
            </ConversationViewport>
            <ConversationScrollButton />
          </Conversation>
        </ConversationProvider>
      )}

      {/* Horizontal follow-up suggestions + PromptInput composer */}
      {panelView === "chat" && (
        <div className="flex shrink-0 flex-col gap-2 border-t border-border/40 bg-frame-bg p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {!pending && followUpSuggestions.length > 0 && (
            <Suggestions>
              {followUpSuggestions.map((label) => (
                <Suggestion key={label} onClick={() => void submit(label)}>
                  {label}
                </Suggestion>
              ))}
            </Suggestions>
          )}

          <PromptInput
            value={preset ?? question}
            onChange={(next) => {
              setQuestion(next);
              if (preset !== null) clearPreset();
            }}
            onSubmit={(val) => void submit(val)}
            onStop={handleStopGenerating}
            onAttachClick={() => fileInputRef.current?.click()}
            onVoiceClick={() => void submit("Show this month's sales")}
            scope={scope}
            onToggleScope={() =>
              setScope((prev) => (prev === "company" ? "all" : "company"))
            }
            pending={pending}
            placeholder="Ask Indi… (type / for commands)"
            ariaLabel="Ask Indi"
            textareaRef={textareaRef}
          />
        </div>
      )}
    </aside>
  );
}
