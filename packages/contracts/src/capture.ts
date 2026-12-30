import { z } from "zod";

export const CAPTURE_EVENT_TYPES = [
  "barcode",
  "tax_qr",
  "document",
  "label_image",
] as const;
export type CaptureEventType = (typeof CAPTURE_EVENT_TYPES)[number];

export const CAPTURE_SOURCES = [
  "hardware_scanner",
  "companion_scan",
  "companion_photo",
  "gst_qr",
  "ai_scan",
  "share_target",
  "pdf_text",
] as const;
export type CaptureSource = (typeof CAPTURE_SOURCES)[number];

export const captureBlobRefSchema = z.object({
  blobId: z.string().uuid(),
  mime: z.string().min(1).max(128),
  bytes: z
    .number()
    .int()
    .positive()
    .max(5 * 1024 * 1024),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
});
export type CaptureBlobRef = z.infer<typeof captureBlobRefSchema>;

export const captureEventSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum(CAPTURE_EVENT_TYPES),
    source: z.enum(CAPTURE_SOURCES),
    rawValue: z.string().min(1).max(8192).optional(),
    blobRef: captureBlobRefSchema.optional(),
    capturedAt: z.string().datetime({ offset: true }),
    deviceLabel: z.string().min(1).max(120).optional(),
    contextId: z.string().min(1).max(120).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .refine(
    (v) => v.rawValue !== undefined || v.blobRef !== undefined,
    "CaptureEvent must include rawValue or blobRef",
  );
export type CaptureEvent = z.infer<typeof captureEventSchema>;

/**
 * Official NIC e-Invoice Signed QR `data` payload fields.
 * Source: https://einvoice1.gst.gov.in/Documents/Qrcode_procedure.pdf (fetched 2026-11-29).
 */
export const gstEinvoiceQrDataSchema = z.object({
  SellerGstin: z.string().min(15).max(15),
  BuyerGstin: z.string().min(3).max(15),
  DocNo: z.string().min(1).max(40),
  DocTyp: z.enum(["INV", "CRN", "DBN"]),
  DocDt: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
  TotInvVal: z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]),
  ItemCnt: z.number().int().nonnegative(),
  MainHsnCode: z.string().min(2).max(12),
  Irn: z.string().regex(/^[a-f0-9]{64}$/i),
  IrnDt: z.string().min(10).max(32).optional(),
});
export type GstEinvoiceQrData = z.infer<typeof gstEinvoiceQrDataSchema>;

export const gstEinvoiceQrHeaderSchema = z.object({
  alg: z.string().min(1),
  kid: z.string().min(1).optional(),
  typ: z.string().min(1).optional(),
  x5t: z.string().min(1).optional(),
});
export type GstEinvoiceQrHeader = z.infer<typeof gstEinvoiceQrHeaderSchema>;

/**
 * Generates an RFC 9562 UUID v7 identifier (time-ordered, 48-bit Unix ms + random).
 */
export function generateUuidV7(nowMs = Date.now()): string {
  const bytes = new Uint8Array(16);
  if (
    typeof globalThis.crypto !== "undefined" &&
    globalThis.crypto.getRandomValues
  ) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  const ts = BigInt(Math.max(0, Math.floor(nowMs)));
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // Version 7 (0111xxxx)
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  // Variant RFC 4122/9562 (10xxxxxx)
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
