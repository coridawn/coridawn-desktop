"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  HomeIcon,
  PackageIcon,
  QrCodeIcon,
  ReceiptIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { useAiPanel } from "../shell/ai-panel-context";
import { useShell } from "../shell/shell-context";

export interface MobileBottomNavProps {
  onScanClick: () => void;
  companyHandle?: string | null;
  queuedCount?: number;
  className?: string;
}

export function MobileBottomNav({
  onScanClick,
  companyHandle,
  queuedCount = 0,
  className,
}: MobileBottomNavProps) {
  const pathname = useCompanyPathname();
  const hrefFor = useCompanyHref(companyHandle);
  const { setOpen: setAiOpen, open: aiOpen } = useAiPanel();
  const { prefs } = useShell();
  const lowEffects = prefs.effectsMode === "low";

  const isHome = pathname === "/" || pathname === "/dashboard";
  const isBill =
    pathname.startsWith("/vouchers/new") || pathname.startsWith("/sales");
  const isStockParties =
    pathname.startsWith("/items") ||
    pathname.startsWith("/parties") ||
    pathname.startsWith("/inventory");

  return (
    <nav
      aria-label="Mobile navigation"
      data-slot="mobile-bottom-nav"
      data-effects-mode={prefs.effectsMode}
      data-print-hide
      className={cn(
        "fixed right-0 bottom-0 left-0 z-30 flex items-end justify-around border-t border-border px-2 pt-1.5 pb-2 lg:hidden print:hidden",
        lowEffects ? "bg-page-bg" : "bg-page-bg/95 backdrop-blur-sm",
        className,
      )}
    >
      <Link
        href={hrefFor("/")}
        aria-current={isHome ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-xs font-medium transition-colors motion-reduce:transition-none",
          isHome
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <HomeIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate">Home</span>
      </Link>

      <Link
        href={hrefFor("/vouchers/new?type=sales")}
        aria-current={isBill ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-xs font-medium transition-colors motion-reduce:transition-none",
          isBill
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <ReceiptIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate">Bill</span>
      </Link>

      <div className="flex flex-1 flex-col items-center">
        <Button
          type="button"
          variant="primary"
          size="icon"
          onClick={onScanClick}
          aria-label="Scan barcode, QR, or bill"
          data-slot="mobile-scan-fab"
          className="relative -mt-5 size-12 rounded-full transition-transform active:scale-95 motion-reduce:transition-none"
        >
          <QrCodeIcon className="size-6 shrink-0" aria-hidden="true" />
          {queuedCount > 0 && (
            <span
              aria-label={`${queuedCount} scans queued offline`}
              className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-destructive-foreground tabular-nums"
            >
              {queuedCount}
            </span>
          )}
        </Button>
        <span className="mt-0.5 text-xs font-medium text-foreground">Scan</span>
      </div>

      <Link
        href={hrefFor("/items")}
        aria-current={isStockParties ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-xs font-medium transition-colors motion-reduce:transition-none",
          isStockParties
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <PackageIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate">Stock/Parties</span>
      </Link>

      <Button
        type="button"
        variant="tertiary"
        onClick={() => setAiOpen(!aiOpen)}
        aria-pressed={aiOpen}
        aria-label="Toggle AI Copilot"
        className={cn(
          "flex h-auto min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-xs font-medium transition-colors motion-reduce:transition-none",
          aiOpen
            ? "bg-ai/10 text-ai"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <SparklesIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate">Copilot</span>
      </Button>
    </nav>
  );
}
