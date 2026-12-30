"use client";

import * as React from "react";
import { cn } from "../../lib/utils";
import {
  BarChart3Icon,
  BookOpenIcon,
  BuildingIcon,
  DownloadIcon,
  LandmarkIcon,
  PackageIcon,
  PieChartIcon,
  PurchasesIcon,
  SalesIcon,
  TaxesIcon,
  UsersIcon,
  ZapIcon,
} from "./icons";

export const MODULE_BADGE_IDS = [
  "sales",
  "purchases",
  "accounting",
  "inventory",
  "parties",
  "banking",
  "gst",
  "reports",
  "controlling",
  "automations",
  "assets-bom",
  "import-capture",
] as const;

export type ModuleBadgeId = (typeof MODULE_BADGE_IDS)[number];

export type ModuleBadgeSize = "xs" | "sm" | "md" | "lg";
export type ModuleBadgeVariant = "medallion" | "rail";
export type ModuleBadgeSurface = "none" | "card";

export interface ModuleBadgeIconProps {
  module: ModuleBadgeId;
  variant?: ModuleBadgeVariant;
  surface?: ModuleBadgeSurface;
  size?: ModuleBadgeSize;
  active?: boolean;
  className?: string;
}

const NONE_PX: Record<ModuleBadgeSize, number> = {
  xs: 16,
  sm: 20,
  md: 24,
  lg: 32,
};

const NONE_ICON_CLASS: Record<ModuleBadgeSize, string> = {
  xs: "size-4",
  sm: "size-5",
  md: "size-6",
  lg: "size-8",
};

const CARD_BOX_PX: Record<ModuleBadgeSize, number> = {
  xs: 28,
  sm: 32,
  md: 36,
  lg: 48,
};

const CARD_ICON_PX: Record<ModuleBadgeSize, number> = {
  xs: 18,
  sm: 20,
  md: 22,
  lg: 30,
};

const CARD_BOX_CLASS: Record<ModuleBadgeSize, string> = {
  xs: "size-7 rounded-lg p-1",
  sm: "size-8 rounded-rail-tile p-1.5",
  md: "size-9 rounded-rail-tile p-1.5",
  lg: "size-12 rounded-xl p-2",
};

const CARD_ICON_CLASS: Record<ModuleBadgeSize, string> = {
  xs: "size-4.5",
  sm: "size-5",
  md: "size-5.5",
  lg: "size-7.5",
};

const FALLBACK_ICON_MAP: Record<
  ModuleBadgeId,
  React.ComponentType<React.SVGAttributes<SVGElement>>
> = {
  sales: SalesIcon,
  purchases: PurchasesIcon,
  accounting: BookOpenIcon,
  inventory: PackageIcon,
  parties: UsersIcon,
  banking: LandmarkIcon,
  gst: TaxesIcon,
  reports: BarChart3Icon,
  controlling: PieChartIcon,
  automations: ZapIcon,
  "assets-bom": BuildingIcon,
  "import-capture": DownloadIcon,
};

export function ModuleBadgeIcon({
  module,
  variant = "medallion",
  surface = "none",
  size = "sm",
  active = false,
  className,
}: ModuleBadgeIconProps): React.ReactElement {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const src = `/icons/modules/${module}.webp`;
  const FallbackIcon = FALLBACK_ICON_MAP[module];

  if (surface === "none") {
    const iconPx = NONE_PX[size];
    const sharedProps = {
      "aria-hidden": true as const,
      "data-slot": "module-badge-icon",
      "data-surface": "none",
      "data-module": module,
      "data-variant": variant,
      "data-active": active ? "true" : "false",
      "data-badge-px": iconPx,
    };

    if (failedSrc === src) {
      return (
        <FallbackIcon
          {...sharedProps}
          className={cn(
            "cd-mod-icon shrink-0 text-primary select-none",
            NONE_ICON_CLASS[size],
            className,
          )}
        />
      );
    }

    return (
      <img
        {...sharedProps}
        src={src}
        width={iconPx}
        height={iconPx}
        alt=""
        draggable={false}
        onError={() => setFailedSrc(src)}
        className={cn(
          "cd-mod-icon shrink-0 object-contain select-none",
          NONE_ICON_CLASS[size],
          className,
        )}
      />
    );
  }

  const boxPx = CARD_BOX_PX[size];
  const iconPx = CARD_ICON_PX[size];

  return (
    <span
      aria-hidden="true"
      data-slot="module-badge-icon"
      data-surface="card"
      data-module={module}
      data-variant={variant}
      data-active={active ? "true" : "false"}
      data-badge-px={boxPx}
      className={cn(
        "cd-mod-icon inline-flex shrink-0 items-center justify-center bg-card shadow-100 transition-colors duration-fast select-none",
        variant === "rail" && active && "bg-card ring-2 ring-primary/35",
        variant === "rail" && !active && "group-hover:bg-surface-hover",
        CARD_BOX_CLASS[size],
        className,
      )}
    >
      {failedSrc === src ? (
        <FallbackIcon
          aria-hidden="true"
          className={cn(
            "shrink-0 text-primary select-none",
            CARD_ICON_CLASS[size],
          )}
        />
      ) : (
        <img
          src={src}
          width={iconPx}
          height={iconPx}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setFailedSrc(src)}
          className={cn(
            "shrink-0 object-contain select-none",
            CARD_ICON_CLASS[size],
          )}
        />
      )}
    </span>
  );
}
