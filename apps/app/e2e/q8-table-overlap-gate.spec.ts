import { expect, test } from "@playwright/test";
import { setupQaCompany } from "./support/qa-company-setup";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

async function collectTableOverlapViolations(
  page: import("@playwright/test").Page,
): Promise<string[]> {
  return page.evaluate(() => {
    const issues: string[] = [];
    const tables = Array.from(document.querySelectorAll("table"));
    for (const table of tables) {
      const trs = Array.from(table.querySelectorAll("tr"));
      for (let rIdx = 0; rIdx < trs.length; rIdx++) {
        const row = trs[rIdx]!;
        const cells = Array.from(row.children).filter(
          (el): el is HTMLElement =>
            (el.tagName === "TD" || el.tagName === "TH") &&
            el.getBoundingClientRect().width > 0 &&
            el.getBoundingClientRect().height > 0,
        );
        const scroller =
          table.closest('[data-slot="scroll-area-viewport"]') ??
          table.closest('[data-slot="data-grid-table-viewport"]');
        const tableScrolls =
          !!scroller && scroller.scrollWidth > scroller.clientWidth + 2;
        const sorted = [...cells].sort(
          (a, b) =>
            a.getBoundingClientRect().left - b.getBoundingClientRect().left,
        );
        for (let i = 0; i < sorted.length - 1; i++) {
          const left = sorted[i]!;
          const right = sorted[i + 1]!;
          const leftPin = left.dataset.pinned ?? "center";
          const rightPin = right.dataset.pinned ?? "center";
          if (tableScrolls && leftPin !== rightPin) continue;
          const lr = left.getBoundingClientRect();
          const rr = right.getBoundingClientRect();
          if (lr.right - rr.left > 1.5) {
            issues.push(
              `Row ${rIdx} overlap ${(lr.right - rr.left).toFixed(1)}px`,
            );
          }
        }
        for (const cell of cells) {
          const cs = getComputedStyle(cell);
          const cellRect = cell.getBoundingClientRect();
          if (
            cell.tagName === "TD" &&
            cs.overflowX === "visible" &&
            cell.scrollWidth > cell.clientWidth + 2
          ) {
            issues.push(
              `Row ${rIdx} unclipped TD overflow (${cell.scrollWidth} > ${cell.clientWidth})`,
            );
          }
          const controls = Array.from(
            cell.querySelectorAll("a, button, [data-slot=badge]"),
          );
          for (const child of controls) {
            const cr = (child as HTMLElement).getBoundingClientRect();
            if (cr.width === 0) continue;
            if (cr.left < cellRect.left - 2 || cr.right > cellRect.right + 2) {
              issues.push(
                `Row ${rIdx} control escapes cell (${cr.left.toFixed(0)}..${cr.right.toFixed(0)} vs ${cellRect.left.toFixed(0)}..${cellRect.right.toFixed(0)})`,
              );
            }
          }
        }
      }
    }
    return issues;
  });
}

test.describe("Q8.2 DataGrid cell containment & pinning overlap gate", () => {
  test("no cell horizontal bleed or pinned action overlap across key routes", async ({
    page,
  }) => {
    await setupQaCompany(page.context());
    const routes = [
      "/items",
      "/inventory/batches",
      "/purchases/suppliers",
      "/sales/invoices",
      "/vouchers",
      "/books/accounts",
      "/banking",
    ];
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(`${app}${route}`, { waitUntil: "domcontentloaded" });
        await page
          .waitForLoadState("networkidle", { timeout: 3000 })
          .catch(() => {});
        await page.waitForTimeout(300);
        const violations = await collectTableOverlapViolations(page);
        expect(violations, `${route} at ${vp.width}x${vp.height}`).toEqual([]);
      }
    }
  });
});
