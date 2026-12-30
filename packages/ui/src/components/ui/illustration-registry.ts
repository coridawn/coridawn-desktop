/**
 * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.
 * Source: design/illustrations.manifest.json
 * Regenerate with: pnpm illus:registry
 */

export type IllustrationAccentRamp = "gold" | "jade" | "iris" | "red";
export type IllustrationStatus = "pending" | "generated" | "approved";

export const ILLUSTRATION_NAMES = [
  "purchases-orders-empty",
  "purchases-grn-empty",
  "purchases-bills-empty",
  "sales-invoices-empty",
  "sales-orders-empty",
  "sales-deliveries-empty",
  "sales-bills-settled",
  "custom-docs-empty",
  "banking-reconciliation-empty",
  "inventory-items-empty",
  "inventory-stock-adequate",
  "inventory-warehouses-empty",
  "parties-empty",
  "accounting-ledgers-empty",
  "accounting-cost-centres-empty",
  "accounting-budgets-empty",
  "accounting-allocations-empty",
  "compliance-gst-empty",
  "compliance-tds-empty",
  "compliance-msme-clear",
  "automations-caught-up",
  "work-tasks-empty",
  "capture-inbox-empty",
  "import-bridge-empty",
  "ai-scout-welcome",
  "ai-memory-empty",
  "reports-empty",
  "reports-studio-empty",
  "settings-team-empty",
  "settings-duplicates-clear",
  "onboarding-setup",
  "system-error",
  "system-forbidden",
  "system-search-empty",
  "billing-cashfree-shield",
  "billing-gst-invoice-itc",
  "billing-flexible-plan",
  "billing-tally-migration",
  "cpc-disabled",
  "audit-trail-empty",
  "notifications-clear",
  "reports-balance-sheet-empty",
  "reports-pnl-empty",
  "reports-daybook-empty",
  "reports-registers-empty",
  "reports-outstandings-empty",
  "debit-credit-notes-empty",
  "item-type-stock",
  "item-type-service",
  "item-type-non-stock",
] as const;

export type IllustrationName = (typeof ILLUSTRATION_NAMES)[number];

export interface IllustrationMeta {
  id: IllustrationName;
  module: string;
  accentRamp: IllustrationAccentRamp;
  context: string;
  status: IllustrationStatus;
  seed?: boolean;
}

export const ILLUSTRATION_SRC: Record<IllustrationName, string> = {
  "purchases-orders-empty": "/illustrations/purchases-orders-empty.webp",
  "purchases-grn-empty": "/illustrations/purchases-grn-empty.webp",
  "purchases-bills-empty": "/illustrations/purchases-bills-empty.webp",
  "sales-invoices-empty": "/illustrations/sales-invoices-empty.webp",
  "sales-orders-empty": "/illustrations/sales-orders-empty.webp",
  "sales-deliveries-empty": "/illustrations/sales-deliveries-empty.webp",
  "sales-bills-settled": "/illustrations/sales-bills-settled.webp",
  "custom-docs-empty": "/illustrations/custom-docs-empty.webp",
  "banking-reconciliation-empty":
    "/illustrations/banking-reconciliation-empty.webp",
  "inventory-items-empty": "/illustrations/inventory-items-empty.webp",
  "inventory-stock-adequate": "/illustrations/inventory-stock-adequate.webp",
  "inventory-warehouses-empty":
    "/illustrations/inventory-warehouses-empty.webp",
  "parties-empty": "/illustrations/parties-empty.webp",
  "accounting-ledgers-empty": "/illustrations/accounting-ledgers-empty.webp",
  "accounting-cost-centres-empty":
    "/illustrations/accounting-cost-centres-empty.webp",
  "accounting-budgets-empty": "/illustrations/accounting-budgets-empty.webp",
  "accounting-allocations-empty":
    "/illustrations/accounting-allocations-empty.webp",
  "compliance-gst-empty": "/illustrations/compliance-gst-empty.webp",
  "compliance-tds-empty": "/illustrations/compliance-tds-empty.webp",
  "compliance-msme-clear": "/illustrations/compliance-msme-clear.webp",
  "automations-caught-up": "/illustrations/automations-caught-up.webp",
  "work-tasks-empty": "/illustrations/work-tasks-empty.webp",
  "capture-inbox-empty": "/illustrations/capture-inbox-empty.webp",
  "import-bridge-empty": "/illustrations/import-bridge-empty.webp",
  "ai-scout-welcome": "/illustrations/ai-scout-welcome.webp",
  "ai-memory-empty": "/illustrations/ai-memory-empty.webp",
  "reports-empty": "/illustrations/reports-empty.webp",
  "reports-studio-empty": "/illustrations/reports-studio-empty.webp",
  "settings-team-empty": "/illustrations/settings-team-empty.webp",
  "settings-duplicates-clear": "/illustrations/settings-duplicates-clear.webp",
  "onboarding-setup": "/illustrations/onboarding-setup.webp",
  "system-error": "/illustrations/system-error.webp",
  "system-forbidden": "/illustrations/system-forbidden.webp",
  "system-search-empty": "/illustrations/system-search-empty.webp",
  "billing-cashfree-shield": "/illustrations/billing-cashfree-shield.webp",
  "billing-gst-invoice-itc": "/illustrations/billing-gst-invoice-itc.webp",
  "billing-flexible-plan": "/illustrations/billing-flexible-plan.webp",
  "billing-tally-migration": "/illustrations/billing-tally-migration.webp",
  "cpc-disabled": "/illustrations/cpc-disabled.webp",
  "audit-trail-empty": "/illustrations/audit-trail-empty.webp",
  "notifications-clear": "/illustrations/notifications-clear.webp",
  "reports-balance-sheet-empty":
    "/illustrations/reports-balance-sheet-empty.webp",
  "reports-pnl-empty": "/illustrations/reports-pnl-empty.webp",
  "reports-daybook-empty": "/illustrations/reports-daybook-empty.webp",
  "reports-registers-empty": "/illustrations/reports-registers-empty.webp",
  "reports-outstandings-empty":
    "/illustrations/reports-outstandings-empty.webp",
  "debit-credit-notes-empty": "/illustrations/debit-credit-notes-empty.webp",
  "item-type-stock": "/illustrations/item-type-stock.webp",
  "item-type-service": "/illustrations/item-type-service.webp",
  "item-type-non-stock": "/illustrations/item-type-non-stock.webp",
};

export const ILLUSTRATION_META: Record<IllustrationName, IllustrationMeta> = {
  "purchases-orders-empty": {
    id: "purchases-orders-empty",
    module: "purchases",
    accentRamp: "gold",
    context: "Empty state on /purchases/orders ('No purchase orders yet')",
    status: "generated",
    seed: true,
  },
  "purchases-grn-empty": {
    id: "purchases-grn-empty",
    module: "purchases",
    accentRamp: "gold",
    context: "Empty state on /purchases/grn ('No goods receipt notes yet')",
    status: "generated",
  },
  "purchases-bills-empty": {
    id: "purchases-bills-empty",
    module: "purchases",
    accentRamp: "gold",
    context:
      "Empty state for linked supplier bills and procurement source pickers",
    status: "generated",
  },
  "sales-invoices-empty": {
    id: "sales-invoices-empty",
    module: "sales",
    accentRamp: "gold",
    context:
      "Empty state on sales invoices and entries ('Nothing recorded yet' / 'No invoices yet')",
    status: "generated",
  },
  "sales-orders-empty": {
    id: "sales-orders-empty",
    module: "sales",
    accentRamp: "gold",
    context: "Empty state on sales orders and invoice source matching",
    status: "generated",
  },
  "sales-deliveries-empty": {
    id: "sales-deliveries-empty",
    module: "sales",
    accentRamp: "gold",
    context:
      "Empty state on /sales/deliveries ('No delivery notes posted yet')",
    status: "generated",
  },
  "sales-bills-settled": {
    id: "sales-bills-settled",
    module: "sales",
    accentRamp: "jade",
    context: "Clear positive state for settled bills and nothing overdue",
    status: "generated",
  },
  "custom-docs-empty": {
    id: "custom-docs-empty",
    module: "sales",
    accentRamp: "gold",
    context: "Empty state for custom document types list",
    status: "generated",
  },
  "banking-reconciliation-empty": {
    id: "banking-reconciliation-empty",
    module: "banking",
    accentRamp: "gold",
    context:
      "Empty state on /banking ('No statement lines') and cash movement widgets",
    status: "generated",
    seed: true,
  },
  "inventory-items-empty": {
    id: "inventory-items-empty",
    module: "inventory",
    accentRamp: "gold",
    context: "Empty state on /items ('No items found') and item movement tabs",
    status: "generated",
    seed: true,
  },
  "inventory-stock-adequate": {
    id: "inventory-stock-adequate",
    module: "inventory",
    accentRamp: "jade",
    context: "Positive empty state on /stock ('No items below reorder level')",
    status: "generated",
  },
  "inventory-warehouses-empty": {
    id: "inventory-warehouses-empty",
    module: "inventory",
    accentRamp: "gold",
    context:
      "Empty state for godowns, stock groups, categories, units, and batches",
    status: "generated",
  },
  "parties-empty": {
    id: "parties-empty",
    module: "parties",
    accentRamp: "jade",
    context:
      "Empty state on customers and suppliers list and party ledger profile",
    status: "generated",
  },
  "accounting-ledgers-empty": {
    id: "accounting-ledgers-empty",
    module: "accounting",
    accentRamp: "gold",
    context:
      "Empty state on /accounts chart of accounts and ledger voucher drawer",
    status: "generated",
  },
  "accounting-cost-centres-empty": {
    id: "accounting-cost-centres-empty",
    module: "accounting",
    accentRamp: "gold",
    context: "Empty state and setup intro for cost and profit centres",
    status: "generated",
  },
  "accounting-budgets-empty": {
    id: "accounting-budgets-empty",
    module: "accounting",
    accentRamp: "gold",
    context: "Empty state for budgets workspace and variance tables",
    status: "generated",
  },
  "accounting-allocations-empty": {
    id: "accounting-allocations-empty",
    module: "accounting",
    accentRamp: "jade",
    context:
      "Empty state for overhead allocations and all-entries-allocated view",
    status: "generated",
  },
  "compliance-gst-empty": {
    id: "compliance-gst-empty",
    module: "compliance",
    accentRamp: "gold",
    context: "Empty state on /gst workspace tabs and /gst/rates",
    status: "generated",
  },
  "compliance-tds-empty": {
    id: "compliance-tds-empty",
    module: "compliance",
    accentRamp: "gold",
    context: "Empty state on /gst/tds-tcs ('No TDS or TCS entries yet')",
    status: "generated",
  },
  "compliance-msme-clear": {
    id: "compliance-msme-clear",
    module: "compliance",
    accentRamp: "jade",
    context:
      "Positive empty state on compliance screen ('No overdue or unpaid MSME vendor bills')",
    status: "generated",
  },
  "automations-caught-up": {
    id: "automations-caught-up",
    module: "automations",
    accentRamp: "iris",
    context: "Empty state on /automation ('All caught up' / 'No runs yet')",
    status: "generated",
    seed: true,
  },
  "work-tasks-empty": {
    id: "work-tasks-empty",
    module: "automations",
    accentRamp: "iris",
    context: "Empty state on Work Hub and My Day task queue",
    status: "generated",
  },
  "capture-inbox-empty": {
    id: "capture-inbox-empty",
    module: "automations",
    accentRamp: "iris",
    context: "Empty state on /capture ('No captured documents yet')",
    status: "generated",
  },
  "import-bridge-empty": {
    id: "import-bridge-empty",
    module: "automations",
    accentRamp: "gold",
    context: "Empty state on /import hub and Tally Desktop Bridge pairing",
    status: "generated",
  },
  "ai-scout-welcome": {
    id: "ai-scout-welcome",
    module: "ai",
    accentRamp: "iris",
    context:
      "Welcome hero and empty state for Scout AI assistant and conversation history",
    status: "generated",
  },
  "ai-memory-empty": {
    id: "ai-memory-empty",
    module: "ai",
    accentRamp: "iris",
    context:
      "Empty state for AI memory preferences, learned habits, and business notes",
    status: "generated",
  },
  "reports-empty": {
    id: "reports-empty",
    module: "reports",
    accentRamp: "gold",
    context:
      "Empty state on /reports index, financial reports, ledger reports, and analytics cohorts",
    status: "generated",
  },
  "reports-studio-empty": {
    id: "reports-studio-empty",
    module: "reports",
    accentRamp: "iris",
    context: "Empty state on Report Studio saved reports and SQL query results",
    status: "generated",
  },
  "settings-team-empty": {
    id: "settings-team-empty",
    module: "settings",
    accentRamp: "gold",
    context:
      "Empty state for team members, fiscal years, and billing invoices in settings",
    status: "generated",
  },
  "settings-duplicates-clear": {
    id: "settings-duplicates-clear",
    module: "settings",
    accentRamp: "jade",
    context:
      "Positive empty state on duplicate resolver ('No duplicates found')",
    status: "generated",
  },
  "onboarding-setup": {
    id: "onboarding-setup",
    module: "settings",
    accentRamp: "gold",
    context:
      "Onboarding wizard hero, dashboard setup checklist, and empty company portfolio",
    status: "generated",
  },
  "system-error": {
    id: "system-error",
    module: "system",
    accentRamp: "red",
    context: "Root and segment error boundaries and ErrorState pattern",
    status: "generated",
  },
  "system-forbidden": {
    id: "system-forbidden",
    module: "system",
    accentRamp: "red",
    context: "Permission-restricted, signed-out, and tenant-blocked states",
    status: "generated",
  },
  "system-search-empty": {
    id: "system-search-empty",
    module: "system",
    accentRamp: "gold",
    context:
      "Filtered zero-match search state shared across tables and report index",
    status: "generated",
  },
  "billing-cashfree-shield": {
    id: "billing-cashfree-shield",
    module: "billing",
    accentRamp: "gold",
    context: "Billing plans trust strip: Secured by Cashfree Payments",
    status: "generated",
  },
  "billing-gst-invoice-itc": {
    id: "billing-gst-invoice-itc",
    module: "billing",
    accentRamp: "jade",
    context:
      "Billing plans trust strip: Instant 18% GST tax invoice (full ITC)",
    status: "generated",
  },
  "billing-flexible-plan": {
    id: "billing-flexible-plan",
    module: "billing",
    accentRamp: "gold",
    context: "Billing plans trust strip: Upgrade or cancel renewal anytime",
    status: "generated",
  },
  "billing-tally-migration": {
    id: "billing-tally-migration",
    module: "billing",
    accentRamp: "gold",
    context: "Billing plans trust strip: Free TallyPrime & Excel migration",
    status: "generated",
  },
  "cpc-disabled": {
    id: "cpc-disabled",
    module: "accounting",
    accentRamp: "gold",
    context:
      "Feature-disabled state when Cost & Profit Centres, Allocations, or Budgets are turned off",
    status: "generated",
  },
  "audit-trail-empty": {
    id: "audit-trail-empty",
    module: "settings",
    accentRamp: "gold",
    context: "Empty state for /activity audit log and CPC timeline feed",
    status: "generated",
  },
  "notifications-clear": {
    id: "notifications-clear",
    module: "automations",
    accentRamp: "jade",
    context:
      "Positive empty state for /notifications inbox when all notices are cleared",
    status: "generated",
  },
  "reports-balance-sheet-empty": {
    id: "reports-balance-sheet-empty",
    module: "reports",
    accentRamp: "gold",
    context: "Empty state for Balance Sheet and Trial Balance reports",
    status: "generated",
  },
  "reports-pnl-empty": {
    id: "reports-pnl-empty",
    module: "reports",
    accentRamp: "gold",
    context: "Empty state for Trading & P&L and CPC P&L reports",
    status: "generated",
  },
  "reports-daybook-empty": {
    id: "reports-daybook-empty",
    module: "reports",
    accentRamp: "gold",
    context: "Empty state for Day Book and Cash / Bank Book reports",
    status: "generated",
  },
  "reports-registers-empty": {
    id: "reports-registers-empty",
    module: "reports",
    accentRamp: "gold",
    context:
      "Empty state for Sales, Purchase, Journal, and Stock Movement registers",
    status: "generated",
  },
  "reports-outstandings-empty": {
    id: "reports-outstandings-empty",
    module: "reports",
    accentRamp: "gold",
    context:
      "Empty state for Bills Receivable, Bills Payable, and Bill-wise ageing reports",
    status: "generated",
  },
  "debit-credit-notes-empty": {
    id: "debit-credit-notes-empty",
    module: "sales",
    accentRamp: "gold",
    context:
      "Empty state for Sales Credit Notes and Purchase Debit Notes registers and lists",
    status: "generated",
  },
  "item-type-stock": {
    id: "item-type-stock",
    module: "inventory",
    accentRamp: "gold",
    context: "Item type selector card for Goods / Stock (Tracked inventory)",
    status: "generated",
  },
  "item-type-service": {
    id: "item-type-service",
    module: "inventory",
    accentRamp: "jade",
    context: "Item type selector card for Service (SAC & non-physical)",
    status: "generated",
  },
  "item-type-non-stock": {
    id: "item-type-non-stock",
    module: "inventory",
    accentRamp: "gold",
    context: "Item type selector card for Non-stock (Consumable / charge)",
    status: "generated",
  },
};
