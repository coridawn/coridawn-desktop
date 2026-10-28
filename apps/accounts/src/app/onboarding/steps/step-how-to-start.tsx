"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  RocketIcon,
  RefreshCwIcon,
  FileTextIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export type OnboardingSource = "fresh" | "bridge" | "file";

export interface StepHowToStartProps {
  selectedSource: OnboardingSource;
  onSelectSource: (source: OnboardingSource) => void;
  onContinue: () => void;
}

export function StepHowToStart({
  selectedSource,
  onSelectSource,
  onContinue,
}: StepHowToStartProps) {
  const options = [
    {
      id: "fresh" as const,
      title: "Start fresh",
      description:
        "Create a clean company ledger with standard Indian Chart of Accounts (GST, Debtors, Creditors, P&L, Cash/Bank).",
      icon: RocketIcon,
    },
    {
      id: "bridge" as const,
      title: "Import from Tally Prime",
      description:
        "Connect directly to your local Tally Prime via our secure outbound bridge agent. Imports company profile, masters, and transactions.",
      icon: RefreshCwIcon,
      badge: "Recommended for Tally users",
    },
    {
      id: "file" as const,
      title: "Upload a XML or CSV file",
      description:
        "Drop a Tally XML export or an Indisoftpro CSV/Excel template to import your company details and opening books.",
      icon: FileTextIcon,
    },
  ];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onContinue();
    }
  };

  return (
    <div className="flex flex-col h-full gap-6" onKeyDown={handleKeyDown}>
      <div>
        <h1 className="font-semibold text-xl text-foreground">
          How would you like to start?
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose whether to build your company from scratch or bring your
          existing books over.
        </p>
      </div>

      <div className="grid gap-4">
        {options.map((opt) => {
          const isSelected = selectedSource === opt.id;
          const Icon = opt.icon;

          return (
            <div
              key={opt.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              onClick={() => onSelectSource(opt.id)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  onSelectSource(opt.id);
                }
              }}
              className={cn(
                "flex cursor-pointer items-start gap-4 rounded-xl border p-4 transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary",
                isSelected
                  ? "border-primary bg-primary/5 -translate-y-0.5 shadow-[0_0.125rem_0_0_var(--color-primary)]"
                  : "border-border bg-white translate-y-0.5 hover:-translate-y-0.5 hover:shadow-[0_0.125rem_0_0_var(--color-border)]",
              )}
            >
              <div
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center",
                  isSelected
                    ? "border-primary/30 text-primary"
                    : "border-border text-muted-foreground",
                )}
              >
                <Icon />
              </div>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-foreground">
                    {opt.title}
                  </span>
                  {opt.badge && (
                    <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-white">
                      {opt.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  {opt.description}
                </p>
              </div>

              <div
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center bg-white rounded-full transition",
                  isSelected
                    ? "shadow-[inset_0_0_0_0.4rem_var(--color-primary)]"
                    : "shadow-[inset_0_0_0_0.1rem_var(--color-border)]",
                )}
              />
            </div>
          );
        })}
      </div>

      <div className="flex justify-end mt-auto">
        <Button
          onClick={onContinue}
          size="lg"
          variant="solid"
          className="gap-2"
        >
          Continue
          <ArrowRightIcon className="size-4" />
        </Button>
      </div>
    </div>
  );
}
