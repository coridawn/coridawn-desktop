"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  CheckCircle2Icon,
  AlertTriangleIcon,
  CancelCircleIcon,
  ArrowRightIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface ReviewIssue {
  id: string;
  type?: "blocking" | "warning" | "info";
  title?: string;
  label?: string;
  description?: string;
  messageHi?: string;
  targetId?: string;
  fieldId?: string;
  hasAutoFix?: boolean;
  onFix?: () => void;
}

interface ReviewPopoverProps {
  issues: ReviewIssue[];
  /** When false and blocking issues exist, show a calm neutral readiness hint instead of a red error pill. */
  hasAttemptedSubmit?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onFixWithIndi?: () => void;
  fixableCount?: number;
  className?: string;
}

export function ReviewPopover({
  issues,
  hasAttemptedSubmit = true,
  open,
  onOpenChange,
  onFixWithIndi,
  fixableCount = 0,
  className,
}: ReviewPopoverProps) {
  const [showHindi, setShowHindi] = React.useState(false);
  const blockingCount = issues.filter(
    (i) => (i.type ?? "blocking") === "blocking",
  ).length;
  const warningCount = issues.filter((i) => i.type === "warning").length;
  const isClean = blockingCount === 0 && warningCount === 0;
  const showCalmReadiness = !hasAttemptedSubmit && blockingCount > 0;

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
            variant="secondary"
            size="sm"
            data-testid="review-issues-trigger"
            className={cn(
              "h-control-compact gap-1.5 rounded-full px-3 text-label font-medium border-0",
              isClean
                ? "bg-badge-success text-badge-success-foreground hover:bg-badge-success/80"
                : showCalmReadiness
                  ? "bg-surface-secondary text-muted-foreground hover:bg-surface-hover"
                  : blockingCount > 0
                    ? "bg-badge-critical text-badge-critical-foreground hover:bg-badge-critical/80"
                    : "bg-badge-warning text-badge-warning-foreground hover:bg-badge-warning/80",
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
        ) : showCalmReadiness ? (
          <>
            <span
              className="size-2 shrink-0 rounded-full bg-primary/70"
              aria-hidden="true"
            />
            <span className="tabular-nums">
              {blockingCount} {blockingCount === 1 ? "step" : "steps"} to post
            </span>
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

      <PopoverContent
        align="end"
        className="w-96 max-w-[92vw] rounded-popover border-0 p-0 shadow-popover"
      >
        <div className="flex items-start justify-between gap-2 border-b border-border px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="whitespace-nowrap text-body font-semibold text-foreground">
              Pre-Post Checklist
            </p>
            <p className="text-caption text-muted-foreground">
              {isClean
                ? "All GST and accounting checks pass."
                : "Resolve required fields before posting."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!isClean && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setShowHindi((p) => !p)}
              >
                {showHindi ? "EN" : "हिं"}
              </Button>
            )}
            <Badge
              variant={
                isClean
                  ? "success-light"
                  : blockingCount > 0
                    ? "destructive-light"
                    : "warning-light"
              }
            >
              {isClean
                ? "Clear"
                : blockingCount > 0 && warningCount > 0
                  ? `${blockingCount} ${blockingCount === 1 ? "error" : "errors"} · ${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`
                  : blockingCount > 0
                    ? `${blockingCount} ${blockingCount === 1 ? "error" : "errors"}`
                    : `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`}
            </Badge>
          </div>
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
              const titleText =
                issue.title || issue.label || "Check required field";
              const detailText =
                showHindi && issue.messageHi
                  ? issue.messageHi
                  : issue.description ||
                    (issue.title ? issue.label : undefined);
              const canJump = Boolean(
                issue.onFix || issue.targetId || issue.fieldId,
              );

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
                    {detailText && (
                      <p className="text-caption leading-snug text-muted-foreground">
                        {detailText}
                      </p>
                    )}
                  </div>

                  {canJump && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleFocusIssue(issue)}
                      className="shrink-0 gap-1 px-2 text-caption font-medium"
                    >
                      <span>{issue.hasAutoFix ? "Apply" : "Fix"}</span>
                      <ArrowRightIcon className="size-3" />
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
        {onFixWithIndi && fixableCount > 0 && (
          <div className="border-t border-border p-2 flex items-center justify-between gap-2 bg-muted/30">
            <span className="text-xs text-muted-foreground">
              {fixableCount} auto-fixable draft issue
              {fixableCount > 1 ? "s" : ""}
            </span>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                onOpenChange?.(false);
                onFixWithIndi();
              }}
            >
              Fix with Scout
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
