export type WorkspaceMode = "founder" | "ca_pro";

export const WORKSPACE_MODE_STORAGE_KEY = "coridawn_workspace_mode_v1";

export const DEFAULT_WORKSPACE_MODE: WorkspaceMode = "founder";

export function parseWorkspaceMode(value: unknown): WorkspaceMode {
  return value === "ca_pro" ? "ca_pro" : "founder";
}

export function readStoredWorkspaceMode(): WorkspaceMode {
  if (typeof window === "undefined") return DEFAULT_WORKSPACE_MODE;
  try {
    return parseWorkspaceMode(
      window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY),
    );
  } catch {
    return DEFAULT_WORKSPACE_MODE;
  }
}

export function writeStoredWorkspaceMode(mode: WorkspaceMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, mode);
    document.documentElement.dataset.workspaceMode = mode;
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface TallyShortcutDef {
  key: "F4" | "F5" | "F6" | "F7" | "F8" | "F9";
  label: string;
  founderLabel: string;
  href: string;
  description: string;
}

/**
 * TallyPrime-compatible function-key shortcuts enabled exclusively in CA Pro mode.
 * Routes map to canonical Coridawn voucher creation paths.
 */
export const TALLY_CA_PRO_SHORTCUTS: ReadonlyArray<TallyShortcutDef> = [
  {
    key: "F4",
    label: "Contra",
    founderLabel: "Bank Transfer",
    href: "/vouchers/new?flow=contra",
    description: "Cash or bank-to-bank transfer",
  },
  {
    key: "F5",
    label: "Payment",
    founderLabel: "Money Out",
    href: "/vouchers/new?type=payment",
    description: "Record a supplier or expense payment",
  },
  {
    key: "F6",
    label: "Receipt",
    founderLabel: "Money In",
    href: "/vouchers/new?type=receipt",
    description: "Record a customer receipt",
  },
  {
    key: "F7",
    label: "Journal",
    founderLabel: "Adjustment",
    href: "/vouchers/new?flow=journal",
    description: "Manual double-entry adjustment",
  },
  {
    key: "F8",
    label: "Sales",
    founderLabel: "Bill / Invoice",
    href: "/vouchers/new?type=sales",
    description: "Create a sales invoice",
  },
  {
    key: "F9",
    label: "Purchase",
    founderLabel: "Purchase Bill",
    href: "/vouchers/new?type=purchase",
    description: "Record a vendor purchase bill",
  },
];

export type AccountingTermKey =
  | "debit"
  | "credit"
  | "contra"
  | "journal"
  | "sundry_debtors"
  | "sundry_creditors"
  | "voucher_register"
  | "ledger_account";

const ACCOUNTING_TERM_MAP: Record<
  AccountingTermKey,
  { founder: string; ca_pro: string }
> = {
  debit: { founder: "Money In / Expense", ca_pro: "Debit (Dr)" },
  credit: { founder: "Money Out / Income", ca_pro: "Credit (Cr)" },
  contra: { founder: "Bank Transfer", ca_pro: "Contra" },
  journal: { founder: "Adjustment", ca_pro: "Journal" },
  sundry_debtors: {
    founder: "Customers who owe you",
    ca_pro: "Sundry Debtors",
  },
  sundry_creditors: {
    founder: "Suppliers you owe",
    ca_pro: "Sundry Creditors",
  },
  voucher_register: { founder: "Transactions", ca_pro: "Voucher Register" },
  ledger_account: { founder: "Account", ca_pro: "Ledger Account" },
};

/**
 * Translates accounting terminology based on active workspace mode so
 * Founder Simple hides Dr/Cr jargon while CA Pro preserves statutory precision.
 */
export function formatAccountingTerm(
  term: AccountingTermKey,
  mode: WorkspaceMode,
): string {
  return ACCOUNTING_TERM_MAP[term][mode];
}

export function getRecommendedGridDensity(
  mode: WorkspaceMode,
): "compact" | "default" {
  return mode === "ca_pro" ? "compact" : "default";
}

export function matchTallyShortcut(
  eventKey: string,
): TallyShortcutDef | undefined {
  const normalized = eventKey.toUpperCase();
  return TALLY_CA_PRO_SHORTCUTS.find((item) => item.key === normalized);
}
