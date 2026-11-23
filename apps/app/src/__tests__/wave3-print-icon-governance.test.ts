import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

describe("Wave 3: Unified Print Engine & 100% Hugeicons Governance", () => {
  it("print.css preserves [data-print-root] inside AppFrame, hides [data-print-hide] chrome, repeats thead, and forces light-paper theme", async () => {
    const printCss = fs.readFileSync(
      path.join(repoRoot, "packages/ui/src/styles/print.css"),
      "utf8",
    );

    assert.equal(printCss.includes("body * {\n    visibility: hidden"), false);
    assert.equal(printCss.includes("@page a4-portrait"), true);
    assert.equal(printCss.includes("@page a4-landscape"), true);
    assert.equal(printCss.includes("@page thermal-80"), true);
    assert.equal(printCss.includes("@page thermal-58"), true);

    const browser = await chromium.launch();
    const page = await browser.newPage();
    try {
      await page.setContent(`
        <!DOCTYPE html>
        <html class="dark" data-theme="dark">
          <head>
            <style>${printCss}</style>
          </head>
          <body>
            <div data-slot="app-frame" style="height: 100dvh; overflow: hidden; display: flex;">
              <aside data-print-hide>Primary Sidebar</aside>
              <div data-slot="app-frame-main" style="height: 100%; overflow-y: auto; flex: 1;">
                <header data-print-hide>Sticky FrameHeader</header>
                <main data-print-root data-print-paper="a4-portrait">
                  <h1>Tax Invoice INV/26-27/0001</h1>
                  <div data-slot="data-grid" style="height: 200px; overflow: hidden;">
                    <div data-slot="data-grid-scroll-area" style="height: 200px; overflow: auto;">
                      <table>
                        <thead>
                          <tr><th>Item</th><th>Amount</th></tr>
                        </thead>
                        <tbody>
                          ${Array.from(
                            { length: 60 },
                            (_, i) =>
                              `<tr><td>Item ${i + 1}</td><td>100.00</td></tr>`,
                          ).join("")}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </main>
                <aside data-ai-panel data-print-hide>AI Assistant Panel</aside>
              </div>
            </div>
          </body>
        </html>
      `);

      await page.emulateMedia({ media: "print" });

      const printRootBox = await page
        .locator("[data-print-root]")
        .boundingBox();
      assert.ok(printRootBox);
      assert.ok(printRootBox.width > 200);
      assert.ok(printRootBox.height > 800);

      const headerHidden = await page
        .locator("header[data-print-hide]")
        .evaluate((el) => getComputedStyle(el).display);
      assert.equal(headerHidden, "none");

      const sidebarHidden = await page
        .locator("aside[data-print-hide]")
        .first()
        .evaluate((el) => getComputedStyle(el).display);
      assert.equal(sidebarHidden, "none");

      const theadDisplay = await page
        .locator("thead")
        .evaluate((el) => getComputedStyle(el).display);
      assert.equal(theadDisplay, "table-header-group");

      const gridOverflow = await page
        .locator('[data-slot="data-grid"]')
        .evaluate((el) => getComputedStyle(el).overflow);
      assert.equal(gridOverflow, "visible");

      const bodyBg = await page
        .locator("body")
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.equal(bodyBg, "rgb(255, 255, 255)");
    } finally {
      await browser.close();
    }
  });

  it("icons.tsx is 100% standardized on @hugeicons/react with zero Phosphor imports and exports ENTITY_ICONS, ACTION_ICONS, NAV_ICONS", () => {
    const iconsSource = fs.readFileSync(
      path.join(repoRoot, "packages/ui/src/components/ui/icons.tsx"),
      "utf8",
    );
    assert.equal(iconsSource.includes("@phosphor-icons/react"), false);
    assert.equal(iconsSource.includes('from "@hugeicons/react"'), true);
    assert.equal(iconsSource.includes("export const ENTITY_ICONS"), true);
    assert.equal(iconsSource.includes("export const ACTION_ICONS"), true);
    assert.equal(iconsSource.includes("export const NAV_ICONS"), true);
  });
});
