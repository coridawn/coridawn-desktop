import Decimal from "decimal.js";
import {
  getScoutModelConfig,
  getVertexAccessToken,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "@coridawn/ai/server";
import { formatMoney } from "@coridawn/contracts/money";

export interface DocumentAiEntity {
  type?: string;
  mentionText?: string;
  normalizedValue?: {
    text?: string;
    moneyValue?: { units?: string | number; nanos?: number };
    dateValue?: { year?: number; month?: number; day?: number };
  };
  confidence?: number;
}

export interface DocumentAiMappedDraft {
  supplierName?: string | null;
  supplierGstin?: string | null;
  buyerGstin?: string | null;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  taxableValue?: string | null;
  cgstAmount?: string | null;
  sgstAmount?: string | null;
  igstAmount?: string | null;
  totalAmount?: string | null;
}

function parseMoneyDecimal(raw: string | undefined | null): Decimal | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.-]/g, "").trim();
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  try {
    return new Decimal(cleaned);
  } catch {
    return null;
  }
}

function normalizeIsoDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(trimmed);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
}

function entityMoneyDecimal(entity: DocumentAiEntity): Decimal | null {
  const mv = entity.normalizedValue?.moneyValue;
  if (mv && (mv.units !== undefined || mv.nanos !== undefined)) {
    try {
      const units = new Decimal(String(mv.units ?? "0"));
      const nanos = new Decimal(String(mv.nanos ?? 0)).div("1000000000");
      return units.plus(nanos);
    } catch {
      return null;
    }
  }
  return parseMoneyDecimal(entity.normalizedValue?.text ?? entity.mentionText);
}

function entityDate(entity: DocumentAiEntity): string | null {
  const dv = entity.normalizedValue?.dateValue;
  if (dv?.year && dv.month && dv.day) {
    const iso = `${String(dv.year).padStart(4, "0")}-${String(dv.month).padStart(2, "0")}-${String(dv.day).padStart(2, "0")}`;
    return normalizeIsoDate(iso);
  }
  return normalizeIsoDate(entity.normalizedValue?.text ?? entity.mentionText);
}

/**
 * Pure mapper converting Google Cloud Document AI Invoice Parser entities
 * into Coridawn capture draft fields using Decimal.js money arithmetic.
 */
export function mapDocumentAiEntitiesToDraft(
  entities: DocumentAiEntity[],
): DocumentAiMappedDraft {
  const draft: DocumentAiMappedDraft = {};
  let cgstSum = new Decimal(0);
  let sgstSum = new Decimal(0);
  let igstSum = new Decimal(0);
  let totalTaxFallback: Decimal | null = null;

  for (const ent of entities) {
    const t = (ent.type ?? "").toLowerCase();
    const hasNormalized = Boolean(
      ent.normalizedValue?.text ||
      ent.normalizedValue?.moneyValue ||
      ent.normalizedValue?.dateValue,
    );
    const raw = (ent.normalizedValue?.text ?? ent.mentionText ?? "").trim();
    if (!t || (!raw && !hasNormalized)) continue;

    if (t === "supplier_name" && !draft.supplierName && raw) {
      draft.supplierName = raw.slice(0, 200);
    } else if (
      (t === "supplier_tax_id" || t === "supplier_gstin") &&
      !draft.supplierGstin &&
      raw
    ) {
      draft.supplierGstin = raw.replace(/\s+/g, "").toUpperCase().slice(0, 20);
    } else if (
      (t === "receiver_tax_id" || t === "buyer_tax_id") &&
      !draft.buyerGstin &&
      raw
    ) {
      draft.buyerGstin = raw.replace(/\s+/g, "").toUpperCase().slice(0, 20);
    } else if (t === "invoice_id" && !draft.invoiceNumber && raw) {
      draft.invoiceNumber = raw.slice(0, 64);
    } else if (t === "invoice_date" && !draft.invoiceDate) {
      draft.invoiceDate = entityDate(ent);
    } else if (
      (t === "net_amount" || t === "subtotal") &&
      !draft.taxableValue
    ) {
      const dec = entityMoneyDecimal(ent);
      if (dec) draft.taxableValue = formatMoney(dec);
    } else if (t === "total_amount" && !draft.totalAmount) {
      const dec = entityMoneyDecimal(ent);
      if (dec) draft.totalAmount = formatMoney(dec);
    } else if (t === "total_tax_amount" || t === "tax_amount") {
      const dec = entityMoneyDecimal(ent);
      const label = (ent.mentionText ?? "").toUpperCase();
      if (dec) {
        if (label.includes("CGST")) cgstSum = cgstSum.plus(dec);
        else if (label.includes("SGST") || label.includes("UTGST")) {
          sgstSum = sgstSum.plus(dec);
        } else if (label.includes("IGST")) {
          igstSum = igstSum.plus(dec);
        } else if (!totalTaxFallback) {
          totalTaxFallback = dec;
        }
      }
    }
  }

  if (cgstSum.gt(0)) draft.cgstAmount = formatMoney(cgstSum);
  if (sgstSum.gt(0)) draft.sgstAmount = formatMoney(sgstSum);
  if (igstSum.gt(0)) draft.igstAmount = formatMoney(igstSum);
  if (
    !draft.cgstAmount &&
    !draft.sgstAmount &&
    !draft.igstAmount &&
    totalTaxFallback
  ) {
    draft.igstAmount = formatMoney(totalTaxFallback);
  }

  return draft;
}

/**
 * Parses an invoice PDF or image through Google Cloud Document AI Invoice Parser
 * when `GOOGLE_DOCUMENT_AI_PROCESSOR_ID` + Vertex service account credentials are configured.
 * Returns `null` cleanly when unconfigured so the caller seamlessly falls back to local / Gemini extraction.
 */
export async function parseInvoiceWithDocumentAi(
  bytes: Uint8Array,
  mimeType: string,
): Promise<DocumentAiMappedDraft | null> {
  const cfg = getScoutModelConfig();
  const procRes = sanitizeApiKey(
    process.env.GOOGLE_DOCUMENT_AI_PROCESSOR_ID,
    "GOOGLE_DOCUMENT_AI_PROCESSOR_ID",
  );
  if (!cfg.vertexConfigured || !procRes.value) {
    return null;
  }

  const location = (process.env.GOOGLE_DOCUMENT_AI_LOCATION ?? "us").trim();
  const token = await getVertexAccessToken();
  const endpoint = `https://${location}-documentai.googleapis.com/v1/projects/${encodeURIComponent(cfg.vertexProject)}/locations/${encodeURIComponent(location)}/processors/${encodeURIComponent(procRes.value)}:process`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
    },
    body: JSON.stringify({
      rawDocument: {
        content: Buffer.from(bytes).toString("base64"),
        mimeType,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    throw new Error(`Document AI HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    document?: { entities?: DocumentAiEntity[] };
  };
  const entities = json.document?.entities ?? [];
  if (entities.length === 0) return null;

  const mapped = mapDocumentAiEntitiesToDraft(entities);
  const hasAny = Object.values(mapped).some((v) => Boolean(v));
  return hasAny ? mapped : null;
}
