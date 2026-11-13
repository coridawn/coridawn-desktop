import { chromium } from "../apps/app/node_modules/@playwright/test/index.mjs";
import fs from "node:fs";
import path from "node:path";

async function run() {
  const browser = await chromium.launch({ headless: true });
  const viewports = [
    { width: 1280, height: 720, name: "baseline-1280x720.jpg" },
    { width: 1440, height: 900, name: "baseline-1440x900.jpg" },
    { width: 1920, height: 1080, name: "baseline-1920x1080.jpg" },
  ];

  const targetFolder = process.argv[2] || "v1-frame";
  const flowParam = process.argv[3] || "sale";
  const outDir = path.resolve(`docs/voucher-entry/v3/${targetFolder}`);
  fs.mkdirSync(outDir, { recursive: true });

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    console.log(`Capturing ${vp.width}x${vp.height} (flow=${flowParam})...`);
    await page.goto(`http://localhost:3000/vouchers/new?flow=${flowParam}`, {
      waitUntil: "load",
      timeout: 15000,
    });
    await page.waitForTimeout(1000);
    const screenPath = path.join(outDir, `${flowParam}-${vp.name}`);
    await page.screenshot({ path: screenPath, quality: 90, type: "jpeg" });
    console.log(`Saved ${screenPath}`);
    await context.close();
  }

  await browser.close();
}

run().catch(console.error);
