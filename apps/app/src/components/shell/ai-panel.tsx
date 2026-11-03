"use client";

import * as React from "react";
import { useState, useRef } from "react";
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
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { AnswerCard, type ToolTrace } from "@/modules/ai/answer-card";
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

function resolveContextGuide(pathname: string) {
  if (pathname.startsWith("/items")) {
    return {
      title: "Add your first item",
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
      suggestions: [
        "Which items are low in stock?",
        "Top 5 items by sales",
      ],
    };
  }
  if (pathname.startsWith("/vouchers")) {
    return {
      title: "Record & review entries",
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
      suggestions: [
        "What were my sales this month?",
        "Who owes me the most?",
      ],
    };
  }
  return {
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
    suggestions: [
      "Who owes me the most?",
      "What were my sales this month?",
    ],
  };
}

export function AiPanel() {
  const pathname = usePathname();
  const { open, preset, setOpen, clearPreset } = useAiPanel();
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<"company" | "all">("company");
  const [chatId, setChatId] = useState<string | null>(null);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [pending, setPending] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const guide = resolveContextGuide(pathname);

  async function submit(raw: string) {
    const clean = raw.trim();
    if (!clean || pending) return;
    setError(null);
    clearPreset();
    setQuestion("");
    setPending(true);
    setStatusLabel("Thinking");
    setLiveSteps([]);
    setStreamingText("");
    setLiveAnnouncement("Assistant is working on your question.");

    const turnId = Date.now();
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
            if (payload.chatId) setChatId(payload.chatId);
          } else if (eventType === "step") {
            setLiveSteps((prev) => {
              const idx = prev.findIndex((s) => s.tool === payload.tool);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = payload;
                return next;
              }
              return [...prev, payload];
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
            setStatusLabel(null);
            setLiveAnnouncement(`Assistant answered: ${payload.envelope.skeleton}`);
          } else if (eventType === "error") {
            setError(payload.error ?? "Assistant failed.");
          }
        }
      }
    } catch (reason) {
      if ((reason as Error)?.name !== "AbortError") {
        setError(
          reason instanceof Error ? reason.message : "The assistant failed.",
        );
      }
    } finally {
      setPending(false);
      setStatusLabel(null);
      abortRef.current = null;
    }
  }

  if (!open) return null;

  return (
    <aside
      aria-label="AI assistant"
      data-ai-panel=""
      data-state="open"
      className="flex h-full w-[23.5%] min-w-[360px] max-w-[480px] shrink-0 flex-col overflow-hidden rounded-[var(--radius-frame)] bg-frame-bg text-frame-text transition-all z-10"
    >
      <div
        aria-live="polite"
        aria-atomic="true"
        data-testid="ai-panel-live-region"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      {/* Header with contextual title and three round icon buttons (Twin 03) */}
      <div className="flex h-[52px] items-center justify-between px-4 py-2 bg-frame-bg">
        <span className="font-semibold text-sm text-foreground truncate">
          {guide.title}
        </span>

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
                    setTurns([]);
                    setQuestion("");
                  }}
                  className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
                >
                  <EditIcon className="size-4" />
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
                    <Link href={chatId ? `/assistant/${chatId}` : "/assistant"} />
                  }
                  className="size-7 rounded-full bg-surface-secondary text-foreground hover:bg-muted border-transparent"
                >
                  <ExternalLinkIcon className="size-4" />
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
                  <XIcon className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>Close (Ctrl+J)</TooltipPopup>
          </Tooltip>
        </div>
      </div>

      {/* Message stream (Twin 03 structured guidance + turns) */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {turns.length === 0 ? (
          <div className="space-y-3 text-sm text-foreground leading-relaxed">
            <p>{guide.intro}</p>
            <ul className="list-disc pl-4 space-y-2.5">
              {guide.bullets.map((b) => (
                <li key={b.head}>
                  <strong className="font-semibold text-foreground">{b.head}</strong>{" "}
                  <span className="text-foreground">{b.body}</span>
                </li>
              ))}
            </ul>
            <p>{guide.outro}</p>
            <div className="flex items-center gap-1 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Copy response"
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground border-transparent"
              >
                <CopyIcon className="size-3.5" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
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
              <div className="ms-auto max-w-[85%] rounded-2xl bg-surface-secondary px-3.5 py-2 text-foreground text-sm font-medium">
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
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4 text-xs font-medium text-ai">
            <div className="flex items-center gap-2">
              <Spinner aria-hidden="true" className="size-4 text-ai" />
              <span>{statusLabel ?? "Thinking"}</span>
            </div>
            {liveSteps.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {liveSteps.map((step) => (
                  <Badge key={step.tool} size="sm" variant="outline" className="gap-1">
                    {step.status === "done" ? (
                      <CheckIcon className="size-3 text-success" />
                    ) : (
                      <Spinner className="size-3 text-ai" />
                    )}
                    <span>{step.label}</span>
                  </Badge>
                ))}
              </div>
            )}
            {streamingText && (
              <p className="text-sm text-foreground leading-relaxed">
                {streamingText}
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

      {/* Bottom Composer Card (Twin 02 / Twin 03) */}
      <form
        className="p-3 bg-frame-bg"
        onSubmit={(event) => {
          event.preventDefault();
          submit(preset ?? question);
        }}
      >
        <div className="rounded-2xl border border-border bg-card px-3.5 pt-2.5 pb-2 focus-within:border-border-strong">
          <Input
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
            placeholder="Work with Assistant"
            value={preset ?? question}
            className="h-9 border-0! bg-transparent px-0 text-sm text-foreground shadow-none! ring-0! focus-visible:ring-0! focus-visible:border-transparent! placeholder:text-muted-foreground"
          />

          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <div className="flex size-7 items-center justify-center rounded-full bg-ai/15 text-ai">
                <SparklesIcon className="size-3.5" />
              </div>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() =>
                  setScope((prev) => (prev === "company" ? "all" : "company"))
                }
                aria-label="Toggle business scope"
              >
                {scope === "all" ? "All my businesses" : "This business"}
              </Button>
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Attach file"
                onClick={() => submit("What were my sales this month?")}
                className="size-7 rounded-full text-foreground hover:bg-surface-secondary border-transparent"
              >
                <PlusIcon className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Voice input"
                onClick={() => submit("Show this month's sales")}
                className="size-7 rounded-full text-foreground hover:bg-surface-secondary border-transparent"
              >
                <MicIcon className="size-4" />
              </Button>
              {(preset ?? question).trim() !== "" && (
                <Button
                  disabled={pending}
                  size="icon-xs"
                  type="submit"
                  variant="solid"
                  aria-label="Send question"
                  className="size-7 rounded-full"
                >
                  <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </form>
    </aside>
  );
}
