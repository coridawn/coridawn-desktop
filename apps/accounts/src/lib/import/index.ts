import type { CompanyImportAdapter } from "./adapter";
import { TallyXmlAdapter } from "./tally-xml";
import { BusyXmlAdapter } from "./busy-xml";
import { CsvTemplateAdapter } from "./csv-template";

export * from "./adapter";
export * from "./tally-xml";
export * from "./busy-xml";
export * from "./csv-template";

const adapters: CompanyImportAdapter[] = [
  new TallyXmlAdapter(),
  new BusyXmlAdapter(),
  new CsvTemplateAdapter(),
];

export function findMatchingAdapter(
  buffer: Buffer,
  filename?: string,
): CompanyImportAdapter | null {
  for (const adapter of adapters) {
    if (adapter.detect(buffer, filename)) {
      return adapter;
    }
  }
  return null;
}

/**
 * Checks if file is a ZIP archive by magic bytes (PK\x03\x04).
 */
export function isZipArchive(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

/**
 * Detects if a user dropped a Tally data folder / proprietary backup format.
 * (e.g. COMPANY.900, TALLY.SAV, *.tsf)
 */
export function isTallyDataFolder(filename?: string): boolean {
  if (!filename) return false;
  const lower = filename.toLowerCase();
  return (
    lower.endsWith(".900") ||
    lower.endsWith(".tsf") ||
    lower.endsWith(".sav") ||
    lower.includes("company.900") ||
    lower.includes("tally.sav")
  );
}
