"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  CheckCircle2Icon,
  AlertTriangleIcon,
  CancelCircleIcon,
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
  const blockingCount = issues.filter((i) => (i.type ?? "blocking") === "blocking").length;
  const warningCount = issues.filter((i) => i.type === "warning").length;
  const isClean = blockingCount === 0 && warningCount === 0;

  const handleFocusIssue = (issue: ReviewIssue) => {
    if (issue.onFix) {
      issue.onFix();
      onOpenChange?.(false);
      return;
    }
    const targetKey = issue.targetId ?? issue.fieldId;
    if (!targetKey) return;
    const el = document.getElementById(targetKey);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
      if ("click" in el && typeof el.click === "function") {
        el.click();
      }
    }
    onOpenChange?.(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="review-issues-trigger"
            className={cn(
              "h-8 gap-1.5 rounded-control px-2.5 text-caption font-medium",
              isClean
                ? "border-success-border bg-success-soft text-success-foreground hover:bg-success-soft/80"
                : blockingCount > 0
                  ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                  : "border-warning-border bg-warning-soft text-warning-foreground hover:bg-warning-soft/80",
              className,
            )}
          />
        }
      >
        {isClean ? (
          <>
            <CheckCircle2Icon className="size-3.5 shrink-0" />
            <span>Ready to Post</span>
          </>
        ) : blockingCount > 0 && warningCount > 0 ? (
          <>
            <CancelCircleIcon className="size-3.5 shrink-0" />
            <span className="tabular-nums">
              {blockingCount} {blockingCount === 1 ? "error" : "errors"} ·{" "}
              {warningCount} {warningCount === 1 ? "warning" : "warnings"}
            </span>
          </>
        ) : blockingCount > 0 ? (
          <>
            <CancelCircleIcon className="size-3.5 shrink-0" />
            <span className="tabular-nums">
              {blockingCount} {blockingCount === 1 ? "error" : "errors"} to fix
            </span>
          </>
        ) : (
          <>
            <AlertTriangleIcon className="size-3.5 shrink-0" />
            <span className="tabular-nums">
              {warningCount} {warningCount === 1 ? "warning" : "warnings"}
            </span>
          </>
        )}
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 rounded-popover p-0 shadow-(--p-shadow-popover)">
        <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
          <div>
            <p className="text-body font-semibold text-foreground">Pre-Post Checklist</p>
            <p className="text-caption text-muted-foreground">
              {isClean
                ? "All GST and accounting checks pass."
                : "Resolve required fields before posting to books."}
            </p>
          </div>
          <Badge
            variant={isClean ? "success-light" : blockingCount > 0 ? "destructive-light" : "warning-light"}
          >
            {isClean
              ? "Clear"
              : blockingCount > 0 && warningCount > 0
                ? `${blockingCount} err · ${warningCount} warn`
                : blockingCount > 0
                  ? `${blockingCount} ${blockingCount === 1 ? "error" : "errors"}`
                  : `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`}
          </Badge>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-1.5">
          {isClean ? (
            <div className="flex items-center gap-2 rounded-control bg-success-soft/60 px-3 py-2.5 text-caption text-success-foreground">
              <CheckCircle2Icon className="size-4 shrink-0" />
              <span>Party, line items, GSTIN rules, and totals are ready.</span>
            </div>
          ) : (
            issues.map((issue) => {
              const isBlocking = (issue.type ?? "blocking") === "blocking";
              const titleText = issue.title || issue.label || "Check required field";
              const canJump = Boolean(issue.onFix || issue.targetId || issue.fieldId);

              return (
                <div
                  key={issue.id}
                  data-testid={`review-issue-${issue.id}`}
                  className={cn(
                    "flex items-start justify-between gap-2 rounded-control border p-2.5 text-left transition-colors",
                    isBlocking
                      ? "border-destructive/30 bg-destructive/5"
                      : "border-warning-border bg-warning-soft/50",
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      {isBlocking ? (
                        <CancelCircleIcon className="size-3.5 shrink-0 text-destructive" />
                      ) : (
                        <AlertTriangleIcon className="size-3.5 shrink-0 text-warning-foreground" />
                      )}
                      <span className="truncate text-caption font-semibold text-foreground">
                        {titleText}
                      </span>
                    </div>
                    {issue.description && (
                      <p className="text-caption leading-snug text-muted-foreground">
                        {issue.description}
                      </p>
                    )}
                  </div>

                  {canJump && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => handleFocusIssue(issue)}
                      className="shrink-0 gap-1 px-2 text-caption font-medium"
                    >
                      <span>Fix</span>
                      <ArrowRightIcon className="size-3" />
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
