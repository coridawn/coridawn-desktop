"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { CheckIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface StepItem {
  id: string;
  title: string;
  description: string;
}

export interface StepperProps {
  steps: StepItem[];
  currentStepIndex: number;
  onStepClick?: (index: number) => void;
}

export function Stepper({
  steps,
  currentStepIndex,
  onStepClick,
}: StepperProps) {
  return (
    <nav aria-label="Onboarding Progress" className="w-full">
      <ol className="flex flex-col gap-6">
        {steps.map((step, index) => {
          const isCurrent = index === currentStepIndex;
          const isCompleted = index < currentStepIndex;
          const isClickable = isCompleted && onStepClick;

          return (
            <li key={step.id} className="relative flex items-start gap-3">
              {/* Vertical connector line */}
              {index < steps.length - 1 && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-s-4 top-8 -bottom-6 w-0.5",
                    isCompleted ? "bg-primary" : "bg-border",
                  )}
                />
              )}

              {/* Step indicator circle */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!isClickable}
                onClick={() => isClickable && onStepClick(index)}
                className={cn(
                  "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-colors p-0",
                  isCompleted &&
                    "bg-primary text-primary-foreground hover:opacity-90",
                  isCurrent &&
                    "border-2 border-primary bg-white text-primary ring-4 ring-primary/10",
                  !isCompleted &&
                    !isCurrent &&
                    "border border-border bg-muted/60 text-muted-foreground",
                  isClickable ? "cursor-pointer" : "cursor-default",
                )}
                aria-current={isCurrent ? "step" : undefined}
              >
                {isCompleted ? (
                  <CheckIcon className="size-5" strokeWidth={2} />
                ) : (
                  <span>{index + 1}</span>
                )}
              </Button>

              <div className="flex flex-col pt-0.5">
                <span
                  className={cn(
                    "text-sm font-medium",
                    isCurrent || isCompleted
                      ? "text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {step.title}
                </span>
                <span className="text-xs text-muted-foreground">
                  {step.description}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
