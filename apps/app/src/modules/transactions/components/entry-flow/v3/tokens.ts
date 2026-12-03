/**
 * Voucher Entry Studio v3 — Design Tokens
 * Adheres to Shopify Polaris chrome + Monday interactivity + FreshBooks document styling.
 */

export const V3_TOKENS = {
  desk: {
    bg: "var(--desk)",
    dotGrid:
      "radial-gradient(var(--paper-border) 1px, transparent 1px) 0 0 / 24px 24px",
  },
  paper: {
    bg: "var(--paper)",
    fg: "var(--paper-foreground)",
    muted: "var(--paper-muted)",
    border: "var(--paper-border)",
    accent: "var(--paper-accent)",
    radius: "2px",
    shadow: "var(--p-shadow-paper)",
    a4WidthPx: 794,
    a4HeightPx: 1123,
    thermalWidthPx: 380,
    thermal58WidthPx: 276,
    aspectRatio: "210 / 297",
    innerMarginMm: 12,
  },
  rail: {
    cardBg: "var(--card)",
    cardBorder: "var(--border)",
    cardRadius: "12px",
    cardShadow: "var(--p-shadow-card)",
    cardPadding: "16px",
    headerHeight: "48px",
    settingRowHeight: "56px",
    desktopWidth: 340,
    collapsedWidth: 56,
  },
  statusPills: {
    draft: {
      bg: "bg-surface-secondary border border-border",
      text: "text-foreground",
      label: "Draft",
    },
    posted: {
      bg: "bg-info border border-info",
      text: "text-primary-foreground",
      label: "Posted",
    },
    sent: {
      bg: "bg-badge-ai border border-badge-ai-border",
      text: "text-badge-ai-foreground",
      label: "Sent",
    },
    viewed: {
      bg: "bg-info-soft border border-info-border",
      text: "text-info-foreground",
      label: "Viewed",
    },
    partially_paid: {
      bg: "bg-warning-soft border border-warning-border",
      text: "text-warning-foreground",
      label: "Partially paid",
    },
    paid: {
      bg: "bg-success-soft border border-success-border",
      text: "text-success-foreground",
      label: "Paid",
    },
    overdue: {
      bg: "bg-destructive/15 border border-destructive/30",
      text: "text-destructive",
      label: "Overdue",
    },
    cancelled: {
      bg: "bg-muted border border-border",
      text: "text-muted-foreground",
      label: "Cancelled",
    },
  },
} as const;

export type VoucherStatus = keyof typeof V3_TOKENS.statusPills;
