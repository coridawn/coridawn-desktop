"use client";

import * as React from "react";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { generateConversationTitle } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  CheckIcon,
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
import { MunshiAvatar } from "@/components/assistant/munshi-avatar";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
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

const BRAILLE_DOTS = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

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
  const pathname = usePathname();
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

  // Animated Braille dot spinner index
  const [dotIndex, setDotIndex] = useState(0);
  const [statusIndex, setStatusIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const turnIdRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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

  // Cycle braille dots every 80ms while pending
  useEffect(() => {
    if (!pending) return;
    const interval = setInterval(() => {
      setDotIndex((prev) => (prev + 1) % BRAILLE_DOTS.length);
    }, 80);
    return () => clearInterval(interval);
  }, [pending]);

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
    if (preset && open && !pending) {
      submit(preset);
    }
  }, [preset, open]);

  // Load chat history when switching to history view
  useEffect(() => {
    if (panelView === "history") {
      setLoadingHistory(true);
      listChatsAction()
        .then((res) => {
          if (res.ok) setHistoryList(res.history);
        })
        .finally(() => setLoadingHistory(false));
    }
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
      if ((reason as any)?.name === "AbortError") {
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
      className="fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col overflow-hidden rounded-none bg-frame-bg text-frame-text transition-all shadow-2xl sm:max-w-md md:relative md:inset-auto md:z-10 md:w-[23.5%] md:min-w-90 md:max-w-120 md:rounded-frame md:shadow-none"
    >
      <input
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
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-card/90 backdrop-blur-sm border-2 border-dashed border-primary rounded-frame p-6 text-center animate-in fade-in">
          <UploadIcon className="size-10 text-primary mb-2 animate-bounce" />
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

      {/* Header (Shopify Sidekick layout) */}
      <div className="flex h-13 items-center justify-between px-4 py-2 border-b border-border/40 bg-frame-bg shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {panelView === "history" ? (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={() => setPanelView("chat")}
              aria-label="Back to chat"
              className="size-7 rounded-full text-foreground hover:bg-surface-secondary"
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
              className="size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary"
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
                  className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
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
                  className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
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
                  className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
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
                <button
                  key={item.id}
                  type="button"
                  onClick={() => loadConversation(item.id)}
                  className="flex flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-surface-secondary transition-colors"
                >
                  <span className="font-medium text-foreground truncate">
                    {item.title}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {item.updatedAt
                      ? new Date(item.updatedAt).toLocaleDateString("en-IN")
                      : "Recent"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Conversation Stream (Sidekick plain prose, user gray pill, zero canned text) */
        <Conversation className="flex-1">
          <ConversationContent>
            {turns.length === 0 && !pending && !pendingUserQuestion && (
              <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground select-none">
                <MunshiAvatar size={44} state="idle" className="opacity-80 mb-3" />
                <p className="text-xs text-muted-foreground font-medium">
                  Ask Munshi anything about your books, sales, GST, or inventory.
                </p>
              </div>
            )}

            {turns.map((turn) => (
              <React.Fragment key={turn.id}>
                {/* User Message: right-aligned pill */}
                <Message role="user">
                  <MessageContent role="user" text={turn.question} />
                </Message>

                {/* Assistant Output: Plain text directly on panel background */}
                <Message role="assistant">
                  <AnswerCard
                    envelope={turn.envelope}
                    onRetry={submit}
                    question={turn.question}
                    traces={turn.traces}
                  />
                </Message>
              </React.Fragment>
            ))}

            {/* Active Pending User Message: Immediately visible upon hitting send! */}
            {pending && pendingUserQuestion && (
              <Message role="user">
                <MessageContent role="user" text={pendingUserQuestion} />
              </Message>
            )}

            {/* Working State: Braille Spinner + "Working on it" */}
            {pending ? (
              <div
                data-testid="assistant-working-state"
                className="flex flex-col gap-2.5 text-xs font-medium w-full animate-in fade-in duration-200"
              >
                <div className="flex items-center gap-2 text-muted-foreground text-xs font-normal">
                  <span className="font-mono text-sm text-muted-foreground/80">
                    {BRAILLE_DOTS[dotIndex]}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {liveSteps.length > 0 && liveSteps[liveSteps.length - 1]?.status === "running"
                      ? `${liveSteps[liveSteps.length - 1]?.label}…`
                      : "Working on it"}
                  </span>
                </div>

                {liveSteps.length > 0 && (
                  <Reasoning
                    durationSeconds={Math.max(1, liveSteps.length * 0.4)}
                    steps={liveSteps.map((s) => ({
                      label: s.label,
                      elapsedMs: s.elapsedMs,
                      status: s.status,
                    }))}
                  />
                )}

                {/* Streaming prose chunk with live markdown and blur-to-sharp animation */}
                {streamingText && (
                  <div className="pt-2 text-foreground">
                    <StreamingText text={streamingText} isStreaming={true} />
                  </div>
                )}
              </div>
            ) : null}

            {error ? (
              <p className="text-destructive text-xs py-1" role="alert">
                {error}
              </p>
            ) : null}
          </ConversationContent>

          <ConversationScrollButton />
        </Conversation>
      )}

      {/* Bottom Composer (Shopify Sidekick rounded card with bottom-left mascot) */}
      <form
        className="p-3 bg-frame-bg pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          submit(preset ?? question);
        }}
      >
        <div className="rounded-2xl sm:rounded-3xl border border-border/80 bg-card p-3 shadow-xs focus-within:ring-1 focus-within:ring-ring/25 focus-within:border-ring/40 transition-shadow">
          <textarea
            ref={textareaRef}
            aria-label="Ask Assistant"
            disabled={pending}
            maxLength={500}
            rows={1}
            onChange={(event) => {
              setQuestion(event.target.value);
              if (preset !== null) clearPreset();
              // Auto-grow up to 140px
              event.target.style.height = "auto";
              event.target.style.height = `${Math.min(event.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(preset ?? question);
              }
            }}
            placeholder="Ask Munshi…"
            value={preset ?? question}
            className="w-full resize-none border-0 bg-transparent px-1 pt-0.5 text-sm text-foreground shadow-none ring-0 focus-visible:ring-0 focus-visible:outline-none placeholder:text-muted-foreground/60 min-h-8 max-h-36 leading-relaxed"
          />

          <div className="mt-2 pt-2 border-t border-border/30 flex items-center justify-between">
            {/* Bottom-left: Munshi Mascot Avatar + Quiet Scope Pill */}
            <div className="flex items-center gap-2">
              <MunshiAvatar
                size={24}
                state={pending ? "thinking" : "idle"}
                className="shrink-0"
              />
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() =>
                  setScope((prev) => (prev === "company" ? "all" : "company"))
                }
                aria-label="Toggle business scope"
                className="h-6 text-2xs px-2 rounded-full font-medium"
              >
                {scope === "all" ? "All businesses" : "This business"}
              </Button>
            </div>

            {/* Bottom-right: Attachment, Mic, Submit/Stop */}
            <div className="flex items-center gap-1">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Attach bill or file"
                      onClick={() => fileInputRef.current?.click()}
                      className="size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary border-transparent"
                    >
                      <PlusIcon className="size-3.5" />
                    </Button>
                  }
                />
                <TooltipPopup>Attach document</TooltipPopup>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Voice input"
                      onClick={() => submit("Show this month's sales")}
                      className="size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary border-transparent"
                    >
                      <MicIcon className="size-3.5" />
                    </Button>
                  }
                />
                <TooltipPopup>Voice input</TooltipPopup>
              </Tooltip>

              {pending ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="secondary"
                  onClick={handleStopGenerating}
                  aria-label="Stop generation"
                  className="size-7 rounded-full bg-foreground text-background hover:opacity-90 border-transparent active:scale-95 transition-all"
                >
                  <span className="size-2 rounded-2xs bg-background" />
                </Button>
              ) : (preset ?? question).trim() !== "" ? (
                <Button
                  size="icon-xs"
                  type="submit"
                  variant="solid"
                  aria-label="Send question"
                  className="size-7 rounded-full bg-foreground text-background hover:opacity-90 active:scale-95 transition-all"
                >
                  <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </form>
    </aside>
  );
}
