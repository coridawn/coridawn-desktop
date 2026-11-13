"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { V3_TOKENS, type VoucherStatus } from "../tokens";

interface StatusPillProps {
  status: VoucherStatus;
  className?: string;
}

export function StatusPill({ status, className }: StatusPillProps) {
  const config = V3_TOKENS.statusPills[status] ?? V3_TOKENS.statusPills.draft;

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider shadow-2xs select-none",
        className,
      )}
      style={{
        backgroundColor: config.bg,
        color: config.text,
      }}
    >
      {config.label}
    </span>
  );
}
