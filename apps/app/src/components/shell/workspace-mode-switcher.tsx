"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  BuildingIcon,
  CalculatorIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { useShell } from "./shell-context";
import type { WorkspaceMode } from "./workspace-mode";

const MODE_OPTIONS: ReadonlyArray<{
  value: WorkspaceMode;
  label: string;
  shortLabel: string;
  tooltip: string;
}> = [
  {
    value: "founder",
    label: "Founder Simple",
    shortLabel: "Founder",
    tooltip: "Founder Simple: plain-English labels & calm spacing",
  },
  {
    value: "ca_pro",
    label: "CA Pro",
    shortLabel: "CA Pro",
    tooltip: "CA Pro: Dr/Cr terms, compact registers & F4–F9 shortcuts",
  },
];

export function WorkspaceModeSwitcher({ className }: { className?: string }) {
  const { workspaceMode, setWorkspaceMode } = useShell();

  return (
    <div
      role="group"
      aria-label="Workspace mode"
      data-slot="workspace-mode-switcher"
      data-workspace-mode={workspaceMode}
      className={cn(
        "hidden items-center gap-0.5 rounded-full border border-border bg-surface-secondary p-0.5 sm:flex",
        className,
      )}
    >
      {MODE_OPTIONS.map((option) => {
        const active = workspaceMode === option.value;
        const Icon = option.value === "ca_pro" ? CalculatorIcon : BuildingIcon;
        return (
          <Tooltip key={option.value}>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="sm"
                  variant={active ? "secondary" : "tertiary"}
                  aria-pressed={active}
                  data-mode-option={option.value}
                  onClick={() => setWorkspaceMode(option.value)}
                  className={cn(
                    "gap-1 rounded-full",
                    active
                      ? "bg-page-bg text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden md:inline">{option.shortLabel}</span>
                </Button>
              }
            />
            <TooltipPopup>{option.tooltip}</TooltipPopup>
          </Tooltip>
        );
      })}
    </div>
  );
}
