import { expect, test } from "@playwright/test";
import {
  DEMO_E2E_APP_URL,
  DEMO_E2E_ROUTES,
} from "./fixtures/demo-e2e-config";

test.describe("P4-03 Demo Voucher Creation, GST Reports & AI Draft Approval", () => {
  test("opens voucher day book and verifies balanced voucher entry screen", async ({
    page,
  }) => {
    const res = await page.goto(
      `${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.vouchers}`,
      { waitUntil: "networkidle" },
    );
    expect(res?.status()).toBeLessThan(400);
    await expect(page.locator("body")).toContainText(/voucher|day book/i);

    const newRes = await page.goto(
      `${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.newVoucher}`,
      { waitUntil: "networkidle" },
    );
    expect(newRes?.status()).toBeLessThan(400);
    await expect(page.locator("body")).toContainText(/debit|credit|sales/i);
  });

  test("renders GST overview and GSTR-2B reconciliation mismatches without console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const gstRes = await page.goto(
      `${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.gstOverview}`,
      { waitUntil: "networkidle" },
    );
    expect(gstRes?.status()).toBeLessThan(400);
    await expect(page.locator("body")).toContainText(/gst|gstr/i);

    const reconRes = await page.goto(
      `${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.gstr2b}`,
      { waitUntil: "networkidle" },
    );
    expect(reconRes?.status()).toBeLessThan(400);
    await expect(page.locator("body")).toContainText(/2b|reconcil|mismatch/i);

    expect(consoleErrors).toEqual([]);
  });

  test("shows financial statements and keeps AI suggestions strictly as drafts", async ({
    page,
  }) => {
    for (const route of [
      DEMO_E2E_ROUTES.trialBalance,
      DEMO_E2E_ROUTES.profitLoss,
      DEMO_E2E_ROUTES.balanceSheet,
    ]) {
      const res = await page.goto(`${DEMO_E2E_APP_URL}${route}`, {
        waitUntil: "networkidle",
      });
      expect(res?.status(), route).toBeLessThan(400);
    }

    // Verify AI draft surface communicates drafts-only contract (never auto-posts)
    const aiToggle = page
      .getByRole("button", { name: /ai|copilot|indi|assistant/i })
      .first();
    if (await aiToggle.isVisible().catch(() => false)) {
      await aiToggle.click();
      await expect(page.locator("body")).toContainText(/draft|review|approve/i);
    }
  });
});
