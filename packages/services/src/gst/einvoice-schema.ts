import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { validateGstin } from "@coridawn/tax";

ensureMoneyDecimalConfig();

/**
 * NIC E-Invoice JSON Payload Schema vs IRP API Version Selector (T6).
 * Verified against https://einv-apisandbox.nic.in/ (2026-11-30):
 *   - Invoice JSON payload `"Version"` field MUST be `"1.1"` (`version1.03/generate-irn.html` sample JSON).
 *   - IRP API endpoint paths remain `1.03` (`/v1.03`, including Generate IRN) and `1.04` (`/v1.04`, Auth & GSTIN Sync).
 * Keeping these distinct prevents emitting `"Version": "1.03"` in IRN JSON payloads.
 */
export const NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION = "1.1" as const;
export const NIC_EINVOICE_SUPPORTED_PAYLOAD_VERSIONS = [
  NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION,
] as const;
/** JSON payload `Version` field (`"1.1"`). */
export const NIC_EINVOICE_SCHEMA_VERSION = NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION;

export const NIC_EINVOICE_API_VERSION = "1.03" as const;
export const NIC_EINVOICE_SUPPORTED_API_VERSIONS = ["1.03", "1.04"] as const;
export const NIC_EINVOICE_SUPPORTED_VERSIONS =
  NIC_EINVOICE_SUPPORTED_API_VERSIONS;
export type NicEInvoiceSchemaVersion =
  (typeof NIC_EINVOICE_SUPPORTED_API_VERSIONS)[number];

export interface NicEInvoiceSchemaProfile {
  version: NicEInvoiceSchemaVersion;
  apiVersion: NicEInvoiceSchemaVersion;
  irnPayloadVersion: typeof NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION;
  authEndpointPrefix: "/v1.03" | "/v1.04";
  supportsForceRefreshAccessToken: boolean;
}

export function selectNicEInvoiceSchemaProfile(
  version: NicEInvoiceSchemaVersion = NIC_EINVOICE_API_VERSION,
): NicEInvoiceSchemaProfile {
  if (version === "1.04") {
    return {
      version: "1.04",
      apiVersion: "1.04",
      irnPayloadVersion: NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION,
      authEndpointPrefix: "/v1.04",
      supportsForceRefreshAccessToken: true,
    };
  }
  return {
    version: "1.03",
    apiVersion: "1.03",
    irnPayloadVersion: NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION,
    authEndpointPrefix: "/v1.03",
    supportsForceRefreshAccessToken: false,
  };
}

export type SupplyType =
  | "B2B" // Regular B2B supply
  | "SEZWP" // SEZ with payment of tax
  | "SEZWOP" // SEZ without payment of tax
  | "EXPWP" // Export with payment of tax
  | "EXPWOP" // Export without payment of tax
  | "DEXP"; // Deemed Export

export type DocumentType = "INV" | "CRN" | "DBN";

export interface NicTranDtls {
  TaxSch: "GST";
  SupTyp: SupplyType;
  RegRev: "Y" | "N";
  EcmGstin: string | null;
  IgstOnIntra: "Y" | "N";
}

export interface NicDocDtls {
  Typ: DocumentType;
  No: string;
  Dt: string; // DD/MM/YYYY
}

export interface NicPartyDtls {
  Gstin: string;
  LglNm: string;
  TrdNm?: string;
  Pos?: string; // 2-digit state code
  Addr1: string;
  Addr2?: string;
  Loc: string;
  Pin: number;
  Stcd: string; // 2-digit state code
  Ph?: string;
  Em?: string;
}

export interface NicItemDtls {
  SlNo: string;
  PrdDesc: string;
  IsServc: "Y" | "N";
  HsnCd: string;
  Qty: number;
  FreeQty?: number;
  Unit: string;
  UnitPrice: number;
  TotAmt: number;
  Discount?: number;
  PreTaxVal?: number;
  AssAmt: number; // Taxable Value
  GstRt: number;
  IgstAmt: number;
  CgstAmt: number;
  SgstAmt: number;
  CesRt?: number;
  CesAmt?: number;
  TotItemVal: number;
}

export interface NicValDtls {
  AssVal: number; // Total Taxable Value
  CgstVal: number;
  SgstVal: number;
  IgstVal: number;
  CesVal: number;
  StCesVal: number;
  Discount: number;
  OthChrg: number;
  RndOffAmt: number;
  TotInvVal: number;
}

export interface NicEInvoicePayload {
  Version: string;
  TranDtls: NicTranDtls;
  DocDtls: NicDocDtls;
  SellerDtls: NicPartyDtls;
  BuyerDtls: NicPartyDtls;
  ItemList: NicItemDtls[];
  ValDtls: NicValDtls;
}

export interface EInvoiceEligibilityInput {
  sellerTurnoverCrores: number;
  isSellerGstRegistered: boolean;
  isBuyerGstRegistered: boolean;
  supplyCategory: SupplyType | "B2C";
  documentType: "sales" | "credit_note" | "debit_note" | "receipt" | "journal";
  isExemptSupply?: boolean;
}

export interface EInvoiceEligibilityResult {
  eligible: boolean;
  status: "eligible" | "not_applicable" | "exempt" | "threshold_not_reached";
  mandatory: boolean;
  reason: string;
  guidance: string;
}

/**
 * Evaluates e-invoicing eligibility under Notification No. 10/2023-Central Tax.
 * Current threshold: Turnover > ₹5 Crore in any preceding financial year.
 */
export function evaluateEInvoiceEligibility(
  input: EInvoiceEligibilityInput,
  thresholdCrores = 5.0,
): EInvoiceEligibilityResult {
  if (
    input.documentType !== "sales" &&
    input.documentType !== "credit_note" &&
    input.documentType !== "debit_note"
  ) {
    return {
      eligible: false,
      status: "not_applicable",
      mandatory: false,
      reason:
        "E-invoicing applies only to Tax Invoices, Credit Notes, and Debit Notes.",
      guidance:
        "Receipts, payments, and journal vouchers do not require an IRN.",
    };
  }

  if (!input.isSellerGstRegistered) {
    return {
      eligible: false,
      status: "not_applicable",
      mandatory: false,
      reason: "Supplier is not registered under GST.",
      guidance: "Only GST registered businesses can generate e-invoices.",
    };
  }

  if (input.isExemptSupply) {
    return {
      eligible: false,
      status: "exempt",
      mandatory: false,
      reason: "Supply consists entirely of exempt / non-GST goods or services.",
      guidance:
        "Bill of Supply for exempt goods is exempt from e-invoicing under Rule 48(4).",
    };
  }

  if (input.supplyCategory === "B2C" || !input.isBuyerGstRegistered) {
    return {
      eligible: false,
      status: "not_applicable",
      mandatory: false,
      reason: "B2C (unregistered consumer) transactions do not require an IRN.",
      guidance:
        "Print dynamic UPI QR code on paper for B2C consumer payments instead.",
    };
  }

  if (input.sellerTurnoverCrores < thresholdCrores) {
    return {
      eligible: true, // Can opt-in voluntarily
      status: "threshold_not_reached",
      mandatory: false,
      reason: `Annual turnover (₹${input.sellerTurnoverCrores} Cr) is below mandatory threshold of ₹${thresholdCrores} Cr.`,
      guidance:
        "E-invoicing is optional. You may voluntarily generate an IRN if requested by your corporate buyer.",
    };
  }

  return {
    eligible: true,
    status: "eligible",
    mandatory: true,
    reason: `Annual turnover exceeds ₹${thresholdCrores} Cr and supply is B2B / Export / SEZ.`,
    guidance:
      "IRN and Signed QR Code are legally mandatory under Rule 48(4) before goods move or invoice is issued.",
  };
}

/**
 * Validates a generated NIC E-Invoice JSON payload against statutory NIC rules.
 */
export function validateNicEInvoicePayload(payload: NicEInvoicePayload): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  // 1. Seller validation
  const sellerGstinCheck = validateGstin(payload.SellerDtls.Gstin);
  if (!sellerGstinCheck.valid) {
    errors.push(
      `Invalid Seller GSTIN (${payload.SellerDtls.Gstin}): checksum failed.`,
    );
  }
  if (!/^\d{6}$/.test(String(payload.SellerDtls.Pin))) {
    errors.push(`Invalid Seller PIN code: must be exactly 6 digits.`);
  }
  if (payload.SellerDtls.Gstin.slice(0, 2) !== payload.SellerDtls.Stcd) {
    errors.push(
      `Seller State Code (${payload.SellerDtls.Stcd}) does not match first 2 digits of GSTIN.`,
    );
  }

  // 2. Buyer validation
  const buyerGstinCheck = validateGstin(payload.BuyerDtls.Gstin);
  if (!buyerGstinCheck.valid) {
    errors.push(
      `Invalid Buyer GSTIN (${payload.BuyerDtls.Gstin}): checksum failed.`,
    );
  }
  if (!/^\d{6}$/.test(String(payload.BuyerDtls.Pin))) {
    errors.push(`Invalid Buyer PIN code: must be exactly 6 digits.`);
  }

  // 3. Document Date validation
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(payload.DocDtls.Dt)) {
    errors.push(`Document Date must be in DD/MM/YYYY format.`);
  }

  // 4. Line items validation
  if (!payload.ItemList || payload.ItemList.length === 0) {
    errors.push(`At least one line item is required.`);
  }

  for (let i = 0; i < payload.ItemList.length; i++) {
    const item = payload.ItemList[i]!;
    if (!/^\d{4,8}$/.test(item.HsnCd)) {
      errors.push(
        `Line #${item.SlNo}: HSN code '${item.HsnCd}' must be 4, 6, or 8 digits.`,
      );
    }
    if (item.UnitPrice <= 0) {
      errors.push(`Line #${item.SlNo}: Unit price must be greater than zero.`);
    }
  }

  // 5. Value Reconciliation check
  const calculatedTaxable = payload.ItemList.reduce(
    (acc, it) => acc.plus(it.AssAmt),
    D(0),
  );
  if (calculatedTaxable.minus(payload.ValDtls.AssVal).abs().gt("0.05")) {
    errors.push(
      `Sum of line item taxable amounts (₹${calculatedTaxable}) does not match ValDtls.AssVal (₹${payload.ValDtls.AssVal}).`,
    );
  }

  const calculatedTotal = D(payload.ValDtls.AssVal)
    .plus(payload.ValDtls.CgstVal)
    .plus(payload.ValDtls.SgstVal)
    .plus(payload.ValDtls.IgstVal)
    .plus(payload.ValDtls.CesVal)
    .plus(payload.ValDtls.RndOffAmt);

  if (calculatedTotal.minus(payload.ValDtls.TotInvVal).abs().gt("1.0")) {
    errors.push(
      `Calculated grand total (₹${formatMoney(calculatedTotal)}) deviates from TotInvVal (₹${payload.ValDtls.TotInvVal}).`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Maps known NIC / IRP error codes to actionable plain-language explanations.
 */
export const NIC_ERROR_MAPPINGS: Record<string, string> = {
  "2150":
    "Duplicate IRN: An invoice with this number has already been registered on the IRP for this financial year.",
  "2180":
    "Invalid HSN Code: HSN code must be at least 6 digits for businesses with turnover > ₹5 Crore.",
  "2245":
    "Inactive Recipient GSTIN: The buyer's GSTIN is cancelled or suspended on the GST Portal.",
  "2174":
    "Invalid PIN Code: The PIN code provided does not exist in the Postal Index master.",
  "2281":
    "Distance Exceeded: Pin-to-pin distance exceeds standard route limits by more than 10%.",
  "2301":
    "24-Hour Cancellation Expired: Under Rule 48(4), an IRN cannot be canceled on the portal after 24 hours. Issue a Credit Note instead.",
};
