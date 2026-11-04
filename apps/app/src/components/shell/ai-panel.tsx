"use client";

import * as React from "react";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  FileTextIcon,
  MicIcon,
  PlusIcon,
  SparklesIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { AnswerCard, type ToolTrace } from "@/modules/ai/answer-card";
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

function resolveContextGuide(pathname: string) {
  if (pathname.startsWith("/items")) {
    return {
      name: "Items",
      title: "Item Catalogue",
      intro:
        "Your item catalogue powers GST invoices, stock valuation, and reorder alerts. Here are three ways to get started:",
      bullets: [
        {
          head: "Add item:",
          body: "Create an item manually with HSN/SAC code, GST rate, primary unit, and opening stock, or describe the item here and I will prepare a draft.",
        },
        {
          head: "Import:",
          body: "Bring in an existing item list from an Excel/CSV sheet or XML backup.",
        },
        {
          head: "Units & batches:",
          body: "Set alternate unit conversions (e.g. 1 Box = 10 PCS) and godown locations.",
        },
      ],
      outro:
        "If you already have an item to sell, tell me its name, rate, and GST slab and I will fill the draft for you.",
      suggestions: ["Which items are low in stock?", "Top 5 items by sales"],
    };
  }
  if (pathname.startsWith("/vouchers")) {
    return {
      name: "Entries",
      title: "Record & Review Entries",
      intro:
        "Every sales invoice, purchase bill, receipt, and payment updates your books and GST returns:",
      bullets: [
        {
          head: "Draft an invoice:",
          body: "Tell me the customer name, items, quantities, and prices in English or Hinglish to prepare a draft entry.",
        },
        {
          head: "Check tax split:",
          body: "Ask me to verify whether CGST + SGST or IGST applies for a party's state.",
        },
        {
          head: "Payment status:",
          body: "Ask which customer invoices are unpaid or overdue this month.",
        },
      ],
      outro:
        "Any entry I prepare is saved strictly as a draft until you review and post it.",
      suggestions: ["What were my sales this month?", "Who owes me the most?"],
    };
  }
  return {
    name: "General",
    title: "Assistant",
    intro:
      "I read your actual accounting records, stock items, and GST schedules to answer questions and prepare drafts:",
    bullets: [
      {
        head: "Ask about your books:",
        body: "Check this month's sales, overdue receivables, cash & bank balances, or top customers.",
      },
      {
        head: "Prepare draft entries:",
        body: "Describe a sale, purchase, receipt, or payment in plain words and review the draft before posting.",
      },
      {
        head: "Verify GST & stock:",
        body: "Check low-stock items, HSN tax rates, and GSTR-1 / GSTR-3B summaries.",
      },
    ],
    outro:
      "What would you like to check or draft first? Ask below or attach a bill.",
    suggestions: ["Who owes me the most?", "Show my sales for this FY"],
  };
}

export function AiPanel() {
  const pathname = usePathname();
  const { open, preset, setOpen, clearPreset } = useAiPanel();
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<"company" | "all">("company");
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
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

  // Active context pill (dismissible)
  const [showContextPill, setShowContextPill] = useState(true);

  // Animated Braille dot spinner index
  const [dotIndex, setDotIndex] = useState(0);
  const [statusIndex, setStatusIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [hasUnseenContent, setHasUnseenContent] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const turnIdRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const guide = resolveContextGuide(pathname);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceToBottom < 48;
    isAtBottomRef.current = atBottom;
    setShowScrollBottom(!atBottom);
    if (atBottom) {
      setHasUnseenContent(false);
    }
  };

  const scrollToBottom = (smooth = true) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    setShowScrollBottom(false);
    setHasUnseenContent(false);
  };

  // Auto-scroll when new content arrives
  useEffect(() => {
    if (isAtBottomRef.current) {
      scrollToBottom(false);
    } else {
      setHasUnseenContent(true);
    }
  }, [turns, streamingText, liveSteps]);

  // Global Ctrl+/ or Cmd+/ and Ctrl+J shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "/" || e.key === "j" || e.key === "J")) {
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
    setPending(true);
    setLiveSteps([]);
    setStreamingText("");
    setStatusIndex(0);
    setPanelView("chat");
    setLiveAnnouncement("Assistant is working on your question.");

    if (!chatTitle) {
      setChatTitle(clean.length > 36 ? `${clean.slice(0, 36)}…` : clean);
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
            setStreamingText("");
            setLiveAnnouncement(
              `Assistant answered: ${payload.envelope.skeleton}`,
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
      aria-label="AI assistant"
      data-ai-panel=""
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

      {/* Header (Shopify Sidekick / Twin 03 Law) */}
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
            {panelView === "history" ? "Conversations" : chatTitle || "Assistant"}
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

      {/* Main Body: either History List or Chat Stream */}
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
                  className={`flex flex-col items-start gap-1 rounded-xl p-2.5 text-left transition-colors hover:bg-surface-secondary ${
                    item.id === chatId ? "bg-surface-secondary border border-border" : ""
                  }`}
                >
                  <span className="text-xs font-semibold text-foreground line-clamp-1">
                    {item.title}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString("en-IN") : "Recent"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Message stream (Shopify Sidekick plain prose + PostHog tools) */
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3"
        >
          {showScrollBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="sticky bottom-2 z-30 self-center flex items-center gap-1.5 rounded-full bg-card border border-border/80 shadow-md px-3 py-1 text-xs font-medium text-foreground hover:bg-surface-secondary transition-all animate-in fade-in"
            >
              <ArrowDownIcon className="size-3 text-muted-foreground" />
              <span>Scroll to latest</span>
              {hasUnseenContent && (
                <span className="size-2 rounded-full bg-primary animate-pulse" />
              )}
            </button>
          )}

          {turns.length === 0 ? (
            <div className="space-y-3 text-sm text-foreground leading-relaxed pt-2">
              <p>{guide.intro}</p>
              <ul className="list-disc pl-4 space-y-2">
                {guide.bullets.map((b) => (
                  <li key={b.head}>
                    <strong className="font-semibold text-foreground">
                      {b.head}
                    </strong>{" "}
                    <span className="text-foreground">{b.body}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">{guide.outro}</p>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {guide.suggestions.map((suggestion) => (
                  <Button
                    key={suggestion}
                    type="button"
                    size="xs"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => submit(suggestion)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <div className="flex flex-col gap-3" key={turn.id}>
                {/* User Message: right rounded grey pill */}
                <div className="ms-auto max-w-[85%] rounded-2xl bg-surface-secondary px-3.5 py-2 text-foreground text-sm font-medium">
                  {turn.question}
                </div>

                {/* Assistant Output */}
                <AnswerCard
                  envelope={turn.envelope}
                  onRetry={submit}
                  question={turn.question}
                  traces={turn.traces}
                />
              </div>
            ))
          )}

          {/* Working State: Braille Spinner + Rotating Status + Thin-Rule Step Tree */}
          {pending ? (
            <div
              data-testid="assistant-working-state"
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-xs font-medium"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base text-primary font-bold">
                    {BRAILLE_DOTS[dotIndex]}
                  </span>
                  <span className="text-foreground font-semibold text-xs">
                    {ROTATING_STATUSES[statusIndex]}
                  </span>
                </div>

                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={handleStopGenerating}
                  aria-label="Stop generating"
                  className="h-6 gap-1 px-2 text-[11px]"
                >
                  <span className="size-2 rounded-xs bg-destructive" />
                  <span>Stop</span>
                </Button>
              </div>

              {/* Step Tree with continuous 1px left rule */}
              {liveSteps.length > 0 && (
                <div className="relative pl-3 border-l border-border space-y-2 ml-1 text-xs">
                  {liveSteps.map((step) => (
                    <div
                      key={step.tool}
                      className="flex items-center gap-2 text-foreground"
                    >
                      {step.status === "done" ? (
                        <CheckIcon className="size-3 text-success shrink-0" />
                      ) : (
                        <span className="size-2 rounded-full bg-primary animate-ping shrink-0" />
                      )}
                      <span className="font-medium">{step.label}</span>
                      {typeof step.elapsedMs === "number" && (
                        <span className="text-muted-foreground text-[11px] tabular-nums">
                          ({step.elapsedMs}ms)
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Streaming prose chunk */}
              {streamingText && (
                <p className="text-sm text-foreground leading-relaxed pt-1 border-t border-border/40">
                  {streamingText}
                  <span className="inline-block size-1.5 rounded-full bg-foreground animate-pulse ml-1" />
                </p>
              )}
            </div>
          ) : null}

          {error ? (
            <p className="text-destructive text-xs py-1" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      )}

      {/* Bottom Composer (Shopify Sidekick / PostHog focused pill with dvh) */}
      <form
        className="p-3 bg-frame-bg border-t border-border/40 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          submit(preset ?? question);
        }}
      >
        <div className="rounded-2xl border border-border bg-card px-3.5 pt-2 pb-2 focus-within:ring-2 focus-within:ring-primary/40 focus-within:border-primary transition-all shadow-sm">
          {/* Removable route context pill */}
          {showContextPill && guide.name !== "General" && (
            <div className="flex items-center gap-1 pb-1">
              <span className="inline-flex items-center gap-1 rounded-md bg-surface-secondary px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                <span>Context: {guide.name}</span>
                <button
                  type="button"
                  onClick={() => setShowContextPill(false)}
                  aria-label="Remove context pill"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-3" />
                </button>
              </span>
            </div>
          )}

          <textarea
            aria-label="Ask Assistant"
            disabled={pending}
            maxLength={500}
            rows={1}
            onChange={(event) => {
              setQuestion(event.target.value);
              if (preset !== null) clearPreset();
              // Auto-grow up to 120px
              event.target.style.height = "auto";
              event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(preset ?? question);
              }
            }}
            placeholder="Ask Assistant…"
            value={preset ?? question}
            className="w-full resize-none border-0 bg-transparent px-0 text-sm text-foreground shadow-none ring-0 focus-visible:ring-0 focus-visible:outline-none placeholder:text-muted-foreground min-h-[32px] max-h-[120px] leading-5"
          />

          <div className="mt-1 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() =>
                  setScope((prev) => (prev === "company" ? "all" : "company"))
                }
                aria-label="Toggle business scope"
                className="h-6 text-[11px] px-2 rounded-full"
              >
                {scope === "all" ? "All businesses" : "This business"}
              </Button>
            </div>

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
                  className="size-7 rounded-full bg-destructive/10 text-destructive hover:bg-destructive/20 border-transparent"
                >
                  <span className="size-2 rounded-xs bg-destructive" />
                </Button>
              ) : (preset ?? question).trim() !== "" ? (
                <Button
                  size="icon-xs"
                  type="submit"
                  variant="solid"
                  aria-label="Send question"
                  className="size-7 rounded-full"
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
