"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { Popover, PopoverDescription, PopoverPopup, PopoverTitle, PopoverTrigger } from "@indisoftpro/ui/components/ui/popover";
import { Progress, ProgressIndicator, ProgressTrack } from "@indisoftpro/ui/components/ui/progress";
import { CheckCircle2Icon, CircleIcon, RocketIcon } from "@indisoftpro/ui/components/ui/icons";
import { checklist } from "@/lib/mock";

export function SetupChecklist() {
  const done = checklist.filter((c) => c.done).length;
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="chunky" />}>
        <RocketIcon aria-hidden="true" />
        Quick start
        <span className="flex size-4 items-center justify-center rounded-full bg-warning font-semibold text-white text-xs">
          {checklist.length - done}
        </span>
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80">
        <PopoverTitle className="text-base">Set up your books</PopoverTitle>
        <PopoverDescription>
          {done} of {checklist.length} steps complete
        </PopoverDescription>
        <Progress className="my-3" value={(done / checklist.length) * 100}>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
        <ul className="flex flex-col gap-2 text-sm">
          {checklist.map((c) => (
            <li className="flex items-center gap-2" key={c.label}>
              {c.done ? (
                <CheckCircle2Icon aria-hidden="true" className="size-4 text-success" />
              ) : (
                <CircleIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              )}
              <span className={c.done ? "text-muted-foreground line-through" : ""}>{c.label}</span>
            </li>
          ))}
        </ul>
      </PopoverPopup>
    </Popover>
  );
}
