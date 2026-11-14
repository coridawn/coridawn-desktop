"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

interface PagePagerProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function PagePager({
  currentPage,
  totalPages,
  onPageChange,
  className,
}: PagePagerProps) {
  if (totalPages <= 1) return null;

  return (
    <div
      role="navigation"
      aria-label="Document pages"
      className={cn(
        "flex items-center gap-1 rounded-full border border-border bg-surface/95 px-2 py-1 shadow-md backdrop-blur-md voucher-no-print",
        className,
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        disabled={currentPage <= 1}
        aria-label="Previous page"
      >
        <ChevronLeftIcon className="size-3.5" />
      </Button>

      <span className="px-1 tabular-nums text-caption font-semibold tracking-tight text-foreground">
        Page {currentPage} / {totalPages}
      </span>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        disabled={currentPage >= totalPages}
        aria-label="Next page"
      >
        <ChevronRightIcon className="size-3.5" />
      </Button>
    </div>
  );
}
