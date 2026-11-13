"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  SparklesIcon,
  XIcon,
  CheckIcon,
  Loader2Icon,
  AlertTriangleIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  parseVoucherWithAiAction,
  type ParsedAiVoucherLine,
} from "@/app/(shell)/vouchers/ai-actions";
import type { ParsedVoucherResult } from "@indisoftpro/ai";
import { formatInr } from "../../indian-states";

export interface AssistantBarProps {
  onApplyLines?: (lines: ParsedAiVoucherLine[]) => void;
  onApplyParsedVoucher?: (parsed: ParsedVoucherResult) => void;
  parties?: Array<{ id: string; name: string; gstin?: string | null; partyType?: string | null }>;
  stockItems?: Array<{
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
    standardRate?: string | null;
  }>;
  taxRates?: Array<{
    id: string;
    label: string;
    rate: string;
  }>;
  className?: string;
}

export function AssistantBar({
  onApplyLines,
  onApplyParsedVoucher,
  parties = [],
  stockItems = [],
  taxRates = [],
  className,
}: AssistantBarProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [prompt, setPrompt] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [parsedResult, setParsedResult] = React.useState<ParsedVoucherResult | null>(null);
  const [shortcutLabel, setShortcutLabel] = React.useState("Ctrl+K");
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (
      typeof navigator !== "undefined" &&
      /(Mac|iPhone|iPod|iPad)/i.test(navigator.platform || navigator.userAgent)
    ) {
      setShortcutLabel("⌘K");
    }
  }, []);

  // Focus input when opened
  React.useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Keyboard shortcut Ctrl/Cmd+K to open
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      const res = await parseVoucherWithAiAction({
        prompt: cleanPrompt,
        parties,
        stockItems,
        taxRates,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setParsedResult(res.data);
    } catch {
      setError("Could not parse your voucher description.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = () => {
    if (!parsedResult) return;

    if (onApplyParsedVoucher) {
      onApplyParsedVoucher(parsedResult);
    } else if (onApplyLines && parsedResult.items.length > 0) {
      const converted: ParsedAiVoucherLine[] = parsedResult.items.map((itm) => {
        const matchedTax = taxRates.find((t) => Number(t.rate) === itm.gstPercent) ?? taxRates[0];
        return {
          description: itm.description,
          quantity: itm.quantity,
          unit: itm.unit,
          rate: itm.rate,
          discount: itm.discount,
          hsnSac: itm.hsnSac ?? "",
          stockItemId: itm.stockItemId ?? null,
          taxRateId: matchedTax?.id ?? null,
        };
      });
      onApplyLines(converted);
    }
    setIsOpen(false);
    setParsedResult(null);
  };

  if (!isOpen) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setIsOpen(true)}
        className={cn(
          "h-7.5 gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3 text-xs font-semibold text-zinc-700 shadow-sm backdrop-blur-md transition-all hover:border-slate-300 hover:bg-white hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-300 dark:hover:bg-zinc-800",
          className,
        )}
      >
        <SparklesIcon className="size-3.5 text-indigo-500" />
        <span>Describe this entry…</span>
        <kbd className="ml-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] tabular-nums lining-nums text-zinc-400 dark:border-zinc-700 dark:bg-zinc-800">
          {shortcutLabel}
        </kbd>
      </Button>
    );
  }

  return (
    <>
      {/* Background backdrop to dismiss when clicking outside */}
      <div
        className="fixed inset-0 z-40 bg-zinc-950/20 backdrop-blur-xs"
        onClick={() => setIsOpen(false)}
      />

      <div
        className={cn(
          "fixed bottom-14 right-4 z-50 flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white/98 p-4 shadow-2xl backdrop-blur-xl transition-all dark:border-zinc-800 dark:bg-zinc-900/98 sm:w-[540px] w-[92vw]",
          className,
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-1 border-b border-border/60">
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-4 text-indigo-500" />
            <span className="text-xs font-semibold text-foreground">
              Sidekick Natural Language Assistant
            </span>
            <Badge variant="outline" className="text-[10px] font-normal">
              English &amp; Hinglish
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setIsOpen(false)}
            className="size-6 text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>

        {!parsedResult ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
            <Input
              ref={inputRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Sold 10 industrial pumps @ 4,500 with 18% GST to Apex Logistics"
              className="h-10 text-xs"
              disabled={isLoading}
            />

            {error && (
              <p className="text-[11px] text-destructive font-medium">{error}</p>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-muted-foreground">
                Supports English, Hindi words, &amp; voice transcription
              </span>
              <Button
                type="submit"
                size="sm"
                disabled={isLoading || !prompt.trim()}
                className="h-8 gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs text-white hover:bg-indigo-700"
              >
                {isLoading ? (
                  <>
                    <Loader2Icon className="size-3.5 animate-spin" />
                    <span>Parsing…</span>
                  </>
                ) : (
                  <>
                    <SparklesIcon className="size-3.5" />
                    <span>Parse Entry</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Diff Preview Header */}
            <div className="flex items-center justify-between bg-muted/20 p-2.5 rounded-lg border border-border/70">
              <div className="flex items-center gap-2 min-w-0">
                <Badge variant="info-light" className="text-[11px] font-semibold">
                  {parsedResult.flowNoun}
                </Badge>
                <span className="text-xs text-foreground font-medium truncate">
                  Confidence: {Math.round(parsedResult.confidence * 100)}%
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">Live Voucher Diff</span>
            </div>

            {/* Field-level Diff Preview */}
            <div className="space-y-2 text-xs">
              {parsedResult.partyName && (
                <div className="flex items-center justify-between p-2 rounded-md bg-muted/15 border border-border/60">
                  <span className="text-muted-foreground font-medium">Party / Contact:</span>
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <ArrowRightIcon className="size-3 text-emerald-600" />
                    <span>{parsedResult.partyName}</span>
                  </div>
                </div>
              )}

              {parsedResult.date && (
                <div className="flex items-center justify-between p-2 rounded-md bg-muted/15 border border-border/60">
                  <span className="text-muted-foreground font-medium">Voucher Date:</span>
                  <span className="font-semibold tabular-nums text-foreground">{parsedResult.date}</span>
                </div>
              )}

              {parsedResult.amount && (
                <div className="flex items-center justify-between p-2 rounded-md bg-muted/15 border border-border/60">
                  <span className="text-muted-foreground font-medium">Transaction Amount:</span>
                  <span className="font-bold tabular-nums text-foreground">₹{formatInr(parsedResult.amount)}</span>
                </div>
              )}

              {/* Line Items Diff */}
              {parsedResult.items.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Detected Line Items ({parsedResult.items.length}):
                  </span>
                  <div className="max-h-44 overflow-y-auto space-y-1 rounded-lg border border-border/70 p-2 bg-card">
                    {parsedResult.items.map((itm, idx) => (
                      <div key={idx} className="flex items-center justify-between py-1 border-b border-border/40 last:border-0 text-xs">
                        <div className="flex flex-col min-w-0">
                          <span className="font-medium text-foreground truncate">{itm.description}</span>
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {itm.quantity} {itm.unit} @ ₹{itm.rate} + {itm.gstPercent}% GST
                          </span>
                        </div>
                        <span className="font-semibold tabular-nums text-foreground shrink-0 pl-2">
                          ₹{formatInr((Number(itm.quantity) * Number(itm.rate)).toFixed(2))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Anomalies Box */}
              {parsedResult.anomalies.length > 0 && (
                <div className="space-y-1 pt-1">
                  {parsedResult.anomalies.map((anom) => (
                    <div
                      key={anom.id}
                      className={cn(
                        "flex items-start gap-2 p-2 rounded-md text-[11px] border",
                        anom.severity === "warning"
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30",
                      )}
                    >
                      <AlertTriangleIcon className="size-3.5 shrink-0 mt-0.5" />
                      <span>{anom.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setParsedResult(null)}
                className="h-8 text-xs"
              >
                Edit Prompt
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleApply}
                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
              >
                <CheckIcon className="size-3.5" />
                <span>Apply to Voucher</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
