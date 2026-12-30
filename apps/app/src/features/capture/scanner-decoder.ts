/**
 * Cross-browser barcode & QR decoder for live camera streams and still photos.
 * Uses native `BarcodeDetector` when supported (Chrome/Edge/Android) and falls
 * back to self-hosted `zxing-wasm` (Safari iOS / Firefox / Desktop).
 */
import { decodeFrameWithZxingFallback } from "@/app/s/barcode-fallback";

export const SCANNER_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "qr_code",
  "data_matrix",
] as const;

interface NativeBarcodeResult {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<NativeBarcodeResult[]>;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: readonly string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

function getNativeCtor(): NativeBarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (
    window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
  ).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

export async function createLiveScannerDecoder(): Promise<{
  backend: "native" | "zxing";
  decodeVideoFrame: (video: HTMLVideoElement) => Promise<string | null>;
}> {
  const Ctor = getNativeCtor();
  if (Ctor) {
    try {
      const supported =
        typeof Ctor.getSupportedFormats === "function"
          ? await Ctor.getSupportedFormats()
          : [];
      const supportedSet = new Set(supported.map((f) => f.toLowerCase()));
      const matchingFormats = SCANNER_FORMATS.filter((f) =>
        supportedSet.size === 0 ? true : supportedSet.has(f),
      );
      if (matchingFormats.length >= 4) {
        const detector = new Ctor({ formats: matchingFormats });
        return {
          backend: "native",
          decodeVideoFrame: async (video: HTMLVideoElement) => {
            if (video.readyState < 2 || video.videoWidth === 0) return null;
            try {
              const results = await detector.detect(video);
              const val = results.find((r) => r.rawValue?.trim())?.rawValue;
              return val ? val.trim() : null;
            } catch {
              return null;
            }
          },
        };
      }
    } catch {
      // Fall through to zxing-wasm
    }
  }

  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;

  return {
    backend: "zxing",
    decodeVideoFrame: async (video: HTMLVideoElement) => {
      if (
        typeof document === "undefined" ||
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        return null;
      }
      const targetWidth = Math.min(960, video.videoWidth);
      const scale = targetWidth / video.videoWidth;
      const targetHeight = Math.max(1, Math.round(video.videoHeight * scale));
      if (!canvas) {
        canvas = document.createElement("canvas");
        ctx = canvas.getContext("2d", { willReadFrequently: true });
      }
      if (!canvas || !ctx) return null;
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }
      ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      return decodeFrameWithZxingFallback(imageData);
    },
  };
}

export async function decodeImageFile(file: File): Promise<string | null> {
  const Ctor = getNativeCtor();
  if (Ctor && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const detector = new Ctor({ formats: SCANNER_FORMATS });
        const results = await detector.detect(bitmap);
        const val = results.find((r) => r.rawValue?.trim())?.rawValue;
        if (val) return val.trim();
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to zxing-wasm
    }
  }
  return decodeFrameWithZxingFallback(file);
}

export function playScanLockFeedback(): void {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(40);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1040;
    gain.gain.value = 0.05;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // ignore audio autoplay restrictions
  }
}
