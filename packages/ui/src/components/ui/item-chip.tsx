"use client";

import { cn } from "@indisoftpro/ui/lib/utils";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  BoxesIcon,
  PackageIcon,
  ScaleIcon,
  MoreHorizontalIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface ItemChipProps {
  /** Item name */
  name: string;
  /** Item code/SKU */
  code?: string;
  /** Unit of measure */
  unit?: string;
  /** Item type */
  type?: "goods" | "service" | "combo" | "raw" | "finished" | "trading";
  /** GST rate (e.g., "18") */
  gstRate?: string;
  /** HSN/SAC code */
  hsnSac?: string;
  /** Size variant */
  size?: "sm" | "md" | "lg";
  /** Show type badge */
  showType?: boolean;
  /** Show GST rate */
  showGstRate?: boolean;
  /** Show unit */
  showUnit?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** Custom className */
  className?: string;
  /** Truncate long names */
  truncate?: boolean;
}

/**
 * ItemChip — displays item with type badge, GST rate, unit, and HSN/SAC.
 * Used in voucher lines, item masters, and stock reports.
 */
export function ItemChip({
  name,
  code,
  unit,
  type = "goods",
  gstRate,
  hsnSac,
  size = "md",
  showType = true,
  showGstRate = false,
  showUnit = true,
  onClick,
  className,
  truncate = true,
}: ItemChipProps) {
  const typeConfig = {
    goods: { label: "Goods", variant: "default" as const, icon: BoxesIcon },
    service: {
      label: "Service",
      variant: "secondary" as const,
      icon: ScaleIcon,
    },
    combo: { label: "Combo", variant: "outline" as const, icon: PackageIcon },
    raw: {
      label: "Raw Material",
      variant: "warning" as const,
      icon: BoxesIcon,
    },
    finished: {
      label: "Finished Goods",
      variant: "success" as const,
      icon: PackageIcon,
    },
    trading: { label: "Trading", variant: "info" as const, icon: BoxesIcon },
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
    >
      <config.icon
        className={cn(
          "flex-shrink-0",
          size === "sm" && "w-3 h-3",
          "w-4 h-4",
          "text-muted-foreground",
        )}
      />
      <div className="flex flex-col min-w-0">
        <span
          className={cn("font-medium truncate", truncate && "max-w-[180px]")}
        >
          {name}
        </span>
        {code && (
          <span
            className={cn(
              "tabular-nums text-xs text-muted-foreground",
              truncate && "max-w-[180px]",
            )}
          >
            {code}
          </span>
        )}
      </div>
      {showType && (
        <Badge variant={config.variant} size="sm">
          {config.label}
        </Badge>
      )}
      {showUnit && unit && (
        <span
          className={cn(
            "tabular-nums text-xs text-muted-foreground",
            "px-1.5 py-0.5",
            "bg-muted rounded",
          )}
        >
          {unit}
        </span>
      )}
      {showGstRate && gstRate && (
        <Badge variant="outline" size="sm">
          {gstRate}%
        </Badge>
      )}
      {hsnSac && (
        <span
          className={cn(
            "tabular-nums text-badge px-1.5 py-0.5",
            "bg-surface-secondary text-muted-foreground rounded-control",
          )}
        >
          {hsnSac}
        </span>
      )}
    </div>
  );
}

/**
 * ItemAvatarChip — compact version with icon and type color
 */
export function ItemAvatarChip({
  type = "goods",
  size = "md",
  className,
}: {
  type?: ItemChipProps["type"];
  size?: ItemChipProps["size"];
  className?: string;
}) {
  const typeConfig = {
    goods: {
      bg: "bg-primary/10 text-primary border-primary/20",
      icon: BoxesIcon,
    },
    service: {
      bg: "bg-secondary/10 text-secondary border-secondary/20",
      icon: ScaleIcon,
    },
    combo: {
      bg: "bg-accent/10 text-accent-foreground border-accent/20",
      icon: PackageIcon,
    },
    raw: {
      bg: "bg-warning/10 text-warning border-warning/20",
      icon: BoxesIcon,
    },
    finished: {
      bg: "bg-success/10 text-success border-success/20",
      icon: PackageIcon,
    },
    trading: { bg: "bg-info/10 text-info border-info/20", icon: BoxesIcon },
  };

  const config = typeConfig[type];
  const sizeClasses = {
    sm: "w-6 h-6",
    md: "w-8 h-8",
    lg: "w-10 h-10",
  };
  const iconSize = {
    sm: "w-3 h-3",
    md: "w-4 h-4",
    lg: "w-5 h-5",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center justify-center rounded-full border font-medium",
        "flex-shrink-0",
        config.bg,
        sizeClasses[size],
        className,
      )}
    >
      <config.icon className={iconSize[size]} />
    </div>
  );
}

/**
 * ItemSelectChip — for multi-select item fields
 */
export function ItemSelectChip({
  name,
  code,
  unit,
  onRemove,
  className,
}: {
  name: string;
  code?: string;
  unit?: string;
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
      {code && (
        <span className="tabular-nums text-xs text-muted-foreground">
          {code}
        </span>
      )}
      {unit && (
        <span className="tabular-nums text-xs text-muted-foreground px-1.5 py-0.5 bg-muted rounded">
          {unit}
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
        aria-label="Remove item"
      >
        <MoreHorizontalIcon className="w-3 h-3" />
      </button>
    </span>
  );
}
