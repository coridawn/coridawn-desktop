"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  RocketIcon,
  RefreshCwIcon,
  FileTextIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";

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
      badge: "Quickest",
    },
    {
      id: "bridge" as const,
      title: "Import from TallyPrime (Bridge)",
      description:
        "Connect directly to your local TallyPrime via our secure outbound bridge agent. Imports company profile, masters, and transactions.",
      icon: RefreshCwIcon,
      badge: "Recommended for Tally users",
    },
    {
      id: "file" as const,
      title: "Upload a file",
      description:
        "Drop a Tally XML export or an Indisoftpro CSV/Excel template to import your company details and opening books.",
      icon: FileTextIcon,
      badge: "XML or CSV",
    },
  ];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onContinue();
    }
  };

  return (
    <div className="flex flex-col gap-6" onKeyDown={handleKeyDown}>
      <div>
        <h1 className="font-semibold text-2xl text-foreground">How would you like to start?</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose whether to build your company from scratch or bring your existing books over.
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
              className={`flex cursor-pointer items-start gap-4 rounded-xl border p-4.5 transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isSelected
                  ? "border-primary bg-primary/5 shadow-xs"
                  : "border-border bg-card hover:border-primary/40 hover:bg-surface/50"
              }`}
            >
              <div
                className={`flex size-11 shrink-0 items-center justify-center rounded-lg border ${
                  isSelected
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-border bg-surface text-muted-foreground"
                }`}
              >
                <Icon className="size-5.5" />
              </div>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-foreground">{opt.title}</span>
                  {opt.badge && (
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-muted-foreground border border-border">
                      {opt.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  {opt.description}
                </p>
              </div>

              <div className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border mt-0.5">
                {isSelected && <div className="size-2.5 rounded-full bg-primary" />}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={onContinue} variant="solid" className="gap-2">
          Continue
          <ArrowRightIcon className="size-4" />
        </Button>
      </div>
    </div>
  );
}
