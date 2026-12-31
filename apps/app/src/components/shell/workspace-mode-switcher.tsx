"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { BuildingIcon, CalculatorIcon } from "@coridawn/ui/components/ui/icons";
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
    label: "Business",
    shortLabel: "Business",
    tooltip: "Business view: Plain-English billing, cashflow & guided GST",
  },
  {
    value: "ca_pro",
    label: "Accountant",
    shortLabel: "Accountant",
    tooltip:
      "Accountant view: Dr/Cr journals, F4 to F9 shortcuts & compact registers",
  },
];

export function WorkspaceModeSwitcher({ className }: { className?: string }) {
  const { workspaceMode, setWorkspaceMode } = useShell();

  return (
    <div
      role="group"
      aria-label="Workspace view"
      data-slot="workspace-mode-switcher"
      data-workspace-mode={workspaceMode}
      className={cn(
        "flex h-8 items-center gap-0.5 rounded-full bg-shell-pill-bg p-0.5",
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
                    "h-7 gap-1 rounded-full",
                    active
                      ? "bg-card text-primary-subtle-foreground shadow-100"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden md:inline">{option.shortLabel}</span>
                </Button>
              }
            />
            <TooltipPopup side="bottom" sideOffset={6}>
              {option.tooltip}
            </TooltipPopup>
          </Tooltip>
        );
      })}
    </div>
  );
}
