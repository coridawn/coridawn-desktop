"use client";

import * as React from "react";
import { useOptionalShell } from "@/components/shell/shell-context";
import type { EffectsMode } from "@/lib/shell-preferences";

export interface ResolvedEffects {
  mode: EffectsMode;
  /** True only in "full" mode when OS prefers-reduced-motion is off */
  springTransitions: boolean;
  /** True only in "full" mode — controls Recharts SVG path animations */
  chartAnimations: boolean;
  /** True only in "full" mode — enables prism halos, nebula blurs, ambient glows */
  richSurfaces: boolean;
  /** True in "full" and "balanced" — keeps fast opacity/hover feedback */
  basicTransitions: boolean;
}

export function useEffectsMode(): ResolvedEffects {
  const shell = useOptionalShell();
  const configuredMode: EffectsMode = shell?.prefs?.effectsMode ?? "full";
  const [osReduced, setOsReduced] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setOsReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) =>
      setOsReduced(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return React.useMemo(() => {
    const effectiveMode: EffectsMode = osReduced ? "low" : configuredMode;
    return {
      mode: effectiveMode,
      springTransitions: effectiveMode === "full",
      chartAnimations: effectiveMode === "full",
      richSurfaces: effectiveMode === "full",
      basicTransitions: effectiveMode !== "low",
    };
  }, [configuredMode, osReduced]);
}
