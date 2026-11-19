import { chromium } from "../apps/app/node_modules/@playwright/test/index.mjs";
import fs from "node:fs";
import path from "node:path";

async function run() {
  const browser = await chromium.launch({ headless: true });
  const outDir = path.resolve("docs/voucher-entry/v3/final");
  fs.mkdirSync(outDir, { recursive: true });

  const viewports = [
    { width: 1280, height: 720, name: "sale-1280x720.jpg", flow: "sale" },
    { width: 1440, height: 900, name: "sale-1440x900.jpg", flow: "sale" },
    { width: 1920, height: 1080, name: "sale-1920x1080.jpg", flow: "sale" },
    {
      width: 1440,
      height: 900,
      name: "receipt-1440x900.jpg",
      flow: "money-in",
    },
    { width: 1440, height: 900, name: "contra-1440x900.jpg", flow: "transfer" },
    {
      width: 1440,
      height: 900,
      name: "journal-1440x900.jpg",
      flow: "adjustment",
    },
    { width: 390, height: 844, name: "mobile-sale-390x844.jpg", flow: "sale" },
  ];

  for (const item of viewports) {
    const context = await browser.newContext({
      viewport: { width: item.width, height: item.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    console.log(
      `Capturing ${item.name} (${item.width}x${item.height}, flow=${item.flow})...`,
    );
    await page.goto(`http://localhost:3000/vouchers/new?flow=${item.flow}`, {
      waitUntil: "load",
      timeout: 20000,
    });
    await page.waitForTimeout(1000);
    const screenPath = path.join(outDir, item.name);
    await page.screenshot({ path: screenPath, quality: 90, type: "jpeg" });
    console.log(`Saved ${screenPath}`);
    await context.close();
  }

  await browser.close();
}

run().catch(console.error);
