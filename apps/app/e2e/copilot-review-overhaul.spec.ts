import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies(accounts);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: app,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

function uiStreamSse(events: Array<Record<string, unknown>>): string {
  const lines = events.map((ev) => `data: ${JSON.stringify(ev)}\n\n`);
  lines.push("data: [DONE]\n\n");
  return lines.join("");
}

test.describe("Coridawn Copilot Sidekick Review & Floating Dock E2E", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), {
      role: "owner",
      name: "Copilot Review E2E Owner",
    });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("(a) Single-item staging -> side-by-side Start review -> live chat edit -> Publish", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    let turn = 0;
    await page.route("**/api/assistant/chat", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      turn++;
      const suffix = Date.now().toString().slice(-5);
      if (turn === 1) {
        const body = uiStreamSse([
          { type: "start" },
          {
            type: "data-scout-title",
            data: { title: "MacBook Air Stock Item" },
          },
          {
            type: "data-scout-ack",
            data: {
              text: "I'll prepare the MacBook Air with 10 pieces in stock and pick recommended HSN, GST, and draft values for you to review.",
            },
          },
          {
            type: "data-scout-staged-change",
            data: {
              kind: "staged_workspace_change",
              stagedId: "chg-macbook-1",
              entityType: "stock_item",
              label: `Apple MacBook Air ${suffix}`,
              summary: "Stock item · GST 18% · Opening 10 PCS",
              routeHint: "/items",
              status: "ready",
              fields: {
                name: `Apple MacBook Air ${suffix}`,
                itemType: "stock",
                hsnSac: "8471",
                gstRate: "18",
                unitSymbol: "PCS",
                openingQuantity: "10",
                openingRate: "84000.00",
                sellingPrice: "89900.00",
                buyingPrice: "84000.00",
              },
            },
          },
          { type: "text-start", id: "t1" },
          {
            type: "text-delta",
            id: "t1",
            delta:
              "Your Apple MacBook Air is ready to review with 10 PCS opening stock, HSN 8471, and 18% GST.",
          },
          { type: "text-end", id: "t1" },
          { type: "finish" },
        ]);
        await route.fulfill({
          status: 200,
          headers: {
            "Content-Type": "text/event-stream",
            "x-vercel-ai-ui-message-stream": "v1",
          },
          body,
        });
        return;
      }

      if (turn === 2) {
        const body = uiStreamSse([
          { type: "start" },
          {
            type: "data-scout-staged-update",
            data: {
              kind: "staged_workspace_update",
              stagedId: "chg-macbook-1",
              fields: { sellingPrice: "92900.00" },
            },
          },
          { type: "text-start", id: "t2" },
          {
            type: "text-delta",
            id: "t2",
            delta: "Updated the selling price to ₹92,900.00 in your review.",
          },
          { type: "text-end", id: "t2" },
          { type: "finish" },
        ]);
        await route.fulfill({
          status: 200,
          headers: {
            "Content-Type": "text/event-stream",
            "x-vercel-ai-ui-message-stream": "v1",
          },
          body,
        });
        return;
      }

      const body = uiStreamSse([
        { type: "start" },
        { type: "text-start", id: "t3" },
        {
          type: "text-delta",
          id: "t3",
          delta: "Verified Apple MacBook Air is saved.",
        },
        { type: "text-end", id: "t3" },
        { type: "finish" },
      ]);
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/event-stream",
          "x-vercel-ai-ui-message-stream": "v1",
        },
        body,
      });
    });

    await page.goto(`${app}/`, { waitUntil: "networkidle" });
    await page.getByTestId("copilot-dock-open-btn").click();
    await expect(page.getByTestId("ai-panel")).toBeVisible();

    const chatInput = page.getByTestId("ai-panel-input");
    await chatInput.fill(
      "Create MacBook Air stock item with 10 opening qty and pieces unit",
    );
    await chatInput.press("Enter");

    await expect(page.getByTestId("scout-part1-ack")).toBeVisible({
      timeout: 10_000,
    });
    const stagedCard = page.getByTestId("copilot-staged-changes-card");
    await expect(stagedCard).toBeVisible({ timeout: 10_000 });
    await expect(stagedCard).toContainText("Books changes");

    // Open side-by-side Review Overlay while keeping Sidekick panel open
    await page.getByTestId("copilot-start-review-btn").click();
    const reviewOverlay = page.getByTestId("workspace-review-frame");
    await expect(reviewOverlay).toBeVisible();
    await expect(page.getByTestId("ai-panel")).toBeVisible();
    await expect(reviewOverlay.locator("#review-item-sell")).toHaveValue(
      "89900.00",
    );

    // Live chat edit while Review Overlay is open
    await chatInput.fill("Change selling price to 92900");
    await chatInput.press("Enter");
    await expect(reviewOverlay.locator("#review-item-sell")).toHaveValue(
      "92900.00",
      { timeout: 10_000 },
    );

    // Publish to real DB
    await page.getByTestId("workspace-review-save-btn").click();
    await expect(reviewOverlay).toBeHidden({ timeout: 15_000 });
    await expect(stagedCard).toContainText("Published");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("(b) Batch staging -> 1 of N stepper -> See all -> Publish all", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    let batchTurn = 0;
    await page.route("**/api/assistant/chat", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      batchTurn++;
      if (batchTurn > 1) {
        const body = uiStreamSse([
          { type: "start" },
          { type: "text-start", id: "tb-verify" },
          {
            type: "text-delta",
            id: "tb-verify",
            delta: "Verified all 3 published stock items.",
          },
          { type: "text-end", id: "tb-verify" },
          { type: "finish" },
        ]);
        await route.fulfill({
          status: 200,
          headers: {
            "Content-Type": "text/event-stream",
            "x-vercel-ai-ui-message-stream": "v1",
          },
          body,
        });
        return;
      }
      const suffix = Date.now().toString().slice(-5);
      const labels = [
        `Wireless Mouse ${suffix}`,
        `Mechanical Keyboard ${suffix}`,
        `USB-C Hub ${suffix}`,
      ];
      const items = labels.map((itemName, idx) => {
        const n = idx + 1;
        return {
          type: "data-scout-staged-change",
          data: {
            kind: "staged_workspace_change",
            stagedId: `chg-batch-${n}-${suffix}`,
            entityType: "stock_item",
            label: itemName,
            summary: `Stock item · GST 18%`,
            routeHint: "/items",
            status: "ready",
            fields: {
              name: itemName,
              itemType: "stock",
              hsnSac: "8471",
              gstRate: "18",
              unitSymbol: "PCS",
              sellingPrice: `${n}000.00`,
            },
          },
        };
      });
      const body = uiStreamSse([
        { type: "start" },
        ...items,
        { type: "text-start", id: "tb1" },
        {
          type: "text-delta",
          id: "tb1",
          delta: "Staged 3 items for batch review.",
        },
        { type: "text-end", id: "tb1" },
        { type: "finish" },
      ]);
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/event-stream",
          "x-vercel-ai-ui-message-stream": "v1",
        },
        body,
      });
    });

    await page.goto(`${app}/`, { waitUntil: "networkidle" });
    await page.getByTestId("copilot-dock-open-btn").click();
    const chatInput = page.getByTestId("ai-panel-input");
    await chatInput.fill("Stage 3 batch items");
    await chatInput.press("Enter");

    await expect(page.getByTestId("copilot-staged-changes-card")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("copilot-start-review-btn").click();

    const reviewOverlay = page.getByTestId("workspace-review-frame");
    await expect(reviewOverlay).toContainText("1 of 3");

    await reviewOverlay
      .getByRole("button", { name: "Next staged change" })
      .click();
    await expect(reviewOverlay).toContainText("2 of 3");

    await page.getByTestId("workspace-review-see-all-btn").click();
    await expect(reviewOverlay).toContainText("All staged changes (3)");
    await expect(page.getByTestId("workspace-review-save-btn")).toContainText(
      "Publish all (3)",
    );

    await page.getByTestId("workspace-review-save-btn").click();
    await expect(reviewOverlay).toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId("copilot-staged-changes-card")).toContainText(
      "Published",
    );
    expect(pageErrors).toEqual([]);
  });

  test("(c) Floating bottom dock preserves draft when docking to side panel without overflow", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto(`${app}/`, { waitUntil: "networkidle" });
    const dockInput = page.getByTestId("copilot-floating-dock-input");
    await expect(dockInput).toBeVisible();

    await dockInput.fill("Check GSTR-3B summary for this month");
    await page.getByTestId("copilot-dock-open-btn").click();

    await expect(page.getByTestId("ai-panel")).toBeVisible();
    await expect(page.getByTestId("ai-panel-input")).toHaveValue(
      "Check GSTR-3B summary for this month",
    );

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });
});
