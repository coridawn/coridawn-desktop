"use client";

import type * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export const MODULE_BADGE_IDS = [
  "accounting",
  "sales",
  "purchases",
  "parties",
  "inventory",
  "banking",
  "gst",
  "reports",
  "controlling",
  "automations",
  "assets-bom",
  "import-capture",
] as const;

export type ModuleBadgeId = (typeof MODULE_BADGE_IDS)[number];
export type ModuleBadgeVariant = "medallion" | "rail";
export type ModuleBadgeSize = "xs" | "sm" | "md" | "lg";

const SIZE_PX: Record<ModuleBadgeSize, number> = {
  xs: 20,
  sm: 24,
  md: 28,
  lg: 32,
};

const SIZE_CLASS: Record<ModuleBadgeSize, string> = {
  xs: "size-5",
  sm: "size-6",
  md: "size-7",
  lg: "size-8",
};

interface DomainTone {
  primary: string;
  secondary: string;
}

const DOMAIN_TONES: Record<ModuleBadgeId, DomainTone> = {
  accounting: {
    primary: "var(--cd-badge-mint)",
    secondary: "var(--cd-badge-mint-soft)",
  },
  sales: {
    primary: "var(--cd-badge-cobalt)",
    secondary: "var(--cd-badge-cobalt-soft)",
  },
  purchases: {
    primary: "var(--cd-badge-jade)",
    secondary: "var(--cd-badge-jade-soft)",
  },
  parties: {
    primary: "var(--cd-badge-mint)",
    secondary: "var(--cd-badge-jade-soft)",
  },
  inventory: {
    primary: "var(--cd-badge-sky)",
    secondary: "var(--cd-badge-sky-soft)",
  },
  banking: {
    primary: "var(--cd-badge-sky)",
    secondary: "var(--cd-badge-cobalt-soft)",
  },
  gst: {
    primary: "var(--cd-badge-gold)",
    secondary: "var(--cd-badge-gold-soft)",
  },
  reports: {
    primary: "var(--cd-badge-cobalt)",
    secondary: "var(--cd-badge-iris-soft)",
  },
  controlling: {
    primary: "var(--cd-badge-orchid)",
    secondary: "var(--cd-badge-orchid-soft)",
  },
  automations: {
    primary: "var(--cd-badge-iris)",
    secondary: "var(--cd-badge-iris-soft)",
  },
  "assets-bom": {
    primary: "var(--cd-badge-gold)",
    secondary: "var(--cd-badge-gold-soft)",
  },
  "import-capture": {
    primary: "var(--cd-badge-sky)",
    secondary: "var(--cd-badge-mint-soft)",
  },
};

function renderMetaphorGlyph(
  module: ModuleBadgeId,
  primary: string,
  secondary: string,
  outlineMode: boolean,
): React.ReactNode {
  if (outlineMode) {
    switch (module) {
      case "accounting":
        return (
          <g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M7.5 8.5L12 12L7.5 15.5V8.5Z" />
            <path d="M16.5 8.5L12 12L16.5 15.5V8.5Z" />
          </g>
        );
      case "sales":
        return (
          <g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M7.5 15.5V13.5" />
            <path d="M12 15.5V11" />
            <path d="M16.5 15.5V8.5" />
            <path d="M7.5 11.5L16 7.5" />
          </g>
        );
      case "purchases":
        return (
          <g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M10 8L14.5 12L10 16" />
            <path d="M8 12H14" />
          </g>
        );
      case "inventory":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M12 6.5L17 9.25V14.75L12 17.5L7 14.75V9.25L12 6.5Z" />
            <path d="M7 9.25L12 12L17 9.25" />
            <path d="M12 12V17.5" />
          </g>
        );
      case "banking":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M7.5 10H16.5" />
            <path d="M8 10L12 7L16 10" />
            <path d="M9 10V15" />
            <path d="M12 10V15" />
            <path d="M15 10V15" />
            <path d="M7.5 16.5C9.5 15.5 11 17 12.5 16.5C14 16 15.5 15.5 16.5 16.5" />
          </g>
        );
      case "parties":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <circle cx="9.25" cy="9.25" r="1.75" />
            <circle cx="14.75" cy="9.25" r="1.75" />
            <circle cx="9.25" cy="14.75" r="1.75" />
            <circle cx="14.75" cy="14.75" r="1.75" />
            <path d="M11 12H13" />
          </g>
        );
      case "gst":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M12 6.5L16.5 8.5V12C16.5 14.8 14.5 16.7 12 17.5C9.5 16.7 7.5 14.8 7.5 12V8.5L12 6.5Z" />
            <path d="M10 14L14 10" />
          </g>
        );
      case "reports":
        return (
          <g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M8 15.5L11 11.5L13.5 13.5L16.5 8.5" />
            <path d="M8 17H16.5" />
          </g>
        );
      case "controlling":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <rect x="7.25" y="7.25" width="3.75" height="3.75" rx="1" />
            <rect x="13" y="7.25" width="3.75" height="3.75" rx="1" />
            <rect x="7.25" y="13" width="3.75" height="3.75" rx="1" />
            <rect x="13" y="13" width="3.75" height="3.75" rx="1" />
          </g>
        );
      case "automations":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M12 6.5L13.3 10.7L17.5 12L13.3 13.3L12 17.5L10.7 13.3L6.5 12L10.7 10.7L12 6.5Z" />
          </g>
        );
      case "assets-bom":
        return (
          <g stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <rect x="7.5" y="7.5" width="4.25" height="4.25" rx="1" />
            <rect x="12.25" y="12.25" width="4.25" height="4.25" rx="1" />
            <path d="M13 8.5H16V11.5" />
          </g>
        );
      case "import-capture":
        return (
          <g stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M12 7V13.5" />
            <path d="M9.5 11L12 13.5L14.5 11" />
            <path d="M7.5 15.5V16.5H16.5V15.5" />
          </g>
        );
    }
  }

  switch (module) {
    case "accounting":
      return (
        <g>
          <path d="M6.5 7.5L12 12L6.5 16.5V7.5Z" fill={primary} />
          <path d="M17.5 7.5L12 12L17.5 16.5V7.5Z" fill={secondary} />
          <circle cx="12" cy="12" r="1.4" fill="var(--cd-badge-disc)" />
        </g>
      );
    case "sales":
      return (
        <g>
          <rect x="6.5" y="13.5" width="3" height="4" rx="1" fill={secondary} />
          <rect x="10.75" y="10.5" width="3" height="7" rx="1" fill={primary} />
          <rect x="15" y="7" width="3" height="10.5" rx="1" fill={secondary} />
          <path
            d="M7 11.5L16.5 6.5"
            stroke={secondary}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      );
    case "purchases":
      return (
        <g>
          <circle
            cx="12"
            cy="12"
            r="6"
            fill="none"
            stroke={primary}
            strokeWidth="1.8"
          />
          <path
            d="M10 8.5L14.25 12L10 15.5"
            fill="none"
            stroke={secondary}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    case "inventory":
      return (
        <g>
          <path d="M12 6L17.5 9.2V14.8L12 18V12L6.5 9.2L12 6Z" fill={primary} />
          <path d="M6.5 9.2L12 12V18L6.5 14.8V9.2Z" fill={secondary} />
          <path
            d="M9.2 7.6L14.8 10.8"
            stroke="var(--cd-badge-disc)"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </g>
      );
    case "banking":
      return (
        <g>
          <path d="M7 9.75L12 6.25L17 9.75H7Z" fill={secondary} />
          <rect x="8.25" y="10.75" width="1.75" height="4.25" rx="0.6" fill={primary} />
          <rect x="11.12" y="10.75" width="1.75" height="4.25" rx="0.6" fill={secondary} />
          <rect x="14" y="10.75" width="1.75" height="4.25" rx="0.6" fill={primary} />
          <path
            d="M7 16.5C9 15.5 10.8 17.2 12.6 16.4C14.2 15.7 15.6 15.6 17 16.5"
            stroke={secondary}
            strokeWidth="1.65"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "parties":
      return (
        <g>
          <circle cx="9.25" cy="9.25" r="2.35" fill={primary} />
          <circle cx="14.75" cy="9.25" r="2.35" fill={secondary} />
          <circle cx="9.25" cy="14.75" r="2.35" fill={secondary} />
          <circle cx="14.75" cy="14.75" r="2.35" fill={primary} />
          <circle cx="12" cy="12" r="1.5" fill="var(--cd-badge-disc)" />
        </g>
      );
    case "gst":
      return (
        <g>
          <path
            d="M12 6L17.25 8.2V12.2C17.25 15.2 14.95 17.3 12 18.2C9.05 17.3 6.75 15.2 6.75 12.2V8.2L12 6Z"
            fill={primary}
          />
          <path d="M12 6L17.25 8.2V12.2C17.25 15.2 14.95 17.3 12 18.2V6Z" fill={secondary} />
          <circle cx="10.2" cy="10.6" r="1" fill="var(--cd-badge-disc)" />
          <circle cx="13.8" cy="13.6" r="1" fill="var(--cd-badge-disc)" />
          <path
            d="M10 14L14 10"
            stroke="var(--cd-badge-disc)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );
    case "reports":
      return (
        <g>
          <path d="M12 6.25A5.75 5.75 0 0 1 17.75 12H12V6.25Z" fill={secondary} />
          <path d="M11 7.25A5.75 5.75 0 1 0 16.75 13H11V7.25Z" fill={primary} />
          <path
            d="M13 11L16.5 7.5"
            stroke="var(--cd-badge-disc)"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </g>
      );
    case "controlling":
      return (
        <g>
          <rect x="6.75" y="6.75" width="4.4" height="4.4" rx="1.2" fill={primary} />
          <rect x="12.85" y="6.75" width="4.4" height="4.4" rx="1.2" fill={secondary} />
          <rect x="6.75" y="12.85" width="4.4" height="4.4" rx="1.2" fill={secondary} />
          <rect x="12.85" y="12.85" width="4.4" height="4.4" rx="1.2" fill={primary} />
        </g>
      );
    case "automations":
      return (
        <g>
          <path
            d="M12 6L13.6 10.4L18 12L13.6 13.6L12 18L10.4 13.6L6 12L10.4 10.4L12 6Z"
            fill={primary}
          />
          <circle cx="12" cy="12" r="2.1" fill={secondary} />
        </g>
      );
    case "assets-bom":
      return (
        <g>
          <rect x="6.75" y="6.75" width="4.75" height="4.75" rx="1.2" fill={secondary} />
          <rect x="12.5" y="12.5" width="4.75" height="4.75" rx="1.2" fill={primary} />
          <path d="M12.5 7.25H16.75V11.5H12.5V7.25Z" fill={primary} />
          <rect x="6.75" y="12.5" width="4.75" height="4.75" rx="1.2" fill={primary} />
        </g>
      );
    case "import-capture":
      return (
        <g>
          <path
            d="M12 6.5V13.5"
            stroke={secondary}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M9 10.75L12 13.75L15 10.75"
            fill="none"
            stroke={secondary}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="6.75" y="15.25" width="10.5" height="2.4" rx="1.1" fill={primary} />
        </g>
      );
  }
}

export interface ModuleBadgeIconProps {
  module: ModuleBadgeId;
  variant?: ModuleBadgeVariant;
  size?: ModuleBadgeSize;
  active?: boolean;
  className?: string;
}

/**
 * Bespoke metaphorical geometric SVG badge for Coridawn navigation modules.
 */
export function ModuleBadgeIcon({
  module,
  variant = "medallion",
  size = "sm",
  active = false,
  className,
}: ModuleBadgeIconProps): React.ReactElement {
  const px = SIZE_PX[size];
  const tone = DOMAIN_TONES[module];

  if (variant === "rail") {
    return (
      <svg
        width={px}
        height={px}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-slot="module-badge-icon"
        data-module={module}
        data-variant="rail"
        data-active={active ? "true" : "false"}
        className={cn(
          SIZE_CLASS[size],
          "shrink-0 transition-colors duration-fast motion-reduce:transition-none",
          active ? "text-primary-foreground" : "text-current",
          className,
        )}
      >
        {active ? (
          <rect
            x="1.5"
            y="1.5"
            width="21"
            height="21"
            rx="7"
            fill="var(--cd-badge-disc)"
          />
        ) : (
          <circle
            cx="12"
            cy="12"
            r="10"
            stroke="var(--cd-badge-rail-ring)"
            strokeWidth="1.25"
            fill="var(--surface)"
          />
        )}
        {renderMetaphorGlyph(module, tone.primary, tone.secondary, true)}
      </svg>
    );
  }

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-slot="module-badge-icon"
      data-module={module}
      data-variant="medallion"
      className={cn(
        SIZE_CLASS[size],
        "shrink-0 motion-reduce:transition-none",
        className,
      )}
    >
      <circle cx="12" cy="12" r="11" fill="var(--cd-badge-disc)" />
      {renderMetaphorGlyph(module, tone.primary, tone.secondary, false)}
    </svg>
  );
}
