"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { CheckIcon } from "@indisoftpro/ui/components/ui/icons";

export interface StepItem {
  id: string;
  title: string;
  description?: string;
}

export interface StepperProps {
  steps: StepItem[];
  currentStep: number;
  orientation?: "horizontal" | "vertical";
  onStepClick?: (index: number) => void;
  className?: string;
}

export function Stepper({
  steps,
  currentStep,
  orientation = "horizontal",
  onStepClick,
  className,
}: StepperProps) {
  return (
    <ol
      data-slot="stepper"
      className={cn(
        "flex",
        orientation === "vertical"
          ? "flex-col gap-4"
          : "flex-row flex-wrap items-center gap-4",
        className,
      )}
    >
      {steps.map((step, index) => {
        const isCompleted = index < currentStep;
        const isActive = index === currentStep;
        return (
          <li
            key={step.id}
            className={cn(
              "flex items-start gap-2.5",
              onStepClick && "cursor-pointer",
            )}
            onClick={() => onStepClick?.(index)}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                isCompleted &&
                  "border-success bg-success text-card",
                isActive &&
                  "border-primary bg-primary text-card",
                !isCompleted &&
                  !isActive &&
                  "border-border bg-card text-muted-foreground",
              )}
            >
              {isCompleted ? <CheckIcon className="size-3.5" /> : index + 1}
            </span>
            <div className="flex flex-col">
              <span
                className={cn(
                  "text-sm font-medium",
                  isActive ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {step.title}
              </span>
              {step.description ? (
                <span className="text-xs text-muted-foreground">
                  {step.description}
                </span>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
