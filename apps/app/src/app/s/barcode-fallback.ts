export const REQUIRED_COMPANION_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "code_128",
  "qr_code",
] as const;

export const UNSUPPORTED_SCANNER_MESSAGE =
  "Live barcode scanning isn't supported in this browser — use Choose photo or a barcode gun.";

export async function hasNativeFullBarcodeDetector(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const Ctor = (
    window as unknown as {
      BarcodeDetector?: {
        getSupportedFormats?: () => Promise<string[]>;
      };
    }
  ).BarcodeDetector;
  if (!Ctor || typeof Ctor.getSupportedFormats !== "function") {
    return false;
  }
  try {
    const supported = await Ctor.getSupportedFormats();
    const set = new Set(supported.map((f) => f.toLowerCase()));
    return REQUIRED_COMPANION_FORMATS.every((fmt) => set.has(fmt));
  } catch {
    return false;
  }
}

export interface ZxingFallbackOptions {
  wasmPath?: string;
  wasmBinary?: Uint8Array | ArrayBuffer;
}

function buildModuleOverrides(options?: ZxingFallbackOptions) {
  const targetWasm = options?.wasmPath ?? "/wasm/zxing_reader.wasm";
  if (options?.wasmBinary) {
    return { wasmBinary: options.wasmBinary };
  }
  return {
    locateFile: (path: string) => (path.endsWith(".wasm") ? targetWasm : path),
  };
}

export async function initZxingFallback(
  options?: ZxingFallbackOptions,
): Promise<boolean> {
  try {
    const mod = await import("zxing-wasm/reader");
    await mod.prepareZXingModule({
      overrides: buildModuleOverrides(options),
      equalityFn: () => false,
      fireImmediately: true,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Lazy 1D + QR fallback decoder backed by self-hosted `zxing-wasm` (`/wasm/zxing_reader.wasm`).
 * Never throws: returns `null` if WASM cannot initialize so manual entry and photo upload stay usable.
 */
export async function decodeFrameWithZxingFallback(
  input: ImageData | Uint8Array | ArrayBuffer | Blob,
  options?: ZxingFallbackOptions,
): Promise<string | null> {
  try {
    const mod = await import("zxing-wasm/reader");
    await mod.prepareZXingModule({
      overrides: buildModuleOverrides(options),
      equalityFn: options ? () => false : Object.is,
      fireImmediately: true,
    });
    const results = await mod.readBarcodes(input, {
      formats: ["EAN-13", "EAN-8", "UPC-A", "UPC-E", "Code128", "QRCode"],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    });
    const first = results.find((r) => r.isValid && r.text);
    return first?.text ?? null;
  } catch {
    return null;
  }
}
