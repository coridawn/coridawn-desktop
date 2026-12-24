"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { useOptionalPageTopBar } from "@coridawn/ui/components/ui/page-top-bar";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  PaletteIcon,
  PanelLeftIcon,
  SettingsIcon,
  SparklesIcon,
  UploadIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  getNavMeta,
  getSidebarChildren,
  resolveEntryHref,
  resolveSettingsEntry,
  type NavEntry,
} from "@/config/nav-manifest";
import { isUuidLike, stripUuidsFromText } from "@coridawn/ai";
import { reportCatalogue } from "@/lib/report-catalogue";
import { useAiPanel } from "./ai-panel-context";
import { getNavIcon } from "./nav-icons";
import { DemoHeaderControls } from "./demo-persona-switcher";
import { useShell } from "./shell-context";
import { ScannerIndicator } from "@/modules/capture/scanner-indicator";
import { WorkspaceModeSwitcher } from "./workspace-mode-switcher";

interface BreadcrumbDisplay {
  parent?: {
    id?: string;
    label: string;
    href: string;
    siblings?: NavEntry[];
  };
  title: string;
  icon?: React.ReactNode;
  isNested?: boolean;
}

function formatSegmentLabel(segment: string): string {
  const clean = stripUuidsFromText(segment).trim();
  if (!clean) return "Record";
  return clean.charAt(0).toUpperCase() + clean.slice(1).replace(/-/g, " ");
}

export function resolveBreadcrumbs(
  pathname: string,
  hideAdvanced: boolean,
  flowOrTypeParam?: string | null,
): BreadcrumbDisplay {
  const norm = pathname || "/";

  // 0. Assistant / Coridawn Scout routes (never expose raw thread UUIDs in top breadcrumb)
  if (norm === "/assistant" || norm.startsWith("/assistant/")) {
    const Sparkles = getNavIcon("sparkles");
    return {
      title: "Coridawn Scout",
      icon: <Sparkles aria-hidden={true} className="text-ai" />,
      isNested: true,
    };
  }

  // 1. Settings routes
  if (norm === "/settings") {
    return {
      title: "Settings",
      icon: <SettingsIcon aria-hidden="true" />,
    };
  }
  if (norm.startsWith("/settings/")) {
    const slug = norm.slice("/settings/".length).split("/")[0];
    const resolved = resolveSettingsEntry(slug);
    return {
      parent: { label: "Settings", href: "/settings/profile" },
      title: resolved.title,
      icon: <SettingsIcon aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/billing/plans") {
    return {
      parent: { label: "Billing", href: "/billing" },
      title: "Plans & pricing",
      icon: <WalletIcon aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/billing/checkout") {
    return {
      parent: { label: "Plans", href: "/billing/plans" },
      title: "Checkout",
      icon: <WalletIcon aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm.startsWith("/billing/checkout/")) {
    return {
      parent: { label: "Billing", href: "/billing" },
      title: "Payment status",
      icon: <WalletIcon aria-hidden="true" />,
      isNested: true,
    };
  }
  if (
    norm === "/import" ||
    norm.startsWith("/import/") ||
    norm === "/imports"
  ) {
    return {
      parent: { label: "All transactions", href: "/vouchers" },
      title: "Import data",
      icon: <UploadIcon aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/dev/ui") {
    return {
      parent: { label: "Developers", href: "/dev/ui" },
      title: "Design system",
      icon: <PaletteIcon aria-hidden="true" />,
      isNested: true,
    };
  }

  // 2. Dynamic /reports/[slug]
  if (norm.startsWith("/reports/")) {
    const slug = norm.slice("/reports/".length).split("/")[0];
    const reportDef = slug
      ? reportCatalogue.find((r) => r.id === slug)
      : undefined;
    const ReportsIcon = getNavIcon("reports");
    return {
      parent: { id: "reports", label: "Reports", href: "/reports" },
      title: reportDef?.name ?? "Report",
      icon: <ReportsIcon aria-hidden={true} />,
      isNested: true,
    };
  }

  // 3. Canonical nav-manifest resolution via getNavMeta(pathname)
  const meta = getNavMeta(norm);
  if (meta) {
    const IconComp = getNavIcon(meta.parent?.icon ?? meta.entry.icon);
    const iconEl = <IconComp aria-hidden={true} />;

    // Special case: /vouchers/new?flow=... under Accounting
    if (norm === "/vouchers/new") {
      const flowKey = (flowOrTypeParam ?? "").toLowerCase();
      const flowTitle =
        flowKey === "journal" || flowKey === "adjustment"
          ? "New journal entry"
          : flowKey === "transfer" || flowKey === "contra"
            ? "Cash & bank transfer"
            : "Add entry";
      return {
        parent: {
          id: "accounting",
          label: "Accounting",
          href: "/vouchers",
          siblings: getSidebarChildren("accounting").filter(
            (c) => !hideAdvanced || !c.advanced,
          ),
        },
        title: flowTitle,
        icon: iconEl,
        isNested: true,
      };
    }

    const siblings = meta.parent
      ? getSidebarChildren(meta.parent.id).filter(
          (c) => !hideAdvanced || !c.advanced,
        )
      : undefined;

    return {
      parent: meta.parent
        ? {
            id: meta.parent.id,
            label: meta.parent.title,
            href: resolveEntryHref(meta.parent),
            siblings: siblings && siblings.length > 1 ? siblings : undefined,
          }
        : undefined,
      title: meta.title,
      icon: iconEl,
      isNested: meta.isNested,
    };
  }

  // 4. Fallback (never render raw UUID or 32-hex opaque route segments)
  const rawSegments = norm.split("/").filter(Boolean);
  const readableSegments = rawSegments.filter((seg) => !isUuidLike(seg));
  const last = readableSegments[readableSegments.length - 1];
  const title = last
    ? formatSegmentLabel(last)
    : rawSegments.length > 0
      ? "Record"
      : "Home";
  return { title, isNested: rawSegments.length > 1 };
}

export function FrameHeader({
  isDemo = false,
  currentUserId,
  demoSwitcherAllowed = false,
}: {
  isDemo?: boolean;
  currentUserId?: string;
  demoSwitcherAllowed?: boolean;
}) {
  const pathname = useCompanyPathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { open, setOpen, lastNonAssistantRoute } = useAiPanel();
  const {
    isFocusLayout,
    setMobileDrawerOpen,
    hideAdvanced,
    activeChildId,
    showNavProgress,
    notifyNavigationStart,
    companyHandle,
  } = useShell();
  const hrefFor = useCompanyHref(companyHandle);
  const isAssistantRoute =
    pathname === "/assistant" || pathname.startsWith("/assistant/");
  const assistantBackHref =
    lastNonAssistantRoute && !lastNonAssistantRoute.startsWith("/assistant")
      ? lastNonAssistantRoute
      : "/dashboard";
  const topBar = useOptionalPageTopBar();
  const scrolled = topBar?.scrolled ?? false;
  const hasProjectedLeft = topBar?.hasProjectedLeft ?? false;

  const { parent, title, icon, isNested } = resolveBreadcrumbs(
    pathname,
    hideAdvanced,
    searchParams?.get("flow") ?? searchParams?.get("type"),
  );

  return (
    <header
      data-print-hide
      data-slot="unified-top-bar"
      className={cn(
        "sticky top-0 z-20 flex h-top-bar w-full shrink-0 items-center justify-between gap-2 border-b px-4 text-frame-text transition-[background-color,border-color] duration-fast md:gap-3 print:hidden",
        scrolled
          ? "border-border/60 bg-page-bg/92 backdrop-blur-sm"
          : "border-transparent bg-page-bg",
      )}
    >
      {/* Thin top progress bar on slow transitions (>150ms, Part B §B7.7) */}
      {showNavProgress && (
        <div
          role="progressbar"
          aria-label="Loading page"
          aria-valuetext="Loading requested page"
          aria-busy="true"
          className="pointer-events-none absolute top-0 right-0 left-0 h-0.5 overflow-hidden bg-primary/20"
        >
          <div aria-hidden="true" className="navigation-progress-segment" />
        </div>
      )}

      {/* Left slot: mobile drawer toggle + projected Left slot OR default breadcrumbs */}
      <div
        className={cn(
          "flex min-w-0 items-center gap-2",
          topBar?.isSaveBarActive ? "shrink" : "md:flex-1",
        )}
      >
        <Button
          aria-label="Open navigation menu"
          size="icon"
          variant="tertiary"
          onClick={() => setMobileDrawerOpen(true)}
          className="size-8 shrink-0 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground lg:hidden"
        >
          <PanelLeftIcon />
        </Button>

        <div
          ref={topBar?.setLeftEl}
          data-slot="top-bar-left"
          className={cn(
            "min-w-0 items-center gap-2",
            hasProjectedLeft ? "flex md:flex-1" : "hidden",
          )}
        />

        {!hasProjectedLeft && (
          <>
            {(isNested || parent) && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={
                        isAssistantRoute
                          ? "Back to workspace"
                          : parent
                            ? `Back to ${parent.label}`
                            : "Go back"
                      }
                      size="icon"
                      variant="tertiary"
                      onClick={() => {
                        if (isAssistantRoute) {
                          const target = hrefFor(assistantBackHref);
                          notifyNavigationStart(target);
                          router.push(target);
                        } else if (parent) {
                          notifyNavigationStart(hrefFor(parent.href));
                          router.push(hrefFor(parent.href));
                        } else {
                          router.back();
                        }
                      }}
                      className="size-control-sm shadow-100"
                    />
                  }
                >
                  <ChevronLeftIcon className="size-5" aria-hidden="true" />
                </TooltipTrigger>
                <TooltipPopup>
                  {isAssistantRoute
                    ? "Back to workspace"
                    : parent
                      ? `Back to ${parent.label}`
                      : "Go back"}
                </TooltipPopup>
              </Tooltip>
            )}

            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5"
            >
              {icon && (
                <div className="flex items-center justify-center size-4.5 shrink-0 text-muted-foreground">
                  {icon}
                </div>
              )}

              {parent && !isFocusLayout && (
                <>
                  {parent.siblings && parent.siblings.length > 1 ? (
                    <Menu>
                      <MenuTrigger
                        render={
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            className="text-label pr-1.5"
                            aria-label={`${parent.label} section menu`}
                            data-breadcrumb-switcher={parent.id}
                          />
                        }
                      >
                        <span className="truncate">{parent.label}</span>
                        <ChevronDownIcon
                          className="shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </MenuTrigger>
                      <MenuPopup align="start" sideOffset={6} className="w-52">
                        {parent.siblings.map((sibling) => {
                          const sibHref = hrefFor(resolveEntryHref(sibling));
                          const isCurrent = sibling.id === activeChildId;
                          return (
                            <MenuItem
                              key={sibling.id}
                              onClick={() => {
                                notifyNavigationStart(sibHref);
                                router.push(sibHref);
                              }}
                              className="flex items-center justify-between gap-2"
                            >
                              <span
                                className={cn(
                                  "truncate",
                                  isCurrent && "font-semibold text-foreground",
                                )}
                              >
                                {sibling.title}
                              </span>
                              {isCurrent && (
                                <CheckIcon
                                  className="size-3.5 shrink-0 text-primary"
                                  aria-hidden="true"
                                />
                              )}
                            </MenuItem>
                          );
                        })}
                      </MenuPopup>
                    </Menu>
                  ) : (
                    <Link
                      href={hrefFor(parent.href)}
                      className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {parent.label}
                    </Link>
                  )}

                  <span
                    aria-hidden="true"
                    className="text-xs text-muted-foreground/60 select-none"
                  >
                    /
                  </span>
                </>
              )}

              <span
                data-breadcrumb-current=""
                className="truncate text-sm font-semibold leading-none text-foreground"
              >
                {title}
              </span>
            </nav>
          </>
        )}
      </div>

      {/* Center slot: centered floating dark ContextualSaveBar pill (never overlaps right controls) */}
      <div
        ref={topBar?.setCenterEl}
        data-slot="top-bar-center"
        className={cn(
          "pointer-events-none flex min-w-0 items-center justify-center",
          topBar?.isSaveBarActive ? "flex-1 px-1" : "shrink-0",
        )}
      />

      {/* Right slot: page action pills + prev/next stepper + demo switcher + quiet AI trigger */}
      <div className="flex shrink-0 items-center justify-end gap-1.5">
        <div
          ref={topBar?.setRightEl}
          data-slot="top-bar-right"
          className="flex shrink-0 flex-nowrap items-center justify-end gap-1.5"
        />

        <WorkspaceModeSwitcher className="max-sm:hidden" />
        <ScannerIndicator
          className={
            topBar?.isSaveBarActive ? "max-xl:hidden" : "max-2xl:hidden"
          }
        />
        <DemoHeaderControls
          isDemo={isDemo}
          currentUserId={currentUserId}
          demoSwitcherAllowed={demoSwitcherAllowed}
          className={topBar?.isSaveBarActive ? "max-2xl:hidden" : undefined}
        />

        {!isAssistantRoute && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="AI assistant"
                  data-ai-trigger=""
                  size="icon"
                  variant="tertiary"
                  onClick={() => setOpen(!open)}
                  className={cn(
                    "size-control-sm shrink-0 rounded-full text-muted-foreground transition-colors hover:bg-fill-secondary hover:text-foreground",
                    open && "bg-ai/10 text-ai hover:bg-ai/15",
                  )}
                >
                  <SparklesIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4",
                      open ? "text-ai" : "text-foreground",
                    )}
                  />
                </Button>
              }
            />
            <TooltipPopup>AI assistant (Ctrl+J)</TooltipPopup>
          </Tooltip>
        )}
      </div>
    </header>
  );
}
