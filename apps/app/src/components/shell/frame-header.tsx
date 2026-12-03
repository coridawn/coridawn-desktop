"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { useOptionalPageTopBar } from "@indisoftpro/ui/components/ui/page-top-bar";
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
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  getNavMeta,
  getSidebarChildren,
  resolveEntryHref,
  resolveSettingsEntry,
  type NavEntry,
} from "@/config/nav-manifest";
import { reportCatalogue } from "@/lib/report-catalogue";
import { useAiPanel } from "./ai-panel-context";
import { getNavIcon } from "./nav-icons";
import { DemoHeaderControls } from "./demo-persona-switcher";
import { useShell } from "./shell-context";
import { StarToggle } from "./star-toggle";
import { ScannerIndicator } from "@/modules/capture/scanner-indicator";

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

function resolveBreadcrumbs(
  pathname: string,
  hideAdvanced: boolean,
  flowOrTypeParam?: string | null,
): BreadcrumbDisplay {
  const norm = pathname || "/";

  // 1. Settings routes
  if (norm === "/settings") {
    return {
      title: "Settings",
      icon: <SettingsIcon className="size-4" aria-hidden="true" />,
    };
  }
  if (norm.startsWith("/settings/")) {
    const slug = norm.slice("/settings/".length).split("/")[0];
    const resolved = resolveSettingsEntry(slug);
    return {
      parent: { label: "Settings", href: "/settings/profile" },
      title: resolved.title,
      icon: <SettingsIcon className="size-4" aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/billing/plans") {
    return {
      parent: { label: "Billing", href: "/billing" },
      title: "Plans & pricing",
      icon: <WalletIcon className="size-4" aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/billing/checkout") {
    return {
      parent: { label: "Plans", href: "/billing/plans" },
      title: "Checkout",
      icon: <WalletIcon className="size-4" aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm.startsWith("/billing/checkout/")) {
    return {
      parent: { label: "Billing", href: "/billing" },
      title: "Payment status",
      icon: <WalletIcon className="size-4" aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/import" || norm.startsWith("/import/") || norm === "/imports") {
    return {
      parent: { label: "All transactions", href: "/vouchers" },
      title: "Import data",
      icon: <UploadIcon className="size-4" aria-hidden="true" />,
      isNested: true,
    };
  }
  if (norm === "/dev/ui") {
    return {
      parent: { label: "Developers", href: "/dev/ui" },
      title: "Design system",
      icon: <PaletteIcon className="size-4" aria-hidden="true" />,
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
      icon: <ReportsIcon className="size-4" aria-hidden={true} />,
      isNested: true,
    };
  }

  // 3. Canonical nav-manifest resolution via getNavMeta(pathname)
  const meta = getNavMeta(norm);
  if (meta) {
    const IconComp = getNavIcon(meta.parent?.icon ?? meta.entry.icon);
    const iconEl = <IconComp className="size-4" aria-hidden={true} />;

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

  // 4. Fallback
  const segments = norm.split("/").filter(Boolean);
  const last = segments[segments.length - 1] ?? "Home";
  const formatted =
    last.charAt(0).toUpperCase() + last.slice(1).replace(/-/g, " ");
  return { title: formatted, isNested: segments.length > 1 };
}

export function FrameHeader({
  isDemo = false,
  currentUserId,
}: {
  isDemo?: boolean;
  currentUserId?: string;
}) {
  const pathname = useCompanyPathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { open, setOpen } = useAiPanel();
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
        "sticky top-0 z-20 flex min-h-top-bar w-full shrink-0 items-center justify-between gap-2 border-b px-4 py-1 text-frame-text transition-[background-color,border-color] duration-fast md:h-top-bar md:gap-3 md:py-0 print:hidden",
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
      <div className="flex min-w-0 items-center gap-2 md:flex-1">
        <Button
          aria-label="Open navigation menu"
          size="icon"
          variant="tertiary"
          onClick={() => setMobileDrawerOpen(true)}
          className="size-8 shrink-0 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground lg:hidden"
        >
          <PanelLeftIcon className="size-4" />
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
            {isFocusLayout && parent ? (
              <Button
                size="sm"
                variant="secondary"
                render={<Link href={hrefFor(parent.href)} />}
                className="shrink-0 gap-1.5"
              >
                <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
                <span>
                  Back
                  <span className="max-sm:hidden"> to {parent.label}</span>
                </span>
              </Button>
            ) : (
              isNested && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        aria-label="Go back"
                        size="icon"
                        variant="tertiary"
                        onClick={() => router.back()}
                        className="size-7 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground"
                      >
                        <ChevronLeftIcon className="size-4" />
                      </Button>
                    }
                  />
                  <TooltipPopup>Go back</TooltipPopup>
                </Tooltip>
              )
            )}

            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5"
            >
              {icon && (
                <div className="size-4 shrink-0 text-muted-foreground">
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
                            aria-label={`${parent.label} section menu`}
                            data-breadcrumb-switcher={parent.id}
                            className="h-7 gap-1 rounded-full px-2 text-label font-medium text-muted-foreground hover:bg-fill-secondary hover:text-foreground"
                          />
                        }
                      >
                        <span className="truncate">{parent.label}</span>
                        <ChevronDownIcon
                          className="size-3 shrink-0 opacity-70"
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
                    className="text-xs text-muted-foreground/60"
                  >
                    /
                  </span>
                </>
              )}

              <span
                data-breadcrumb-current=""
                className="truncate text-label font-medium leading-none text-foreground"
              >
                {title}
              </span>

              <StarToggle className="ml-0.5" />
            </nav>
          </>
        )}
      </div>

      {/* Center slot: floating dark ContextualSaveBar pill (empty when clean) */}
      <div
        ref={topBar?.setCenterEl}
        data-slot="top-bar-center"
        className="flex shrink-0 items-center justify-center"
      />

      {/* Right slot: page action pills + prev/next stepper + demo switcher + quiet AI trigger */}
      <div className="flex min-w-0 items-center justify-end gap-1.5 md:flex-1">
        <div
          ref={topBar?.setRightEl}
          data-slot="top-bar-right"
          className="flex min-w-0 items-center justify-end gap-1.5"
        />

        <ScannerIndicator />
        <DemoHeaderControls isDemo={isDemo} currentUserId={currentUserId} />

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
                  "size-7 shrink-0 rounded-full text-muted-foreground transition-colors hover:bg-fill-secondary hover:text-foreground",
                  open && "bg-ai/10 text-ai hover:bg-ai/15",
                )}
              >
                <SparklesIcon
                  aria-hidden="true"
                  className={cn("size-4", open ? "text-ai" : "text-foreground")}
                />
              </Button>
            }
          />
          <TooltipPopup>AI assistant (Ctrl+J)</TooltipPopup>
        </Tooltip>
      </div>
    </header>
  );
}
