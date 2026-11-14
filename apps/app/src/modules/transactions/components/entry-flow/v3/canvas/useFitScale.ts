"use client";

import * as React from "react";
import { V3_TOKENS } from "../tokens";

/**
 * Width-first auto-scale hook for the paper canvas inside Desk.tsx.
 * Keeps A4 sheets readable (~90-100% scale on standard 1440px desktop viewports)
 * and renders narrow 80mm thermal rolls at crisp 100% width while vertical overflow scrolls.
 */
export function useFitScale(
  containerRef: React.RefObject<HTMLElement | null>,
  paddingPx: number = 32,
  paperWidthPx: number = V3_TOKENS.paper.a4WidthPx,
): number {
  const [fitScale, setFitScale] = React.useState(1);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const targetW = Math.max(280, paperWidthPx);
      const availableW = Math.max(320, el.clientWidth - paddingPx * 2);
      const scaleW = availableW / targetW;
      const next = Math.min(1, Math.max(0.5, scaleW));
      setFitScale(Math.round(next * 100) / 100);
    };

    updateScale();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateScale);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, [containerRef, paddingPx, paperWidthPx]);

  return fitScale;
}
