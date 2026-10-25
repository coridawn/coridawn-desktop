// Captures /dev/ui for the fidelity check. Needs a running server with ENABLE_DEV_UI=1 (or next dev).
// Usage: node scripts/gallery-screenshot.mjs [outDir] [baseUrl]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const outDir = process.argv[2] ?? "test-results/fidelity";
const base = process.argv[3] ?? "http://localhost:3000";
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto(`${base}/dev/ui`, { waitUntil: "networkidle" });
await page.screenshot({ path: `${outDir}/gallery-viewport.png` });
await page.screenshot({ path: `${outDir}/gallery-full.png`, fullPage: true });
await page.getByRole("button", { name: "Dialog" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/gallery-dialog.png` });
await page.keyboard.press("Escape");
await page.getByRole("button", { name: /Command/ }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/gallery-command.png` });
await browser.close();
console.log(`saved to ${outDir}`);
