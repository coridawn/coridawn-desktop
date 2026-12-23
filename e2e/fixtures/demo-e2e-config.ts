export const DEMO_E2E_APP_URL =
  process.env.E2E_APP_URL ?? "http://localhost:3000";

export const DEMO_E2E_COMPANIES = [
  {
    slug: "apex-distributors",
    legalName: "Apex Precision Distributors Pvt. Ltd.",
    shortcutDigit: "1",
    archetype: "FMCG & B2B Wholesale",
  },
  {
    slug: "kora-components",
    legalName: "Kora Precision Components Pvt. Ltd.",
    shortcutDigit: "2",
    archetype: "Manufacturing SME",
  },
  {
    slug: "verma-advisory",
    legalName: "Verma & Co. Advisory LLP",
    shortcutDigit: "3",
    archetype: "GST Services & Advisory",
  },
] as const;

export const DEMO_E2E_ROUTES = {
  tryLiveDemo: "/demo",
  home: "/",
  vouchers: "/vouchers",
  newVoucher: "/vouchers/new",
  gstOverview: "/gst",
  gstr2b: "/gst/gstr-2b",
  trialBalance: "/reports/trial-balance",
  profitLoss: "/reports/profit-loss",
  balanceSheet: "/reports/balance-sheet",
} as const;
