"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  BarChart3Icon,
  BellIcon,
  ChevronLeftIcon,
  CreditCardIcon,
  PackageIcon,
  PaletteIcon,
  PanelLeftIcon,
  ReceiptIcon,
  SettingsIcon,
  SparklesIcon,
  UsersIcon,
  WarehouseIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useSidebar } from "@indisoftpro/ui/components/ui/sidebar";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useAiPanel } from "./ai-panel-context";
import { resolveSectionId } from "@/app/(shell)/settings/[[...section]]/settings-tree";

interface BreadcrumbConfig {
  parent?: { label: string; href: string };
  title: string;
  icon?: React.ReactNode;
  isChild?: boolean;
}

function resolveBreadcrumbs(
  pathname: string,
  typeParam?: string | null,
): BreadcrumbConfig {
  if (pathname === "/") return { title: "Home" };
  if (pathname === "/dashboard") return { title: "Overview" };
  if (pathname === "/items")
    return {
      title: "Items",
      icon: <PackageIcon className="size-4" />,
    };
  if (pathname === "/items/new") {
    return {
      parent: { label: "Items", href: "/items" },
      title: "Add item",
      icon: <PackageIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname.startsWith("/items/")) {
    return {
      parent: { label: "Items", href: "/items" },
      title: "Item details",
      icon: <PackageIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/stock")
    return {
      title: "Stock",
      icon: <WarehouseIcon className="size-4" />,
    };
  if (pathname === "/vouchers") {
    const t = (typeParam ?? "").toLowerCase();
    if (t === "sales") {
      return {
        parent: { label: "Sales", href: "/vouchers?type=sales" },
        title: "Invoices",
        icon: <ReceiptIcon className="size-4" />,
      };
    }
    if (t === "credit_note") {
      return {
        parent: { label: "Sales", href: "/vouchers?type=sales" },
        title: "Credit notes",
        icon: <ReceiptIcon className="size-4" />,
      };
    }
    if (t === "receipt") {
      return {
        parent: { label: "Sales", href: "/vouchers?type=sales" },
        title: "Payment receipts",
        icon: <CreditCardIcon className="size-4" />,
      };
    }
    if (t === "purchases" || t === "purchase") {
      return {
        parent: { label: "Purchases", href: "/vouchers?type=purchases" },
        title: "Bills",
        icon: <ReceiptIcon className="size-4" />,
      };
    }
    if (t === "debit_note") {
      return {
        parent: { label: "Purchases", href: "/vouchers?type=purchases" },
        title: "Debit notes",
        icon: <ReceiptIcon className="size-4" />,
      };
    }
    if (t === "payment") {
      return {
        parent: { label: "Purchases", href: "/vouchers?type=purchases" },
        title: "Supplier payments",
        icon: <CreditCardIcon className="size-4" />,
      };
    }
    return {
      title: "All entries",
      icon: <ReceiptIcon className="size-4" />,
    };
  }
  if (pathname === "/purchases/orders") {
    return {
      parent: { label: "Purchases", href: "/vouchers?type=purchases" },
      title: "Purchase orders",
      icon: <ReceiptIcon className="size-4" />,
    };
  }
  if (pathname === "/purchases/orders/new") {
    return {
      parent: { label: "Purchase orders", href: "/purchases/orders" },
      title: "New purchase order",
      icon: <ReceiptIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/purchases/grn") {
    return {
      parent: { label: "Purchases", href: "/vouchers?type=purchases" },
      title: "Goods receipts (GRN)",
      icon: <PackageIcon className="size-4" />,
    };
  }
  if (pathname === "/purchases/grn/new") {
    return {
      parent: { label: "Goods receipts", href: "/purchases/grn" },
      title: "New GRN",
      icon: <PackageIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/vouchers/new") {
    const key = (typeParam ?? "sale").toLowerCase();
    const map: Record<string, BreadcrumbConfig> = {
      purchase: {
        parent: { label: "Purchases", href: "/vouchers?type=purchase" },
        title: "Record purchase",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      purchases: {
        parent: { label: "Purchases", href: "/vouchers?type=purchase" },
        title: "Record purchase",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      receipt: {
        parent: { label: "Receipts", href: "/vouchers?type=receipt" },
        title: "Record receipt",
        icon: <CreditCardIcon className="size-4" />,
        isChild: true,
      },
      "money-in": {
        parent: { label: "Receipts", href: "/vouchers?type=receipt" },
        title: "Record receipt",
        icon: <CreditCardIcon className="size-4" />,
        isChild: true,
      },
      payment: {
        parent: { label: "Payments", href: "/vouchers?type=payment" },
        title: "Record payment",
        icon: <CreditCardIcon className="size-4" />,
        isChild: true,
      },
      "money-out": {
        parent: { label: "Payments", href: "/vouchers?type=payment" },
        title: "Record payment",
        icon: <CreditCardIcon className="size-4" />,
        isChild: true,
      },
      contra: {
        parent: { label: "Cash & Bank", href: "/banking" },
        title: "Transfer between accounts",
        icon: <CreditCardIcon className="size-4" />,
        isChild: true,
      },
      transfer: {
        parent: { label: "Cash & Bank", href: "/banking" },
        title: "Transfer between accounts",
        icon: <CreditCardIcon className="size-4" />,
        isChild: true,
      },
      journal: {
        parent: { label: "Journal Entries", href: "/vouchers?type=journal" },
        title: "New journal entry",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      adjustment: {
        parent: { label: "Journal Entries", href: "/vouchers?type=journal" },
        title: "New journal entry",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      credit_note: {
        parent: { label: "Credit Notes", href: "/vouchers?type=credit_note" },
        title: "Issue credit note",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      "sale-return": {
        parent: { label: "Credit Notes", href: "/vouchers?type=credit_note" },
        title: "Issue credit note",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      debit_note: {
        parent: { label: "Debit Notes", href: "/vouchers?type=debit_note" },
        title: "Issue debit note",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
      "purchase-return": {
        parent: { label: "Debit Notes", href: "/vouchers?type=debit_note" },
        title: "Issue debit note",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      },
    };
    return (
      map[key] ?? {
        parent: { label: "Sales", href: "/vouchers?type=sales" },
        title: "Add sale",
        icon: <ReceiptIcon className="size-4" />,
        isChild: true,
      }
    );
  }
  if (pathname.startsWith("/vouchers/")) {
    return {
      parent: { label: "Sales & Entries", href: "/vouchers" },
      title: "Entry details",
      icon: <ReceiptIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/banking")
    return {
      title: "Money & Banking",
      icon: <CreditCardIcon className="size-4" />,
    };
  if (pathname === "/parties")
    return {
      title: "Customers & Suppliers",
      icon: <UsersIcon className="size-4" />,
    };
  if (pathname === "/parties/new") {
    return {
      parent: { label: "Parties", href: "/parties" },
      title: "Add party",
      icon: <UsersIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname.startsWith("/parties/")) {
    return {
      parent: { label: "Parties", href: "/parties" },
      title: "Party details",
      icon: <UsersIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/reports")
    return {
      title: "Reports",
      icon: <BarChart3Icon className="size-4" />,
    };
  if (pathname.startsWith("/reports/")) {
    return {
      parent: { label: "Reports", href: "/reports" },
      title: "Report",
      icon: <BarChart3Icon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/automation")
    return {
      title: "Automations",
      icon: <SettingsIcon className="size-4" />,
    };
  if (pathname === "/settings")
    return {
      title: "Settings",
      icon: <SettingsIcon className="size-4" />,
    };
  if (pathname.startsWith("/settings/")) {
    const slug = pathname.slice("/settings/".length).split("/")[0];
    const resolved = resolveSectionId(slug);
    return {
      parent: { label: "Settings", href: "/settings" },
      title: resolved.label,
      icon: <SettingsIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/billing/plans") {
    return {
      parent: { label: "Settings", href: "/settings/billing" },
      title: "Subscription plans",
      icon: <SettingsIcon className="size-4" />,
      isChild: true,
    };
  }
  if (pathname === "/dev/ui") {
    return {
      parent: { label: "Developers", href: "/dev/ui" },
      title: "Design system",
      icon: <PaletteIcon className="size-4" />,
      isChild: true,
    };
  }

  // Fallback: capitalise path segments
  const segments = pathname.split("/").filter(Boolean);
  const last = segments[segments.length - 1] ?? "Overview";
  const formatted =
    last.charAt(0).toUpperCase() + last.slice(1).replace(/-/g, " ");
  return { title: formatted, isChild: segments.length > 1 };
}

/**
 * Standardized Page Frame Header (FS-1 Contract):
 * - Left: Circular back button, breadcrumb "Section / Page"
 * - Right: Assistant button (toggles separate right panel / Ctrl+J), notifications bell, help
 */
export function FrameHeader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { open, setOpen } = useAiPanel();
  const { toggleSidebar } = useSidebar();
  const { parent, title, icon, isChild } = resolveBreadcrumbs(
    pathname,
    searchParams?.get("type") ?? searchParams?.get("flow"),
  );

  return (
    <header className="sticky top-0 z-20 flex h-12 w-full shrink-0 items-center justify-between bg-page-bg px-4 text-frame-text">
      <div className="flex items-center gap-2 min-w-0">
        <Button
          aria-label="Toggle navigation menu"
          size="icon-sm"
          variant="ghost"
          onClick={toggleSidebar}
          className="size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary md:hidden"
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
                  className="size-7 rounded-md text-muted-foreground hover:text-foreground border border-border bg-card hover:bg-page-bg"
                >
                  <ChevronLeftIcon className="size-4.5" />
                </Button>
              }
            />
            <TooltipPopup>Go back</TooltipPopup>
          </Tooltip>
        )}

        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-2"
        >
          {parent ? (
            <>
              {icon && <div className="size-4 shrink-0">{icon}</div>}

              <Link
                href={parent.href}
                className="text-label font-medium text-muted-foreground hover:text-foreground transition-colors truncate"
              >
                {parent.label}
              </Link>

              <span className="text-xs text-muted-foreground/60"> / </span>
            </>
          ) : (
            icon && <div className="size-4 shrink-0">{icon}</div>
          )}
          <span className="font-medium leading-none text-label text-foreground truncate">
            {title}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Notices and reminders"
                size="icon-sm"
                variant="ghost"
                render={<Link href="/notifications" />}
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
                size="icon-sm"
                variant="ghost"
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
