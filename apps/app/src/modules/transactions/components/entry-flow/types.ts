import type { FlowAccount } from "@indisoftpro/services/transactions";
import type {
  EntryFlow,
  FlowLine,
} from "@indisoftpro/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import type { InvoiceAccentColor } from "./accent-color";

export interface TaxRateOption {
  id: string;
  label: string;
  rate: string;
  cess: string;
  verified: boolean;
  devPlaceholder: boolean;
}

export type SupplyCategory =
  "B2B" | "B2CS" | "B2CL" | "SEZ" | "EXP" | "DEEMED" | "NIL";

export type CanonicalTemplateId =
  | "modern-gst-a4"
  | "thermal-pos-80mm"
  | "thermal-pos-58mm"
  | "classic-tally-gst"
  | "minimal-service-proforma";

export type LayoutTemplateId =
  | CanonicalTemplateId
  | "classic"
  | "modern"
  | "minimal"
  | "thermal"
  | "thermal80"
  | "thermal58"
  | "detailed"
  | "retail";

export interface InvoiceStyleConfig {
  templateId: LayoutTemplateId;
  accentColor: InvoiceAccentColor;
  density?: "compact" | "default" | "comfortable" | "spacious";
  fontScale: "compact" | "default" | "relaxed";
  logoPosition: "left" | "right" | "hidden";
  showHsnColumn: boolean;
  showDiscountColumn: boolean;
  showTaxColumn: boolean;
  showUnitColumn: boolean;
  showDescriptionColumn: boolean;
  showLedgerColumn: boolean;
  showSignatureBlock: boolean;
  showBankDetails: boolean;
  showUpiQr: boolean;
  showHsnSummary: boolean;
}

export const DEFAULT_INVOICE_STYLE: InvoiceStyleConfig = {
  templateId: "modern-gst-a4",
  accentColor: "slate",
  fontScale: "default",
  logoPosition: "left",
  showHsnColumn: true,
  showDiscountColumn: true,
  showTaxColumn: true,
  showUnitColumn: true,
  showDescriptionColumn: true,
  showLedgerColumn: false,
  showSignatureBlock: true,
  showBankDetails: true,
  showUpiQr: true,
  showHsnSummary: true,
};

export interface CompanyInvoiceProfile {
  id: string;
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  pan: string | null;
  stateCode: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  logoUrl: string | null;
  currency: string;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankBranch?: string | null;
  upiId: string | null;
  defaultTerms: string | null;
  defaultNotes: string | null;
  invoicePrefix: string | null;
  signatoryName: string | null;
  signatoryImageUrl?: string | null;
}

export const FALLBACK_COMPANY_PROFILE: CompanyInvoiceProfile = {
  id: "",
  legalName: "",
  tradeName: null,
  gstin: null,
  pan: null,
  stateCode: null,
  address: null,
  email: null,
  phone: null,
  logoUrl: null,
  currency: "INR",
  bankName: null,
  bankAccountNumber: null,
  bankIfsc: null,
  bankBranch: null,
  upiId: null,
  defaultTerms: "Payment is due within the agreed credit period.",
  defaultNotes: "Thank you for your business.",
  invoicePrefix: "INV-",
  signatoryName: null,
  signatoryImageUrl: null,
};

export type VoucherSectionId =
  | "header"
  | "party"
  | "items"
  | "tax-totals"
  | "payment"
  | "notes"
  | "reminders"
  | "accounting"
  | "timeline";

export interface VoucherAttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedAt: string;
}

export type ReminderChannel = "email" | "whatsapp";

export interface ReminderRuleConfig {
  id: string;
  label: string;
  offsetDays: number; // negative = before due, 0 = on due, positive = after due
  enabled: boolean;
  channel: ReminderChannel;
  subject: string;
  body: string;
}

export interface ReminderScheduleState {
  enabled: boolean;
  autoEmailPdfOnPost: boolean;
  repeatEveryDays: number | null;
  rules: ReminderRuleConfig[];
}

export interface OnlinePaymentConfig {
  enabled: boolean;
  allowUpi: boolean;
  allowCards: boolean;
  allowNetbanking: boolean;
  cashfreeConfigured: boolean;
  paymentLinkUrl: string | null;
  paymentLinkId: string | null;
  paymentStatus: "none" | "active" | "partially_paid" | "paid" | "expired";
  cashfreeAppId?: string;
  environment?: "sandbox" | "production";
}

export interface RecurringEntryConfig {
  enabled: boolean;
  frequency: "weekly" | "monthly" | "quarterly" | "yearly";
  nextRunDate: string;
  mode: "draft" | "post";
  jobId: string | null;
}

export interface LateFeeConfig {
  enabled: boolean;
  feeType: "percentage" | "flat";
  value: string;
  graceDays: number;
}

export interface EntryPresetRecord {
  id: string;
  name: string;
  flowId: string;
  description: string | null;
  payload: {
    partyAccountId?: string;
    supplyCategory?: SupplyCategory;
    taxInclusive?: boolean;
    terms?: string;
    narration?: string;
    items?: FlowLine[];
    styleConfig?: Partial<InvoiceStyleConfig>;
  };
  createdAt: string;
}

export interface AiGhostSuggestion {
  description: string;
  stockItemId?: string;
  hsnSac: string;
  quantity: string;
  unit: string;
  rate: string;
  taxRate: string;
  reason: string;
}

export interface AiAnomalyItem {
  id: string;
  severity: "warning" | "info" | "critical";
  field: string;
  message: string;
  suggestion?: string;
  source: "rule" | "ai";
}

export type SaveStatus = "clean" | "dirty" | "saving" | "saved" | "error";

export interface EntryFlowSharedProps {
  flow: EntryFlow;
  accounts: FlowAccount[];
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
}
