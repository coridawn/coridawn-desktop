/**
 * Voucher Entry Studio v3 — Design Tokens
 * Adheres to Shopify Polaris chrome + Monday interactivity + FreshBooks document styling.
 */

export const V3_TOKENS = {
  desk: {
    bgLight: "#DDE0E6",
    bgDark: "#14161A",
    dotGridLight:
      "radial-gradient(rgba(16, 24, 40, 0.08) 1.2px, transparent 1.2px) 0 0 / 20px 20px",
    dotGridDark:
      "radial-gradient(rgba(255, 255, 255, 0.06) 1.2px, transparent 1.2px) 0 0 / 20px 20px",
  },
  paper: {
    bg: "#FFFFFF",
    border: "#C8CCD4",
    radius: "2px",
    shadow:
      "0 1px 1px rgba(16, 24, 40, 0.06), 0 6px 12px rgba(16, 24, 40, 0.08), 0 24px 56px rgba(16, 24, 40, 0.18)",
    a4WidthPx: 794,
    a4HeightPx: 1123,
    aspectRatio: "210 / 297",
    innerMarginMm: 12,
  },
  rail: {
    cardBg: "#FFFFFF",
    cardBorder: "#E3E5EA",
    cardRadius: "12px",
    cardShadow: "0 1px 0 rgba(16, 24, 40, 0.04)",
    cardPadding: "16px",
    headerHeight: "48px",
    settingRowHeight: "56px",
    desktopWidth: 340,
    collapsedWidth: 56,
  },
  statusPills: {
    draft: { bg: "#6B7280", text: "#FFFFFF", label: "Draft" },
    posted: { bg: "#2563EB", text: "#FFFFFF", label: "Posted" },
    sent: { bg: "#4F46E5", text: "#FFFFFF", label: "Sent" },
    viewed: { bg: "#0D9488", text: "#FFFFFF", label: "Viewed" },
    partially_paid: { bg: "#D97706", text: "#FFFFFF", label: "Partially paid" },
    paid: { bg: "#16A34A", text: "#FFFFFF", label: "Paid" },
    overdue: { bg: "#DC2626", text: "#FFFFFF", label: "Overdue" },
    cancelled: { bg: "#9CA3AF", text: "#FFFFFF", label: "Cancelled" },
  },
} as const;

export type VoucherStatus = keyof typeof V3_TOKENS.statusPills;
