import { describe, expect, it } from "vitest";
import { captureEventSchema, generateUuidV7 } from "../capture";

describe("CaptureEvent contract & UUID v7 generator", () => {
  it("generates monotonic RFC 9562 UUID v7 identifiers", () => {
    const a = generateUuidV7(1700000000000);
    const b = generateUuidV7(1700000001000);
    expect(a).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(b).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(a < b).toBe(true);
  });

  it("validates barcode and document events and rejects missing payload", () => {
    const okBarcode = captureEventSchema.safeParse({
      id: generateUuidV7(),
      type: "barcode",
      source: "hardware_scanner",
      rawValue: "8901058000115",
      capturedAt: "2026-11-29T18:00:00.000Z",
    });
    expect(okBarcode.success).toBe(true);

    const okBlob = captureEventSchema.safeParse({
      id: generateUuidV7(),
      type: "document",
      source: "companion_photo",
      blobRef: {
        blobId: generateUuidV7(),
        mime: "image/jpeg",
        bytes: 102400,
      },
      capturedAt: "2026-11-29T18:00:00.000Z",
    });
    expect(okBlob.success).toBe(true);

    const missingBoth = captureEventSchema.safeParse({
      id: generateUuidV7(),
      type: "barcode",
      source: "hardware_scanner",
      capturedAt: "2026-11-29T18:00:00.000Z",
    });
    expect(missingBoth.success).toBe(false);

    const oversize = captureEventSchema.safeParse({
      id: generateUuidV7(),
      type: "document",
      source: "share_target",
      blobRef: {
        blobId: generateUuidV7(),
        mime: "application/pdf",
        bytes: 5 * 1024 * 1024 + 1,
      },
      capturedAt: "2026-11-29T18:00:00.000Z",
    });
    expect(oversize.success).toBe(false);
  });
});
