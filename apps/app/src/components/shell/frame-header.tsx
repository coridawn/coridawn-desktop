"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  BellIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HelpCircleIcon,
  PanelLeftIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useSidebar } from "@indisoftpro/ui/components/ui/sidebar";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useAiPanel } from "./ai-panel-context";

interface BreadcrumbConfig {
  parent?: { label: string; href: string };
  title: string;
  isChild?: boolean;
}

function resolveBreadcrumbs(pathname: string): BreadcrumbConfig {
  if (pathname === "/") return { title: "Home" };
  if (pathname === "/dashboard") return { title: "Overview" };
  if (pathname === "/items") return { title: "Items" };
  if (pathname === "/items/new") {
    return {
      parent: { label: "Items", href: "/items" },
      title: "Add item",
      isChild: true,
    };
  }
  if (pathname.startsWith("/items/")) {
    return {
      parent: { label: "Items", href: "/items" },
      title: "Item details",
      isChild: true,
    };
  }
  if (pathname === "/stock") return { title: "Stock" };
  if (pathname === "/vouchers") return { title: "Sales & Entries" };
  if (pathname === "/vouchers/new") {
    return {
      parent: { label: "Sales", href: "/vouchers?type=sales" },
      title: "Add sale",
      isChild: true,
    };
  }
  if (pathname.startsWith("/vouchers/")) {
    return {
      parent: { label: "Sales & Entries", href: "/vouchers" },
      title: "Entry details",
      isChild: true,
    };
  }
  if (pathname === "/banking") return { title: "Money & Banking" };
  if (pathname === "/parties") return { title: "Customers and suppliers" };
  if (pathname === "/parties/new") {
    return {
      parent: { label: "Parties", href: "/parties" },
      title: "Add party",
      isChild: true,
    };
  }
  if (pathname.startsWith("/parties/")) {
    return {
      parent: { label: "Parties", href: "/parties" },
      title: "Party details",
      isChild: true,
    };
  }
  if (pathname === "/reports") return { title: "Reports" };
  if (pathname.startsWith("/reports/")) {
    return {
      parent: { label: "Reports", href: "/reports" },
      title: "Report",
      isChild: true,
    };
  }
  if (pathname === "/automation") return { title: "Automations" };
  if (pathname === "/settings") return { title: "Settings" };
  if (pathname.startsWith("/settings/")) {
    return {
      parent: { label: "Settings", href: "/settings" },
      title: "Settings",
      isChild: true,
    };
  }
  if (pathname === "/billing/plans") {
    return {
      parent: { label: "Settings", href: "/settings/billing" },
      title: "Subscription plans",
      isChild: true,
    };
  }
  if (pathname === "/dev/ui") {
    return {
      parent: { label: "Developers", href: "/dev/ui" },
      title: "Design system",
      isChild: true,
    };
  }

  // Fallback: capitalise path segments
  const segments = pathname.split("/").filter(Boolean);
  const last = segments[segments.length - 1] ?? "Overview";
  const formatted = last.charAt(0).toUpperCase() + last.slice(1).replace(/-/g, " ");
  return { title: formatted, isChild: segments.length > 1 };
}

/**
 * Standardized Page Frame Header (FS-1 Contract):
 * - Left: Circular back button, breadcrumb "Section / Page"
 * - Right: Assistant button (toggles separate right panel / Ctrl+J), notifications bell, help
 */
export function FrameHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { open, setOpen } = useAiPanel();
  const { toggleSidebar } = useSidebar();
  const { parent, title, isChild } = resolveBreadcrumbs(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-[52px] w-full shrink-0 items-center justify-between border-b border-border bg-frame-bg px-4 md:px-6 text-frame-text transition-colors">
      <div className="flex items-center gap-2 min-w-0">
        <Button
          aria-label="Toggle navigation menu"
          size="icon-sm"
          variant="ghost"
          onClick={toggleSidebar}
          className="size-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary md:hidden"
        >
          <PanelLeftIcon className="size-4" />
        </Button>

        {isChild && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Go back"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => router.back()}
                  className="size-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary"
                >
                  <ChevronLeftIcon className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>Go back</TooltipPopup>
          </Tooltip>
        )}

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0">
          {parent && (
            <>
              <Link
                href={parent.href}
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors truncate"
              >
                {parent.label}
              </Link>
              <ChevronRightIcon className="size-3.5 text-muted-foreground shrink-0" />
            </>
          )}
          <span className="font-semibold text-sm text-foreground truncate">
            {title}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="AI assistant"
                data-ai-trigger=""
                size="icon-sm"
                variant="ghost"
                onClick={() => setOpen(!open)}
                className={cn(
                  "size-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary transition-colors",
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

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Notifications"
                size="icon-sm"
                variant="ghost"
                render={<Link href="/notifications" />}
                className="size-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary transition-colors"
              >
                <BellIcon className="size-4" />
              </Button>
            }
          />
          <TooltipPopup>Notifications</TooltipPopup>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Help & documentation"
                size="icon-sm"
                variant="ghost"
                render={<Link href="/settings/help" />}
                className="size-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary transition-colors"
              >
                <HelpCircleIcon className="size-4" />
              </Button>
            }
          />
          <TooltipPopup>Help</TooltipPopup>
        </Tooltip>
      </div>
    </header>
  );
}
