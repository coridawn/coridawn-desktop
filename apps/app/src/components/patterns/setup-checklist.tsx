"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@indisoftpro/ui/components/ui/progress";
import {
  CheckCircle2Icon,
  CircleIcon,
  LockIcon,
  RocketIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { useState } from "react";
import { checklist } from "@/lib/mock";
import { useAiPanel } from "../shell/ai-panel-context";

const tryMore = [
  { href: "/reports", label: "Explore saved reports" },
  { href: "/banking", label: "Reconcile a bank statement" },
  { ai: true, label: "Draft an invoice with the AI assistant" },
] as const;

function ChecklistRow({ label, done }: { label: string; done: boolean }) {
  return (
    <li className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm">
      {done ? (
        <CheckCircle2Icon
          aria-hidden="true"
          className="size-4 shrink-0 text-success"
        />
      ) : (
        <CircleIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      )}
      <span className={cn(done && "text-muted-foreground line-through")}>
        {label}
      </span>
    </li>
  );
}

function LockedRow({ label }: { label: string }) {
  return (
    <li
      aria-disabled="true"
      className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-muted-foreground text-sm"
    >
      <LockIcon aria-hidden="true" className="size-4 shrink-0" />
      <span>{label}</span>
      <span className="ms-auto shrink-0 whitespace-nowrap text-muted-foreground/72 text-xs">
        After setup
      </span>
    </li>
  );
}

/**
 * Quick start checklist popover, modelled on the reference app's setup panel:
 * progress in the header, grouped steps, locked follow-ups and a skip action.
 */
export function SetupChecklist() {
  const { setOpen: setAiOpen } = useAiPanel();
  const [skipped, setSkipped] = useState(false);
  const [open, setOpen] = useState(false);

  if (skipped) return null;

  const done = checklist.filter((step) => step.done).length;
  const total = checklist.length;
  const remaining = total - done;
  const allDone = remaining === 0;

  const skipAll = () => {
    setOpen(false);
    setSkipped(true);
  };

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={<Button size="sm" variant="chunky" />}>
        <RocketIcon aria-hidden="true" />
        Quick start
        {!allDone && (
          <span className="flex size-4 items-center justify-center rounded-full bg-warning font-semibold text-white text-xs">
            {remaining}
          </span>
        )}
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80">
        <div className="-mx-4 -my-4 flex flex-col">
          <div className="flex flex-col gap-2 border-b px-4 pt-3 pb-3">
            <div className="flex items-center gap-2">
              <RocketIcon aria-hidden="true" className="size-4" />
              <PopoverTitle className="text-sm">Quick start</PopoverTitle>
              <span className="ms-auto text-muted-foreground text-xs tabular-nums">
                {done}/{total}
              </span>
            </div>
            <Progress aria-label="Setup progress" value={(done / total) * 100}>
              <ProgressTrack className="h-1">
                <ProgressIndicator />
              </ProgressTrack>
            </Progress>
            <PopoverDescription className="text-muted-foreground text-xs">
              {allDone
                ? "Your books are set up."
                : `${remaining} steps left to finish setup.`}
            </PopoverDescription>
          </div>

          <div className="flex max-h-96 flex-col gap-2 overflow-y-auto px-2 py-2">
            <section>
              <h3 className="px-2 py-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
                Set up your books
              </h3>
              <ul>
                {checklist.map((step) => (
                  <ChecklistRow
                    done={step.done}
                    key={step.label}
                    label={step.label}
                  />
                ))}
              </ul>
            </section>

            <section>
              <h3 className="px-2 py-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
                Try more
              </h3>
              <ul>
                {tryMore.map((item) =>
                  allDone ? (
                    <li key={item.label}>
                      {"ai" in item ? (
                        <Button
                          className="h-auto w-full justify-start gap-2 px-2 py-1.5 font-normal"
                          onClick={() => {
                            setOpen(false);
                            setAiOpen(true);
                          }}
                          size="sm"
                          variant="ghost"
                        >
                          <RocketIcon
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground"
                          />
                          {item.label}
                        </Button>
                      ) : (
                        <Link
                          className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                          href={item.href}
                          onClick={() => setOpen(false)}
                        >
                          <RocketIcon
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground"
                          />
                          {item.label}
                        </Link>
                      )}
                    </li>
                  ) : (
                    <LockedRow key={item.label} label={item.label} />
                  ),
                )}
              </ul>
            </section>
          </div>

          <div className="flex items-center justify-between gap-2 border-t px-4 py-2">
            <span className="text-muted-foreground text-xs">
              {allDone
                ? "All steps complete"
                : `${remaining} of ${total} steps open`}
            </span>
            <Button onClick={skipAll} size="xs" variant="ghost">
              Skip all
            </Button>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
