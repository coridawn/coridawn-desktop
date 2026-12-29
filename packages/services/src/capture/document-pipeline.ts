import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import jsQR from "jsqr";
import sharp from "sharp";
import { z } from "zod";
import { createMaskingVault, maskText, sanitizeApiKey } from "@coridawn/ai";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { createSql, recordAuditLogInTx, withTenantTx } from "@coridawn/db";
import {
  createDraftVoucher,
  currentIstIsoDate,
  postVoucher,
} from "@coridawn/kernel";
import {
  validateGstin,
  verifyGstEinvoiceQrWithNodeCrypto,
} from "@coridawn/tax";
import { createAiConfigStore, indiaCalendarDate } from "../ai/config";
import { sanitizeCaptureBlob } from "./blobs";
import { parseInvoiceWithDocumentAi } from "./document-ai";

const defaultSql = createSql();
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 20;
const DEFAULT_PDF_PARSE_TIMEOUT_MS = 10_000;

export const documentDraftSchema = z.object({
  voucherType: z
    .enum(["purchase", "sales", "credit_note", "debit_note"])
    .default("purchase"),
  supplierName: z.string().max(200).nullable().optional(),
  supplierGstin: z.string().max(20).nullable().optional(),
  buyerGstin: z.string().max(20).nullable().optional(),
  invoiceNumber: z.string().max(64).nullable().optional(),
  invoiceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  placeOfSupply: z.string().max(4).nullable().optional(),
  irn: z.string().max(80).nullable().optional(),
  taxableValue: z.string().default("0.00"),
  cgstAmount: z.string().default("0.00"),
  sgstAmount: z.string().default("0.00"),
  igstAmount: z.string().default("0.00"),
  cessAmount: z.string().default("0.00"),
  totalAmount: z.string().default("0.00"),
  roundOff: z.string().default("0.00"),
  isReverseCharge: z.boolean().default(false),
  narration: z.string().max(500).nullable().optional(),
});

export type DocumentDraft = z.infer<typeof documentDraftSchema>;

export interface ReconcileDocumentResult {
  draft: DocumentDraft;
  warnings: string[];
  itcRiskFlags: string[];
  computedTotal: string;
  difference: string;
  requiresTotalOverride: boolean;
  fyKey: string | null;
  supplierDupKey: string | null;
}

export class DuplicatePurchaseBillError extends Error {
  readonly code = "DUPLICATE_PURCHASE_BILL";
  readonly supplierDupKey: string;
  readonly fyKey: string;
  readonly existingVoucherId: string | null;

  constructor(
    message: string,
    supplierDupKey: string,
    fyKey: string,
    existingVoucherId: string | null,
  ) {
    super(message);
    this.name = "DuplicatePurchaseBillError";
    this.supplierDupKey = supplierDupKey;
    this.fyKey = fyKey;
    this.existingVoucherId = existingVoucherId;
  }
}

export class RoundOffOverrideRequiredError extends Error {
  readonly code = "ROUND_OFF_OVERRIDE_REQUIRED";
  readonly difference: string;

  constructor(difference: string) {
    super(
      `Bill total differs from computed lines + taxes by ₹${difference} (exceeds fixed ₹1.00 round-off tolerance). Supply a round-off override reason.`,
    );
    this.name = "RoundOffOverrideRequiredError";
    this.difference = difference;
  }
}

function toSafeDecimal(raw: string | null | undefined): Decimal {
  if (!raw) return new Decimal(0);
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === "-.") {
    return new Decimal(0);
  }
  try {
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export function normalizePurchaseInvoiceNo(
  raw: string | null | undefined,
): string {
  if (!raw) return "";
  // R8: Trim, collapse internal whitespace, and lowercase ONLY — preserve leading zeros, slashes, and hyphens.
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Computes Indian Financial Year key (`YYYY-YY`, e.g. `2025-26` or `2026-27`)
 * anchored strictly to `Asia/Kolkata` (`31 Mar 23:59 IST` vs `1 Apr 00:00 IST`).
 */
export function computeIstFyKey(dateOrTimestamp: string | Date): string {
  let isoDate: string;
  if (
    typeof dateOrTimestamp === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateOrTimestamp.trim())
  ) {
    isoDate = dateOrTimestamp.trim();
  } else {
    const d =
      typeof dateOrTimestamp === "string"
        ? new Date(dateOrTimestamp)
        : dateOrTimestamp;
    if (Number.isNaN(d.getTime())) {
      throw new Error(
        "Invalid invoice date or timestamp for IST FY calculation.",
      );
    }
    isoDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  }
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endShort}`;
}

export function normalizeAiMoneyField(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Decimal(String(raw))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toFixed(2);
  }
  if (typeof raw === "string") {
    return toSafeDecimal(raw)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toFixed(2);
  }
  return "0.00";
}

export async function extractPdfTextSafe(
  buffer: Buffer,
  options?: { maxBytes?: number; maxPages?: number; timeoutMs?: number },
): Promise<{ text: string; pages: number }> {
  const maxBytes = options?.maxBytes ?? MAX_PDF_BYTES;
  const maxPages = options?.maxPages ?? MAX_PDF_PAGES;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_PDF_PARSE_TIMEOUT_MS;

  if (buffer.byteLength > maxBytes) {
    throw new Error(
      `PDF size ${buffer.byteLength} bytes exceeds the ${maxBytes}-byte capture limit.`,
    );
  }

  const headText = buffer
    .subarray(0, Math.min(buffer.length, 65536))
    .toString("latin1");
  const fullLatin1 = buffer.toString("latin1");
  if (/\/Encrypt\b/.test(headText) || /\/Encrypt\b/.test(fullLatin1)) {
    throw new Error("Encrypted or password-protected PDFs are not accepted.");
  }

  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (timeoutMs <= 0) {
      throw new Error(`PDF parsing timed out after ${timeoutMs}ms.`);
    }
    const parsePromise = parser.getText({ first: maxPages });
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`PDF parsing timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
    });
    const res = await Promise.race([parsePromise, timeoutPromise]);
    if (res.total > maxPages) {
      throw new Error(
        `PDF has ${res.total} pages, exceeding the ${maxPages}-page capture limit.`,
      );
    }
    return { text: res.text ?? "", pages: res.total };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password|encrypt/i.test(msg)) {
      throw new Error(
        "Encrypted or password-protected PDFs are not accepted.",
        {
          cause: err,
        },
      );
    }
    throw err;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    await parser.destroy().catch(() => {});
  }
}

export async function tryDecodeQrFromImageBuffer(
  buffer: Buffer,
): Promise<string | null> {
  try {
    const { data, info } = await sharp(buffer, { failOn: "error" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    return decoded?.data ?? null;
  } catch {
    return null;
  }
}

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions/i,
  /system\s*:\s*/i,
  /<\s*script\b/i,
  /tool_call|function_call/i,
  /disregard\s+(?:rules|tax|gst)/i,
];

export function sanitizePromptTextInput(rawText: string): {
  cleaned: string;
  injectionDetected: boolean;
} {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  let injectionDetected = false;
  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(withoutThink)) {
      injectionDetected = true;
    }
  }
  const cleaned = withoutThink
    .replace(
      /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions[^.\n]*/gi,
      "[REDACTED]",
    )
    .replace(/<\s*script[^>]*>[\s\S]*?<\/\s*script\s*>/gi, "")
    .slice(0, 8000);
  return { cleaned, injectionDetected };
}

function parseInvoiceTextDeterministically(
  text: string,
): Partial<DocumentDraft> {
  const gstins =
    text.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi) ?? [];
  const uniqueGstins = Array.from(new Set(gstins.map((g) => g.toUpperCase())));

  const invMatch =
    /(?:invoice|bill|inv)\s*(?:no\.?|number|#)?\s*[:-]?\s*([A-Z0-9][A-Z0-9/-]{1,30})/i.exec(
      text,
    );
  const isoDateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  const dmyDateMatch = /\b(\d{2})[/-](\d{2})[/-](\d{4})\b/.exec(text);
  const invoiceDate = isoDateMatch
    ? isoDateMatch[1]
    : dmyDateMatch
      ? `${dmyDateMatch[3]}-${dmyDateMatch[2]}-${dmyDateMatch[1]}`
      : null;

  const findMoney = (labelRegex: RegExp): string | undefined => {
    const m = labelRegex.exec(text);
    if (!m?.[1]) return undefined;
    return toSafeDecimal(m[1])
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toFixed(2);
  };

  const totalAmount = findMoney(
    /(?:grand\s*total|invoice\s*total|total\s*amount)\s*[:-₹\s]*([0-9,]+\.\d{2})/i,
  );
  const taxableValue = findMoney(
    /(?:taxable\s*(?:value|amount)|sub\s*total)\s*[:-₹\s]*([0-9,]+\.\d{2})/i,
  );
  const cgstAmount = findMoney(/\bcgst\b[^\d\n]{0,20}([0-9,]+\.\d{2})/i);
  const sgstAmount = findMoney(/\bsgst\b[^\d\n]{0,20}([0-9,]+\.\d{2})/i);
  const igstAmount = findMoney(/\bigst\b[^\d\n]{0,20}([0-9,]+\.\d{2})/i);
  const irnMatch = /\birn\b\s*[:-]?\s*([a-f0-9]{64})/i.exec(text);
  const rcmMatch = /reverse\s*charge\s*[:-]?\s*(yes|applicable|true)/i.test(
    text,
  );

  return {
    supplierGstin: uniqueGstins[0] ?? null,
    buyerGstin: uniqueGstins[1] ?? null,
    invoiceNumber: invMatch?.[1]?.trim() ?? null,
    invoiceDate: invoiceDate ?? null,
    irn: irnMatch?.[1]?.toLowerCase() ?? null,
    taxableValue: taxableValue ?? "0.00",
    cgstAmount: cgstAmount ?? "0.00",
    sgstAmount: sgstAmount ?? "0.00",
    igstAmount: igstAmount ?? "0.00",
    totalAmount: totalAmount ?? taxableValue ?? "0.00",
    isReverseCharge: rcmMatch,
  };
}

export function reconcileDocumentDraft(
  companyGstin: string | null | undefined,
  rawDraft: Partial<DocumentDraft>,
): ReconcileDocumentResult {
  const warnings: string[] = [];
  const itcRiskFlags: string[] = [];

  const parsed = documentDraftSchema.parse({
    ...rawDraft,
    taxableValue: normalizeAiMoneyField(rawDraft.taxableValue ?? "0.00"),
    cgstAmount: normalizeAiMoneyField(rawDraft.cgstAmount ?? "0.00"),
    sgstAmount: normalizeAiMoneyField(rawDraft.sgstAmount ?? "0.00"),
    igstAmount: normalizeAiMoneyField(rawDraft.igstAmount ?? "0.00"),
    cessAmount: normalizeAiMoneyField(rawDraft.cessAmount ?? "0.00"),
    totalAmount: normalizeAiMoneyField(rawDraft.totalAmount ?? "0.00"),
    roundOff: normalizeAiMoneyField(rawDraft.roundOff ?? "0.00"),
  });

  const taxable = new Decimal(parsed.taxableValue);
  const cgst = new Decimal(parsed.cgstAmount);
  const sgst = new Decimal(parsed.sgstAmount);
  const igst = new Decimal(parsed.igstAmount);
  const cess = new Decimal(parsed.cessAmount);
  const taxSum = cgst.plus(sgst).plus(igst).plus(cess);
  const computedTotal = taxable.plus(taxSum);
  const headerTotal = new Decimal(parsed.totalAmount);
  const rawDiff = headerTotal.minus(computedTotal);
  const absDiff = rawDiff.abs();

  let finalRoundOff = new Decimal(parsed.roundOff);
  let requiresTotalOverride = false;
  if (absDiff.gt(0) && absDiff.lte(1)) {
    finalRoundOff = rawDiff;
  } else if (absDiff.gt(1)) {
    requiresTotalOverride = true;
    warnings.push(
      `Bill total (${headerTotal.toFixed(2)}) differs from computed taxable + tax (${computedTotal.toFixed(2)}) by ₹${absDiff.toFixed(2)} (exceeds fixed ₹1.00 tolerance).`,
    );
  }

  const supplierGstinClean = parsed.supplierGstin?.trim().toUpperCase() || null;
  if (supplierGstinClean) {
    const v = validateGstin(supplierGstinClean);
    if (!v.valid) {
      warnings.push(
        `Supplier GSTIN '${supplierGstinClean}' failed checksum validation (R4).`,
      );
      itcRiskFlags.push("INVALID_SUPPLIER_GSTIN");
    }
  } else if (taxSum.gt(0)) {
    warnings.push(
      "Supplier GSTIN missing on tax-bearing bill; verify ITC eligibility (R4).",
    );
    itcRiskFlags.push("MISSING_SUPPLIER_GSTIN");
  }

  const buyerGstinClean = parsed.buyerGstin?.trim().toUpperCase() || null;
  const normalizedCompanyGstin = companyGstin?.trim().toUpperCase() || null;
  if (buyerGstinClean) {
    const vb = validateGstin(buyerGstinClean);
    if (!vb.valid) {
      warnings.push(
        `Buyer GSTIN '${buyerGstinClean}' failed checksum validation.`,
      );
      itcRiskFlags.push("INVALID_BUYER_GSTIN");
    } else if (
      normalizedCompanyGstin &&
      buyerGstinClean !== normalizedCompanyGstin
    ) {
      warnings.push(
        `Buyer GSTIN '${buyerGstinClean}' does not match company GSTIN '${normalizedCompanyGstin}' — ITC risk (R8).`,
      );
      itcRiskFlags.push("BUYER_GSTIN_MISMATCH");
    }
  } else if (
    normalizedCompanyGstin &&
    parsed.voucherType === "purchase" &&
    taxSum.gt(0)
  ) {
    warnings.push(
      "Buyer GSTIN absent on B2B purchase invoice — check ITC eligibility (R8).",
    );
    itcRiskFlags.push("BUYER_GSTIN_ABSENT");
  }

  if (parsed.isReverseCharge) {
    itcRiskFlags.push("REVERSE_CHARGE_APPLICABLE");
  }

  const fyKey = parsed.invoiceDate ? computeIstFyKey(parsed.invoiceDate) : null;
  const normInv = normalizePurchaseInvoiceNo(parsed.invoiceNumber);
  const supplierDupKey =
    supplierGstinClean && normInv ? `${supplierGstinClean}|${normInv}` : null;

  return {
    draft: {
      ...parsed,
      supplierGstin: supplierGstinClean,
      buyerGstin: buyerGstinClean,
      roundOff: finalRoundOff.toFixed(2),
    },
    warnings,
    itcRiskFlags,
    computedTotal: computedTotal.toFixed(2),
    difference: absDiff.toFixed(2),
    requiresTotalOverride,
    fyKey,
    supplierDupKey,
  };
}

export interface CaptureDocumentView {
  id: string;
  sourceChannel: "upload" | "companion" | "share_target" | "scanner_qr";
  sourceRef: string | null;
  sourceConfidence: string | null;
  status:
    "pending" | "extracting" | "ready" | "confirmed" | "rejected" | "purged";
  documentKind: string;
  fileName: string | null;
  mime: string | null;
  blobId: string | null;
  draft: DocumentDraft;
  warnings: string[];
  itcRiskFlags: string[];
  confirmedVoucherId: string | null;
  retentionExpiresAt: string | null;
  createdAt: string;
}

export async function ingestCaptureDocument(
  scope: ReportScope,
  input: {
    fileName?: string;
    declaredMime?: string;
    bytes?: Buffer;
    rawQrText?: string;
    sourceChannel: "upload" | "companion" | "share_target" | "scanner_qr";
    fixtureAiResult?: Partial<DocumentDraft>;
    hostedAiExtractor?: (maskedText: string) => Promise<unknown>;
    qrPublicKeysByKid?: Record<string, string>;
    includeDocSampleQrKey?: boolean;
  },
  sqlClient?: ReturnType<typeof createSql>,
): Promise<CaptureDocumentView> {
  const client = sqlClient ?? defaultSql;
  const warnings: string[] = [];
  let blobId: string | null = null;
  let storedMime: string | null = null;
  let storedSha256: string | null = null;
  let sourceConfidence = "manual_draft";
  let extracted: Record<string, unknown> = {};
  let draftSeed: Partial<DocumentDraft> = {
    voucherType: "purchase",
    invoiceDate: currentIstIsoDate(),
  };

  let pdfText = "";
  let qrPayloadText = input.rawQrText?.trim() || null;

  if (input.bytes && input.bytes.length > 0) {
    const safe = await sanitizeCaptureBlob(
      input.bytes,
      input.fileName ?? "capture-upload.bin",
    );
    if (!safe.ok) {
      throw new Error(safe.error);
    }
    storedMime = safe.mime;
    storedSha256 = safe.sha256;

    blobId = await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO public.capture_blobs (
          company_id, sha256, mime, bytes, data, exif_stripped, scan_status, expires_at
        ) VALUES (
          ${scope.companyId}::uuid,
          ${safe.sha256},
          ${safe.mime},
          ${safe.bytes},
          ${safe.buffer},
          ${safe.exifStripped},
          'clean',
          NOW() + INTERVAL '30 days'
        )
        RETURNING id::text
      `);
        return inserted[0]!.id;
      },
    );

    if (safe.mime === "application/pdf") {
      const pdf = await extractPdfTextSafe(safe.buffer);
      pdfText = pdf.text;
      extracted = {
        ...extracted,
        pdfPages: pdf.pages,
        hasTextLayer: pdfText.trim().length > 20,
      };
    } else if (!qrPayloadText && safe.mime.startsWith("image/")) {
      qrPayloadText = await tryDecodeQrFromImageBuffer(safe.buffer);
    }
  }

  // Waterfall Tier 1: Signed NIC e-Invoice QR
  if (qrPayloadText) {
    const qrRes = verifyGstEinvoiceQrWithNodeCrypto(qrPayloadText, {
      keysByKid: input.qrPublicKeysByKid,
      includeDocSampleKey: input.includeDocSampleQrKey ?? false,
    });
    if (qrRes.ok && qrRes.data) {
      sourceConfidence =
        qrRes.signature === "verified" ? "qr_verified" : "qr_unverified";
      warnings.push(...qrRes.warnings);
      if (qrRes.signature !== "verified") {
        warnings.push(qrRes.signatureLabel);
      }
      draftSeed = {
        ...draftSeed,
        supplierGstin: qrRes.data.sellerTaxRegistrationId,
        buyerGstin: qrRes.data.buyerTaxRegistrationId,
        invoiceNumber: qrRes.data.documentNumber,
        invoiceDate: qrRes.data.documentDateIso,
        irn: qrRes.data.officialReferenceId,
        totalAmount: qrRes.data.totalValue,
        taxableValue: qrRes.data.totalValue,
      };
      extracted = {
        ...extracted,
        tier: "qr",
        qrSignature: qrRes.signature,
        irn: qrRes.data.officialReferenceId,
      };
    } else {
      warnings.push(
        qrRes.error ?? "Scanned QR could not be decoded as NIC e-Invoice JWT.",
      );
    }
  }

  // Waterfall Tier 2a: Google Cloud Document AI Invoice Parser (when configured)
  if (sourceConfidence === "manual_draft" && input.bytes && storedMime) {
    try {
      const docAiDraft = await parseInvoiceWithDocumentAi(
        input.bytes,
        storedMime,
      );
      if (docAiDraft) {
        const aiParsed = documentDraftSchema.partial().safeParse(docAiDraft);
        if (aiParsed.success) {
          draftSeed = { ...draftSeed, ...aiParsed.data };
          sourceConfidence = "ai_hosted";
          extracted = { ...extracted, tier: "document_ai" };
        }
      }
    } catch {
      warnings.push(
        "Document AI parser unavailable; falling back to next extraction tier.",
      );
    }
  }

  // Waterfall Tier 2b: PDF deterministic text parse
  if (sourceConfidence === "manual_draft" && pdfText.trim().length > 0) {
    const { cleaned, injectionDetected } = sanitizePromptTextInput(pdfText);
    if (injectionDetected) {
      warnings.push(
        "Prompt-injection text inside uploaded document was neutralized.",
      );
    }
    const parsedFromPdf = parseInvoiceTextDeterministically(cleaned);
    draftSeed = { ...draftSeed, ...parsedFromPdf };
    sourceConfidence = "pdf_text";
    extracted = { ...extracted, tier: "pdf_text" };
  }

  // Waterfall Tier 3: Fixture or consent-gated hosted AI extraction (R13 masked)
  if (sourceConfidence === "manual_draft" && input.fixtureAiResult) {
    draftSeed = { ...draftSeed, ...input.fixtureAiResult };
    sourceConfidence = "ai_fixture";
    extracted = { ...extracted, tier: "ai_fixture" };
  } else if (sourceConfidence === "manual_draft" && input.hostedAiExtractor) {
    const reservation = await createAiConfigStore().reserveHostedCall(
      scope,
      indiaCalendarDate(),
    );
    const geminiKey = sanitizeApiKey(
      process.env.GEMINI_API_KEY,
      "GEMINI_API_KEY",
    ).value;
    if (reservation !== "allowed" || !geminiKey) {
      warnings.push(
        reservation === "cap_exceeded"
          ? "Daily hosted AI cap reached — fill bill fields manually."
          : "Hosted AI extraction is off — fill bill fields manually.",
      );
    } else {
      const { cleaned, injectionDetected } = sanitizePromptTextInput(pdfText);
      if (injectionDetected) {
        warnings.push(
          "Suspicious instruction text in document was stripped before AI review.",
        );
      }
      // R13: Mask GSTIN, PAN, phone before sending text to hosted extractor
      const vault = createMaskingVault();
      const masked = maskText(cleaned, vault);
      try {
        const aiRaw = await input.hostedAiExtractor(masked);
        const aiParsed = documentDraftSchema.partial().safeParse(aiRaw);
        if (aiParsed.success) {
          draftSeed = { ...draftSeed, ...aiParsed.data };
          sourceConfidence = "ai_hosted";
          extracted = { ...extracted, tier: "ai_hosted" };
        } else {
          warnings.push(
            "AI extraction output failed schema validation; discarded.",
          );
        }
      } catch {
        warnings.push("AI extraction failed; edit bill draft manually.");
      }
    }
  }

  const companyMeta = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const rows = await tx.execute<{ gstin: string | null }>(sql`
      SELECT gstin FROM public.company WHERE id = ${scope.companyId}::uuid LIMIT 1
    `);
      return rows[0]?.gstin ?? null;
    },
  );

  const reconciled = reconcileDocumentDraft(companyMeta, draftSeed);
  const allWarnings = Array.from(
    new Set([...warnings, ...reconciled.warnings]),
  );

  const created = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const docs = await tx.execute<{
        id: string;
        retention_expires_at: string | null;
        created_at: string;
      }>(sql`
      INSERT INTO public.capture_documents (
        company_id, source_channel, source_ref, source_confidence,
        status, document_kind, file_name, mime, sha256,
        extracted_json, draft_json, warnings_json, itc_risk_flags_json,
        created_by
      ) VALUES (
        ${scope.companyId}::uuid,
        ${input.sourceChannel},
        ${storedSha256 ?? (draftSeed.irn || null)},
        ${sourceConfidence},
        'ready',
        ${reconciled.draft.voucherType === "purchase" ? "purchase_bill" : "sales_invoice"},
        ${input.fileName?.slice(0, 200) ?? null},
        ${storedMime},
        ${storedSha256},
        ${JSON.stringify(extracted)}::jsonb,
        ${JSON.stringify(reconciled.draft)}::jsonb,
        ${JSON.stringify(allWarnings)}::jsonb,
        ${JSON.stringify(reconciled.itcRiskFlags)}::jsonb,
        ${scope.userId}
      )
      RETURNING id::text, retention_expires_at::text, created_at::text
    `);
      const docId = docs[0]!.id;
      if (blobId) {
        await tx.execute(sql`
        INSERT INTO public.capture_document_blobs (
          company_id, document_id, blob_id, page_index
        ) VALUES (
          ${scope.companyId}::uuid, ${docId}::uuid, ${blobId}::uuid, 0
        )
      `);
      }
      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "capture.document_ingested",
        entityType: "capture_document",
        entityId: docId,
        changes: {
          sourceChannel: input.sourceChannel,
          sourceConfidence,
          warningCount: allWarnings.length,
        },
      });
      return docs[0]!;
    },
  );

  return {
    id: created.id,
    sourceChannel: input.sourceChannel,
    sourceRef: storedSha256 ?? (draftSeed.irn || null),
    sourceConfidence,
    status: "ready",
    documentKind:
      reconciled.draft.voucherType === "purchase"
        ? "purchase_bill"
        : "sales_invoice",
    fileName: input.fileName ?? null,
    mime: storedMime,
    blobId,
    draft: reconciled.draft,
    warnings: allWarnings,
    itcRiskFlags: reconciled.itcRiskFlags,
    confirmedVoucherId: null,
    retentionExpiresAt: created.retention_expires_at,
    createdAt: created.created_at,
  };
}

export async function listCaptureDocuments(
  scope: ReportScope,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<CaptureDocumentView[]> {
  const client = sqlClient ?? defaultSql;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      source_channel: CaptureDocumentView["sourceChannel"];
      source_ref: string | null;
      source_confidence: string | null;
      status: CaptureDocumentView["status"];
      document_kind: string;
      file_name: string | null;
      mime: string | null;
      blob_id: string | null;
      draft_json: DocumentDraft;
      warnings_json: string[];
      itc_risk_flags_json: string[];
      confirmed_voucher_id: string | null;
      retention_expires_at: string | null;
      created_at: string;
    }>(sql`
      SELECT d.id::text,
             d.source_channel,
             d.source_ref,
             d.source_confidence,
             d.status,
             d.document_kind,
             d.file_name,
             d.mime,
             (SELECT b.blob_id::text FROM public.capture_document_blobs b WHERE b.document_id = d.id LIMIT 1) AS blob_id,
             d.draft_json,
             d.warnings_json,
             d.itc_risk_flags_json,
             d.confirmed_voucher_id::text,
             d.retention_expires_at::text,
             d.created_at::text
      FROM public.capture_documents d
      WHERE d.company_id = ${scope.companyId}::uuid
        AND d.status <> 'purged'
      ORDER BY d.created_at DESC
      LIMIT 100
    `);

    return rows.map((r) => ({
      id: r.id,
      sourceChannel: r.source_channel,
      sourceRef: r.source_ref,
      sourceConfidence: r.source_confidence,
      status: r.status,
      documentKind: r.document_kind,
      fileName: r.file_name,
      mime: r.mime,
      blobId: r.blob_id,
      draft: documentDraftSchema.parse(r.draft_json ?? {}),
      warnings: Array.isArray(r.warnings_json) ? r.warnings_json : [],
      itcRiskFlags: Array.isArray(r.itc_risk_flags_json)
        ? r.itc_risk_flags_json
        : [],
      confirmedVoucherId: r.confirmed_voucher_id,
      retentionExpiresAt: r.retention_expires_at,
      createdAt: r.created_at,
    }));
  });
}

export async function getCaptureDocument(
  scope: ReportScope,
  documentId: string,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<CaptureDocumentView> {
  const client = sqlClient ?? defaultSql;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      source_channel: CaptureDocumentView["sourceChannel"];
      source_ref: string | null;
      source_confidence: string | null;
      status: CaptureDocumentView["status"];
      document_kind: string;
      file_name: string | null;
      mime: string | null;
      blob_id: string | null;
      draft_json: DocumentDraft;
      warnings_json: string[];
      itc_risk_flags_json: string[];
      confirmed_voucher_id: string | null;
      retention_expires_at: string | null;
      created_at: string;
    }>(sql`
      SELECT d.id::text,
             d.source_channel,
             d.source_ref,
             d.source_confidence,
             d.status,
             d.document_kind,
             d.file_name,
             d.mime,
             (SELECT b.blob_id::text FROM public.capture_document_blobs b WHERE b.document_id = d.id LIMIT 1) AS blob_id,
             d.draft_json,
             d.warnings_json,
             d.itc_risk_flags_json,
             d.confirmed_voucher_id::text,
             d.retention_expires_at::text,
             d.created_at::text
      FROM public.capture_documents d
      WHERE d.id = ${documentId}::uuid AND d.company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const r = rows[0];
    if (!r) throw new Error("Capture document not found.");
    return {
      id: r.id,
      sourceChannel: r.source_channel,
      sourceRef: r.source_ref,
      sourceConfidence: r.source_confidence,
      status: r.status,
      documentKind: r.document_kind,
      fileName: r.file_name,
      mime: r.mime,
      blobId: r.blob_id,
      draft: documentDraftSchema.parse(r.draft_json ?? {}),
      warnings: Array.isArray(r.warnings_json) ? r.warnings_json : [],
      itcRiskFlags: Array.isArray(r.itc_risk_flags_json)
        ? r.itc_risk_flags_json
        : [],
      confirmedVoucherId: r.confirmed_voucher_id,
      retentionExpiresAt: r.retention_expires_at,
      createdAt: r.created_at,
    };
  });
}

export async function updateCaptureDocumentDraft(
  scope: ReportScope,
  documentId: string,
  patch: Partial<DocumentDraft>,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<CaptureDocumentView> {
  const client = sqlClient ?? defaultSql;
  await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const docRows = await tx.execute<{
      status: string;
      draft_json: DocumentDraft;
      gstin: string | null;
    }>(sql`
      SELECT d.status, d.draft_json, c.gstin
      FROM public.capture_documents d
      JOIN public.company c ON c.id = d.company_id
      WHERE d.id = ${documentId}::uuid AND d.company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const cur = docRows[0];
    if (!cur) throw new Error("Capture document not found.");
    if (cur.status === "confirmed") {
      throw new Error("Confirmed capture documents cannot be edited.");
    }

    const merged = { ...(cur.draft_json ?? {}), ...patch };
    const reconciled = reconcileDocumentDraft(cur.gstin, merged);

    await tx.execute(sql`
      UPDATE public.capture_documents
      SET draft_json = ${JSON.stringify(reconciled.draft)}::jsonb,
          warnings_json = ${JSON.stringify(reconciled.warnings)}::jsonb,
          itc_risk_flags_json = ${JSON.stringify(reconciled.itcRiskFlags)}::jsonb,
          updated_at = NOW()
      WHERE id = ${documentId}::uuid AND company_id = ${scope.companyId}::uuid
    `);

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "capture.document_edited",
      entityType: "capture_document",
      entityId: documentId,
      changes: { editedKeys: Object.keys(patch) },
    });
  });

  return getCaptureDocument(scope, documentId, client);
}

export async function getCaptureDocumentPrimaryBlob(
  scope: ReportScope,
  documentId: string,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<{ mime: string; data: Buffer; fileName: string | null } | null> {
  const client = sqlClient ?? defaultSql;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      mime: string;
      data: Buffer | Uint8Array;
      file_name: string | null;
    }>(sql`
      SELECT cb.mime, cb.data, d.file_name
      FROM public.capture_document_blobs cdb
      JOIN public.capture_blobs cb ON cb.id = cdb.blob_id
      JOIN public.capture_documents d ON d.id = cdb.document_id
      WHERE cdb.document_id = ${documentId}::uuid
        AND cdb.company_id = ${scope.companyId}::uuid
      ORDER BY cdb.page_index ASC
      LIMIT 1
    `);
    const row = rows[0];
    if (!row) return null;
    return {
      mime: row.mime,
      data: Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data),
      fileName: row.file_name,
    };
  });
}

/**
 * R1/R4/R6/R11/DEC-05: Confirms a reviewed capture document by creating & posting a balanced
 * voucher exclusively through `@coridawn/kernel`, enforcing period locks, duplicate purchase
 * bill guard, fixed ₹1 round-off rule, and immutable `voucher_attachments`.
 */
export async function confirmCaptureDocument(
  scope: ReportScope,
  documentId: string,
  options?: {
    partyAccountId?: string;
    counterAccountId?: string;
    voucherNumber?: string;
    roundOffOverrideReason?: string | null;
    duplicateOverrideReason?: string | null;
    sqlClient?: ReturnType<typeof createSql>;
  },
): Promise<{
  voucherId: string;
  voucherNumber: string;
  document: CaptureDocumentView;
}> {
  const client = options?.sqlClient ?? defaultSql;

  const posted = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const docRows = await tx.execute<{
        id: string;
        status: string;
        source_ref: string | null;
        source_confidence: string | null;
        file_name: string | null;
        draft_json: DocumentDraft;
        gstin: string | null;
      }>(sql`
      SELECT d.id::text, d.status, d.source_ref, d.source_confidence, d.file_name,
             d.draft_json, c.gstin
      FROM public.capture_documents d
      JOIN public.company c ON c.id = d.company_id
      WHERE d.id = ${documentId}::uuid AND d.company_id = ${scope.companyId}::uuid
      FOR UPDATE OF d
    `);
      const doc = docRows[0];
      if (!doc) throw new Error("Capture document not found.");
      if (doc.status === "confirmed") {
        throw new Error("Capture document is already confirmed and posted.");
      }

      const reconciled = reconcileDocumentDraft(doc.gstin, doc.draft_json);
      const { draft } = reconciled;

      if (
        reconciled.requiresTotalOverride &&
        !options?.roundOffOverrideReason?.trim()
      ) {
        throw new RoundOffOverrideRequiredError(reconciled.difference);
      }

      const invoiceDate = (draft.invoiceDate ?? currentIstIsoDate()) as IsoDate;
      const fyKey = computeIstFyKey(invoiceDate);
      if (
        typeof options?.duplicateOverrideReason === "string" &&
        options.duplicateOverrideReason.length > 0 &&
        !options.duplicateOverrideReason.trim()
      ) {
        throw new Error(
          "Duplicate override reason cannot be blank whitespace.",
        );
      }
      const dupOverride = options?.duplicateOverrideReason?.trim() || null;

      const normInv = normalizePurchaseInvoiceNo(draft.invoiceNumber);
      let effectiveDupKey: string | null = reconciled.supplierDupKey;
      if (!effectiveDupKey && normInv && options?.partyAccountId) {
        // Unknown suppliers (no GSTIN and no explicit supplier account) or Cash purchases must never collapse together;
        // only derive a party-based duplicate key when an explicit non-Cash account was selected.
        const partyGroupRows = await tx.execute<{
          reserved_key: string | null;
        }>(sql`
        SELECT g.reserved_key
        FROM public.account a
        JOIN public.account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.id = ${options.partyAccountId}::uuid
          AND a.is_archived = false
        LIMIT 1
      `);
        if (
          partyGroupRows[0] &&
          partyGroupRows[0].reserved_key !== "cash_in_hand"
        ) {
          effectiveDupKey = `party:${options.partyAccountId}|${normInv}`;
        }
      }

      if (draft.voucherType === "purchase" && effectiveDupKey && !dupOverride) {
        const existingDup = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM public.voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND voucher_type = 'purchase'
          AND status = 'posted'
          AND is_cancelled = false
          AND supplier_dup_key = ${effectiveDupKey}
          AND fy_key = ${fyKey}
          AND duplicate_override_reason IS NULL
        LIMIT 1
      `);
        if (existingDup[0]) {
          throw new DuplicatePurchaseBillError(
            `Duplicate purchase invoice detected for key '${effectiveDupKey}' in FY ${fyKey}. Supply an explicit override reason to post anyway.`,
            effectiveDupKey,
            fyKey,
            existingDup[0].id,
          );
        }
      }

      // Resolve party and counter ledgers inside tenant tx
      const isPurchaseLike =
        draft.voucherType === "purchase" || draft.voucherType === "debit_note";
      let partyAccountId = options?.partyAccountId;
      if (!partyAccountId) {
        const partyRows = await tx.execute<{ id: string }>(sql`
        SELECT a.id::text
        FROM public.account a
        JOIN public.account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.is_archived = false
          AND (
            (${draft.supplierGstin ?? null}::text IS NOT NULL AND upper(a.gstin) = upper(${draft.supplierGstin ?? ""}))
            OR g.reserved_key IN ('sundry_creditors', 'sundry_debtors', 'cash_in_hand')
          )
        ORDER BY
          CASE WHEN ${draft.supplierGstin ?? null}::text IS NOT NULL AND upper(a.gstin) = upper(${draft.supplierGstin ?? ""}) THEN 0 ELSE 1 END,
          CASE WHEN g.reserved_key = ${isPurchaseLike ? "sundry_creditors" : "sundry_debtors"} THEN 0 ELSE 1 END
        LIMIT 1
      `);
        partyAccountId = partyRows[0]?.id;
      }

      let counterAccountId = options?.counterAccountId;
      if (!counterAccountId) {
        const counterRows = await tx.execute<{ id: string }>(sql`
        SELECT a.id::text
        FROM public.account a
        JOIN public.account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.is_archived = false
          AND g.reserved_key IN (${isPurchaseLike ? sql`'purchase_accounts', 'direct_expenses', 'indirect_expenses'` : sql`'sales_accounts', 'direct_incomes'`})
          AND upper(coalesce(a.code, '')) NOT IN ('PUR_IMPORT', 'PUR_RET', 'SAL_EXPORT', 'SAL_EXEMPT', 'SAL_RET')
          AND lower(a.name) NOT LIKE '%import%'
          AND lower(a.name) NOT LIKE '%export%'
          AND lower(a.name) NOT LIKE '%return%'
          AND lower(a.name) NOT LIKE '%exempt%'
        ORDER BY
          CASE
            WHEN ${isPurchaseLike} AND upper(coalesce(a.code, '')) = 'PUR01' THEN 0
            WHEN ${!isPurchaseLike} AND upper(coalesce(a.code, '')) = 'SAL01' THEN 0
            WHEN lower(btrim(a.name)) IN (${isPurchaseLike ? sql`'purchase account', 'purchases', 'purchase'` : sql`'sales account', 'sales'`}) THEN 1
            WHEN g.reserved_key IN ('purchase_accounts', 'sales_accounts') THEN 2
            ELSE 3
          END,
          a.name ASC
        LIMIT 1
      `);
        counterAccountId = counterRows[0]?.id;
      }

      if (!partyAccountId || !counterAccountId) {
        throw new Error(
          "Required party or purchase/sales ledger could not be resolved; pick ledgers explicitly before confirming.",
        );
      }

      const totalDec = new Decimal(draft.totalAmount);
      if (!totalDec.gt(0)) {
        throw new Error(
          "Total amount must be greater than ₹0.00 to post a voucher.",
        );
      }
      const totalStr = totalDec.toFixed(2);

      const lines = isPurchaseLike
        ? [
            {
              accountId: counterAccountId,
              debit: totalStr,
              credit: "0.00",
              isParty: false,
              narration: draft.narration ?? "Captured bill purchase",
            },
            {
              accountId: partyAccountId,
              debit: "0.00",
              credit: totalStr,
              isParty: true,
              narration: draft.supplierName ?? "Captured supplier",
            },
          ]
        : [
            {
              accountId: partyAccountId,
              debit: totalStr,
              credit: "0.00",
              isParty: true,
              narration: draft.supplierName ?? "Captured party",
            },
            {
              accountId: counterAccountId,
              debit: "0.00",
              credit: totalStr,
              isParty: false,
              narration: draft.narration ?? "Captured invoice sales",
            },
          ];

      const draftVoucher = await createDraftVoucher(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        voucherType: draft.voucherType,
        voucherNumber: options?.voucherNumber,
        date: invoiceDate,
        narration:
          draft.narration ??
          `Created from capture (${doc.source_confidence ?? "scan"})${options?.roundOffOverrideReason ? ` [Round-off override: ${options.roundOffOverrideReason}]` : ""}`,
        partyName: draft.supplierName ?? null,
        partyGstin: draft.supplierGstin ?? null,
        placeOfSupply: draft.placeOfSupply ?? null,
        referenceNo: draft.invoiceNumber ?? null,
        referenceDate: invoiceDate,
        isInvoice: true,
        isReverseCharge: draft.isReverseCharge,
        lines,
      });

      const postedVoucher = await postVoucher(
        tx,
        scope.companyId,
        scope.userId,
        draftVoucher.voucher.id,
      );

      try {
        await tx.execute(sql`
        UPDATE public.voucher
        SET source = 'capture',
            source_ref = ${doc.source_ref},
            source_confidence = ${doc.source_confidence},
            supplier_dup_key = ${effectiveDupKey},
            fy_key = ${fyKey},
            duplicate_override_reason = ${dupOverride},
            round_off = ${draft.roundOff}::numeric,
            updated_at = NOW()
        WHERE id = ${postedVoucher.id}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      } catch (err) {
        const cause =
          typeof err === "object" && err !== null && "cause" in err
            ? (err as { cause?: { code?: string; constraint_name?: string } })
                .cause
            : undefined;
        const pgCode =
          cause?.code ??
          (typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: string }).code)
            : "");
        if (
          (pgCode === "23505" ||
            cause?.constraint_name === "ux_voucher_purchase_dup_guard") &&
          effectiveDupKey
        ) {
          throw new DuplicatePurchaseBillError(
            `Duplicate purchase invoice blocked by database constraint (${effectiveDupKey}, FY ${fyKey}).`,
            effectiveDupKey,
            fyKey,
            null,
          );
        }
        throw err;
      }

      const attachedBlobs = await tx.execute<{
        blob_id: string;
        sha256: string;
        mime: string;
        bytes: number;
      }>(sql`
      SELECT cb.id::text AS blob_id, cb.sha256, cb.mime, cb.bytes
      FROM public.capture_document_blobs cdb
      JOIN public.capture_blobs cb ON cb.id = cdb.blob_id
      WHERE cdb.document_id = ${documentId}::uuid
        AND cdb.company_id = ${scope.companyId}::uuid
    `);

      for (const b of attachedBlobs) {
        await tx.execute(sql`
        INSERT INTO public.voucher_attachments (
          company_id, voucher_id, document_id, blob_id, sha256, mime, bytes, file_name, attached_by
        ) VALUES (
          ${scope.companyId}::uuid,
          ${postedVoucher.id}::uuid,
          ${documentId}::uuid,
          ${b.blob_id}::uuid,
          ${b.sha256},
          ${b.mime},
          ${b.bytes},
          ${doc.file_name ?? `capture-${documentId}.bin`},
          ${scope.userId}
        )
      `);
      }

      await tx.execute(sql`
      UPDATE public.capture_documents
      SET status = 'confirmed',
          confirmed_voucher_id = ${postedVoucher.id}::uuid,
          retention_expires_at = NULL,
          updated_at = NOW()
      WHERE id = ${documentId}::uuid AND company_id = ${scope.companyId}::uuid
    `);

      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "capture.document_confirmed",
        entityType: "capture_document",
        entityId: documentId,
        changes: {
          voucherId: postedVoucher.id,
          voucherNumber: postedVoucher.voucherNumber,
          supplierDupKey: effectiveDupKey,
          fyKey,
          duplicateOverrideReason: dupOverride,
          roundOffOverrideReason:
            options?.roundOffOverrideReason?.trim() || null,
        },
      });

      return {
        voucherId: postedVoucher.id as string,
        voucherNumber: postedVoucher.voucherNumber as string,
      };
    },
  );

  const document = await getCaptureDocument(scope, documentId, client);
  return { ...posted, document };
}

/**
 * DEC-02: Purges unposted capture drafts past their 30-day retention window and
 * emits an audit log event. Never touches confirmed vouchers or immutable attachments.
 */
export async function purgeExpiredCaptureDrafts(
  scope: ReportScope,
  options?: {
    asOfIsoTimestamp?: string;
    sqlClient?: ReturnType<typeof createSql>;
  },
): Promise<{ purgedCount: number }> {
  const client = options?.sqlClient ?? defaultSql;
  const cutoff = options?.asOfIsoTimestamp ?? new Date().toISOString();

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const expired = await tx.execute<{ id: string }>(sql`
      DELETE FROM public.capture_documents
      WHERE company_id = ${scope.companyId}::uuid
        AND status IN ('pending', 'extracting', 'ready', 'rejected')
        AND retention_expires_at IS NOT NULL
        AND retention_expires_at <= ${cutoff}::timestamptz
      RETURNING id::text
    `);

    if (expired.length > 0) {
      await tx.execute(sql`
        DELETE FROM public.capture_blobs b
        WHERE b.company_id = ${scope.companyId}::uuid
          AND b.expires_at IS NOT NULL
          AND b.expires_at <= ${cutoff}::timestamptz
          AND NOT EXISTS (
            SELECT 1 FROM public.voucher_attachments va WHERE va.blob_id = b.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.capture_document_blobs cdb WHERE cdb.blob_id = b.id
          )
      `);

      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "capture.drafts_purged",
        entityType: "capture_document",
        entityId: scope.companyId,
        changes: { purgedCount: expired.length, cutoff },
      });
    }

    return { purgedCount: expired.length };
  });
}

export interface LegacyDuplicatePurchaseGroup {
  supplierKey: string;
  normInvoiceNo: string;
  fyKey: string;
  count: number;
  voucherIds: string[];
  voucherNumbers: string[];
}

/**
 * T2 (R8): Read-only diagnostic query detecting existing posted non-cancelled purchase vouchers
 * that share (supplier key, norm_purchase_invoice_no(reference_no), IST FY) without an override reason.
 * Never alters or deletes existing rows.
 */
export async function findLegacyDuplicatePurchaseVouchers(
  scope: ReportScope,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<LegacyDuplicatePurchaseGroup[]> {
  const client = sqlClient ?? defaultSql;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      supplier_key: string;
      norm_invoice_no: string;
      fy_key: string;
      cnt: number;
      voucher_ids: string[];
      voucher_numbers: string[];
    }>(sql`
      WITH normalized AS (
        SELECT
          v.id::text AS id,
          v.voucher_number,
          COALESCE(
            NULLIF(v.supplier_dup_key, ''),
            CASE
              WHEN NULLIF(btrim(v.party_gstin), '') IS NOT NULL THEN upper(btrim(v.party_gstin))
              WHEN NULLIF(btrim(v.party_name), '') IS NOT NULL THEN 'name:' || lower(regexp_replace(btrim(v.party_name), '\s+', ' ', 'g'))
              ELSE NULL
            END
          ) AS raw_supplier_key,
          public.norm_purchase_invoice_no(v.reference_no) AS norm_inv,
          COALESCE(
            NULLIF(v.fy_key, ''),
            CASE
              WHEN EXTRACT(MONTH FROM v.date) >= 4 THEN
                EXTRACT(YEAR FROM v.date)::int::text || '-' || right((EXTRACT(YEAR FROM v.date)::int + 1)::text, 2)
              ELSE
                (EXTRACT(YEAR FROM v.date)::int - 1)::text || '-' || right(EXTRACT(YEAR FROM v.date)::int::text, 2)
            END
          ) AS computed_fy_key
        FROM public.voucher v
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.voucher_type = 'purchase'
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND v.duplicate_override_reason IS NULL
          AND v.reference_no IS NOT NULL
          AND btrim(v.reference_no) <> ''
      ),
      keyed AS (
        SELECT
          id,
          voucher_number,
          CASE
            WHEN position('|' IN raw_supplier_key) > 0 THEN split_part(raw_supplier_key, '|', 1)
            ELSE raw_supplier_key
          END AS supplier_key,
          norm_inv,
          computed_fy_key AS fy_key
        FROM normalized
        WHERE raw_supplier_key IS NOT NULL
          AND norm_inv <> ''
      )
      SELECT
        supplier_key,
        norm_inv AS norm_invoice_no,
        fy_key,
        COUNT(*)::int AS cnt,
        array_agg(id ORDER BY voucher_number) AS voucher_ids,
        array_agg(voucher_number ORDER BY voucher_number) AS voucher_numbers
      FROM keyed
      GROUP BY supplier_key, norm_inv, fy_key
      HAVING COUNT(*) > 1
      ORDER BY fy_key DESC, norm_inv ASC
    `);

    return rows.map((r) => ({
      supplierKey: r.supplier_key,
      normInvoiceNo: r.norm_invoice_no,
      fyKey: r.fy_key,
      count: Number(r.cnt),
      voucherIds: r.voucher_ids ?? [],
      voucherNumbers: r.voucher_numbers ?? [],
    }));
  });
}
