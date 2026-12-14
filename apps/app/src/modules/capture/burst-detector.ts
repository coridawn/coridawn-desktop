import { parseGstEinvoiceQr } from "@coridawn/tax";
import type { CaptureEventType } from "@coridawn/contracts";

export function selectCaptureConsumer<
  T extends {
    types: ReadonlySet<CaptureEventType>;
    priority: number;
    order: number;
  },
>(consumers: Iterable<T>, eventType: CaptureEventType): T | null {
  let winner: T | null = null;
  for (const entry of consumers) {
    if (!entry.types.has(eventType)) continue;
    if (
      !winner ||
      entry.priority > winner.priority ||
      (entry.priority === winner.priority && entry.order > winner.order)
    ) {
      winner = entry;
    }
  }
  return winner;
}

export interface ScannerBurstConfig {
  /** Max interval between consecutive scanner keystrokes in ms (20-120, default 35 per DEC-04). */
  maxInterKeyMs: number;
  /** Minimum payload length before Enter/Tab terminator triggers a scan (default 4). */
  minLength: number;
  /** Duplicate scan suppression window in ms (default 1500). */
  cooldownMs: number;
  /** When true, duplicate cooldown is skipped (e.g. qty-increment scanning). */
  bypassCooldown: boolean;
  /** Optional prefix/suffix tokens stripped from decoded scan string. */
  stripPrefix?: string;
  stripSuffix?: string;
  /** Require `event.isTrusted === true` (true in production; false in test harness). */
  requireTrusted: boolean;
}

export const DEFAULT_SCANNER_CONFIG: ScannerBurstConfig = {
  maxInterKeyMs: 35,
  minLength: 4,
  cooldownMs: 1500,
  bypassCooldown: false,
  requireTrusted: true,
};

export interface KeyEventLike {
  key: string;
  timeStamp: number;
  isComposing?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isTrusted?: boolean;
  capsLock?: boolean;
  targetAllowsScan?: boolean;
}

export type BurstStepResult =
  | { kind: "ignore" }
  | { kind: "buffered"; swallow: boolean }
  | { kind: "suppressed_cooldown"; value: string; swallow: boolean }
  | { kind: "scan"; value: string; swallow: boolean };

const SHIFTED_DIGIT_ROW: Record<string, string> = {
  "!": "1",
  "@": "2",
  "#": "3",
  $: "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
};

export function clampInterKeyMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_SCANNER_CONFIG.maxInterKeyMs;
  return Math.max(20, Math.min(120, Math.round(ms)));
}

export function normalizeScannerKey(
  key: string,
  capsLock?: boolean,
): string | null {
  if (key.length !== 1) return null;
  if (key in SHIFTED_DIGIT_ROW) {
    return SHIFTED_DIGIT_ROW[key] ?? key;
  }
  if (capsLock && /^[a-zA-Z]$/.test(key)) {
    return key === key.toUpperCase() ? key.toLowerCase() : key.toUpperCase();
  }
  return key;
}

export function stripScannerAffixes(
  raw: string,
  prefix?: string,
  suffix?: string,
): string {
  let out = raw.trim();
  if (prefix && out.startsWith(prefix)) {
    out = out.slice(prefix.length);
  }
  if (suffix && out.endsWith(suffix)) {
    out = out.slice(0, out.length - suffix.length);
  }
  // Remove common ASCII STX (2) / ETX (3) framing bytes without control regexes
  let start = 0;
  let end = out.length;
  while (
    start < end &&
    (out.charCodeAt(start) === 2 || out.charCodeAt(start) === 3)
  ) {
    start++;
  }
  while (
    end > start &&
    (out.charCodeAt(end - 1) === 2 || out.charCodeAt(end - 1) === 3)
  ) {
    end--;
  }
  return out.slice(start, end).trim();
}

export function classifyCapturePayload(rawValue: string): "barcode" | "tax_qr" {
  const trimmed = rawValue.trim();
  if (trimmed.startsWith("eyJ") && trimmed.split(".").length === 3) {
    const decoded = parseGstEinvoiceQr(trimmed);
    if (decoded.ok || decoded.header?.alg) {
      return "tax_qr";
    }
  }
  return "barcode";
}

/**
 * Pure burst-detection state machine for USB/Bluetooth HID barcode guns.
 * Isolates timing jitter, shifted digits, Caps Lock inversion, and duplicate cooldowns.
 */
export class ScannerBurstDetector {
  private buffer = "";
  private lastKeyAt = -1;
  private lastScanValue = "";
  private lastScanAt = -Infinity;
  private config: ScannerBurstConfig;

  constructor(config?: Partial<ScannerBurstConfig>) {
    this.config = {
      ...DEFAULT_SCANNER_CONFIG,
      ...config,
      maxInterKeyMs: clampInterKeyMs(
        config?.maxInterKeyMs ?? DEFAULT_SCANNER_CONFIG.maxInterKeyMs,
      ),
    };
  }

  updateConfig(next: Partial<ScannerBurstConfig>) {
    this.config = {
      ...this.config,
      ...next,
      maxInterKeyMs: clampInterKeyMs(
        next.maxInterKeyMs ?? this.config.maxInterKeyMs,
      ),
    };
  }

  reset() {
    this.buffer = "";
    this.lastKeyAt = -1;
  }

  feed(ev: KeyEventLike): BurstStepResult {
    if (ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey) {
      this.reset();
      return { kind: "ignore" };
    }
    if (this.config.requireTrusted && ev.isTrusted === false) {
      return { kind: "ignore" };
    }

    const now = ev.timeStamp;
    const isTerminator = ev.key === "Enter" || ev.key === "Tab";

    if (isTerminator) {
      const withinBurst =
        this.lastKeyAt >= 0 &&
        now - this.lastKeyAt <= this.config.maxInterKeyMs * 2;
      const cleaned = stripScannerAffixes(
        this.buffer,
        this.config.stripPrefix,
        this.config.stripSuffix,
      );
      this.reset();

      if (!withinBurst || cleaned.length < this.config.minLength) {
        return { kind: "ignore" };
      }

      const swallow = !ev.targetAllowsScan;
      if (
        !this.config.bypassCooldown &&
        cleaned === this.lastScanValue &&
        now - this.lastScanAt < this.config.cooldownMs
      ) {
        return { kind: "suppressed_cooldown", value: cleaned, swallow };
      }

      this.lastScanValue = cleaned;
      this.lastScanAt = now;
      return { kind: "scan", value: cleaned, swallow };
    }

    const ch = normalizeScannerKey(ev.key, ev.capsLock);
    if (!ch) {
      return { kind: "ignore" };
    }

    if (
      this.lastKeyAt >= 0 &&
      now - this.lastKeyAt > this.config.maxInterKeyMs
    ) {
      this.buffer = "";
    }

    this.buffer += ch;
    this.lastKeyAt = now;

    // Swallow once we clearly observe a rapid multi-character scanner burst (>= 2 fast chars)
    const swallow = !ev.targetAllowsScan && this.buffer.length >= 2;
    return { kind: "buffered", swallow };
  }
}
