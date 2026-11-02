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
  priceMonthly: string;
  priceYearly: string;
  amountMonthlyINR: number;
  amountYearlyINR: number;
  highlighted?: boolean;
  ctaText: string;
  limitsSummary: string;
  features: PlanFeature[];
}

export const BILLING_PLANS: PlanDefinition[] = [
  {
    id: "starter",
    name: "Starter",
    description: "Essential accounting and invoicing for sole traders.",
    priceMonthly: "₹0",
    priceYearly: "₹0",
    amountMonthlyINR: 0,
    amountYearlyINR: 0,
    ctaText: "Current plan",
    limitsSummary: "1 user · 100 entries/mo · Basic reports",
    features: [
      { name: "Single company ledger", included: true },
      { name: "Up to 100 sales & purchase entries/mo", included: true },
      { name: "GST-compliant invoices & PDF print", included: true },
      { name: "Inventory with up to 100 items", included: true },
      { name: "Automated GSTR-1 & GSTR-3B registers", included: true },
      { name: "Sidekick AI assistant", included: false },
      { name: "E-invoicing & E-way bills", included: false },
      { name: "Bank feeds & auto-reconciliation", included: false },
    ],
  },
  {
    id: "growth",
    name: "Growth",
    description: "For active stores needing GST compliance and faster entry.",
    priceMonthly: "₹799",
    priceYearly: "₹7,990",
    amountMonthlyINR: 799,
    amountYearlyINR: 7990,
    badge: "Most popular",
    highlighted: true,
    ctaText: "Upgrade to Growth",
    limitsSummary: "3 users · 1,000 entries/mo · 50 AI questions/mo",
    features: [
      { name: "Everything in Starter", included: true },
      { name: "Up to 3 team members with role permissions", included: true },
      { name: "Up to 1,000 entries per month", included: true },
      { name: "E-invoicing (IRN) & E-way bills direct generation", included: true },
      { name: "WhatsApp & SMS payment reminders", included: true },
      { name: "Sidekick AI assistant (50 queries/mo)", included: true, highlight: true },
      { name: "Multi-unit inventory & price lists", included: true },
      { name: "Bank statement CSV import", included: true },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    description: "High-volume businesses needing full AI and bank automation.",
    priceMonthly: "₹1,499",
    priceYearly: "₹14,990",
    amountMonthlyINR: 1499,
    amountYearlyINR: 14990,
    ctaText: "Upgrade to Pro",
    limitsSummary: "10 users · Unlimited entries · Unlimited AI",
    features: [
      { name: "Everything in Growth", included: true },
      { name: "Up to 10 users across multiple counters", included: true },
      { name: "Unlimited monthly transactions & items", included: true },
      { name: "Unlimited Sidekick AI accounting & audits", included: true, highlight: true },
      { name: "Automated bank reconciliation with fuzzy matching", included: true },
      { name: "Multi-godown & batch expiry tracking", included: true },
      { name: "Dedicated CA statement export pack", included: true },
      { name: "Priority email & WhatsApp support", included: true },
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    description: "Custom ERP migration, multi-branch, and custom SLA.",
    priceMonthly: "Custom",
    priceYearly: "Custom",
    amountMonthlyINR: 3999,
    amountYearlyINR: 39990,
    ctaText: "Contact sales",
    limitsSummary: "Unlimited users & companies · Custom API",
    features: [
      { name: "Everything in Pro", included: true },
      { name: "Unlimited companies & subsidiary entities", included: true },
      { name: "Custom API & webhook developer access", included: true },
      { name: "Dedicated account manager & CA migration", included: true },
      { name: "99.9% uptime SLA guarantee", included: true },
      { name: "Custom print & thermal receipt templates", included: true },
    ],
  },
];
