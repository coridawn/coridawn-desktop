"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { HeartIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { SetupChecklist } from "../patterns/setup-checklist";
import { useAiPanel } from "./ai-panel-context";

export function SceneHeader({
  icon,
  title,
  description,
  actions,
}: {
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { open, setOpen } = useAiPanel();
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {icon}
        <h1 className="font-semibold text-xl">{title}</h1>
        <Button aria-label="Star" size="icon-xs" variant="ghost">
          <HeartIcon
            aria-hidden="true"
            className="size-3.5 text-muted-foreground"
          />
        </Button>
        <div className="ms-auto flex flex-wrap items-center justify-end gap-1.5 max-sm:ms-0 max-sm:w-full max-sm:justify-start">
          <SetupChecklist />
          {actions}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="AI assistant"
                  aria-pressed={open}
                  onClick={() => setOpen(!open)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <SparklesIcon
                aria-hidden="true"
                weight="fill"
                className="text-ai"
              />
            </TooltipTrigger>
            <TooltipPopup>AI assistant</TooltipPopup>
          </Tooltip>
        </div>
      </div>
      {description && <p className="text-sm">{description}</p>}
    </header>
  );
}
