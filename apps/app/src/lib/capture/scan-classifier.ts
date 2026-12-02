/**
 * Pure cross-environment (browser + Node) scan payload classifier & deterministic
 * barcode intelligence for Coridawn Mobile Companion & Desktop Smart Scan.
 */

export type BarcodeFormatLabel =
  "ISBN-13" | "EAN-13" | "EAN-8" | "UPC-A" | "SKU / Code-128";

export type ScanClass =
  | "pairing_qr"
  | "einvoice_qr"
  | "upi_qr"
  | "gstin"
  | "barcode"
  | "url"
  | "unknown";

export interface UpiQrParsed {
  pa: string;
  pn: string | null;
  am: string | null;
  tn: string | null;
  tr: string | null;
  cu: string;
}

export interface DeterministicBarcodeSuggestion {
  suggestedNamePrefix: string | null;
  suggestedCategory: string | null;
  suggestedHsn: string | null;
  suggestedGstRate: string | null;
  suggestedUnit: string;
  countryHint: string | null;
  reason: string;
  isDeterministic: boolean;
}

export interface ClientEinvoicePreview {
  irn: string | null;
  sellerGstin: string | null;
  buyerGstin: string | null;
  docNo: string | null;
  docDateRaw: string | null;
  totalValue: string | null;
  mainHsnCode: string | null;
  itemCount: number | null;
}

export interface ClientScanClassification {
  scanClass: ScanClass;
  formatLabel: string;
  normalizedValue: string;
  barcodeFormat?: BarcodeFormatLabel;
  gstin?: string;
  upi?: UpiQrParsed;
  einvoicePreview?: ClientEinvoicePreview;
  deterministic?: DeterministicBarcodeSuggestion;
}

const PAIRING_PATH_REGEX = /^\/s(?:\/[A-Za-z0-9_-]+)?\/?$/;
const GSTIN_FORMAT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/**
 * Self-scan guard: detects Coridawn Mobile Companion `/s` or `/s/<token>` URLs
 * and deep-links so the phone never scans its own pairing QR back to desktop.
 */
export function isCoridawnPairingUrl(rawValue: string): boolean {
  const trimmed = rawValue.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("coridawn://") ||
    lower.startsWith("coridawn-bridge://")
  ) {
    return lower.includes("/s") || lower.includes("pair");
  }
  if (PAIRING_PATH_REGEX.test(trimmed.split("?")[0] ?? "")) {
    return true;
  }
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const isLikelyCoridawnHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".coridawn.com") ||
      host === "coridawn.com" ||
      host.endsWith(".vercel.app");
    if (isLikelyCoridawnHost && PAIRING_PATH_REGEX.test(url.pathname)) {
      return true;
    }
    if (/^\/s\/[A-Za-z0-9_-]{8,}$/.test(url.pathname)) {
      return true;
    }
  } catch {
    // Not a full URL
  }
  return false;
}

export function detectBarcodeFormat(rawCode: string): BarcodeFormatLabel {
  const trimmed = rawCode.trim();
  if (/^\d{13}$/.test(trimmed)) {
    if (trimmed.startsWith("978") || trimmed.startsWith("979")) {
      return "ISBN-13";
    }
    return "EAN-13";
  }
  if (/^\d{12}$/.test(trimmed)) return "UPC-A";
  if (/^\d{8}$/.test(trimmed)) return "EAN-8";
  return "SKU / Code-128";
}

export function parseUpiUri(rawValue: string): UpiQrParsed | null {
  const trimmed = rawValue.trim();
  if (!/^upi:\/\/pay\b/i.test(trimmed)) return null;
  try {
    const normalized = trimmed.replace(
      /^upi:\/\/pay\b/i,
      "https://upi.local/pay",
    );
    const url = new URL(normalized);
    const pa = url.searchParams.get("pa")?.trim() ?? "";
    if (!pa || !pa.includes("@") || /\s/.test(pa)) return null;
    const amRaw = url.searchParams.get("am")?.trim() ?? "";
    const am = /^\d+(?:\.\d{1,2})?$/.test(amRaw) ? amRaw : null;
    return {
      pa,
      pn: url.searchParams.get("pn")?.trim() || null,
      am,
      tn: url.searchParams.get("tn")?.trim() || null,
      tr: url.searchParams.get("tr")?.trim() || null,
      cu: url.searchParams.get("cu")?.trim().toUpperCase() || "INR",
    };
  } catch {
    return null;
  }
}

export function looksLikeIndianGstin(rawValue: string): string | null {
  const candidate = rawValue.trim().toUpperCase();
  if (GSTIN_FORMAT_REGEX.test(candidate)) return candidate;
  // Some GST QR codes carry GSTIN inside key=value query params or label text
  const embedded = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/.exec(
    candidate,
  );
  return embedded?.[1] ?? null;
}

function decodeBase64UrlClient(segment: string): string | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  try {
    const paddedLength = segment.length + ((4 - (segment.length % 4)) % 4);
    const base64 = segment
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(paddedLength, "=");
    if (typeof Buffer !== "undefined") {
      return Buffer.from(base64, "base64").toString("utf8");
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function decodeEinvoiceJwtPayloadClient(
  rawValue: string,
): ClientEinvoicePreview | null {
  const trimmed = rawValue.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3) return null;
  const payloadText = decodeBase64UrlClient(parts[1] ?? "");
  if (!payloadText) return null;
  try {
    const outer = JSON.parse(payloadText) as {
      data?: string | Record<string, unknown>;
      Irn?: string;
      SellerGstin?: string;
    };
    const innerRaw =
      typeof outer.data === "string"
        ? (JSON.parse(outer.data) as Record<string, unknown>)
        : outer.data && typeof outer.data === "object"
          ? outer.data
          : (outer as Record<string, unknown>);
    const irn = typeof innerRaw.Irn === "string" ? innerRaw.Irn : null;
    const sellerGstin =
      typeof innerRaw.SellerGstin === "string" ? innerRaw.SellerGstin : null;
    const docNo = typeof innerRaw.DocNo === "string" ? innerRaw.DocNo : null;
    if (!irn && !sellerGstin && !docNo) return null;
    return {
      irn,
      sellerGstin,
      buyerGstin:
        typeof innerRaw.BuyerGstin === "string" ? innerRaw.BuyerGstin : null,
      docNo,
      docDateRaw: typeof innerRaw.DocDt === "string" ? innerRaw.DocDt : null,
      totalValue:
        innerRaw.TotInvVal !== undefined && innerRaw.TotInvVal !== null
          ? String(innerRaw.TotInvVal)
          : null,
      mainHsnCode:
        typeof innerRaw.MainHsnCode === "string" ? innerRaw.MainHsnCode : null,
      itemCount: typeof innerRaw.ItemCnt === "number" ? innerRaw.ItemCnt : null,
    };
  } catch {
    return null;
  }
}

export function inferDeterministicBarcodeSuggestion(
  code: string,
  format: BarcodeFormatLabel,
): DeterministicBarcodeSuggestion {
  const trimmed = code.trim();
  if (format === "ISBN-13") {
    const isIndiaPublisher =
      trimmed.startsWith("97881") || trimmed.startsWith("97893");
    return {
      suggestedNamePrefix: "Book",
      suggestedCategory: "Books & Publications",
      suggestedHsn: "4901",
      suggestedGstRate: "0",
      suggestedUnit: "PCS",
      countryHint: isIndiaPublisher ? "ISBN India" : "ISBN International",
      reason: isIndiaPublisher
        ? "ISBN-13 (India publisher prefix) · Books & Publications · HSN 4901 (0% GST)"
        : "ISBN-13 · Books & Publications · HSN 4901 (0% GST)",
      isDeterministic: true,
    };
  }

  if (format === "EAN-13" && trimmed.startsWith("977")) {
    return {
      suggestedNamePrefix: "Publication",
      suggestedCategory: "Periodicals & Journals",
      suggestedHsn: "4902",
      suggestedGstRate: "0",
      suggestedUnit: "PCS",
      countryHint: "ISSN Periodical",
      reason: "ISSN-13 periodical barcode · HSN 4902 (0% GST)",
      isDeterministic: true,
    };
  }

  if (format === "EAN-13" && trimmed.startsWith("890")) {
    return {
      suggestedNamePrefix: null,
      suggestedCategory: null,
      suggestedHsn: null,
      suggestedGstRate: null,
      suggestedUnit: "PCS",
      countryHint: "India GS1 (890)",
      reason: "Indian GS1 retail barcode (prefix 890)",
      isDeterministic: false,
    };
  }

  return {
    suggestedNamePrefix: null,
    suggestedCategory: null,
    suggestedHsn: null,
    suggestedGstRate: null,
    suggestedUnit: "PCS",
    countryHint: null,
    reason: `Standard ${format} product identifier`,
    isDeterministic: false,
  };
}

export function classifyScanPayload(
  rawValue: string,
  kindHint?: "barcode" | "qr",
): ClientScanClassification {
  const normalizedValue = rawValue.trim();
  if (!normalizedValue) {
    return {
      scanClass: "unknown",
      formatLabel: "Empty scan",
      normalizedValue: "",
    };
  }

  if (isCoridawnPairingUrl(normalizedValue)) {
    return {
      scanClass: "pairing_qr",
      formatLabel: "Coridawn Pairing QR",
      normalizedValue,
    };
  }

  const einvoice = decodeEinvoiceJwtPayloadClient(normalizedValue);
  if (einvoice) {
    return {
      scanClass: "einvoice_qr",
      formatLabel: "NIC GST e-Invoice QR",
      normalizedValue,
      einvoicePreview: einvoice,
    };
  }

  const upi = parseUpiUri(normalizedValue);
  if (upi) {
    return {
      scanClass: "upi_qr",
      formatLabel: "UPI Payment QR",
      normalizedValue,
      upi,
    };
  }

  const gstin = looksLikeIndianGstin(normalizedValue);
  if (gstin && (normalizedValue.toUpperCase() === gstin || kindHint === "qr")) {
    return {
      scanClass: "gstin",
      formatLabel: "Indian GSTIN",
      normalizedValue: gstin,
      gstin,
    };
  }

  if (/^https?:\/\//i.test(normalizedValue)) {
    return {
      scanClass: "url",
      formatLabel: "Web QR Link",
      normalizedValue,
    };
  }

  if (kindHint !== "qr" || /^[A-Za-z0-9._:/-]{4,64}$/.test(normalizedValue)) {
    const barcodeFormat = detectBarcodeFormat(normalizedValue);
    return {
      scanClass: "barcode",
      formatLabel: barcodeFormat,
      normalizedValue,
      barcodeFormat,
      deterministic: inferDeterministicBarcodeSuggestion(
        normalizedValue,
        barcodeFormat,
      ),
    };
  }

  return {
    scanClass: "unknown",
    formatLabel: kindHint === "qr" ? "QR Code" : "Barcode",
    normalizedValue,
  };
}

/**
 * Pure delivery-side helper for companion upload & barcode mode selection.
 */
export function isQrLikePayload(rawValue: string): boolean {
  const c = classifyScanPayload(rawValue);
  return (
    c.scanClass === "einvoice_qr" ||
    c.scanClass === "upi_qr" ||
    c.scanClass === "url" ||
    c.scanClass === "pairing_qr"
  );
}
