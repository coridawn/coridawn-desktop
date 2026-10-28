import sharp from "sharp";
import { identiconDataUri, identiconSvg } from "@indisoftpro/identicon";

export type AllowedImageFormat = "png" | "jpeg" | "webp" | "svg";

export interface LogoProcessResult {
  dataUri: string;
  format: AllowedImageFormat;
  width: number;
  height: number;
}

/**
 * Checks magic bytes of buffer to detect real image format without trusting extension or MIME header.
 */
export function detectImageFormat(buffer: Buffer): AllowedImageFormat | null {
  if (buffer.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }

  // WebP: RIFF .... WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }

  // SVG: text check for <svg
  const head = buffer.slice(0, 1024).toString("utf-8").trim().toLowerCase();
  if (
    head.includes("<svg") ||
    (head.startsWith("<?xml") && head.includes("<svg"))
  ) {
    return "svg";
  }

  return null;
}

/**
 * Strips script tags, inline event handlers, and javascript: links from SVG.
 * Rejects if dangerous active elements are detected.
 */
export function sanitiseSvg(
  svgString: string,
): { ok: true; svg: string } | { ok: false; error: string } {
  const lower = svgString.toLowerCase();

  // Check for dangerous patterns
  if (
    lower.includes("<script") ||
    lower.includes("javascript:") ||
    lower.includes('xlink:href="javascript:') ||
    lower.includes("onerror=") ||
    lower.includes("onload=") ||
    lower.includes("onclick=") ||
    lower.includes("<object") ||
    lower.includes("<embed") ||
    lower.includes("<iframe")
  ) {
    return {
      ok: false,
      error: "SVG contains prohibited scripts or executable handlers",
    };
  }

  if (!lower.includes("<svg") || !lower.includes("</svg>")) {
    return { ok: false, error: "Invalid SVG format" };
  }

  return { ok: true, svg: svgString };
}

/**
 * Processes uploaded image:
 * - Raster: resizes to max 512x512, converts to WebP, strips EXIF/metadata
 * - SVG: validates and sanitises
 */
export async function processLogoUpload(
  buffer: Buffer,
  maxSizeBytes = 1024 * 1024, // 1 MB cap
): Promise<LogoProcessResult> {
  if (buffer.length > maxSizeBytes) {
    throw new Error(
      `Logo exceeds maximum allowed size of 1 MB (${buffer.length} bytes)`,
    );
  }

  const format = detectImageFormat(buffer);
  if (!format) {
    throw new Error("Unsupported image format. Allowed: PNG, JPG, WebP, SVG.");
  }

  if (format === "svg") {
    const rawSvg = buffer.toString("utf-8");
    const sanitised = sanitiseSvg(rawSvg);
    if (!sanitised.ok) {
      throw new Error(`SVG rejected: ${sanitised.error}`);
    }
    const b64 = Buffer.from(sanitised.svg, "utf-8").toString("base64");
    return {
      dataUri: `data:image/svg+xml;base64,${b64}`,
      format: "svg",
      width: 512,
      height: 512,
    };
  }

  // Raster image processing via Sharp:
  // Re-encode to 512px max, strip metadata, export as WebP
  const processed = await sharp(buffer)
    .resize(512, 512, {
      fit: "inside",
      withoutEnlargement: false,
    })
    .toFormat("webp", { quality: 90 })
    .toBuffer();

  const metadata = await sharp(processed).metadata();

  const b64 = processed.toString("base64");
  return {
    dataUri: `data:image/webp;base64,${b64}`,
    format: "webp",
    width: metadata.width || 512,
    height: metadata.height || 512,
  };
}

/**
 * Generates a GitHub-style identicon SVG from a stable seed (company name or id)
 * using our zero-dependency @indisoftpro/identicon package.
 */
export function generateIdenticonSvg(seed: string, size = 512): string {
  return identiconSvg(seed, { size });
}

/**
 * Returns data URI of an identicon SVG.
 */
export function generateIdenticonDataUri(seed: string, size = 512): string {
  return identiconDataUri(seed, { size });
}
