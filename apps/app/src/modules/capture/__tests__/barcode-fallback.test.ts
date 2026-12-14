import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  decodeFrameWithZxingFallback,
  initZxingFallback,
  UNSUPPORTED_SCANNER_MESSAGE,
} from "../../../app/s/barcode-fallback";

describe("T1 — 1D Barcode Fallback Decoder (zxing-wasm self-hosted)", () => {
  it("decodes a <= 20 KB EAN-13 PNG fixture using the self-hosted zxing_reader.wasm", async () => {
    const fixturePath = path.resolve(
      process.cwd(),
      "apps/app/src/modules/capture/__tests__/fixtures/ean13-8901058000115.png",
    );
    const wasmPath = path.resolve(
      process.cwd(),
      "apps/app/public/wasm/zxing_reader.wasm",
    );
    const stat = fs.statSync(fixturePath);
    assert.ok(
      stat.size > 0 && stat.size <= 20 * 1024,
      `Expected <=20KB PNG, got ${stat.size}B`,
    );
    assert.ok(
      fs.existsSync(wasmPath),
      "Self-hosted zxing_reader.wasm must exist in public/wasm",
    );

    const wasmBytes = new Uint8Array(fs.readFileSync(wasmPath));
    const buf = new Uint8Array(fs.readFileSync(fixturePath));
    const decoded = await decodeFrameWithZxingFallback(buf, {
      wasmBinary: wasmBytes,
    });
    assert.equal(decoded, "8901058000115");
  });

  it("fails closed without throwing when WASM asset cannot be loaded and exposes honest guidance copy", async () => {
    const ok = await initZxingFallback({
      wasmPath: path.resolve(
        process.cwd(),
        "apps/app/public/wasm/nonexistent.wasm",
      ),
    });
    assert.equal(ok, false);
    assert.equal(
      UNSUPPORTED_SCANNER_MESSAGE,
      "Live barcode scanning isn't supported in this browser — use Choose photo or a barcode gun.",
    );
  });
});
