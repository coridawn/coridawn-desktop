"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChevronDownIcon,
  ChevronUpIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export type TopBarLinkComponent = React.ComponentType<
  React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }
>;

function NativeLink({
  href,
  children,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

export interface PageTopBarContextValue {
  leftEl: HTMLElement | null;
  centerEl: HTMLElement | null;
  rightEl: HTMLElement | null;
  setLeftEl: (el: HTMLElement | null) => void;
  setCenterEl: (el: HTMLElement | null) => void;
  setRightEl: (el: HTMLElement | null) => void;
  hasProjectedLeft: boolean;
  hasProjectedRight: boolean;
  isSaveBarActive: boolean;
  registerLeft: () => () => void;
  registerRight: () => () => void;
  registerSaveBar: () => () => void;
  scrolled: boolean;
  setScrolled: (scrolled: boolean) => void;
  LinkComponent: TopBarLinkComponent;
}

const PageTopBarContext = React.createContext<PageTopBarContextValue | null>(
  null,
);

/**
 * Provides portal slot targets and scroll/save-bar state for the unified
 * 52px sticky top bar inside `AppFrame`.
 */
export function PageTopBarProvider({
  children,
  LinkComponent = NativeLink,
}: {
  children: React.ReactNode;
  LinkComponent?: TopBarLinkComponent;
}): React.ReactElement {
  const [leftEl, setLeftEl] = React.useState<HTMLElement | null>(null);
  const [centerEl, setCenterEl] = React.useState<HTMLElement | null>(null);
  const [rightEl, setRightEl] = React.useState<HTMLElement | null>(null);
  const [leftCount, setLeftCount] = React.useState(0);
  const [rightCount, setRightCount] = React.useState(0);
  const [saveBarCount, setSaveBarCount] = React.useState(0);
  const [scrolled, setScrolled] = React.useState(false);

  const registerLeft = React.useCallback(() => {
    setLeftCount((c) => c + 1);
    return () => setLeftCount((c) => Math.max(0, c - 1));
  }, []);

  const registerRight = React.useCallback(() => {
    setRightCount((c) => c + 1);
    return () => setRightCount((c) => Math.max(0, c - 1));
  }, []);

  const registerSaveBar = React.useCallback(() => {
    setSaveBarCount((c) => c + 1);
    return () => setSaveBarCount((c) => Math.max(0, c - 1));
  }, []);

  const value = React.useMemo<PageTopBarContextValue>(
    () => ({
      leftEl,
      centerEl,
      rightEl,
      setLeftEl,
      setCenterEl,
      setRightEl,
      hasProjectedLeft: leftCount > 0,
      hasProjectedRight: rightCount > 0,
      isSaveBarActive: saveBarCount > 0,
      registerLeft,
      registerRight,
      registerSaveBar,
      scrolled,
      setScrolled,
      LinkComponent,
    }),
    [
      leftEl,
      centerEl,
      rightEl,
      leftCount,
      rightCount,
      saveBarCount,
      registerLeft,
      registerRight,
      registerSaveBar,
      scrolled,
      LinkComponent,
    ],
  );

  return (
    <PageTopBarContext.Provider value={value}>
      {children}
    </PageTopBarContext.Provider>
  );
}

export function useOptionalPageTopBar(): PageTopBarContextValue | null {
  return React.useContext(PageTopBarContext);
}

export function useTopBarLink(): TopBarLinkComponent {
  return useOptionalPageTopBar()?.LinkComponent ?? NativeLink;
}

export function useSyncTopBarSaveBar(active: boolean): void {
  const topBar = useOptionalPageTopBar();
  const register = topBar?.registerSaveBar;
  React.useEffect(() => {
    if (!active || !register) return;
    return register();
  }, [active, register]);
}

/**
 * Projects page-specific Left chrome (e.g. `< Back to Items` or inline
 * Analytics title + freshness timestamp) into the unified Top Bar.
 */
export function PageTopBarLeft({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}): React.ReactElement | null {
  const topBar = useOptionalPageTopBar();
  const register = topBar?.registerLeft;
  // Defer portaling until this component's own hydration pass completes so
  // streamed Suspense routes (loading.tsx -> page) match SSR HTML even when
  // FrameHeader has already populated topBar.leftEl on the client.
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!register) return;
    return register();
  }, [register]);

  if (hydrated && topBar?.leftEl) {
    return createPortal(children, topBar.leftEl);
  }
  return fallback !== undefined ? <>{fallback}</> : null;
}

/**
 * Projects page-level pill actions and prev/next stepper into the Top Bar Right
 * cluster. Falls back to inline rendering when used standalone (e.g. /dev/ui).
 */
export function PageTopBarRight({
  children,
  renderFallback = true,
  className,
}: {
  children: React.ReactNode;
  renderFallback?: boolean;
  className?: string;
}): React.ReactElement | null {
  const topBar = useOptionalPageTopBar();
  const register = topBar?.registerRight;
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!register) return;
    return register();
  }, [register]);

  if (!children) return null;

  if (hydrated && topBar?.rightEl) {
    return createPortal(children, topBar.rightEl);
  }
  if (!renderFallback) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {children}
    </div>
  );
}

export interface TopBarPrevNextStepperProps {
  previousHref?: string;
  nextHref?: string;
  onPrevious?: () => void;
  onNext?: () => void;
  previousLabel?: string;
  nextLabel?: string;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  className?: string;
}

/**
 * Joined circular-pill up/down navigation stepper matching Shopify Admin
 * detail and edit view top bars.
 */
export function TopBarPrevNextStepper({
  previousHref,
  nextHref,
  onPrevious,
  onNext,
  previousLabel = "Previous record",
  nextLabel = "Next record",
  previousDisabled = false,
  nextDisabled = false,
  className,
}: TopBarPrevNextStepperProps): React.ReactElement {
  const LinkComp = useTopBarLink();

  return (
    <div
      data-slot="top-bar-stepper"
      className={cn(
        "inline-flex h-control-sm shrink-0 items-center gap-0.5 rounded-full border border-border bg-fill-secondary px-0.5",
        className,
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            previousHref && !previousDisabled ? (
              <Button
                variant="tertiary"
                size="icon"
                aria-label={previousLabel}
                render={<LinkComp href={previousHref} />}
                className="size-control-xs rounded-full text-foreground hover:bg-card"
              >
                <ChevronUpIcon className="size-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={previousLabel}
                disabled={previousDisabled}
                onClick={onPrevious}
                className="size-control-xs rounded-full text-foreground hover:bg-card"
              >
                <ChevronUpIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )
          }
        />
        <TooltipPopup>{previousLabel}</TooltipPopup>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger
          render={
            nextHref && !nextDisabled ? (
              <Button
                variant="tertiary"
                size="icon"
                aria-label={nextLabel}
                render={<LinkComp href={nextHref} />}
                className="size-control-xs rounded-full text-foreground hover:bg-card"
              >
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={nextLabel}
                disabled={nextDisabled}
                onClick={onNext}
                className="size-control-xs rounded-full text-foreground hover:bg-card"
              >
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )
          }
        />
        <TooltipPopup>{nextLabel}</TooltipPopup>
      </Tooltip>
    </div>
  );
}
