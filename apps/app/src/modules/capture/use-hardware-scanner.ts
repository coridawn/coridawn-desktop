"use client";

import * as React from "react";
import {
  captureEventSchema,
  generateUuidV7,
  type CaptureEvent,
} from "@indisoftpro/contracts";
import {
  ScannerBurstDetector,
  classifyCapturePayload,
  clampInterKeyMs,
} from "./burst-detector";

export interface ScannerSettings {
  maxInterKeyMs: number;
  cooldownMs: number;
  bypassCooldown: boolean;
  muted: boolean;
  enabled: boolean;
}

export const DEFAULT_SCANNER_SETTINGS: ScannerSettings = {
  maxInterKeyMs: 35,
  cooldownMs: 1500,
  bypassCooldown: false,
  muted: false,
  enabled: true,
};

const SETTINGS_STORAGE_KEY = "indisoftpro.capture.scanner.v1";

export function loadScannerSettings(): ScannerSettings {
  if (typeof window === "undefined") return DEFAULT_SCANNER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SCANNER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ScannerSettings>;
    return {
      maxInterKeyMs: clampInterKeyMs(
        parsed.maxInterKeyMs ?? DEFAULT_SCANNER_SETTINGS.maxInterKeyMs,
      ),
      cooldownMs:
        typeof parsed.cooldownMs === "number" && parsed.cooldownMs >= 0
          ? Math.min(10000, Math.round(parsed.cooldownMs))
          : DEFAULT_SCANNER_SETTINGS.cooldownMs,
      bypassCooldown: Boolean(parsed.bypassCooldown),
      muted: Boolean(parsed.muted),
      enabled: parsed.enabled !== false,
    };
  } catch {
    return DEFAULT_SCANNER_SETTINGS;
  }
}

export function saveScannerSettings(settings: ScannerSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function playCaptureTone(kind: "ok" | "unknown", muted: boolean): void {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playBeep = (startOffset: number, freq: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.06, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur);
    };
    if (kind === "ok") {
      playBeep(0, 880, 0.09);
    } else {
      playBeep(0, 440, 0.08);
      playBeep(0.11, 330, 0.11);
    }
  } catch {
    // Audio unavailable or blocked by autoplay policy
  }
}

declare global {
  interface Window {
    __indisoftproInjectScan?: (rawValue: string) => void;
  }
}

export function useHardwareScanner(
  settings: ScannerSettings,
  onCapture: (event: CaptureEvent) => void,
): { lastCapturedAt: number | null } {
  const [lastCapturedAt, setLastCapturedAt] = React.useState<number | null>(
    null,
  );
  const onCaptureRef = React.useRef(onCapture);
  onCaptureRef.current = onCapture;

  const detectorRef = React.useRef<ScannerBurstDetector | null>(null);
  if (!detectorRef.current) {
    detectorRef.current = new ScannerBurstDetector({
      maxInterKeyMs: settings.maxInterKeyMs,
      cooldownMs: settings.cooldownMs,
      bypassCooldown: settings.bypassCooldown,
      requireTrusted: process.env.NODE_ENV === "production",
    });
  }

  React.useEffect(() => {
    detectorRef.current?.updateConfig({
      maxInterKeyMs: settings.maxInterKeyMs,
      cooldownMs: settings.cooldownMs,
      bypassCooldown: settings.bypassCooldown,
      requireTrusted: process.env.NODE_ENV === "production",
    });
  }, [settings]);

  const emitRaw = React.useCallback((rawValue: string) => {
    const type = classifyCapturePayload(rawValue);
    const candidate = captureEventSchema.safeParse({
      id: generateUuidV7(),
      type,
      source: type === "tax_qr" ? "gst_qr" : "hardware_scanner",
      rawValue,
      capturedAt: new Date().toISOString(),
      deviceLabel: "HID Scanner",
    });
    if (!candidate.success) return;
    setLastCapturedAt(Date.now());
    onCaptureRef.current(candidate.data);
  }, []);

  React.useEffect(() => {
    if (!settings.enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const targetAllowsScan = Boolean(target?.closest?.("[data-scan-target]"));
      const capsLock =
        typeof e.getModifierState === "function"
          ? e.getModifierState("CapsLock")
          : false;

      const step = detectorRef.current!.feed({
        key: e.key,
        timeStamp: e.timeStamp,
        isComposing: e.isComposing,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        isTrusted: e.isTrusted,
        capsLock,
        targetAllowsScan,
      });

      if (step.kind === "buffered" && step.swallow) {
        e.preventDefault();
        e.stopPropagation();
      } else if (step.kind === "suppressed_cooldown" && step.swallow) {
        e.preventDefault();
        e.stopPropagation();
      } else if (step.kind === "scan") {
        if (step.swallow) {
          e.preventDefault();
          e.stopPropagation();
        }
        emitRaw(step.value);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    if (process.env.NODE_ENV !== "production") {
      window.__indisoftproInjectScan = emitRaw;
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      if (process.env.NODE_ENV !== "production") {
        delete window.__indisoftproInjectScan;
      }
    };
  }, [emitRaw, settings.enabled]);

  return { lastCapturedAt };
}
