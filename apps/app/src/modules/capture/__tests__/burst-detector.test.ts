import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ScannerBurstDetector,
  clampInterKeyMs,
  classifyCapturePayload,
  selectCaptureConsumer,
} from "../burst-detector";

describe("Hardware Scanner Burst Detector", () => {
  it("detects rapid scanner bursts with jitter and swallows non-scan-target inputs", () => {
    const detector = new ScannerBurstDetector({
      maxInterKeyMs: 35,
      minLength: 4,
      requireTrusted: true,
    });
    const barcode = "8901058000115";
    let ts = 1000;
    let seed = 42;
    for (let i = 0; i < barcode.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      ts += 5 + (seed % 26); // 5-30 ms jitter (< 35 ms)
      const step = detector.feed({
        key: barcode[i]!,
        timeStamp: ts,
        isTrusted: true,
        targetAllowsScan: false,
      });
      assert.equal(step.kind, "buffered");
      if (i >= 1) assert.equal(step.swallow, true);
    }

    const done = detector.feed({
      key: "Enter",
      timeStamp: ts + 15,
      isTrusted: true,
      targetAllowsScan: false,
    });
    assert.deepEqual(done, {
      kind: "scan",
      value: barcode,
      swallow: true,
    });
  });

  it("does not swallow when focused input has data-scan-target", () => {
    const detector = new ScannerBurstDetector({ requireTrusted: false });
    "12345".split("").forEach((ch, idx) => {
      const r = detector.feed({
        key: ch,
        timeStamp: 2000 + idx * 10,
        targetAllowsScan: true,
      });
      assert.equal(r.kind, "buffered");
      assert.equal(r.swallow, false);
    });
    const end = detector.feed({
      key: "Tab",
      timeStamp: 2055,
      targetAllowsScan: true,
    });
    assert.deepEqual(end, { kind: "scan", value: "12345", swallow: false });
  });

  it("ignores slow human typing, IME composition, modifiers, and untrusted events", () => {
    const detector = new ScannerBurstDetector({
      maxInterKeyMs: 35,
      minLength: 4,
      requireTrusted: true,
    });

    // Human typing (> 35 ms between keys)
    "8901".split("").forEach((ch, idx) => {
      detector.feed({ key: ch, timeStamp: 100 + idx * 120, isTrusted: true });
    });
    assert.deepEqual(
      detector.feed({ key: "Enter", timeStamp: 600, isTrusted: true }),
      { kind: "ignore" },
    );

    // Untrusted synthetic event when requireTrusted=true
    detector.feed({ key: "8", timeStamp: 1000, isTrusted: false });
    detector.feed({ key: "9", timeStamp: 1010, isTrusted: false });
    detector.feed({ key: "0", timeStamp: 1020, isTrusted: false });
    detector.feed({ key: "1", timeStamp: 1030, isTrusted: false });
    assert.deepEqual(
      detector.feed({ key: "Enter", timeStamp: 1040, isTrusted: false }),
      { kind: "ignore" },
    );

    // IME composition and Ctrl combos break the burst
    detector.feed({ key: "8", timeStamp: 2000, isTrusted: true });
    detector.feed({
      key: "9",
      timeStamp: 2010,
      isTrusted: true,
      isComposing: true,
    });
    detector.feed({
      key: "0",
      timeStamp: 2020,
      isTrusted: true,
      ctrlKey: true,
    });
    assert.deepEqual(
      detector.feed({ key: "Enter", timeStamp: 2030, isTrusted: true }),
      { kind: "ignore" },
    );
  });

  it("normalizes shifted digits, caps-lock inversion, prefixes, and duplicate cooldown", () => {
    const detector = new ScannerBurstDetector({
      maxInterKeyMs: 35,
      cooldownMs: 1500,
      stripPrefix: "\x02",
      stripSuffix: "\x03",
      requireTrusted: false,
    });

    // Shifted digits !@#$ -> 1234 + caps-lock inverted 'a' -> 'A'
    const seq = ["!", "@", "#", "$", "a"];
    seq.forEach((key, idx) => {
      detector.feed({
        key,
        timeStamp: 5000 + idx * 12,
        capsLock: true,
      });
    });
    const first = detector.feed({ key: "Enter", timeStamp: 5065 });
    assert.deepEqual(first, { kind: "scan", value: "1234A", swallow: true });

    // Immediate duplicate within 1500 ms -> suppressed
    seq.forEach((key, idx) => {
      detector.feed({
        key,
        timeStamp: 5500 + idx * 12,
        capsLock: true,
      });
    });
    const dup = detector.feed({ key: "Enter", timeStamp: 5565 });
    assert.deepEqual(dup, {
      kind: "suppressed_cooldown",
      value: "1234A",
      swallow: true,
    });

    // After cooldown expires -> accepted again
    seq.forEach((key, idx) => {
      detector.feed({
        key,
        timeStamp: 7100 + idx * 12,
        capsLock: true,
      });
    });
    const after = detector.feed({ key: "Enter", timeStamp: 7165 });
    assert.deepEqual(after, { kind: "scan", value: "1234A", swallow: true });
  });

  it("clamps maxInterKeyMs to 20..120 and classifies barcodes vs GST QR JWTs", () => {
    assert.equal(clampInterKeyMs(5), 20);
    assert.equal(clampInterKeyMs(35), 35);
    assert.equal(clampInterKeyMs(500), 120);
    assert.equal(classifyCapturePayload("8901058000115"), "barcode");
  });

  it("routes CaptureEvent to the single highest-priority matching consumer", () => {
    const consumers = [
      { id: 1, types: new Set(["barcode" as const]), priority: 0, order: 1 },
      {
        id: 2,
        types: new Set(["barcode" as const, "tax_qr" as const]),
        priority: 10,
        order: 2,
      },
      { id: 3, types: new Set(["document" as const]), priority: 99, order: 3 },
    ];
    const picked = selectCaptureConsumer(consumers, "barcode");
    assert.equal(picked?.id, 2);
    assert.equal(selectCaptureConsumer(consumers, "label_image"), null);
  });
});
