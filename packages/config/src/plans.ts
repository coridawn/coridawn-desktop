export const FREE_SETUP_DAYS = 3;
export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;

export type PaidPlanId = "starter" | "growth" | "pro" | "scale";
export type PlanId = PaidPlanId;
export type AllPlanId = "free" | PaidPlanId;

export type PlanFeatureKey =
  | "basic_accounting"
  | "gst_reports"
  | "stock_inventory"
  | "einvoice"
  | "ewaybill"
  | "reminders"
  | "ai_assistant"
  | "bank_matching"
  | "cost_centres"
  | "profit_centres"
  | "budgets"
  | "cost_allocation"
  | "multi_godown"
  | "po_approvals"
  | "recurring"
  | "visual_report_studio"
  | "ca_audit_export"
  | "sql_report_studio"
  | "multi_company_consolidated"
  | "priority_audit_exports"
  | "billwise_core"
  | "billwise_settlement"
  | "billwise_instalments"
  | "billwise_reminders"
  | "billwise_msme"
  | "sales_quotations"
  | "sales_orders"
  | "delivery_notes"
  | "stock_reservations"
  | "so_approvals"
  | "credit_control"
  | "custom_document_types"
  | "voice_call";

export interface PlanFeatureLine {
  name: string;
  included: boolean;
  highlight?: boolean;
}

export interface PlanCatalogEntry<TId extends string = PlanId> {
  id: TId;
  name: string;
  displayName: string;
  badge?: string;
  description: string;
  tierLabel: string;
  monthlyPrice: number; // INR excl. 18% GST
  yearlyPrice: number; // Annual total = 10x monthly (2 months free), excl. 18% GST
  promoPriceInclGst: number; // First 14-day promo price incl. 18% GST
  highlighted?: boolean;
  ctaText: string;
  limits: {
    maxCompanies: number;
    maxUsers: number;
    freeCaSeats: number;
    /** Null on all tiers — Coridawn never imposes artificial voucher caps. */
    maxVouchersPerMonth: null;
  };
  limitsSummary: string;
  featuresMap: Record<PlanFeatureKey, boolean>;
  features: PlanFeatureLine[];
}

export const FREE_PLAN_ENTRY: PlanCatalogEntry<AllPlanId> = {
  id: "free",
  name: "Free",
  displayName: "Free",
  description:
    "Core GST accounting, invoicing & stock ledger for single-company Indian businesses.",
  tierLabel: "Free",
  monthlyPrice: 0,
  yearlyPrice: 0,
  promoPriceInclGst: 0,
  ctaText: "Continue with Free",
  limits: {
    maxCompanies: 1,
    maxUsers: 1,
    freeCaSeats: 1,
    maxVouchersPerMonth: null,
  },
  limitsSummary: "1 company · 1 owner + 1 free CA · Unlimited vouchers",
  featuresMap: {
    basic_accounting: true,
    gst_reports: true,
    stock_inventory: true,
    einvoice: false,
    ewaybill: false,
    reminders: false,
    ai_assistant: false,
    bank_matching: false,
    cost_centres: false,
    profit_centres: false,
    budgets: false,
    cost_allocation: false,
    multi_godown: false,
    po_approvals: false,
    recurring: false,
    visual_report_studio: false,
    ca_audit_export: false,
    sql_report_studio: false,
    multi_company_consolidated: false,
    priority_audit_exports: false,
    billwise_core: true,
    billwise_settlement: false,
    billwise_instalments: false,
    billwise_reminders: false,
    billwise_msme: false,
    sales_quotations: false,
    sales_orders: false,
    delivery_notes: false,
    stock_reservations: false,
    so_approvals: false,
    credit_control: false,
    custom_document_types: false,
    voice_call: true,
  },
  features: [
    {
      name: "1 Company / GSTIN · Owner + 1 Free External CA Seat",
      included: true,
    },
    {
      name: "Unlimited Vouchers, GST Invoices & Credit/Debit Notes",
      included: true,
      highlight: true,
    },
    {
      name: "GSTR-1, GSTR-2B, GSTR-3B & HSN Summaries + Stock Ledger",
      included: true,
    },
    {
      name: "Hands-Free Scout Voice Dictation",
      included: true,
    },
    {
      name: "AI Copilot, E-Invoicing (IRN) & Bank Reconciliation",
      included: false,
    },
    {
      name: "Cost & Profit Centres, Multi-Godown & Batch/Serial Tracking",
      included: false,
    },
  ],
};

export const PLAN_CATALOG: PlanCatalogEntry[] = [
  {
    id: "starter",
    name: "Starter",
    displayName: "Starter",
    description:
      "Solo proprietors & micro-traders keeping full GST books with zero voucher limits.",
    tierLabel: "Starter",
    monthlyPrice: 299,
    yearlyPrice: 2990,
    promoPriceInclGst: 20,
    ctaText: "Start Starter (₹20 promo)",
    limits: {
      maxCompanies: 1,
      maxUsers: 2,
      freeCaSeats: 1,
      maxVouchersPerMonth: null,
    },
    limitsSummary: "1 company · 2 users + 1 free CA · Unlimited vouchers",
    featuresMap: {
      basic_accounting: true,
      gst_reports: true,
      stock_inventory: true,
      einvoice: false,
      ewaybill: false,
      reminders: false,
      ai_assistant: false,
      bank_matching: false,
      cost_centres: false,
      profit_centres: false,
      budgets: false,
      cost_allocation: false,
      multi_godown: false,
      po_approvals: false,
      recurring: false,
      visual_report_studio: false,
      ca_audit_export: false,
      sql_report_studio: false,
      multi_company_consolidated: false,
      priority_audit_exports: false,
      billwise_core: true,
      billwise_settlement: false,
      billwise_instalments: false,
      billwise_reminders: false,
      billwise_msme: false,
      sales_quotations: false,
      sales_orders: false,
      delivery_notes: false,
      stock_reservations: false,
      so_approvals: false,
      credit_control: false,
      custom_document_types: false,
      voice_call: true,
    },
    features: [
      {
        name: "1 Company / GSTIN · 2 Team Users + 1 Free External CA",
        included: true,
      },
      {
        name: "Unlimited Vouchers, Sales & Purchase Bills, Credit/Debit Notes",
        included: true,
        highlight: true,
      },
      {
        name: "GSTR-1, GSTR-2B, GSTR-3B & HSN Summaries + Stock Inventory",
        included: true,
      },
      {
        name: "Hands-Free Scout Voice Call + Free Voice Dictation",
        included: true,
      },
      {
        name: "E-Invoicing (IRN), E-Way Bill & Text Chat Copilot",
        included: false,
      },
      {
        name: "Cost & Profit Centres, Budgets & Visual Report Studio",
        included: false,
      },
    ],
  },
  {
    id: "growth",
    name: "Growth",
    displayName: "Growth",
    description:
      "Growing retail & wholesale businesses adding e-Invoicing, banking reconciliation & AI.",
    tierLabel: "Growth",
    monthlyPrice: 799,
    yearlyPrice: 7990,
    promoPriceInclGst: 99,
    ctaText: "Start Growth (₹99 promo)",
    limits: {
      maxCompanies: 2,
      maxUsers: 5,
      freeCaSeats: 1,
      maxVouchersPerMonth: null,
    },
    limitsSummary: "2 companies · 5 users + 1 free CA · Unlimited vouchers",
    featuresMap: {
      basic_accounting: true,
      gst_reports: true,
      stock_inventory: true,
      einvoice: true,
      ewaybill: true,
      reminders: true,
      ai_assistant: true,
      bank_matching: true,
      cost_centres: false,
      profit_centres: false,
      budgets: false,
      cost_allocation: false,
      multi_godown: false,
      po_approvals: false,
      recurring: false,
      visual_report_studio: false,
      ca_audit_export: false,
      sql_report_studio: false,
      multi_company_consolidated: false,
      priority_audit_exports: false,
      billwise_core: true,
      billwise_settlement: true,
      billwise_instalments: true,
      billwise_reminders: true,
      billwise_msme: true,
      sales_quotations: true,
      sales_orders: true,
      delivery_notes: true,
      stock_reservations: true,
      so_approvals: false,
      credit_control: false,
      custom_document_types: false,
      voice_call: true,
    },
    features: [
      {
        name: "2 Companies / GSTINs · 5 Users + 1 Free External CA",
        included: true,
      },
      {
        name: "Everything in Starter with Unlimited Vouchers",
        included: true,
      },
      {
        name: "One-Click E-Invoicing (IRN) & E-Way Bills + Bank Reconciliation",
        included: true,
        highlight: true,
      },
      {
        name: "Scout AI Assistant & Automated Payment Reminders",
        included: true,
      },
      {
        name: "Cost/Profit Centres, Budgets & Guarded SQL Studio",
        included: false,
      },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    displayName: "Pro",
    badge: "Most popular",
    description:
      "Multi-branch SMEs needing Cost & Profit Centres, Budgets, PO Approvals & Visual Reports.",
    tierLabel: "Pro",
    monthlyPrice: 1799,
    yearlyPrice: 17990,
    promoPriceInclGst: 199,
    highlighted: true,
    ctaText: "Start Pro (₹199 promo)",
    limits: {
      maxCompanies: 5,
      maxUsers: 15,
      freeCaSeats: 2,
      maxVouchersPerMonth: null,
    },
    limitsSummary: "5 companies · 15 users + 2 free CA · Unlimited vouchers",
    featuresMap: {
      basic_accounting: true,
      gst_reports: true,
      stock_inventory: true,
      einvoice: true,
      ewaybill: true,
      reminders: true,
      ai_assistant: true,
      bank_matching: true,
      cost_centres: true,
      profit_centres: true,
      budgets: true,
      cost_allocation: true,
      multi_godown: true,
      po_approvals: true,
      recurring: true,
      visual_report_studio: true,
      ca_audit_export: true,
      sql_report_studio: false,
      multi_company_consolidated: false,
      priority_audit_exports: false,
      billwise_core: true,
      billwise_settlement: true,
      billwise_instalments: true,
      billwise_reminders: true,
      billwise_msme: true,
      sales_quotations: true,
      sales_orders: true,
      delivery_notes: true,
      stock_reservations: true,
      so_approvals: true,
      credit_control: true,
      custom_document_types: true,
      voice_call: true,
    },
    features: [
      {
        name: "5 Companies · 15 Users + 2 Free External CA Seats",
        included: true,
      },
      {
        name: "Cost & Profit Centres, Budgets & Cost Allocation Engine",
        included: true,
        highlight: true,
      },
      {
        name: "Multi-Godown Inventory, PO Release Strategy Approvals & Recurring",
        included: true,
      },
      {
        name: "Visual Report Studio + Dedicated CA Audit Packs",
        included: true,
        highlight: true,
      },
      {
        name: "Custom Document Types & Drag-and-Drop Form Builder",
        included: true,
      },
      {
        name: "Guarded SQL Report Studio & Consolidated Group View",
        included: false,
      },
    ],
  },
  {
    id: "scale",
    name: "Scale",
    displayName: "Scale",
    badge: "Full suite",
    description:
      "Multi-entity groups & finance controllers requiring Guarded SQL Studio & consolidated MIS.",
    tierLabel: "Scale",
    monthlyPrice: 3999,
    yearlyPrice: 39990,
    promoPriceInclGst: 399,
    ctaText: "Start Scale (₹399 promo)",
    limits: {
      maxCompanies: 15,
      maxUsers: 50,
      freeCaSeats: 5,
      maxVouchersPerMonth: null,
    },
    limitsSummary: "15 companies · 50 users + 5 free CA · Guarded SQL",
    featuresMap: {
      basic_accounting: true,
      gst_reports: true,
      stock_inventory: true,
      einvoice: true,
      ewaybill: true,
      reminders: true,
      ai_assistant: true,
      bank_matching: true,
      cost_centres: true,
      profit_centres: true,
      budgets: true,
      cost_allocation: true,
      multi_godown: true,
      po_approvals: true,
      recurring: true,
      visual_report_studio: true,
      ca_audit_export: true,
      sql_report_studio: true,
      multi_company_consolidated: true,
      priority_audit_exports: true,
      billwise_core: true,
      billwise_settlement: true,
      billwise_instalments: true,
      billwise_reminders: true,
      billwise_msme: true,
      sales_quotations: true,
      sales_orders: true,
      delivery_notes: true,
      stock_reservations: true,
      so_approvals: true,
      credit_control: true,
      custom_document_types: true,
      voice_call: true,
    },
    features: [
      {
        name: "15 Companies · 50 Users + 5 Free External CA Seats",
        included: true,
      },
      {
        name: "Guarded SQL Report Studio against reporting views",
        included: true,
        highlight: true,
      },
      {
        name: "Custom Document Types & Drag-and-Drop Form Builder",
        included: true,
      },
      {
        name: "Multi-Company Consolidated Financials & Inter-Company Views",
        included: true,
      },
      {
        name: "Priority Statutory Audit Trail & JSON/PDF Archival Exports",
        included: true,
      },
    ],
  },
];

export const PLAN_BY_ID: Record<PlanId, PlanCatalogEntry> = {
  starter: PLAN_CATALOG[0]!,
  growth: PLAN_CATALOG[1]!,
  pro: PLAN_CATALOG[2]!,
  scale: PLAN_CATALOG[3]!,
};

export const ALL_PLAN_BY_ID: Record<AllPlanId, PlanCatalogEntry<AllPlanId>> = {
  free: FREE_PLAN_ENTRY,
  starter: PLAN_CATALOG[0]!,
  growth: PLAN_CATALOG[1]!,
  pro: PLAN_CATALOG[2]!,
  scale: PLAN_CATALOG[3]!,
};

export const ALL_PLAN_CATALOG: PlanCatalogEntry<AllPlanId>[] = [
  FREE_PLAN_ENTRY,
  ...PLAN_CATALOG,
];

export function normalizePlanId(raw: string | null | undefined): PlanId {
  const lower = (raw ?? "starter").trim().toLowerCase();
  if (lower === "growth") return "growth";
  if (lower === "pro" || lower === "business") return "pro";
  if (lower === "scale" || lower === "enterprise") return "scale";
  return "starter";
}

export function normalizeAllPlanId(raw: string | null | undefined): AllPlanId {
  const lower = (raw ?? "starter").trim().toLowerCase();
  if (lower === "free") return "free";
  return normalizePlanId(lower);
}

export function getPlanCatalogEntry(
  planName: string | null | undefined,
): PlanCatalogEntry {
  return PLAN_BY_ID[normalizePlanId(planName)];
}

export function getAnyPlanCatalogEntry(
  planName: string | null | undefined,
): PlanCatalogEntry<AllPlanId> {
  return ALL_PLAN_BY_ID[normalizeAllPlanId(planName)];
}

export function getOnboardingPlans(): {
  free: PlanCatalogEntry<AllPlanId>;
  pro: PlanCatalogEntry<AllPlanId>;
  trialDays: number;
} {
  return {
    free: FREE_PLAN_ENTRY,
    pro: ALL_PLAN_BY_ID.pro,
    trialDays: TRIAL_DAYS,
  };
}

export function isBillingFlagEnabled(): boolean {
  if (typeof process === "undefined") return true;
  const val =
    process.env.BILLING_ENABLED ?? process.env.NEXT_PUBLIC_BILLING_ENABLED;
  if (val === "false" || val === "0") return false;
  return true;
}
