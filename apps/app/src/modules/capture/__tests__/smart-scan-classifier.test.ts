import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyScanPayload,
  detectBarcodeFormat,
  isCoridawnPairingUrl,
  looksLikeIndianGstin,
  parseUpiUri,
} from "../../../lib/capture/scan-classifier";
import {
  SCAN_COOLDOWN_MS,
  evaluateScanAttempt,
} from "../../../lib/capture/companion-scan-guard";

describe("Smart Scan Classifier & Pairing Self-Scan Guard", () => {
  it("flags Coridawn /s/ pairing URLs and deep-links while allowing regular URLs", () => {
    assert.equal(
      isCoridawnPairingUrl("https://app.coridawn.com/s/tok_abc123456"),
      true,
    );
    assert.equal(
      isCoridawnPairingUrl("http://localhost:3000/s/sample-token-xyz"),
      true,
    );
    assert.equal(isCoridawnPairingUrl("/s/abc123456"), true);
    assert.equal(
      isCoridawnPairingUrl("coridawn-bridge://pair?code=ABC123"),
      true,
    );

    assert.equal(
      isCoridawnPairingUrl("https://example.com/sales/invoices"),
      false,
    );
    assert.equal(isCoridawnPairingUrl("8901058000115"), false);

    const classified = classifyScanPayload(
      "https://coridawn.com/s/tok_99887766",
    );
    assert.equal(classified.scanClass, "pairing_qr");
  });

  it("classifies ISBN-13 (9788131793558) as Books & Publications with HSN 4901 and 0% GST", () => {
    assert.equal(detectBarcodeFormat("9788131793558"), "ISBN-13");
    const classified = classifyScanPayload("9788131793558", "barcode");
    assert.equal(classified.scanClass, "barcode");
    assert.equal(classified.formatLabel, "ISBN-13");
    assert.equal(
      classified.deterministic?.suggestedCategory,
      "Books & Publications",
    );
    assert.equal(classified.deterministic?.suggestedHsn, "4901");
    assert.equal(classified.deterministic?.suggestedGstRate, "0");
    assert.equal(classified.deterministic?.suggestedUnit, "PCS");
  });

  it("classifies India GS1 890 EAN-13 and UPI payment QRs cleanly", () => {
    const ean = classifyScanPayload("8901058000115", "barcode");
    assert.equal(ean.scanClass, "barcode");
    assert.equal(ean.formatLabel, "EAN-13");
    assert.equal(ean.deterministic?.countryHint, "India GS1 (890)");

    const upi = parseUpiUri(
      "upi://pay?pa=sharma.traders@okaxis&pn=Sharma%20Traders&am=450.50&tn=Inv%2012&cu=INR",
    );
    assert.deepEqual(upi, {
      pa: "sharma.traders@okaxis",
      pn: "Sharma Traders",
      am: "450.50",
      tn: "Inv 12",
      tr: null,
      cu: "INR",
    });
    const upiScan = classifyScanPayload(
      "upi://pay?pa=sharma.traders@okaxis&pn=Sharma%20Traders&am=450.50",
    );
    assert.equal(upiScan.scanClass, "upi_qr");
    assert.equal(upiScan.formatLabel, "UPI Payment QR");
  });

  it("extracts and normalizes Indian GSTIN payloads", () => {
    assert.equal(looksLikeIndianGstin("27aabcu9603r1zm"), "27AABCU9603R1ZM");
    const c = classifyScanPayload("27aabcu9603r1zm", "qr");
    assert.equal(c.scanClass, "gstin");
    assert.equal(c.gstin, "27AABCU9603R1ZM");
  });
});

describe("Mobile Companion Duplicate Cooldown & Self-Scan Guard", () => {
  it("blocks pairing QR URLs before sending and enforces 2.5s cooldown with manual override", () => {
    const blockedPairing = evaluateScanAttempt({
      rawValue: "https://app.coridawn.com/s/live-token-123456",
      nowMs: 1000,
      lastAccepted: null,
    });
    assert.equal(blockedPairing.allow, false);
    if (!blockedPairing.allow) {
      assert.equal(blockedPairing.reason, "pairing_qr");
    }

    const first = evaluateScanAttempt({
      rawValue: "9788131793558",
      nowMs: 1000,
      lastAccepted: null,
    });
    assert.equal(first.allow, true);
    if (!first.allow) throw new Error("Expected first scan allowed");
    assert.equal(first.nextState.repeatCount, 1);

    const dupWithinCooldown = evaluateScanAttempt({
      rawValue: "9788131793558",
      nowMs: 1000 + SCAN_COOLDOWN_MS - 100,
      lastAccepted: first.nextState,
    });
    assert.equal(dupWithinCooldown.allow, false);
    if (!dupWithinCooldown.allow) {
      assert.equal(dupWithinCooldown.reason, "cooldown");
      assert.equal(dupWithinCooldown.remainingMs, 100);
    }

    const forced = evaluateScanAttempt({
      rawValue: "9788131793558",
      nowMs: 1500,
      lastAccepted: first.nextState,
      forceRepeat: true,
    });
    assert.equal(forced.allow, true);
    if (!forced.allow) throw new Error("Expected forced scan allowed");
    assert.equal(forced.isRepeat, true);
    assert.equal(forced.nextState.repeatCount, 2);

    const afterCooldown = evaluateScanAttempt({
      rawValue: "9788131793558",
      nowMs: 1500 + SCAN_COOLDOWN_MS + 10,
      lastAccepted: forced.nextState,
    });
    assert.equal(afterCooldown.allow, true);
  });
});
