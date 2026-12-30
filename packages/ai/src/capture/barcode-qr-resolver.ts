import { z } from "zod";
import {
  formatMoney,
  MoneyDecimal,
  toDecimal,
  tryParseDecimal,
} from "../decimal-money";

/**
 * P7-01 — Adaptive Barcode / QR Resolver (Tier 0, ₹0 LLM) + Habit-Based Action Ranker
 *
 * Strictly zero external LLM calls and zero JS float arithmetic on scores/money.
 */

export const GSTIN_FORMAT_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const GSTIN_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Validates a 15-character Indian GSTIN using the official Mod-36 checksum
 * algorithm. Returns `{ formatValid, checksumValid, stateCode }`.
 */
export function validateGstinBasic(raw: string): {
  gstin: string;
  formatValid: boolean;
  checksumValid: boolean;
  stateCode: string | null;
} {
  const gstin = raw.trim().toUpperCase();
  const formatValid = GSTIN_FORMAT_RE.test(gstin);
  if (!formatValid) {
    return { gstin, formatValid: false, checksumValid: false, stateCode: null };
  }

  let factor = 1;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARSET.indexOf(gstin[i]!);
    if (codePoint < 0) {
      return {
        gstin,
        formatValid: true,
        checksumValid: false,
        stateCode: gstin.slice(0, 2),
      };
    }
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
    factor = factor === 1 ? 2 : 1;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  const expectedChar = GSTIN_CHARSET[checkCodePoint];
  return {
    gstin,
    formatValid: true,
    checksumValid: gstin[14] === expectedChar,
    stateCode: gstin.slice(0, 2),
  };
}

/**
 * Validates GS1 check digit for EAN-8, EAN-13, and UPC-A barcodes.
 */
export function validateGs1CheckDigit(digits: string): boolean {
  if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  const actualCheck = parseInt(digits.slice(-1), 10);
  let sum = 0;
  // Weight 3 alternating from rightmost body digit
  for (let i = body.length - 1, pos = 0; i >= 0; i--, pos++) {
    const d = parseInt(body[i]!, 10);
    sum += pos % 2 === 0 ? d * 3 : d;
  }
  const expectedCheck = (10 - (sum % 10)) % 10;
  return actualCheck === expectedCheck;
}

export interface GstQrPayload {
  sellerGstin: string | null;
  sellerGstinValid: boolean;
  buyerGstin: string | null;
  buyerGstinValid: boolean;
  docNo: string | null;
  docType: string | null;
  docDate: string | null;
  totalInvoiceValue: string | null;
  itemCount: number | null;
  mainHsnCode: string | null;
  irn: string | null;
  irnDate: string | null;
  sourceFormat: "json" | "jwt_unverified" | "pipe";
}

export interface UpiQrPayload {
  payeeVpa: string;
  payeeName: string | null;
  amount: string | null;
  currency: string;
  transactionNote: string | null;
  transactionRef: string | null;
  merchantCode: string | null;
}

export interface BarcodePayload {
  symbology: "EAN-13" | "EAN-8" | "UPC-A";
  code: string;
  checkDigitValid: boolean;
}

export interface SkuPayload {
  sku: string;
  normalizedSku: string;
}

export type CaptureResolutionKind =
  "gst_qr" | "upi_qr" | "barcode" | "sku" | "unknown";

export interface CaptureResolutionResult {
  kind: CaptureResolutionKind;
  tier: 0;
  llmCostInr: "0.00";
  rawInput: string;
  confidence: string;
  requiresApproval: true;
  gstQr?: GstQrPayload;
  upiQr?: UpiQrPayload;
  barcode?: BarcodePayload;
  sku?: SkuPayload;
  warnings: string[];
  suggestedActions: Array<{
    actionId: string;
    label: string;
    route: string;
  }>;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const normalized = segment.replaceAll("-", "+").replaceAll("_", "/");
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLen);
    const decoded = Buffer.from(padded, "base64").toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function extractGstFields(
  obj: Record<string, unknown>,
  sourceFormat: GstQrPayload["sourceFormat"],
): GstQrPayload | null {
  // Handle nested `data` string inside IRP JWT payload (NIC e-Invoice spec)
  let record: Record<string, unknown> = obj;
  if (typeof obj.data === "string") {
    try {
      const inner: unknown = JSON.parse(obj.data);
      if (inner && typeof inner === "object" && !Array.isArray(inner)) {
        record = inner as Record<string, unknown>;
      }
    } catch {
      // ignore nested parse error
    }
  }

  const getStr = (...keys: string[]): string | null => {
    for (const k of keys) {
      const v = record[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number") return String(v);
    }
    return null;
  };

  const sellerGstin = getStr("SellerGstin", "sellerGstin", "sgstin");
  const buyerGstin = getStr("BuyerGstin", "buyerGstin", "bgstin");
  const irn = getStr("Irn", "irn");
  const docNo = getStr("DocNo", "docNo", "invNo");
  const docType = getStr("DocTyp", "docType");
  const docDate = getStr("DocDt", "docDate");
  const rawVal = getStr("TotInvVal", "totInvVal", "totalInvoiceValue");
  const rawCnt = getStr("ItemCnt", "itemCnt");
  const mainHsnCode = getStr("MainHsnCode", "mainHsnCode", "hsn");
  const irnDate = getStr("IrnDt", "irnDate");

  const hasGstSignal = Boolean(
    sellerGstin || buyerGstin || irn || (docNo && rawVal && mainHsnCode),
  );
  if (!hasGstSignal) return null;

  const parsedVal = tryParseDecimal(rawVal);
  const parsedCnt =
    rawCnt && /^\d+$/.test(rawCnt) ? parseInt(rawCnt, 10) : null;

  const sellerCheck = sellerGstin ? validateGstinBasic(sellerGstin) : null;
  const buyerCheck = buyerGstin ? validateGstinBasic(buyerGstin) : null;

  return {
    sellerGstin: sellerCheck?.gstin ?? null,
    sellerGstinValid: Boolean(
      sellerCheck?.formatValid && sellerCheck?.checksumValid,
    ),
    buyerGstin: buyerCheck?.gstin ?? null,
    buyerGstinValid: Boolean(
      buyerCheck?.formatValid && buyerCheck?.checksumValid,
    ),
    docNo,
    docType,
    docDate,
    totalInvoiceValue: parsedVal ? formatMoney(parsedVal, 2) : null,
    itemCount: parsedCnt,
    mainHsnCode,
    irn,
    irnDate,
    sourceFormat,
  };
}

function tryParseGstQr(raw: string): GstQrPayload | null {
  const trimmed = raw.trim();

  // 1. Direct JSON object
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return extractGstFields(parsed as Record<string, unknown>, "json");
      }
    } catch {
      return null;
    }
  }

  // 2. Signed e-Invoice JWT payload (decode payload segment offline; signature NOT verified offline)
  const jwtParts = trimmed.split(".");
  if (
    jwtParts.length === 3 &&
    jwtParts[1] &&
    /^[A-Za-z0-9_-]+$/.test(jwtParts[1])
  ) {
    const payloadObj = decodeBase64UrlJson(jwtParts[1]);
    if (payloadObj) {
      return extractGstFields(payloadObj, "jwt_unverified");
    }
  }

  // 3. Pipe-delimited GST summary QR: GSTIN|DocNo|DocDt|TotInvVal|ItemCnt|MainHsnCode|Irn
  if (trimmed.includes("|")) {
    const parts = trimmed.split("|").map((p) => p.trim());
    if (
      parts.length >= 4 &&
      GSTIN_FORMAT_RE.test((parts[0] ?? "").toUpperCase())
    ) {
      const sellerCheck = validateGstinBasic(parts[0]!);
      const parsedVal = tryParseDecimal(parts[3] ?? null);
      const parsedCnt =
        parts[4] && /^\d+$/.test(parts[4]) ? parseInt(parts[4], 10) : null;
      return {
        sellerGstin: sellerCheck.gstin,
        sellerGstinValid: sellerCheck.formatValid && sellerCheck.checksumValid,
        buyerGstin: null,
        buyerGstinValid: false,
        docNo: parts[1] || null,
        docType: null,
        docDate: parts[2] || null,
        totalInvoiceValue: parsedVal ? formatMoney(parsedVal, 2) : null,
        itemCount: parsedCnt,
        mainHsnCode: parts[5] || null,
        irn: parts[6] || null,
        irnDate: null,
        sourceFormat: "pipe",
      };
    }
  }

  return null;
}

function tryParseUpiQr(raw: string): UpiQrPayload | null {
  const trimmed = raw.trim();
  if (!/^upi:\/\/pay\?/i.test(trimmed)) return null;

  try {
    const url = new URL(trimmed);
    const pa = url.searchParams.get("pa")?.trim();
    if (!pa || !pa.includes("@")) return null;

    const rawAmount = url.searchParams.get("am")?.trim() ?? null;
    const decAmount = tryParseDecimal(rawAmount);
    if (decAmount && decAmount.lt("0")) return null;

    return {
      payeeVpa: pa,
      payeeName: url.searchParams.get("pn")?.trim() || null,
      amount: decAmount ? formatMoney(decAmount, 2) : null,
      currency: (url.searchParams.get("cu")?.trim() || "INR").toUpperCase(),
      transactionNote: url.searchParams.get("tn")?.trim() || null,
      transactionRef: url.searchParams.get("tr")?.trim() || null,
      merchantCode: url.searchParams.get("mc")?.trim() || null,
    };
  } catch {
    return null;
  }
}

const SKU_PATTERN = /^(?:SKU[-_:]|ITEM[-_:])?[A-Z0-9][A-Z0-9._-]{2,31}$/i;

/**
 * Deterministic Tier-0 (₹0 LLM) resolver for scanned barcodes, SKU codes,
 * GST e-Invoice QRs, and UPI payment QRs.
 */
export function resolveBarcodeOrQr(rawInput: string): CaptureResolutionResult {
  const clean = rawInput.trim();
  const warnings: string[] = [];

  if (!clean) {
    return {
      kind: "unknown",
      tier: 0,
      llmCostInr: "0.00",
      rawInput,
      confidence: "0.00",
      requiresApproval: true,
      warnings: ["Empty scan input."],
      suggestedActions: [],
    };
  }

  // 1. UPI QR
  const upi = tryParseUpiQr(clean);
  if (upi) {
    return {
      kind: "upi_qr",
      tier: 0,
      llmCostInr: "0.00",
      rawInput: clean,
      confidence: "0.98",
      requiresApproval: true,
      upiQr: upi,
      warnings,
      suggestedActions: [
        {
          actionId: "create_payment_draft_from_upi",
          label: "Draft Payment Voucher",
          route: "/vouchers/new?flow=money-out",
        },
        {
          actionId: "match_open_payable",
          label: "Match Open Vendor Bill",
          route: "/payables",
        },
      ],
    };
  }

  // 2. GST e-Invoice QR (JSON, pipe-delimited, or unverified JWT payload)
  const gst = tryParseGstQr(clean);
  if (gst) {
    if (gst.sourceFormat === "jwt_unverified") {
      warnings.push(
        "QR JWT signature was not cryptographically verified offline; confirm against IRP/portal before posting.",
      );
    }
    if (gst.sellerGstin && !gst.sellerGstinValid) {
      warnings.push(
        `Seller GSTIN ${gst.sellerGstin} failed Mod-36 checksum validation.`,
      );
    }
    if (gst.buyerGstin && !gst.buyerGstinValid) {
      warnings.push(
        `Buyer GSTIN ${gst.buyerGstin} failed Mod-36 checksum validation.`,
      );
    }
    return {
      kind: "gst_qr",
      tier: 0,
      llmCostInr: "0.00",
      rawInput: clean,
      confidence: gst.sellerGstinValid ? "0.96" : "0.78",
      requiresApproval: true,
      gstQr: gst,
      warnings,
      suggestedActions: [
        {
          actionId: "draft_purchase_from_gst_qr",
          label: "Draft Purchase Bill",
          route: "/vouchers/new?flow=purchase",
        },
        {
          actionId: "verify_party_gstin",
          label: "Check Party & GSTIN",
          route: "/parties",
        },
      ],
    };
  }

  // 3. GS1 Numeric Barcodes (EAN-13, EAN-8, UPC-A)
  if (
    /^\d+$/.test(clean) &&
    (clean.length === 8 || clean.length === 12 || clean.length === 13)
  ) {
    const symbology: BarcodePayload["symbology"] =
      clean.length === 13 ? "EAN-13" : clean.length === 8 ? "EAN-8" : "UPC-A";
    const checkDigitValid = validateGs1CheckDigit(clean);
    if (!checkDigitValid) {
      warnings.push(`${symbology} check digit validation failed for ${clean}.`);
    }
    return {
      kind: "barcode",
      tier: 0,
      llmCostInr: "0.00",
      rawInput: clean,
      confidence: checkDigitValid ? "0.99" : "0.60",
      requiresApproval: true,
      barcode: { symbology, code: clean, checkDigitValid },
      warnings,
      suggestedActions: [
        {
          actionId: "lookup_item_by_barcode",
          label: "Add Item to Bill",
          route: "/vouchers/new?flow=sale",
        },
        {
          actionId: "adjust_stock_by_barcode",
          label: "Record Stock Count",
          route: "/inventory",
        },
      ],
    };
  }

  // 4. Internal SKU / Item code
  if (SKU_PATTERN.test(clean) && !/\s/.test(clean)) {
    const normalizedSku = clean
      .toUpperCase()
      .replace(/^(?:SKU|ITEM)[-_:]?/, "");
    return {
      kind: "sku",
      tier: 0,
      llmCostInr: "0.00",
      rawInput: clean,
      confidence: "0.85",
      requiresApproval: true,
      sku: { sku: clean, normalizedSku },
      warnings,
      suggestedActions: [
        {
          actionId: "lookup_item_by_sku",
          label: "Lookup Stock Item",
          route: "/inventory",
        },
        {
          actionId: "draft_po_for_sku",
          label: "Draft Purchase Order",
          route: "/procurement/po/new",
        },
      ],
    };
  }

  return {
    kind: "unknown",
    tier: 0,
    llmCostInr: "0.00",
    rawInput: clean,
    confidence: "0.00",
    requiresApproval: true,
    warnings: [
      "Unrecognized barcode or QR format. Escalate to Tier 1/2 Smart Capture.",
    ],
    suggestedActions: [
      {
        actionId: "escalate_smart_capture",
        label: "Send to Paper-to-Books",
        route: "/capture",
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Habit-Based Adaptive Action Ranker
// Scores actions by (role, contextRoute, frequency, recency) using Decimal.js
// ---------------------------------------------------------------------------

export const erpPersonaRoleSchema = z.enum([
  "billing_clerk",
  "warehouse_staff",
  "accountant",
  "founder",
  "member",
]);

export type ErpPersonaRole = z.infer<typeof erpPersonaRoleSchema>;

export interface AdaptiveActionDefinition {
  actionId: string;
  label: string;
  route: string;
  /** Route prefixes where this action is most contextually relevant */
  contextRoutes: string[];
  /** Role affinity priors (0.00 to 1.00 as decimal strings) */
  roleAffinities: Partial<Record<ErpPersonaRole, string>>;
}

export interface ActionUsageStat {
  actionId: string;
  contextRoute: string;
  usageCount: number;
  /** Hours elapsed since last use (non-negative integer or decimal string) */
  hoursSinceLastUse: string | number;
  pinned?: boolean;
}

export interface RankedAdaptiveAction {
  actionId: string;
  label: string;
  route: string;
  score: string;
  breakdown: {
    roleScore: string;
    contextScore: string;
    frequencyScore: string;
    recencyScore: string;
    pinnedBoost: string;
  };
  reason: string;
}

export interface RankActionsInput {
  role: ErpPersonaRole;
  contextRoute: string;
  actions: AdaptiveActionDefinition[];
  usageStats: ActionUsageStat[];
  limit?: number;
}

function normalizeRoute(route: string): string {
  const trimmed = route.trim().toLowerCase();
  if (!trimmed || trimmed === "/") return "/";
  return trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
}

function computeRecencyScore(
  hoursSinceLastUse: string | number | null,
): string {
  if (hoursSinceLastUse == null) return "0.0000";
  const hours = toDecimal(hoursSinceLastUse);
  if (hours.lt("0")) return "1.0000";
  // Smooth rational decay: 1 / (1 + hours / 24) — monotonic, zero Math.exp float math
  const denom = new MoneyDecimal("1").plus(hours.div("24"));
  return formatMoney(new MoneyDecimal("1").div(denom), 4);
}

function computeFrequencyScore(count: number): string {
  if (count <= 0) return "0.0000";
  const c = new MoneyDecimal(count);
  // Saturating frequency curve: c / (c + 5)
  return formatMoney(c.div(c.plus("5")), 4);
}

/**
 * Ranks available actions for a user's `(role, contextRoute, frequency, recency)`
 * using strictly deterministic Decimal.js arithmetic.
 */
export function rankAdaptiveActions(
  input: RankActionsInput,
): RankedAdaptiveAction[] {
  const currentRoute = normalizeRoute(input.contextRoute);

  const statsByAction = new Map<string, ActionUsageStat>();
  for (const stat of input.usageStats) {
    const statRoute = normalizeRoute(stat.contextRoute);
    const existing = statsByAction.get(stat.actionId);
    // Prefer exact-route usage stat; otherwise aggregate count and keep freshest recency
    if (!existing) {
      statsByAction.set(stat.actionId, stat);
    } else if (
      statRoute === currentRoute &&
      normalizeRoute(existing.contextRoute) !== currentRoute
    ) {
      statsByAction.set(stat.actionId, stat);
    } else if (
      statRoute === currentRoute ||
      normalizeRoute(existing.contextRoute) !== currentRoute
    ) {
      const mergedCount = existing.usageCount + stat.usageCount;
      const existingHours = toDecimal(existing.hoursSinceLastUse);
      const nextHours = toDecimal(stat.hoursSinceLastUse);
      statsByAction.set(stat.actionId, {
        actionId: stat.actionId,
        contextRoute:
          statRoute === currentRoute ? currentRoute : existing.contextRoute,
        usageCount: mergedCount,
        hoursSinceLastUse: existingHours.lte(nextHours)
          ? existing.hoursSinceLastUse
          : stat.hoursSinceLastUse,
        pinned: Boolean(existing.pinned || stat.pinned),
      });
    }
  }

  // Weights sum to 1.00 (plus optional 0.25 pinned boost)
  const W_ROLE = new MoneyDecimal("0.30");
  const W_CONTEXT = new MoneyDecimal("0.25");
  const W_FREQ = new MoneyDecimal("0.25");
  const W_RECENCY = new MoneyDecimal("0.20");
  const PINNED_BOOST = new MoneyDecimal("0.25");

  const ranked = input.actions.map<RankedAdaptiveAction>((action) => {
    const roleAffinity = toDecimal(action.roleAffinities[input.role] ?? "0.20");
    const matchesContext = action.contextRoutes.some((r) => {
      const nr = normalizeRoute(r);
      return (
        nr === "*" ||
        nr === currentRoute ||
        (nr !== "/" && currentRoute.startsWith(nr))
      );
    });
    const contextAffinity = matchesContext
      ? new MoneyDecimal("1.0000")
      : new MoneyDecimal("0.1500");

    const stat = statsByAction.get(action.actionId);
    const freqStr = computeFrequencyScore(stat?.usageCount ?? 0);
    const recencyStr = computeRecencyScore(stat?.hoursSinceLastUse ?? null);
    const pinnedDec = stat?.pinned ? PINNED_BOOST : new MoneyDecimal("0");

    const total = roleAffinity
      .times(W_ROLE)
      .plus(contextAffinity.times(W_CONTEXT))
      .plus(new MoneyDecimal(freqStr).times(W_FREQ))
      .plus(new MoneyDecimal(recencyStr).times(W_RECENCY))
      .plus(pinnedDec);

    const reasons: string[] = [];
    if (stat?.pinned) reasons.push("Pinned");
    if (matchesContext) reasons.push(`Fits ${currentRoute}`);
    if (roleAffinity.gte("0.70"))
      reasons.push(`Top for ${input.role.replaceAll("_", " ")}`);
    if ((stat?.usageCount ?? 0) >= 3) reasons.push(`Used ${stat?.usageCount}x`);

    return {
      actionId: action.actionId,
      label: action.label,
      route: action.route,
      score: formatMoney(total, 4),
      breakdown: {
        roleScore: formatMoney(roleAffinity, 4),
        contextScore: formatMoney(contextAffinity, 4),
        frequencyScore: freqStr,
        recencyScore: recencyStr,
        pinnedBoost: formatMoney(pinnedDec, 4),
      },
      reason: reasons.length > 0 ? reasons.join(" · ") : "Recommended action",
    };
  });

  ranked.sort((a, b) => {
    const diff = new MoneyDecimal(b.score).minus(new MoneyDecimal(a.score));
    if (!diff.isZero()) return diff.gt("0") ? 1 : -1;
    return a.actionId.localeCompare(b.actionId);
  });

  const limit = input.limit && input.limit > 0 ? input.limit : ranked.length;
  return ranked.slice(0, limit);
}

/**
 * Default ERP action catalogue used across billing, warehouse, accounting, and founder roles.
 */
export const DEFAULT_ERP_ADAPTIVE_ACTIONS: AdaptiveActionDefinition[] = [
  {
    actionId: "new_sales_invoice",
    label: "New Tax Invoice",
    route: "/vouchers/new?flow=sale",
    contextRoutes: ["/", "/vouchers", "/sales"],
    roleAffinities: {
      billing_clerk: "1.00",
      founder: "0.75",
      accountant: "0.60",
      warehouse_staff: "0.25",
    },
  },
  {
    actionId: "scan_barcode_bill",
    label: "Scan Barcode / QR",
    route: "/capture",
    contextRoutes: ["/", "/capture", "/vouchers", "/inventory"],
    roleAffinities: {
      billing_clerk: "0.95",
      warehouse_staff: "1.00",
      founder: "0.50",
      accountant: "0.45",
    },
  },
  {
    actionId: "record_grn",
    label: "Receive Goods (GRN)",
    route: "/inventory/grn/new",
    contextRoutes: ["/inventory", "/procurement", "/"],
    roleAffinities: {
      warehouse_staff: "1.00",
      billing_clerk: "0.35",
      founder: "0.40",
      accountant: "0.30",
    },
  },
  {
    actionId: "stock_count_adjust",
    label: "Stock Count & Adjustment",
    route: "/inventory",
    contextRoutes: ["/inventory", "/"],
    roleAffinities: {
      warehouse_staff: "0.95",
      founder: "0.35",
      accountant: "0.50",
      billing_clerk: "0.20",
    },
  },
  {
    actionId: "capture_paper_bill",
    label: "Upload Bill / Slip",
    route: "/capture?mode=paper",
    contextRoutes: ["/", "/capture", "/purchases", "/vouchers"],
    roleAffinities: {
      billing_clerk: "0.85",
      accountant: "0.90",
      founder: "0.70",
      warehouse_staff: "0.45",
    },
  },
  {
    actionId: "review_gst_reconciliation",
    label: "Review GST Summary",
    route: "/reports/gst",
    contextRoutes: ["/reports", "/compliance", "/"],
    roleAffinities: {
      accountant: "1.00",
      founder: "0.80",
      billing_clerk: "0.25",
      warehouse_staff: "0.10",
    },
  },
  {
    actionId: "cashflow_pulse",
    label: "Cashflow & Receivables",
    route: "/reports/cashflow",
    contextRoutes: ["/", "/reports"],
    roleAffinities: {
      founder: "1.00",
      accountant: "0.80",
      billing_clerk: "0.30",
      warehouse_staff: "0.10",
    },
  },
  {
    actionId: "msme_due_queue",
    label: "MSME 43B(h) Due Watch",
    route: "/payables?filter=msme",
    contextRoutes: ["/payables", "/reports", "/"],
    roleAffinities: {
      founder: "0.85",
      accountant: "0.95",
      billing_clerk: "0.30",
      warehouse_staff: "0.10",
    },
  },
];
