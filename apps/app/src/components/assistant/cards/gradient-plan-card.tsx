"use client";

import * as React from "react";
import type { PlanStep } from "@indisoftpro/ai";
import { CheckCircle2Icon } from "@indisoftpro/ui/components/ui/icons";

export interface GradientPlanCardProps {
  title?: string;
  currentStep?: number;
  totalSteps?: number;
  steps: PlanStep[];
  className?: string;
}

/**
 * Gradient To-dos / Plan Card
 * Structured assistant plan checklist card:
 * - Magenta-to-orange glowing gradient mesh header
 * - Bold white "To-dos" label with progress pill badge (e.g. 0/5)
 * - White card body with checklist
 * - Purple partial indicator for active step with sub-step count (↪ 3)
 * - L-shaped branch connector lines for child sub-steps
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
      className={`overflow-hidden rounded-card border-0 bg-card shadow-container transition-colors mb-4 ${className}`}
    >
      {/* Vibrant Magenta-to-Orange Glowing Gradient Header */}
      <div className="relative flex items-center justify-between px-3.5 py-2.5 bg-gradient-to-r from-rose-600 via-orange-600 to-amber-500 text-primary-foreground">
        <div className="flex items-center gap-2">
          <span className="text-body font-bold tracking-tight text-primary-foreground drop-shadow-sm">
            {title}
          </span>
        </div>
        <div className="flex items-center">
          <span className="rounded-full bg-surface/20 px-2 py-0.5 text-badge tabular-nums font-semibold text-primary-foreground backdrop-blur-xs">
            {completedCount}/{effectiveTotal}
          </span>
        </div>
      </div>

      {/* Step Checklist Body */}
      <div className="divide-y divide-border/40 p-3 space-y-2.5">
        {steps.map((step, idx) => {
          const isDone = step.status === "done";
          const isInProgress =
            step.status === "in_progress" || (!isDone && idx === 0);
          const hasSubSteps = step.subSteps && step.subSteps.length > 0;

          return (
            <div key={step.id || idx} className="pt-2 first:pt-0">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  {/* Status Indicator Icon */}
                  {isDone ? (
                    <CheckCircle2Icon className="size-4 shrink-0 text-emerald-500" />
                  ) : isInProgress ? (
                    <div className="relative flex size-4 shrink-0 items-center justify-center">
                      <div className="size-3.5 rounded-full border-2 border-purple-600 bg-purple-100 dark:bg-purple-950/50" />
                      <div className="absolute size-1.5 rounded-full bg-purple-600 animate-pulse" />
                    </div>
                  ) : (
                    <div className="size-3.5 rounded-full border-2 border-muted-foreground/40 shrink-0" />
                  )}

                  {/* Step Title */}
                  <span
                    className={`text-sm truncate ${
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

                {/* Sub-steps count badge */}
                {hasSubSteps && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums shrink-0">
                    <span>↪</span>
                    <span>{step.subSteps!.length}</span>
                  </span>
                )}
              </div>

              {/* Child Sub-steps with L-shaped connector lines */}
              {hasSubSteps && (
                <div className="mt-2 ml-2 pl-3 space-y-1.5">
                  {step.subSteps!.map((subStep, subIdx) => {
                    const subDone = subStep.status === "done";
                    return (
                      <div
                        key={subStep.id || subIdx}
                        className="relative flex items-center gap-2 pl-2"
                      >
                        {/* L-shaped branch connector line */}
                        <div
                          className="absolute -left-3 top-0 h-2.5 w-3 border-b border-l border-border/80"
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
