import { describe, expect, it, vi } from "vitest";
import {
  decodeGs1Country,
  detectBarcodeFormat,
  lookupBarcodeWaterfall,
  mapQuantityToUom,
  parseGs1128Fields,
} from "../barcode-lookup";

describe("barcode-lookup waterfall", () => {
  it("decodes GS1 country prefixes including India 890", () => {
    expect(decodeGs1Country("8906102291167")).toBe("GS1 India");
    expect(decodeGs1Country("0673419391900")).toBe("GS1 US / Canada");
    expect(decodeGs1Country("5012345678900")).toBe("GS1 UK");
  });

  it("detects formats and parses GS1-128 batch/expiry", () => {
    expect(detectBarcodeFormat("8906102291167")).toBe("EAN-13");
    expect(detectBarcodeFormat("067341939190")).toBe("UPC-A");
    expect(detectBarcodeFormat("upi://pay?pa=shop@upi")).toBe("UPI QR");
    const gs1 = parseGs1128Fields("(01)08906102291167(10)BATCH42(17)270630");
    expect(gs1.gtin).toBe("08906102291167");
    expect(gs1.batchNo).toBe("BATCH42");
    expect(gs1.expiryDate).toBe("2027-06-30");
  });

  it("maps pack quantities to Coridawn base UOM", () => {
    expect(mapQuantityToUom("500g")).toBe("Grams");
    expect(mapQuantityToUom("1.5 kg")).toBe("Kilograms");
    expect(mapQuantityToUom("500 ml")).toBe("Millilitres");
    expect(mapQuantityToUom("1 L")).toBe("Litres");
    expect(mapQuantityToUom("12 pcs")).toBe("Pcs");
  });

  it("returns enriched metadata from OpenFoodFacts mock", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name: "Organic Turmeric Powder",
          brands: "CoriFoods",
          categories: "en:Spices, Turmeric",
          quantity: "500g",
          image_front_small_url: "https://images.example/turmeric.jpg",
        },
      }),
    });

    const result = await lookupBarcodeWaterfall({
      code: "8906102291167",
      skipDb: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.source).toBe("openfoodfacts");
    expect(result.title).toBe("Organic Turmeric Powder");
    expect(result.brand).toBe("CoriFoods");
    expect(result.suggestedUom).toBe("Grams");
    expect(result.gs1Country).toBe("GS1 India");
  });

  it("falls back to UPCitemdb when OpenFacts sources return empty", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [
            {
              title: "LEGO Technic Car",
              brand: "LEGO",
              category: "Toys",
              description: "Building set",
              images: ["https://images.example/lego.jpg"],
            },
          ],
        }),
      });

    const result = await lookupBarcodeWaterfall({
      code: "0673419391900",
      skipDb: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.source).toBe("upcitemdb");
    expect(result.title).toBe("LEGO Technic Car");
    expect(result.brand).toBe("LEGO");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("handles network failures gracefully and returns unmatched", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("timeout"));
    const result = await lookupBarcodeWaterfall({
      code: "8906102291167",
      skipDb: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.source).toBe("unmatched");
    expect(result.gs1Country).toBe("GS1 India");
    expect(result.format).toBe("EAN-13");
  });
});
