"use client";

import { cn } from "@indisoftpro/ui/lib/utils";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  MoreHorizontalIcon,
  BuildingIcon,
  UserIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface PartyChipProps {
  /** Party name */
  name: string;
  /** Party GSTIN (optional) */
  gstin?: string;
  /** Party type */
  type?: "customer" | "supplier" | "both" | "employee" | "other";
  /** Party state (for inter-state detection) */
  state?: string;
  /** Size variant */
  size?: "sm" | "md" | "lg";
  /** Show type badge */
  showType?: boolean;
  /** Show GSTIN */
  showGstin?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** Hover handler */
  onMouseEnter?: () => void;
  /** Custom className */
  className?: string;
  /** Truncate long names */
  truncate?: boolean;
}

/**
 * PartyChip — displays party with type badge, GSTIN, and state indicator.
 * Used in voucher lines, party masters, and reports.
 */
export function PartyChip({
  name,
  gstin,
  type = "other",
  state,
  size = "md",
  showType = true,
  showGstin = false,
  onClick,
  onMouseEnter,
  className,
  truncate = true,
}: PartyChipProps) {
  const typeConfig = {
    customer: {
      label: "Customer",
      variant: "success" as const,
      icon: BuildingIcon,
    },
    supplier: {
      label: "Supplier",
      variant: "info" as const,
      icon: BuildingIcon,
    },
    both: {
      label: "Cust./Supp.",
      variant: "secondary" as const,
      icon: BuildingIcon,
    },
    employee: {
      label: "Employee",
      variant: "warning" as const,
      icon: UserIcon,
    },
    other: { label: "Other", variant: "outline" as const, icon: BuildingIcon },
  };

  const config = typeConfig[type];
  const sizeClasses = {
    sm: "px-2 py-0.5 text-xs gap-1",
    md: "px-3 py-1 text-sm gap-1.5",
    lg: "px-4 py-1.5 text-base gap-2",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center",
        "bg-[var(--fill-secondary)] text-label text-foreground border-0 rounded-full",
        "transition-colors",
        onClick && "cursor-pointer hover:bg-[var(--fill-secondary-hover)]",
        sizeClasses[size],
        className,
      )}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
    >
      <config.icon
        className={cn(
          "flex-shrink-0",
          size === "sm" && "w-3 h-3",
          "w-4 h-4",
          "text-muted-foreground",
        )}
      />
      <span className={cn("font-medium truncate", truncate && "max-w-[180px]")}>
        {name}
      </span>
      {showType && (
        <Badge variant={config.variant} size="sm">
          {config.label}
        </Badge>
      )}
      {showGstin && gstin && (
        <span
          className={cn("tabular-nums text-xs text-muted-foreground", "ml-1")}
        >
          {formatGstin(gstin)}
        </span>
      )}
      {state && (
        <span
          className={cn(
            "text-badge px-1.5 py-0.5",
            "bg-surface-secondary text-muted-foreground rounded-control",
            "font-medium",
          )}
        >
          {state}
        </span>
      )}
    </div>
  );
}

/**
 * PartyAvatarChip — compact version with just initials and type color
 */
export function PartyAvatarChip({
  name,
  type = "other",
  size = "md",
  className,
}: {
  name: string;
  type?: PartyChipProps["type"];
  size?: PartyChipProps["size"];
  className?: string;
}) {
  const typeConfig = {
    customer: "bg-success/10 text-success border-success/20",
    supplier: "bg-info/10 text-info border-info/20",
    both: "bg-secondary/10 text-secondary border-secondary/20",
    employee: "bg-warning/10 text-warning border-warning/20",
    other: "bg-muted text-muted-foreground border-border",
  };

  const initials = name
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const sizeClasses = {
    sm: "w-6 h-6 text-xs",
    md: "w-8 h-8 text-sm",
    lg: "w-10 h-10 text-base",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center justify-center rounded-full border font-medium",
        "flex-shrink-0",
        typeConfig[type],
        sizeClasses[size],
        className,
      )}
      title={name}
    >
      {initials}
    </div>
  );
}

/**
 * PartySelectChip — for multi-select party fields
 */
export function PartySelectChip({
  name,
  gstin,
  onRemove,
  className,
}: {
  name: string;
  gstin?: string;
  onRemove: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5",
        "bg-accent border border-border rounded-full px-2.5 py-0.5",
        "text-sm",
        className,
      )}
    >
      <span className="font-medium truncate max-w-[140px]">{name}</span>
      {gstin && (
        <span className="tabular-nums text-xs text-muted-foreground">
          {formatGstin(gstin)}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        className={cn(
          "flex items-center justify-center",
          "w-4 h-4 rounded-full",
          "text-muted-foreground hover:text-foreground",
          "hover:bg-muted transition-colors",
        )}
        aria-label="Remove party"
      >
        <MoreHorizontalIcon className="w-3 h-3" />
      </button>
    </span>
  );
}

function formatGstin(gstin: string): string {
  if (gstin.length !== 15) return gstin;
  // Format: 29AAAAA0000A1Z5 -> 29 AAAAA 0000 A1 Z 5
  return `${gstin.slice(0, 2)} ${gstin.slice(2, 7)} ${gstin.slice(7, 11)} ${gstin.slice(11, 13)} ${gstin.slice(13, 14)} ${gstin.slice(14)}`;
}
