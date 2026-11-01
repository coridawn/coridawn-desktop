"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  CheckIcon,
  ClockIcon,
  AlertTriangleIcon,
  XIcon,
  PackageIcon,
  FileTextIcon,
  TagIcon,
} from "@indisoftpro/ui/components/ui/icons";

export type KnownStatus =
  | "Draft"
  | "Posted"
  | "Unpaid"
  | "Partly paid"
  | "Paid"
  | "Overdue"
  | "Cancelled"
  | "In stock"
  | "Low stock"
  | "Out of stock"
  | "Active"
  | "Inactive";

export interface StatusChipProps {
  status: KnownStatus | string;
  variant?: "success" | "warning" | "danger" | "info" | "neutral" | "accent";
  size?: "sm" | "default";
  className?: string;
}

interface StatusConfig {
  variant: "success" | "warning" | "danger" | "info" | "neutral" | "accent";
  icon: React.ComponentType<{ className?: string }>;
}

const STATUS_MAP: Record<KnownStatus, StatusConfig> = {
  Draft: { variant: "neutral", icon: FileTextIcon },
  Posted: { variant: "success", icon: CheckIcon },
  Unpaid: { variant: "warning", icon: ClockIcon },
  "Partly paid": { variant: "info", icon: ClockIcon },
  Paid: { variant: "success", icon: CheckIcon },
  Overdue: { variant: "danger", icon: AlertTriangleIcon },
  Cancelled: { variant: "neutral", icon: XIcon },
  "In stock": { variant: "success", icon: PackageIcon },
  "Low stock": { variant: "warning", icon: AlertTriangleIcon },
  "Out of stock": { variant: "danger", icon: XIcon },
  Active: { variant: "success", icon: CheckIcon },
  Inactive: { variant: "neutral", icon: XIcon },
};

const VARIANT_STYLES: Record<string, string> = {
  success: "bg-success/10 text-success border-success/20",
  warning: "bg-warning/10 text-warning border-warning/20",
  danger: "bg-danger/10 text-danger border-danger/20",
  info: "bg-info/10 text-info border-info/20",
  neutral: "bg-muted text-muted-foreground border-border",
  accent: "bg-accent-purple/10 text-accent-purple border-accent-purple/20",
};

/**
 * StatusChip per U3:
 * A coloured status always has an icon and text. Uses strict semantic tokens.
 */
export function StatusChip({
  status,
  variant: explicitVariant,
  size = "default",
  className,
}: StatusChipProps): React.ReactElement {
  const config = (STATUS_MAP as Record<string, StatusConfig>)[status];
  const variant = explicitVariant ?? config?.variant ?? "neutral";
  const Icon = config?.icon ?? TagIcon;

  return (
    <span
      data-slot="status-chip"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium select-none tracking-tight",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.5 text-xs",
        VARIANT_STYLES[variant] ?? VARIANT_STYLES.neutral,
        className,
      )}
    >
      <Icon className="size-3 shrink-0" />
      <span>{status}</span>
    </span>
  );
}
