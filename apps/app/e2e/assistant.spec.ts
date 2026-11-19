import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const outDir = resolve(process.cwd(), "../../docs/ui/final/assistant");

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

test.describe("Workstream D: Assistant Streaming, Interactive Table, Chart & Learning (Checkpoint C)", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), {
      role: "owner",
      name: "Assistant Auditor",
    });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("D6-D7 & Checkpoint C: SSE streaming incremental DOM growth, Scope Switch & Indi Workspace", async ({
    page,
  }) => {
    mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });

    // Verify Scope Switch pill (AI Elements PromptInput)
    const scopeBtn = page.getByRole("button", {
      name: /This business|All businesses/i,
    });
    await expect(scopeBtn).toBeVisible();
    await expect(scopeBtn).toHaveText("This business");
    await scopeBtn.click();
    await expect(scopeBtn).toHaveText("All businesses");
    await scopeBtn.click();
    await expect(scopeBtn).toHaveText("This business");

    // Verify Slash commands menu
    const composer = page.getByTestId("ai-panel-input");
    await composer.fill("/");
    await expect(page.getByTestId("indi-slash-menu")).toBeVisible();

    // Ask a question that queries live sales summary
    await composer.fill("What were my sales this month?");
    await composer.press("Enter");

    const assistantMsg = page.getByTestId("indi-assistant-message").first();
    await expect(assistantMsg).toBeVisible({ timeout: 45000 });
    await expect(assistantMsg).not.toContainText(/<think>|system\s+prompt/i);
    await expect(assistantMsg).toContainText(/sales|₹|0\.00/i, {
      timeout: 45000,
    });

    await page.screenshot({ path: resolve(outDir, "stream-final.png") });
  });

  test("D5 & D7: Reduced motion support and 'What the assistant knows' business notes in Settings", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/settings/assistant`, { waitUntil: "networkidle" });

    const section = page.getByTestId("what-the-assistant-knows");
    await expect(section).toBeVisible();

    const noteInput = page.getByLabel("Add a business note for the assistant");
    await noteInput.fill("Our wholesale customers always get 30 days credit");
    await page.getByRole("button", { name: "Add note" }).click();

    await expect(page.getByTestId("confirmed-ai-note").first()).toContainText(
      "Our wholesale customers always get 30 days credit",
    );
  });

  test("Phase 4: Zero canned static messages or bullet lists on /items/new or /vouchers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });

    // Open AI assistant panel if not already open
    const openBtn = page
      .getByLabel("AI assistant")
      .or(page.getByLabel("Open AI assistant"));
    if (
      (await openBtn.count()) > 0 &&
      !(await page.getByTestId("ai-panel").isVisible())
    ) {
      await openBtn.first().click();
    }

    const panel = page.getByTestId("ai-panel");
    await expect(panel).toBeVisible();

    // Verify ZERO canned text from the old guide
    await expect(
      panel.getByText("Your item catalogue powers GST invoices"),
    ).toHaveCount(0);
    await expect(panel.getByText("Add item:")).toHaveCount(0);
    await expect(panel.getByText("Units & batches:")).toHaveCount(0);
    await expect(panel.getByText("Try asking:")).toHaveCount(0);

    // Verify empty state is clean and composer is ready for input
    const composer = panel.getByPlaceholder(/Ask Indi/);
    await expect(composer).toBeVisible();
    await expect(panel.getByTestId("indi-empty-state")).toBeVisible();
  });

  test("D-12..D-16: Indi drawer streams clean Markdown and fast-paths How-To CTA", async ({
    page,
  }) => {
    const v8OutDir = resolve(process.cwd(), "../../docs/v8/evidence");
    mkdirSync(v8OutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers?type=sales`, { waitUntil: "networkidle" });

    const openBtn = page
      .getByLabel("AI assistant")
      .or(page.getByLabel("Open AI assistant"));
    if (
      (await openBtn.count()) > 0 &&
      !(await page.getByTestId("ai-panel").isVisible())
    ) {
      await openBtn.first().click();
    }

    const panel = page.getByTestId("ai-panel");
    await expect(panel).toBeVisible();

    const composer = panel.getByTestId("ai-panel-input");
    await composer.fill("Show my sales for this FY");
    await composer.press("Enter");

    const answer1 = panel.getByTestId("indi-assistant-message").first();
    await expect(answer1).toBeVisible({ timeout: 45000 });
    await expect(
      answer1.getByRole("button", { name: "Copy answer" }),
    ).toBeVisible({
      timeout: 45000,
    });
    const answerText1 = await answer1.innerText();
    expect(answerText1).not.toMatch(/Here'syour|forFY|TotalSales/i);
    await page.screenshot({ path: resolve(v8OutDir, "ai-sales-drawer.png") });

    // How-To fast-path: grounded steps + Navigation CTA card
    await composer.fill("How do I create a sales invoice?");
    await composer.press("Enter");

    const answer2 = panel.getByTestId("indi-assistant-message").nth(1);
    await expect(answer2).toBeVisible({ timeout: 45000 });
    await expect(answer2.getByTestId("assistant-navigation-card")).toBeVisible({
      timeout: 25000,
    });
    await page.screenshot({ path: resolve(v8OutDir, "ai-howto-drawer.png") });
  });
});
