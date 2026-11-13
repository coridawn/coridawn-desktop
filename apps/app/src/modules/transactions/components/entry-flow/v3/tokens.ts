/**
 * Voucher Entry Studio v3 — Design Tokens
 * Adheres to Shopify Polaris chrome + Monday interactivity + FreshBooks document styling.
 */

export const V3_TOKENS = {
  desk: {
    bgLight: "bg-slate-200",
    bgDark: "dark:bg-zinc-900",
    dotGridLight:
      "radial-gradient(rgba(16, 24, 40, 0.08) 1.2px, transparent 1.2px) 0 0 / 20px 20px",
    dotGridDark:
      "radial-gradient(rgba(255, 255, 255, 0.06) 1.2px, transparent 1.2px) 0 0 / 20px 20px",
  },
  paper: {
    bg: "bg-white dark:bg-zinc-900",
    border: "border-slate-300 dark:border-zinc-700",
    radius: "2px",
    shadow:
      "0 1px 1px rgba(16, 24, 40, 0.06), 0 6px 12px rgba(16, 24, 40, 0.08), 0 24px 56px rgba(16, 24, 40, 0.18)",
    a4WidthPx: 794,
    a4HeightPx: 1123,
    aspectRatio: "210 / 297",
    innerMarginMm: 12,
  },
  rail: {
    cardBg: "bg-white dark:bg-zinc-900",
    cardBorder: "border-slate-200 dark:border-zinc-800",
    cardRadius: "12px",
    cardShadow: "0 1px 0 rgba(16, 24, 40, 0.04)",
    cardPadding: "16px",
    headerHeight: "48px",
    settingRowHeight: "56px",
    desktopWidth: 340,
    collapsedWidth: 56,
  },
  statusPills: {
    draft: { bg: "bg-zinc-500", text: "text-white", label: "Draft" },
    posted: { bg: "bg-blue-600", text: "text-white", label: "Posted" },
    sent: { bg: "bg-indigo-600", text: "text-white", label: "Sent" },
    viewed: { bg: "bg-teal-600", text: "text-white", label: "Viewed" },
    partially_paid: { bg: "bg-amber-600", text: "text-white", label: "Partially paid" },
    paid: { bg: "bg-emerald-600", text: "text-white", label: "Paid" },
    overdue: { bg: "bg-rose-600", text: "text-white", label: "Overdue" },
    cancelled: { bg: "bg-zinc-400", text: "text-white", label: "Cancelled" },
  },
} as const;

export type VoucherStatus = keyof typeof V3_TOKENS.statusPills;
