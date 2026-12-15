"use client";

import * as React from "react";
import { useOptionalShell } from "@/components/shell/shell-context";
import type { EffectsMode } from "@/lib/shell-preferences";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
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
    <Frame>
      <FrameHeader>
        <FrameTitle>Performance &amp; visual effects</FrameTitle>
        <FrameDescription>
          Tune animations, chart transitions, and GPU shader effects across
          Coridawn.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {EFFECT_OPTIONS.map((opt) => {
          const active = current === opt.value;
          return (
            <Toggle
              key={opt.value}
              pressed={active}
              style={{ height: "auto" }}
              onPressedChange={() => shell?.setEffectsMode(opt.value)}
              className={cn(
                "flex w-full flex-col items-start justify-start gap-2 whitespace-normal rounded-card border p-3.5 text-left transition-colors",
                active
                  ? "border-primary bg-surface-selected ring-1 ring-primary/30"
                  : "border-border bg-surface-subdued hover:bg-surface-hover",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {opt.title}
                </span>
                <Badge variant={active ? "info-light" : "outline"}>
                  {active ? "Active" : opt.badge}
                </Badge>
              </div>
              <p className="text-caption leading-relaxed text-muted-foreground">
                {opt.description}
              </p>
            </Toggle>
          );
        })}
      </FramePanel>
    </Frame>
  );
}
