import { createHash } from "node:crypto";
import sharp from "sharp";
import { validateFileSafety } from "../security/file-security";

export const MAX_CAPTURE_BLOB_BYTES = 5 * 1024 * 1024; // 5 MB (DEC-03)
export const MAX_IMAGE_PIXELS = 25_000_000; // 25 MP decompression bomb guard
export const MAX_IMAGE_EDGE_PX = 2048;
export const MAX_PDF_PAGES = 20;

export interface SanitizedCaptureBlob {
  ok: true;
  buffer: Buffer;
  mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  bytes: number;
  sha256: string;
  exifStripped: boolean;
  width?: number;
  height?: number;
}

export interface RejectedCaptureBlob {
  ok: false;
  code:
    | "TOO_LARGE"
    | "BAD_MAGIC_BYTES"
    | "DECOMPRESSION_BOMB"
    | "POLYGLOT_REJECTED"
    | "ENCRYPTED_PDF"
    | "INVALID_IMAGE";
  error: string;
}

export type SanitizeCaptureBlobResult =
  SanitizedCaptureBlob | RejectedCaptureBlob;

function detectMagicMime(
  buf: Uint8Array,
):
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/heic"
  | "application/pdf"
  | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF .... WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  // PDF: %PDF-
  if (
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // HEIC / HEIF ISO BMFF: ....ftyp(heic|heix|hevc|hevx|mif1|msf1)
  if (
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70
  ) {
    const brand = Buffer.from(buf.subarray(8, 12)).toString("ascii");
    if (
      brand === "heic" ||
      brand === "heix" ||
      brand === "hevc" ||
      brand === "hevx" ||
      brand === "mif1" ||
      brand === "msf1"
    ) {
      return "image/heic";
    }
  }

  return null;
}

/**
 * Validates, guards against polyglots/decompression bombs/encrypted PDFs,
 * strips EXIF/GPS metadata, and server-side re-encodes raster images.
 */
export async function sanitizeCaptureBlob(
  rawInput: Uint8Array | Buffer,
  fileName: string,
): Promise<SanitizeCaptureBlobResult> {
  const buffer = Buffer.isBuffer(rawInput) ? rawInput : Buffer.from(rawInput);

  if (buffer.length === 0 || buffer.length > MAX_CAPTURE_BLOB_BYTES) {
    return {
      ok: false,
      code: "TOO_LARGE",
      error: `File must be between 1 byte and 5 MB (received ${buffer.length} bytes).`,
    };
  }

  // Reuse repo baseline extension check for dangerous filenames
  const detected = detectMagicMime(buffer);
  if (!detected) {
    // Call validateFileSafety for uniform dangerous-extension error messages when applicable
    const baseCheck = validateFileSafety(buffer, fileName);
    return {
      ok: false,
      code: "BAD_MAGIC_BYTES",
      error:
        baseCheck.error ??
        "Unsupported file signature. Only JPEG, PNG, WebP, HEIC, or PDF files are accepted.",
    };
  }

  if (detected === "application/pdf") {
    const baseCheck = validateFileSafety(buffer, fileName);
    if (!baseCheck.valid) {
      return {
        ok: false,
        code: "BAD_MAGIC_BYTES",
        error: baseCheck.error ?? "Invalid PDF file.",
      };
    }
    const latinText = buffer.toString("latin1");
    if (/\/Encrypt\b/.test(latinText)) {
      return {
        ok: false,
        code: "ENCRYPTED_PDF",
        error:
          "This PDF is password-protected or encrypted. Export an unprotected copy and upload again.",
      };
    }
    if (/\/Launch\b/i.test(latinText)) {
      return {
        ok: false,
        code: "POLYGLOT_REJECTED",
        error: "PDF contains disallowed Launch actions and was rejected.",
      };
    }

    const sha256 = createHash("sha256").update(buffer).digest("hex");
    return {
      ok: true,
      buffer,
      mime: "application/pdf",
      bytes: buffer.length,
      sha256,
      exifStripped: false,
    };
  }

  // Polyglot guard: reject image payloads carrying an embedded %PDF- header or HTML script tag
  const headSlice = buffer
    .subarray(0, Math.min(buffer.length, 65536))
    .toString("latin1");
  if (headSlice.includes("%PDF-") || /<script\b/i.test(headSlice)) {
    return {
      ok: false,
      code: "POLYGLOT_REJECTED",
      error:
        "File contains suspicious embedded document/script headers and was rejected.",
    };
  }

  try {
    const inspector = sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS });
    const meta = await inspector.metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    if (
      w <= 0 ||
      h <= 0 ||
      w * h > MAX_IMAGE_PIXELS ||
      w > 10_000 ||
      h > 10_000
    ) {
      return {
        ok: false,
        code: "DECOMPRESSION_BOMB",
        error: "Image dimensions exceed safe pixel limits (max 25 megapixels).",
      };
    }

    // Re-encode server-side without `.withMetadata()` to strip all EXIF/GPS/XMP tags
    const pipeline = sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS })
      .rotate()
      .resize({
        width: MAX_IMAGE_EDGE_PX,
        height: MAX_IMAGE_EDGE_PX,
        fit: "inside",
        withoutEnlargement: true,
      });

    let cleanBuffer: Buffer;
    let outMime: "image/jpeg" | "image/png" | "image/webp";
    if (detected === "image/png") {
      cleanBuffer = await pipeline.png({ compressionLevel: 9 }).toBuffer();
      outMime = "image/png";
    } else if (detected === "image/webp") {
      cleanBuffer = await pipeline.webp({ quality: 88 }).toBuffer();
      outMime = "image/webp";
    } else {
      // JPEG or HEIC/HEIF normalized to clean JPEG
      cleanBuffer = await pipeline
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();
      outMime = "image/jpeg";
    }

    if (cleanBuffer.length > MAX_CAPTURE_BLOB_BYTES) {
      return {
        ok: false,
        code: "TOO_LARGE",
        error: "Re-encoded image still exceeds 5 MB limit.",
      };
    }

    const cleanMeta = await sharp(cleanBuffer).metadata();
    const sha256 = createHash("sha256").update(cleanBuffer).digest("hex");

    return {
      ok: true,
      buffer: cleanBuffer,
      mime: outMime,
      bytes: cleanBuffer.length,
      sha256,
      exifStripped: true,
      width: cleanMeta.width,
      height: cleanMeta.height,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/pixel limit|exceeds image limit/i.test(msg)) {
      return {
        ok: false,
        code: "DECOMPRESSION_BOMB",
        error: "Image dimensions exceed safe pixel limits.",
      };
    }
    return {
      ok: false,
      code: "INVALID_IMAGE",
      error: "Image could not be decoded safely.",
    };
  }
}
