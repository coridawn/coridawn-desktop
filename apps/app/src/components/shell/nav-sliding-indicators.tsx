"use client";

import * as React from "react";

interface IndicatorMetrics {
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  ready: boolean;
}

const EMPTY_METRICS: IndicatorMetrics = {
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  visible: false,
  ready: false,
};

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

/**
 * Measures the canonical active row (`[aria-current="page"]`) inside
 * `containerRef` so the active pill glides smoothly on GPU
 * `transform: translate3d(...)` with zero SSR hydration mismatch.
 *
 * Strictly selects `aria-current="page"` (never `"true"`), preserving the
 * Starred-vs-canonical active highlight invariant.
 */
export function useSlidingNavIndicators(
  containerRef: React.RefObject<HTMLElement | null>,
  activeKey: string,
  enabled = true,
) {
  const [active, setActive] = React.useState<IndicatorMetrics>(EMPTY_METRICS);
  const activeReadyRef = React.useRef(false);

  const measureElement = React.useCallback(
    (
      el: HTMLElement | null,
    ): { x: number; y: number; w: number; h: number } | null => {
      const container = containerRef.current;
      if (!container || !el || !container.contains(el)) return null;
      // Ignore rows hidden inside collapsed accordions or zero-size wrappers
      if (el.closest("[inert]")) return null;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) return null;
      const containerRect = container.getBoundingClientRect();
      return {
        x: rect.left - containerRect.left,
        y: rect.top - containerRect.top,
        w: rect.width,
        h: rect.height,
      };
    },
    [containerRef],
  );

  const resolveActiveRow = React.useCallback((): HTMLElement | null => {
    const container = containerRef.current;
    if (!container) return null;
    const current = container.querySelector<HTMLElement>('[aria-current="page"]');
    if (!current || current.closest("[inert]")) return null;
    return current.closest<HTMLElement>("[data-nav-row]") ?? current;
  }, [containerRef]);

  const syncActive = React.useCallback(() => {
    if (!enabled) {
      setActive(EMPTY_METRICS);
      activeReadyRef.current = false;
      return;
    }
    const row = resolveActiveRow();
    const rect = measureElement(row);
    if (!rect) {
      setActive((prev) =>
        prev.visible ? { ...prev, visible: false } : prev,
      );
      return;
    }
    const ready = activeReadyRef.current;
    setActive({
      x: Math.round(rect.x * 100) / 100,
      y: Math.round(rect.y * 100) / 100,
      w: Math.round(rect.w * 100) / 100,
      h: Math.round(rect.h * 100) / 100,
      visible: true,
      ready,
    });
    if (!activeReadyRef.current) {
      window.requestAnimationFrame(() => {
        activeReadyRef.current = true;
        setActive((prev) => (prev.ready ? prev : { ...prev, ready: true }));
      });
    }
  }, [enabled, measureElement, resolveActiveRow]);

  // Measure immediately before paint on activeKey / layout changes
  useIsomorphicLayoutEffect(() => {
    syncActive();
  }, [syncActive, activeKey]);

  // Reset mount-glide guard when toggled off (e.g. mobile drilldown switch)
  React.useEffect(() => {
    if (!enabled) {
      activeReadyRef.current = false;
    }
  }, [enabled]);

  // Re-measure smoothly whenever accordions expand/collapse or container resizes
  React.useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;

    let rafId = 0;
    const scheduleSync = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(syncActive);
    };

    // Keep active pill aligned while accordion CSS grid height transitions run
    container.addEventListener("transitionrun", scheduleSync);
    container.addEventListener("transitionend", scheduleSync);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(scheduleSync);
      ro.observe(container);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      container.removeEventListener("transitionrun", scheduleSync);
      container.removeEventListener("transitionend", scheduleSync);
      ro?.disconnect();
    };
  }, [containerRef, enabled, syncActive]);

  return {
    active,
    indicatorActive: enabled && active.visible,
  };
}

export function SlidingNavIndicators({
  active,
}: {
  active: IndicatorMetrics;
}): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      data-slot="shell-nav-active-indicator"
      data-visible={active.visible ? "true" : "false"}
      data-ready={active.ready ? "true" : "false"}
      className="shell-nav-indicator"
      style={
        {
          "--active-x": `${active.x}px`,
          "--active-y": `${active.y}px`,
          "--active-w": `${active.w}px`,
          "--active-h": `${active.h}px`,
        } as React.CSSProperties
      }
    />
  );
}
