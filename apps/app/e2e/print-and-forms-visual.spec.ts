import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const OUT_DIR = resolve(
  "C:/Users/offic/.gemini/antigravity/brain/b110d08e-2eca-4e2b-8bf9-01ac49da1f03/scratch/visual-qa",
);
mkdirSync(OUT_DIR, { recursive: true });

function parsePdfMediaBox(pdfBuf: Buffer): {
  widthPt: number;
  heightPt: number;
} {
  const latin = pdfBuf.toString("latin1");
  const match =
    /\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/.exec(
      latin,
    );
  if (!match) {
    throw new Error("Could not find /MediaBox in generated PDF");
  }
  const x0 = Number(match[1]);
  const y0 = Number(match[2]);
  const x1 = Number(match[3]);
  const y1 = Number(match[4]);
  return { widthPt: x1 - x0, heightPt: y1 - y0 };
}

const PRINT_CASES: Array<{
  name: string;
  query: string;
  expectedWidthPt: number;
  expectedHeightPt: number | null;
  expectedCssPageSize: string;
}> = [
  {
    name: "invoice-a4-1row",
    query:
      "mode=print-voucher&paper=a4-portrait&template=modern-chalkhill&rows=1",
    expectedWidthPt: 595.28,
    expectedHeightPt: 841.89,
    expectedCssPageSize: "210mm 297mm",
  },
  {
    name: "invoice-a4-15rows",
    query: "mode=print-voucher&paper=a4-portrait&template=gst-classic&rows=15",
    expectedWidthPt: 595.28,
    expectedHeightPt: 841.89,
    expectedCssPageSize: "210mm 297mm",
  },
  {
    name: "invoice-a4-35rows",
    query:
      "mode=print-voucher&paper=a4-portrait&template=modern-chalkhill&rows=35",
    expectedWidthPt: 595.28,
    expectedHeightPt: 841.89,
    expectedCssPageSize: "210mm 297mm",
  },
  {
    name: "invoice-a5-1row",
    query:
      "mode=print-voucher&paper=a5-portrait&template=compact-business&rows=1",
    expectedWidthPt: 419.53,
    expectedHeightPt: 595.28,
    expectedCssPageSize: "148mm 210mm",
  },
  {
    name: "invoice-thermal-80mm",
    query: "mode=print-voucher&paper=thermal-80&template=thermal-80&rows=15",
    expectedWidthPt: 226.77,
    expectedHeightPt: null,
    expectedCssPageSize: "80mm auto",
  },
  {
    name: "invoice-thermal-58mm",
    query: "mode=print-voucher&paper=thermal-58&template=thermal-58&rows=15",
    expectedWidthPt: 164.41,
    expectedHeightPt: null,
    expectedCssPageSize: "58mm auto",
  },
  {
    name: "item-master-a4",
    query: "mode=print-item&paper=a4-portrait",
    expectedWidthPt: 595.28,
    expectedHeightPt: 841.89,
    expectedCssPageSize: "210mm 297mm",
  },
  {
    name: "party-statement-a4",
    query: "mode=print-party&paper=a4-portrait",
    expectedWidthPt: 595.28,
    expectedHeightPt: 841.89,
    expectedCssPageSize: "210mm 297mm",
  },
  {
    name: "financial-report-a4-landscape",
    query: "mode=print-report&paper=a4-landscape",
    expectedWidthPt: 841.89,
    expectedHeightPt: 595.28,
    expectedCssPageSize: "297mm 210mm",
  },
];

for (const tc of PRINT_CASES) {
  test(`print layout & exact PDF MediaBox: ${tc.name}`, async ({ page }) => {
    await page.goto(`/dev/print-qa?${tc.query}`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });

    // Assert injected @page rule contains exact physical size & margin: 0
    const styleText = await page
      .locator("#cd-qa-dynamic-page-css")
      .textContent();
    if (tc.expectedCssPageSize.endsWith("auto")) {
      const widthToken = tc.expectedCssPageSize.split(" ")[0]!;
      expect(styleText).toMatch(
        new RegExp(
          `@page\\s*\\{\\s*size:\\s*${widthToken}\\s+\\d+mm;\\s*margin:\\s*0;\\s*\\}`,
        ),
      );
    } else {
      expect(styleText).toContain(
        `@page { size: ${tc.expectedCssPageSize}; margin: 0; }`,
      );
    }

    // Assert zero horizontal overflow at print media
    const overflow = await page.evaluate(() => {
      const sheet = document.querySelector(
        "[data-print-root]",
      ) as HTMLElement | null;
      const sheetRect = sheet?.getBoundingClientRect();
      const cells = Array.from(document.querySelectorAll("th, td"));
      const clippedCells = sheetRect
        ? cells.filter(
            (el) => el.getBoundingClientRect().right > sheetRect.right + 1.5,
          ).length
        : 0;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        clippedCells,
      };
    });
    expect(overflow.clippedCells, `${tc.name} clipped cells`).toBe(0);
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 2);

    // Screenshot for visual inspection
    await page.screenshot({
      path: resolve(OUT_DIR, `${tc.name}.png`),
      fullPage: true,
    });

    // Generate actual PDF and verify physical /MediaBox dimensions within ±1.5pt
    const pdfBuf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    writeFileSync(resolve(OUT_DIR, `${tc.name}.pdf`), pdfBuf);

    const mediaBox = parsePdfMediaBox(pdfBuf);
    expect(Math.abs(mediaBox.widthPt - tc.expectedWidthPt)).toBeLessThanOrEqual(
      1.5,
    );
    if (tc.expectedHeightPt !== null) {
      expect(
        Math.abs(mediaBox.heightPt - tc.expectedHeightPt),
      ).toBeLessThanOrEqual(1.5);
    }
  });
}

for (const formMode of ["po", "bill"] as const) {
  test(`form parity, sticky right columns, & uniform row height: ${formMode}`, async ({
    page,
  }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(`/dev/print-qa?mode=${formMode}`, {
        waitUntil: "networkidle",
      });

      const totalSelector =
        formMode === "po" ? "[data-po-line-total]" : "[data-pb-line-total]";
      const actionsSelector =
        formMode === "po" ? "[data-po-line-actions]" : "[data-pb-line-actions]";

      // Scroll table wrapper to far right
      await page.evaluate(() => {
        const scroller = document.querySelector(
          "[data-slot='table-container']",
        );
        if (scroller) scroller.scrollLeft = scroller.scrollWidth;
      });

      const geometry = await page.evaluate(
        ({ totalSel, actSel }) => {
          const totalEl = document.querySelector(totalSel);
          const actEl = document.querySelector(actSel);
          const row = totalEl?.closest("tr");
          if (!totalEl || !actEl || !row) return null;
          const tr = totalEl.getBoundingClientRect();
          const ar = actEl.getBoundingClientRect();
          return {
            totalRight: tr.right,
            actionsLeft: ar.left,
            rowHeight: row.getBoundingClientRect().height,
          };
        },
        { totalSel: totalSelector, actSel: actionsSelector },
      );

      expect(geometry).not.toBeNull();
      expect(geometry!.totalRight).toBeLessThanOrEqual(
        geometry!.actionsLeft + 1,
      );
      // Sleek row height (no blown-up inline GST preset stack)
      expect(geometry!.rowHeight).toBeLessThanOrEqual(68);

      if (vp.width === 1280) {
        await page.screenshot({
          path: resolve(OUT_DIR, `form-${formMode}-1280.png`),
          fullPage: false,
        });
      }
    }
  });
}
