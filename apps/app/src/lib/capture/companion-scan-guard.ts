import { classifyScanPayload, isCoridawnPairingUrl } from "./scan-classifier";

export const SCAN_COOLDOWN_MS = 2500;

export interface LastAcceptedScanState {
  value: string;
  atMs: number;
  repeatCount: number;
}

export type ScanGuardDecision =
  | {
      allow: true;
      normalizedValue: string;
      formatLabel: string;
      nextState: LastAcceptedScanState;
      isRepeat: boolean;
    }
  | {
      allow: false;
      reason: "empty" | "pairing_qr" | "cooldown";
      normalizedValue: string;
      formatLabel: string;
      remainingMs: number;
    };

export function evaluateScanAttempt(input: {
  rawValue: string;
  nowMs: number;
  lastAccepted: LastAcceptedScanState | null;
  forceRepeat?: boolean;
  kindHint?: "barcode" | "qr";
  cooldownMs?: number;
}): ScanGuardDecision {
  const trimmed = input.rawValue.trim();
  const classification = classifyScanPayload(trimmed, input.kindHint);
  if (!trimmed) {
    return {
      allow: false,
      reason: "empty",
      normalizedValue: "",
      formatLabel: "Empty scan",
      remainingMs: 0,
    };
  }

  if (isCoridawnPairingUrl(trimmed)) {
    return {
      allow: false,
      reason: "pairing_qr",
      normalizedValue: trimmed,
      formatLabel: classification.formatLabel,
      remainingMs: 0,
    };
  }

  const cooldownWindow = input.cooldownMs ?? SCAN_COOLDOWN_MS;
  const sameAsLast =
    input.lastAccepted !== null && input.lastAccepted.value === trimmed;
  const elapsed = input.lastAccepted
    ? input.nowMs - input.lastAccepted.atMs
    : Number.POSITIVE_INFINITY;

  if (sameAsLast && !input.forceRepeat && elapsed < cooldownWindow) {
    return {
      allow: false,
      reason: "cooldown",
      normalizedValue: trimmed,
      formatLabel: classification.formatLabel,
      remainingMs: Math.max(0, cooldownWindow - elapsed),
    };
  }

  const repeatCount = sameAsLast
    ? (input.lastAccepted?.repeatCount ?? 1) + 1
    : 1;
  return {
    allow: true,
    normalizedValue: trimmed,
    formatLabel: classification.formatLabel,
    isRepeat: sameAsLast,
    nextState: {
      value: trimmed,
      atMs: input.nowMs,
      repeatCount,
    },
  };
}
