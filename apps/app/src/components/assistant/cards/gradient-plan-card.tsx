"use client";

import * as React from "react";
import type { PlanStep } from "@coridawn/ai";
import { CheckCircle2Icon } from "@coridawn/ui/components/ui/icons";

export interface GradientPlanCardProps {
  title?: string;
  currentStep?: number;
  totalSteps?: number;
  steps: PlanStep[];
  className?: string;
}

/**
 * Scout Execution Plan / To-dos Card
 * - Slim OKLCH tokenized accent header strip
 * - Live progress badge (e.g. 2/5)
 * - Clean checklist with active progress dot & sub-step branch lines
 */
export function GradientPlanCard({
  title = "To-dos",
  currentStep: _currentStep = 0,
  totalSteps,
  steps = [],
  className = "",
}: GradientPlanCardProps) {
  const effectiveTotal = totalSteps ?? steps.length;
  const completedCount = steps.filter((s) => s.status === "done").length;

  return (
    <div
      data-testid="assistant-gradient-plan-card"
      className={`mb-3 flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors ${className}`}
    >
      {/* Slim Tokenized Accent Header Strip */}
      <div className="scout-plan-rim relative flex items-center justify-between px-3.5 py-2 text-primary-foreground">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold tracking-tight text-primary-foreground">
            {title}
          </span>
        </div>
        <div className="flex items-center">
          <span className="rounded-full bg-surface/20 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">
            {completedCount}/{effectiveTotal}
          </span>
        </div>
      </div>

      {/* Step Checklist Body */}
      <div className="flex flex-col gap-2.5 divide-y divide-border/40 p-3">
        {steps.map((step, idx) => {
          const isDone = step.status === "done";
          const isInProgress =
            step.status === "in_progress" || (!isDone && idx === 0);
          const hasSubSteps = step.subSteps && step.subSteps.length > 0;

          return (
            <div
              key={step.id || idx}
              className="flex flex-col gap-2 pt-2 first:pt-0"
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {isDone ? (
                    <CheckCircle2Icon className="size-4 shrink-0 text-success" />
                  ) : isInProgress ? (
                    <div className="relative flex size-4 shrink-0 items-center justify-center">
                      <div className="size-3.5 rounded-full border-2 border-ai bg-ai-surface" />
                      <div className="absolute size-1.5 rounded-full bg-ai animate-pulse motion-reduce:animate-none" />
                    </div>
                  ) : (
                    <div className="size-3.5 shrink-0 rounded-full border-2 border-muted-foreground/40" />
                  )}

                  <span
                    className={`truncate text-sm ${
                      isDone
                        ? "line-through text-muted-foreground"
                        : isInProgress
                          ? "font-medium text-foreground"
                          : "text-muted-foreground"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>

                {hasSubSteps && (
                  <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground">
                    <span aria-hidden="true">↳</span>
                    <span>{step.subSteps!.length}</span>
                  </span>
                )}
              </div>

              {hasSubSteps && (
                <div className="ms-2 flex flex-col gap-1.5 ps-3">
                  {step.subSteps!.map((subStep, subIdx) => {
                    const subDone = subStep.status === "done";
                    return (
                      <div
                        key={subStep.id || subIdx}
                        className="relative flex items-center gap-2 ps-2"
                      >
                        <div
                          className="absolute -left-3 top-0 h-2 w-3 border-b border-l border-border/80"
                          aria-hidden="true"
                        />
                        <span
                          className={`text-xs ${
                            subDone
                              ? "line-through text-muted-foreground"
                              : "text-foreground"
                          }`}
                        >
                          {subStep.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
