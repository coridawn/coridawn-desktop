"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@indisoftpro/ui/components/ui/tooltip";
import type { LucideIcon } from "lucide-react";
import { SparklesIcon, StarIcon } from "lucide-react";
import { SetupChecklist } from "../patterns/setup-checklist";
import { useAiPanel } from "./ai-panel-context";

export function SceneHeader({
  icon: Icon,
  iconClassName = "text-chart-1",
  title,
  description,
  actions,
}: {
  icon: LucideIcon;
  iconClassName?: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { open, setOpen } = useAiPanel();
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Icon aria-hidden="true" className={`size-5 ${iconClassName}`} />
        <h1 className="font-semibold text-xl">{title}</h1>
        <Button aria-label="Star" size="icon-xs" variant="ghost">
          <StarIcon aria-hidden="true" />
        </Button>
        <div className="ms-auto flex items-center gap-2">
          <SetupChecklist />
          {actions}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button aria-label="AI assistant" aria-pressed={open} onClick={() => setOpen(!open)} size="icon-sm" variant="ghost" />
              }
            >
              <SparklesIcon aria-hidden="true" className="text-ai" />
            </TooltipTrigger>
            <TooltipPopup>AI assistant</TooltipPopup>
          </Tooltip>
        </div>
      </div>
      {description && <p className="text-sm">{description}</p>}
    </header>
  );
}
