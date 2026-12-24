"use client";

import * as React from "react";
import { useOptionalShell } from "@/components/shell/shell-context";
import type { EffectsMode } from "@/lib/shell-preferences";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { FormWell } from "@coridawn/ui/components/ui/progressive-well";
import { Toggle } from "@coridawn/ui/components/ui/toggle";
import { cn } from "@coridawn/ui/lib/utils";

const EFFECT_OPTIONS: Array<{
  value: EffectsMode;
  title: string;
  badge: string;
  description: string;
}> = [
  {
    value: "full",
    title: "Fluid (Full Effects)",
    badge: "Default",
    description:
      "Prismatic Scout focus glow, spring micro-interactions, animated charts, and ambient gradients.",
  },
  {
    value: "balanced",
    title: "Balanced (GPU Saver)",
    badge: "Battery friendly",
    description:
      "Fast hover and state transitions while disabling GPU blur layers, orbiting shaders, and chart animations.",
  },
  {
    value: "low",
    title: "Low Effects (Zero Motion)",
    badge: "Max performance",
    description:
      "Instant updates with all animations, blurs, and hover lifts disabled. Best for older GPUs or remote desktops.",
  },
];

export function VisualEffectsSettingsCard() {
  const shell = useOptionalShell();
  const current: EffectsMode = shell?.prefs?.effectsMode ?? "full";

  return (
    <FormWell
      header={
        <div className="flex flex-col gap-0.5">
          <h2 className="text-section text-foreground">
            Performance &amp; visual effects
          </h2>
          <p className="text-xs text-muted-foreground">
            Tune animations, chart transitions, and GPU shader effects across
            Coridawn.
          </p>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {EFFECT_OPTIONS.map((opt) => {
          const active = current === opt.value;
          return (
            <Toggle
              key={opt.value}
              pressed={active}
              style={{ height: "auto" }}
              onPressedChange={() => shell?.setEffectsMode(opt.value)}
              className={cn(
                "flex w-full flex-col items-start justify-start gap-2 whitespace-normal rounded-xl p-3.5 text-left transition-colors",
                active
                  ? "bg-surface-selected ring-1 ring-primary"
                  : "bg-surface-secondary hover:bg-surface-hover",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {opt.title}
                </span>
                <Badge
                  className="shrink-0 whitespace-nowrap"
                  variant={active ? "info-light" : "outline"}
                >
                  {active ? "Active" : opt.badge}
                </Badge>
              </div>
              <p className="text-caption leading-relaxed text-muted-foreground">
                {opt.description}
              </p>
            </Toggle>
          );
        })}
      </div>
    </FormWell>
  );
}
