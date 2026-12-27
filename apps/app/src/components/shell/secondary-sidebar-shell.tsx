"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  SlidingNavIndicators,
  useSlidingNavIndicators,
} from "./nav-sliding-indicators";

export interface SecondarySidebarShellProps {
  ariaLabel: string;
  header: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** When true, plays enter transition on client navigation. False/omitted on initial render to prevent CLS. */
  entering?: boolean;
  /** Width token class ("w-nav-section" for 164px section sidebars, "w-nav-secondary" for 240px settings sidebar) */
  widthClassName?: string;
  /** Key driving the sliding active pill re-measurement on route/filter changes. */
  navActiveKey?: string;
  /** Enables gliding active & hover pills inside the scrollable nav region. */
  enableSlidingIndicators?: boolean;
  /** Key driving `.secondary-nav-stagger` entrance replay when toggling into the panel. */
  staggerKey?: string;
  /** When true, leaves panel background transparent so the shared L0 shell aurora shows through. */
  transparentCanvas?: boolean;
  className?: string;
}

export function SecondarySidebarShell({
  ariaLabel,
  header,
  children,
  footer,
  entering = false,
  widthClassName = "w-nav-secondary",
  navActiveKey = "",
  enableSlidingIndicators = true,
  staggerKey,
  transparentCanvas = false,
  className,
}: SecondarySidebarShellProps): React.ReactElement {
  const scrollRef = React.useRef<HTMLElement | null>(null);
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const [fadeTop, setFadeTop] = React.useState(false);
  const [fadeBottom, setFadeBottom] = React.useState(false);

  const updateScrollFades = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setFadeTop(el.scrollTop > 4);
    setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, []);

  React.useEffect(() => {
    updateScrollFades();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateScrollFades);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateScrollFades, navActiveKey, staggerKey]);

  const { active, indicatorActive } = useSlidingNavIndicators(
    listRef,
    navActiveKey,
    enableSlidingIndicators,
  );

  const handleNavKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const container = listRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
      ).filter((el) => !el.closest("[inert]") && el.offsetParent !== null);
      const currentIdx = focusables.indexOf(target);
      if (currentIdx === -1 || focusables.length === 0) return;
      e.preventDefault();
      const nextIdx =
        e.key === "ArrowDown"
          ? (currentIdx + 1) % focusables.length
          : (currentIdx - 1 + focusables.length) % focusables.length;
      focusables[nextIdx]?.focus();
    },
    [],
  );

  return (
    <aside
      aria-label={ariaLabel}
      className={cn(
        "flex h-dvh shrink-0 flex-col border-l border-shell-border text-shell-text select-none print:hidden",
        transparentCanvas ? "bg-transparent" : "bg-shell-bg",
        widthClassName,
        entering &&
          "transition-[transform,opacity] duration-base ease-enter delay-60 motion-reduce:transition-none",
        className,
      )}
    >
      {/* Top Header Region */}
      <div className="flex shrink-0 flex-col gap-2.5 px-2.5 pt-3 pb-2">
        {header}
      </div>

      {/* Scrollable Navigation Items */}
      <nav
        ref={scrollRef}
        onScroll={updateScrollFades}
        onKeyDown={handleNavKeyDown}
        data-fade-top={fadeTop ? "true" : "false"}
        data-fade-bottom={fadeBottom ? "true" : "false"}
        aria-label={ariaLabel}
        className="shell-nav-scroll shell-nav-scroll-mask min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-1"
      >
        <div
          ref={listRef}
          data-indicator-active={indicatorActive ? "true" : "false"}
          className="relative"
        >
          {enableSlidingIndicators && (
            <SlidingNavIndicators active={active} />
          )}
          <div key={staggerKey ?? ariaLabel} className="secondary-nav-stagger">
            {children}
          </div>
        </div>
      </nav>

      {/* Optional Pinned Bottom Region */}
      {footer && (
        <div className="shrink-0 border-t border-shell-border px-2 py-2">
          {footer}
        </div>
      )}
    </aside>
  );
}
