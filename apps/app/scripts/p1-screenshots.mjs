// Captures P1 fidelity screenshots at the reference viewport. Needs both apps running.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "../../artifacts/p1";
mkdirSync(out, { recursive: true });
const shots = [
  ["home", "http://localhost:3000/"],
  ["reports", "http://localhost:3000/reports"],
  ["dashboard", "http://localhost:3000/dashboard"],
  ["settings", "http://localhost:3000/settings"],
  ["onboarding", "http://localhost:3001/onboarding"],
];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1568, height: 882 } });
for (const [name, url] of shots) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}.png` });
}
await page.goto("http://localhost:3000/reports", { waitUntil: "networkidle" });
await page.getByRole("checkbox", { name: "Select Day book" }).click();
await page.getByRole("button", { name: "AI assistant" }).click();
await page.screenshot({ path: `${out}/reports-selection-ai.png` });
await page.goto("http://localhost:3000/dashboard", {
  waitUntil: "networkidle",
});
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Quick start" }).click();
await page.getByText("Set up your books").waitFor();
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/dashboard-checklist.png` });
await page.keyboard.press("Escape");
await page.keyboard.press("Control+k");
await page.getByPlaceholder("Search pages and actions…").waitFor();
await page.screenshot({ path: `${out}/command-palette.png` });
await browser.close();
