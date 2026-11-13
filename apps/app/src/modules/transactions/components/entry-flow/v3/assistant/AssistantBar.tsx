"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { SparklesIcon, XIcon, CheckIcon, Loader2Icon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  describeToVoucherLinesAction,
  type ParsedAiVoucherLine,
} from "@/app/(shell)/vouchers/ai-actions";

export interface AssistantBarProps {
  onApplyLines: (lines: ParsedAiVoucherLine[]) => void;
  stockItems?: Array<{
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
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
  stockItems = [],
  taxRates = [],
  className,
}: AssistantBarProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [prompt, setPrompt] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [previewLines, setPreviewLines] = React.useState<ParsedAiVoucherLine[] | null>(null);
  const [shortcutLabel, setShortcutLabel] = React.useState("Ctrl+K");
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (typeof navigator !== "undefined" && /(Mac|iPhone|iPod|iPad)/i.test(navigator.platform || navigator.userAgent)) {
      setShortcutLabel("⌘K");
    }
  }, []);

  // Focus input when opened
  React.useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Keyboard shortcut Ctrl/Cmd+K or 'A' to open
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
      const res = await describeToVoucherLinesAction({
        prompt: cleanPrompt,
        stockItems,
        taxRates,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setPreviewLines(res.data.lines);
    } catch {
      setError("Could not generate lines from your description.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = () => {
    if (previewLines && previewLines.length > 0) {
      onApplyLines(previewLines);
      setIsOpen(false);
    }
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
        <span>Describe this sale…</span>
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
          "fixed bottom-14 right-4 z-50 flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white/98 p-4 shadow-2xl backdrop-blur-xl transition-all dark:border-zinc-800 dark:bg-zinc-900/98 sm:w-[500px] w-[90vw]",
          className,
        )}
      >
        <div className="flex items-center justify-between pb-1">
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-4 text-indigo-500" />
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Sidekick AI Entry
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setIsOpen(false)}
            className="size-6 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>

        {!previewLines ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
            <Input
              ref={inputRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Sold 10 industrial pumps @ 4,500 with 18% GST and 2 copper fittings @ 350"
              className="h-10 text-xs"
              disabled={isLoading}
            />

            {error && (
              <p className="text-[11px] text-rose-500 font-medium">{error}</p>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-400">
                Press Enter or click Generate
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
                    <span>Generate Lines</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="text-[11px] font-medium text-zinc-500">
              Parsed {previewLines.length} line item(s):
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1.5 divide-y divide-slate-100 dark:divide-zinc-800">
              {previewLines.map((line, idx) => (
                <div key={idx} className="flex items-center justify-between pt-1.5 text-xs">
                  <div className="flex flex-col">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {line.description}
                    </span>
                    <span className="text-[10px] text-zinc-400 tabular-nums lining-nums">
                      Qty: {line.quantity} · Rate: ₹{line.rate}
                    </span>
                  </div>
                  <span className="tabular-nums lining-nums font-semibold text-zinc-900 dark:text-zinc-100">
                    ₹{(Number(line.quantity) * Number(line.rate)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPreviewLines(null)}
                className="h-8 text-xs"
              >
                Edit Prompt
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleApply}
                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                <CheckIcon className="size-3.5" />
                <span>Apply to Invoice</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
