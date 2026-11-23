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
import {
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  KeyboardIcon,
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
import { useOptionalFavorites } from "./favorites-context";
import { getNavIcon } from "./nav-icons";
import { DemoHeaderControls } from "./demo-persona-switcher";
import { useShell } from "./shell-context";
import { StarToggle } from "./star-toggle";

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
  const fav = useOptionalFavorites();

  const { parent, title, icon, isNested } = resolveBreadcrumbs(
    pathname,
    hideAdvanced,
    searchParams?.get("flow") ?? searchParams?.get("type"),
  );

  return (
    <header
      data-print-hide
      className="sticky top-0 z-20 flex h-12 w-full shrink-0 items-center justify-between bg-page-bg px-4 text-frame-text print:hidden"
    >
      {/* Thin top progress bar on slow transitions (>150ms, Part B §B7.7) */}
      {showNavProgress && (
        <div
          role="progressbar"
          aria-label="Loading page"
          className="pointer-events-none absolute top-0 right-0 left-0 h-0.5 overflow-hidden bg-primary/20"
        >
          <div className="h-full w-1/2 animate-pulse bg-primary" />
        </div>
      )}

      <div className="flex items-center gap-2 min-w-0">
        <Button
          aria-label="Open navigation menu"
          size="icon"
          variant="tertiary"
          onClick={() => setMobileDrawerOpen(true)}
          className="size-11 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary lg:hidden"
        >
          <PanelLeftIcon className="size-4" />
        </Button>

        {isFocusLayout && parent ? (
          <Button
            size="sm"
            variant="secondary"
            render={<Link href={hrefFor(parent.href)} />}
            className="gap-1.5 shrink-0"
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
                    className="size-7 rounded-md text-muted-foreground hover:text-foreground border border-border bg-card hover:bg-page-bg"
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
            <div className="size-4 shrink-0 text-muted-foreground">{icon}</div>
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
                        className="h-6 gap-1 rounded-md px-1.5 text-label font-medium text-muted-foreground hover:bg-surface-secondary hover:text-foreground"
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
                  className="text-label font-medium text-muted-foreground hover:text-foreground transition-colors truncate"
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
            className="font-medium leading-none text-label text-foreground truncate"
          >
            {title}
          </span>

          <StarToggle className="ml-0.5" />
        </nav>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <DemoHeaderControls isDemo={isDemo} currentUserId={currentUserId} />
        {fav && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  aria-label="Keyboard shortcuts"
                  size="icon"
                  variant="tertiary"
                  onClick={() => fav.setShortcutsModalOpen(true)}
                  className="size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary transition-colors"
                >
                  <KeyboardIcon aria-hidden="true" className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>Keyboard shortcuts (?)</TooltipPopup>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Notices and reminders"
                size="icon"
                variant="tertiary"
                render={<Link href={hrefFor("/notifications")} />}
                className="size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary transition-colors"
              >
                <BellIcon aria-hidden="true" className="size-4" />
              </Button>
            }
          />
          <TooltipPopup>Notices &amp; alerts</TooltipPopup>
        </Tooltip>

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
                  "size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary transition-colors",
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
