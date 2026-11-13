"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  CheckCircle2Icon,
  TriangleAlertIcon,
  AlertTriangleIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface ReviewIssue {
  id: string;
  type?: "blocking" | "warning";
  title?: string;
  label?: string;
  description?: string;
  targetId?: string;
  fieldId?: string;
  onFix?: () => void;
}

interface ReviewPopoverProps {
  issues: ReviewIssue[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

export function ReviewPopover({
  issues,
  open,
  onOpenChange,
  className,
}: ReviewPopoverProps) {
  const blockingCount = issues.filter((i) => i.type === "blocking").length;
  const isClean = issues.length === 0;

  const handleFocusIssue = (targetId?: string) => {
    if (!targetId) return;
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
      if ("click" in el && typeof el.click === "function") {
        el.click();
      }
    }
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant={isClean ? "ghost" : "outline"}
            size="sm"
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs font-medium rounded-lg transition-colors",
              isClean
                ? "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                : "border-slate-200 text-zinc-700 hover:text-zinc-900 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800/60",
              className,
            )}
            aria-label={
              isClean
                ? "All pre-flight checks passed"
                : `${issues.length} review items need attention`
            }
          />
        }
      >
        {isClean ? (
          <>
            <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Ready</span>
          </>
        ) : (
          <>
            <span className="relative flex size-2 shrink-0">
              <span className="size-2 rounded-full bg-amber-500" />
            </span>
            <span>Review</span>
            <span className="tabular-nums text-xs text-zinc-500 dark:text-zinc-400">
              ({issues.length})
            </span>
          </>
        )}
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="w-80 p-0 rounded-xl border border-slate-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Pre-post check
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                isClean
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : blockingCount > 0
                    ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
              )}
            >
              {isClean
                ? "Ready to post"
                : `${blockingCount} blocking item${blockingCount === 1 ? "" : "s"}`}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {isClean
              ? "All double-entry lines and statutory requirements balance."
              : "Fix blocking issues before posting to double-entry ledgers."}
          </p>
        </div>

        <div className="max-h-72 overflow-y-auto p-2">
          {isClean ? (
            <div className="flex flex-col items-center justify-center gap-1.5 p-6 text-center">
              <CheckCircle2Icon className="size-8 text-emerald-600" />
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Perfect! No issues found
              </span>
              <p className="text-[11px] text-zinc-500">
                Debits equal credits, party details are valid, and statutory tax calculations tie out.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {issues.map((issue) => (
                <li key={issue.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      if (issue.onFix) {
                        issue.onFix();
                      } else {
                        handleFocusIssue(issue.targetId || issue.fieldId);
                      }
                    }}
                    className="flex h-auto w-full items-start justify-start gap-2.5 rounded-lg p-2.5 text-left text-xs font-normal transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                  >
                    {issue.type === "blocking" ? (
                      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    ) : (
                      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                        {issue.title || issue.label}
                      </span>
                      {issue.description && (
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                          {issue.description}
                        </span>
                      )}
                    </div>
                    <ArrowRightIcon className="mt-0.5 size-3.5 shrink-0 text-zinc-400" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
