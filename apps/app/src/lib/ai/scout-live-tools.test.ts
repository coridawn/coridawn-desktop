import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/capture/barcode-lookup", () => ({
  lookupBarcodeWaterfall: vi.fn().mockResolvedValue(null),
}));

vi.mock("@coridawn/services/ai", () => ({
  createScoutVoiceCallTools: () => ({}),
}));

import {
  executeScoutLiveTool,
  normalizeSpokenBarcode,
} from "./scout-live-tools";

const scope = {
  companyId: "comp-1",
  userId: "user-1",
  period: { key: "this_fy" as const, from: "2026-04-01", to: "2027-03-31" },
};

describe("scout-live-tools (Wave 5B)", () => {
  it("normalizes spoken-out-loud barcodes into clean digits", () => {
    expect(
      normalizeSpokenBarcode(
        "eight nine zero one zero - double five two one three four",
      ),
    ).toBe("89010552134");
    expect(normalizeSpokenBarcode("8901 4911 0183 7")).toBe("8901491101837");
    expect(normalizeSpokenBarcode("triple zero seven")).toBe("0007");
  });

  it("emits typed command uiAction for patch_active_form and update_voice_settings", async () => {
    const patchRes = await executeScoutLiveTool({
      scope,
      role: "owner",
      toolName: "patch_active_form",
      args: {
        entityType: "stock_item",
        patch: { sellingPrice: "195", hsnSac: "8482" },
      },
    });
    expect(patchRes.uiAction?.type).toBe("command");
    expect(patchRes.uiAction?.payload).toMatchObject({
      type: "patch_form_fields",
      entityType: "stock_item",
      highlightFields: ["sellingPrice", "hsnSac"],
    });

    const speedRes = await executeScoutLiveTool({
      scope,
      role: "owner",
      toolName: "update_voice_settings",
      args: { key: "speechRate", value: "1.3" },
    });
    expect(speedRes.uiAction?.type).toBe("command");
    expect(speedRes.uiAction?.payload).toMatchObject({
      type: "set_voice_preference",
      key: "speechRate",
      value: 1.3,
    });
  });

  it("opens real production editor stage_draft for open_and_stage_entity", async () => {
    const res = await executeScoutLiveTool({
      scope,
      role: "owner",
      toolName: "open_and_stage_entity",
      args: {
        entityType: "stock_item",
        fields: { name: "Chrome Bearing 6204ZZ", sellingPrice: "185" },
      },
    });
    expect(res.uiAction?.type).toBe("stage_draft");
    expect(res.uiAction?.href).toBe("/items/new");
  });

  it("degrades gracefully on web_accounting_lookup when GEMINI_API_KEY is unset", async () => {
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await executeScoutLiveTool({
        scope,
        role: "owner",
        toolName: "web_accounting_lookup",
        args: { query: "HSN code for steel ball bearings" },
      });
      expect(res.ok).toBe(true);
      expect((res.result as { sources: unknown[] }).sources).toEqual([]);
    } finally {
      if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
    }
  });
});
