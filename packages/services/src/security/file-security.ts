export interface FileValidationResult {
  valid: boolean;
  mimeType?: string;
  error?: string;
}

const _ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Validates file safety using magic byte signatures (first bytes of binary buffer).
 * Prevents file-extension spoofing (e.g. an executable or script disguised as .png).
 */
export function validateFileSafety(
  buffer: Uint8Array | Buffer,
  fileName: string,
): FileValidationResult {
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size exceeds the 5 MB security limit (received ${Math.round(buffer.length / 1024)} KB).`,
    };
  }

  // 1. Block dangerous extensions
  const lowerName = fileName.toLowerCase();
  const dangerousExtensions = [
    ".exe",
    ".bat",
    ".cmd",
    ".sh",
    ".php",
    ".js",
    ".ts",
    ".html",
    ".svg",
    ".dll",
  ];
  for (const ext of dangerousExtensions) {
    if (lowerName.endsWith(ext)) {
      return {
        valid: false,
        error: `Uploading files with extension '${ext}' is prohibited for security reasons.`,
      };
    }
  }

  // 2. Validate Magic Bytes
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: "image/png" };
  }

  // PDF: 25 50 44 46 (%PDF)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return { valid: true, mimeType: "application/pdf" };
  }

  return {
    valid: false,
    error:
      "Invalid file signature. Only authentic JPEG, PNG, and PDF files are accepted.",
  };
}
