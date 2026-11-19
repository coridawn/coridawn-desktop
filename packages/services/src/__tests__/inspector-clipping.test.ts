import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const INSPECTOR_DIR = path.resolve(
  __dirname,
  "../../../../apps/app/src/modules/transactions/components/entry-flow/v3/inspector",
);

describe("Phase W4: Inspector Right-Edge Clipping & Responsive Layout (D8)", () => {
  it("inspector directory exists with all 5 Shopify tabs", () => {
    expect(fs.existsSync(INSPECTOR_DIR)).toBe(true);
    const expectedFiles = [
      "ShopifyInspector.tsx",
      "DocumentTab.tsx",
      "CollectTab.tsx",
      "RemindTab.tsx",
      "BooksTab.tsx",
      "StyleTab.tsx",
    ];

    for (const file of expectedFiles) {
      const filePath = path.join(INSPECTOR_DIR, file);
      expect(fs.existsSync(filePath), `Missing ${file}`).toBe(true);
    }
  });

  it("inspector root container prevents horizontal scroll (overflow-x-hidden)", () => {
    const mainPath = path.join(INSPECTOR_DIR, "ShopifyInspector.tsx");
    const content = fs.readFileSync(mainPath, "utf-8");

    expect(content).toContain("overflow-x-hidden");
    expect(content).toContain("max-w-full");
    expect(content).toContain("grid-cols-5");
  });

  it("all inspector tabs use min-w-0 to prevent text overflow clipping", () => {
    const tabFiles = [
      "DocumentTab.tsx",
      "CollectTab.tsx",
      "RemindTab.tsx",
      "BooksTab.tsx",
      "StyleTab.tsx",
    ];

    for (const file of tabFiles) {
      const filePath = path.join(INSPECTOR_DIR, file);
      const content = fs.readFileSync(filePath, "utf-8");

      // Verify min-w-0 is used on flex children
      expect(
        content.includes("min-w-0"),
        `${file} should use min-w-0 to avoid flex clipping`,
      ).toBe(true);

      // Verify no hardcoded overflowing fixed widths like w-[400px], w-[500px]
      const fixedWidthMatches = content.match(/w-\[(\d+)px\]/g) || [];
      for (const m of fixedWidthMatches) {
        const num = parseInt(m.replace(/\D/g, ""), 10);
        expect(
          num,
          `${file} has oversized fixed width ${m}`,
        ).toBeLessThanOrEqual(360);
      }
    }
  });

  it("SettingRow enforces min-w-0 on label and shrink-0 on control", () => {
    const railCardPath = path.resolve(
      __dirname,
      "../../../../apps/app/src/modules/transactions/components/entry-flow/v3/rail/RailCard.tsx",
    );
    const content = fs.readFileSync(railCardPath, "utf-8");

    expect(content).toContain("min-w-0");
    expect(content).toContain("shrink-0");
    expect(content).toContain("min-h-[56px]");
  });

  it("Inspector supports Alt+1 through Alt+5 keyboard navigation and persists tab", () => {
    const mainPath = path.join(INSPECTOR_DIR, "ShopifyInspector.tsx");
    const content = fs.readFileSync(mainPath, "utf-8");

    expect(content).toContain("Alt+1");
    expect(content).toContain("Alt+2");
    expect(content).toContain("Alt+3");
    expect(content).toContain("Alt+4");
    expect(content).toContain("Alt+5");
    expect(content).toContain("localStorage");
  });
});
