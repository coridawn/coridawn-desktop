export type BillingInterval = "monthly" | "yearly";

export interface PlanFeature {
  name: string;
  included: boolean;
  highlight?: boolean;
}

export interface PlanDefinition {
  id: "starter" | "growth" | "pro" | "enterprise";
  name: string;
  badge?: string;
  description: string;
  tierLabel: string;
  monthlyPrice: number;
  yearlyPrice: number;
  highlighted?: boolean;
  ctaText: string;
  limitsSummary: string;
  features: PlanFeature[];
}

export const BILLING_PLANS: PlanDefinition[] = [
  {
    id: "starter",
    name: "Starter",
    description:
      "For freelancers, solo proprietors & micro-businesses managing core GST books.",
    tierLabel: "Starter",
    monthlyPrice: 399,
    yearlyPrice: 299,
    ctaText: "Choose Starter",
    limitsSummary: "1 company · 1 user · 50 AI entries/mo",
    features: [
      { name: "1 Company / GSTIN, 1 User", included: true },
      {
        name: "Unlimited Sales & Purchase Invoices, Quotations, Credit/Debit Notes",
        included: true,
      },
      { name: "GSTR-1, GSTR-2B & GSTR-3B JSON/Excel exports", included: true },
      {
        name: "Party Ledger, Trial Balance, P&L & Balance Sheet",
        included: true,
      },
      { name: "50 AI Assistant entries / mo", included: true },
      { name: "Inventory, E-Way Bill & E-Invoicing (IRN)", included: false },
      { name: "Bank statement auto-reconciliation", included: false },
    ],
  },
  {
    id: "growth",
    name: "Growth",
    description:
      "For small businesses, traders & service teams scaling GST, stock & banking.",
    tierLabel: "Growth Tier",
    badge: "Most popular",
    monthlyPrice: 999,
    yearlyPrice: 799,
    highlighted: true,
    ctaText: "Try Growth free",
    limitsSummary: "Up to 3 companies · 5 users · 500 AI entries/mo",
    features: [
      {
        name: "Up to 3 Companies / GSTINs, 5 Users (role-based)",
        included: true,
      },
      {
        name: "Everything in Starter + Inventory & Stock Tracking (batches, warehouses)",
        included: true,
      },
      {
        name: "E-Way Bill & E-Invoicing (IRN) one-click generation",
        included: true,
      },
      { name: "Bank Statement Import & Auto-Reconciliation", included: true },
      {
        name: "500 AI Assistant entries & receipt OCR scans / mo",
        included: true,
        highlight: true,
      },
    ],
  },
  {
    id: "pro",
    name: "Business",
    description:
      "For scaling SMEs & multi-branch teams needing approvals, reminders & APIs.",
    tierLabel: "Business Tier",
    monthlyPrice: 2499,
    yearlyPrice: 1999,
    ctaText: "Choose Business",
    limitsSummary: "Up to 10 companies · 15 users · Unlimited AI",
    features: [
      { name: "Up to 10 Companies / GSTINs, 15 Users", included: true },
      {
        name: "Everything in Growth + Multi-Branch / Cost-Center Accounting",
        included: true,
      },
      {
        name: "Automated Payment Reminders (WhatsApp & Email) + Custom Templates",
        included: true,
      },
      {
        name: "Approval Workflows, Audit Trail & Maker-Checker locks",
        included: true,
      },
      {
        name: "Unlimited AI Assistant & OCR scans + API / Webhook access",
        included: true,
        highlight: true,
      },
    ],
  },
  {
    id: "enterprise",
    name: "Practice / Enterprise",
    description:
      "For Chartered Accountants, tax practitioners & mid-market enterprises.",
    tierLabel: "Practice / Enterprise",
    monthlyPrice: 5499,
    yearlyPrice: 4499,
    ctaText: "Choose Practice",
    limitsSummary: "50 client companies · Unlimited users · CA Portal",
    features: [
      {
        name: "50 Client Companies (add-on packs of 25 for ₹999/mo), Unlimited Users",
        included: true,
      },
      {
        name: "Dedicated CA Client Portal & bulk GST filing dashboard",
        included: true,
        highlight: true,
      },
      {
        name: "Custom roles, IP restrictions, automated daily backups & priority SLA",
        included: true,
      },
    ],
  },
];
