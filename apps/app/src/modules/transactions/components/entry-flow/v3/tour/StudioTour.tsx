"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { XIcon, ChevronRightIcon, ChevronLeftIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface StudioTourProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

const TOUR_STEPS = [
  {
    title: "1. Billed To & Place of Supply",
    description:
      "Type or pick a customer from your contacts. Their GSTIN, state code, and intra/inter-state tax rules are derived automatically.",
  },
  {
    title: "2. Line Items & GST Rates",
    description:
      "Add goods or services with quantities and rates. Press Tab to jump across cells. HSN summary and GST breakdown compute live.",
  },
  {
    title: "3. Post & Instant Share",
    description:
      "Click Post to commit double-entry journal lines, or generate a Cashfree UPI link and WhatsApp deep-link to get paid instantly.",
  },
];

export function StudioTour({ open: controlledOpen, onOpenChange, className }: StudioTourProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [step, setStep] = React.useState(0);

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  // Hydration-safe first-run detection
  React.useEffect(() => {
    if (!isControlled) {
      const hasSeen = localStorage.getItem("hasSeenV3StudioTour");
      if (!hasSeen) {
        const timer = setTimeout(() => setInternalOpen(true), 0);
        return () => clearTimeout(timer);
      }
    }
  }, [isControlled]);

  const handleClose = () => {
    localStorage.setItem("hasSeenV3StudioTour", "true");
    if (!isControlled) setInternalOpen(false);
    onOpenChange?.(false);
    setStep(0);
  };

  const handleNext = () => {
    if (step < TOUR_STEPS.length - 1) {
      setStep((prev) => prev + 1);
    } else {
      handleClose();
    }
  };

  const handlePrev = () => {
    if (step > 0) {
      setStep((prev) => prev - 1);
    }
  };

  if (!isOpen) return null;

  const current = TOUR_STEPS[step]!;

  return (
    <div
      role="dialog"
      aria-label="Studio tour guide"
      className={cn(
        "fixed bottom-20 left-6 z-50 w-80 rounded-2xl border border-slate-200/90 bg-white/98 p-4 shadow-xl backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/98 animate-in fade-in slide-in-from-bottom-4 duration-200",
        className,
      )}
    >
      <div className="flex items-center justify-between pb-1">
        <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
          <SparklesIcon className="size-3.5" />
          <span className="text-[11px] font-semibold uppercase tracking-wider">
            Quick Studio Guide
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleClose}
          className="size-5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          aria-label="Close tour"
        >
          <XIcon className="size-3" />
        </Button>
      </div>

      <div className="mt-2 flex flex-col gap-1">
        <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
          {current.title}
        </h3>
        <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          {current.description}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-zinc-800">
        <div className="flex items-center gap-1">
          {TOUR_STEPS.map((_, idx) => (
            <span
              key={idx}
              className={cn(
                "size-1.5 rounded-full transition-colors",
                idx === step
                  ? "bg-indigo-600 dark:bg-indigo-400"
                  : "bg-slate-200 dark:bg-zinc-700",
              )}
            />
          ))}
          <span className="ml-1 text-[10px] text-zinc-400 tabular-nums">
            {step + 1}/{TOUR_STEPS.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {step > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handlePrev}
              className="h-7 px-2 text-[11px]"
            >
              <ChevronLeftIcon className="size-3" />
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={handleNext}
            className="h-7 gap-1 px-2.5 text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <span>{step === TOUR_STEPS.length - 1 ? "Finish" : "Next"}</span>
            {step < TOUR_STEPS.length - 1 && <ChevronRightIcon className="size-3" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
