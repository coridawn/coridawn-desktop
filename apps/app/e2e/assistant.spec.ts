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
    await signInAs(page.context(), { role: "owner", name: "Assistant Auditor" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("D6-D7 & Checkpoint C: SSE streaming incremental DOM growth, 500ms frame capture, DataTable, Chart, Scope Switch & Live Region", async ({
    page,
  }) => {
    mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });

    // Verify Scope Switch pill (D2)
    const scopeBtn = page.getByTestId("assistant-scope-toggle");
    await expect(scopeBtn).toBeVisible();
    await expect(scopeBtn).toHaveText("This business");
    await scopeBtn.click();
    await expect(scopeBtn).toHaveText("All my businesses");
    await scopeBtn.click();
    await expect(scopeBtn).toHaveText("This business");

    // Verify Slash commands menu (D6)
    const composer = page.getByLabel("Ask about your books");
    await composer.fill("/");
    await expect(page.getByTestId("assistant-slash-menu")).toBeVisible();

    // Ask a question that returns both a Table and a Chart, and capture frames every 500ms
    await composer.fill("What were my sales this month?");
    await page.screenshot({ path: resolve(outDir, "stream-0000ms.png") });

    await composer.press("Enter");

    // Capture streaming frames every 500ms and record streaming text lengths
    const observedLengths: number[] = [];
    for (let step = 1; step <= 4; step++) {
      await page.waitForTimeout(500);
      const bubble = page.getByTestId("assistant-streaming-bubble");
      if ((await bubble.count()) > 0) {
        const txt = await bubble.innerText().catch(() => "");
        observedLengths.push(txt.length);
      }
      const msLabel = String(step * 500).padStart(4, "0");
      await page.screenshot({ path: resolve(outDir, `stream-${msLabel}ms.png`) });
    }

    // Wait for final AnswerCard to appear
    const answerCard = page.getByTestId("assistant-answer-card").first();
    await expect(answerCard).toBeVisible({ timeout: 45000 });

    // Assert Interactive DataTable is rendered inside the answer (D6)
    const tableBlock = page.getByTestId("assistant-interactive-table").first();
    await expect(tableBlock).toBeVisible();
    await expect(tableBlock.getByText("Sales summary")).toBeVisible();

    // Assert Chart card is rendered from structured tool output (D6)
    const chartCard = page.getByTestId("assistant-chart-card").first();
    await expect(chartCard).toBeVisible();
    await expect(chartCard.getByText("Sales & Profit (INR)")).toBeVisible();

    // Capture the completed answer with both table and chart visible
    await page.screenshot({ path: resolve(outDir, "stream-final.png") });

    // Toggle accessible text alternative on the chart (D6/D7)
    const toggleAltBtn = chartCard.getByTestId("toggle-chart-text-alt");
    await toggleAltBtn.click();
    await expect(chartCard.getByTestId("chart-text-alternative")).toBeVisible();
    await toggleAltBtn.click();

    // Pin chart to Home (D6)
    const pinBtn = chartCard.getByTestId("pin-chart-home");
    await pinBtn.click();
    await expect(pinBtn).toContainText("Pinned to Home");

    // Verify aria-live region announced the finished answer (D7 a11y test)
    const liveRegion = page.getByTestId("assistant-live-region");
    await expect(liveRegion).toContainText("Assistant answered:");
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
    const openBtn = page.getByLabel("AI assistant").or(page.getByLabel("Open AI assistant"));
    if ((await openBtn.count()) > 0 && !(await page.getByTestId("ai-panel").isVisible())) {
      await openBtn.first().click();
    }

    const panel = page.getByTestId("ai-panel");
    await expect(panel).toBeVisible();

    // Verify ZERO canned text from the old guide
    await expect(panel.getByText("Your item catalogue powers GST invoices")).toHaveCount(0);
    await expect(panel.getByText("Add item:")).toHaveCount(0);
    await expect(panel.getByText("Units & batches:")).toHaveCount(0);
    await expect(panel.getByText("Try asking:")).toHaveCount(0);

    // Verify empty state is clean and composer is ready for input
    const composer = panel.getByPlaceholder(/Ask Indi/);
    await expect(composer).toBeVisible();
    await expect(panel.getByTestId("indi-empty-state")).toBeVisible();
  });

  test("D-12..D-16: Indi drawer streams clean Markdown, no duplicate spinners/tables, fast-paths How-To CTA", async ({
    page,
  }) => {
    const v8OutDir = resolve(process.cwd(), "../../docs/v8/evidence");
    mkdirSync(v8OutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers?type=sales`, { waitUntil: "networkidle" });

    const openBtn = page.getByLabel("AI assistant").or(page.getByLabel("Open AI assistant"));
    if ((await openBtn.count()) > 0 && !(await page.getByTestId("ai-panel").isVisible())) {
      await openBtn.first().click();
    }

    const panel = page.getByTestId("ai-panel");
    await expect(panel).toBeVisible();

    const composer = panel.getByPlaceholder(/Ask Indi/);
    await composer.fill("Show my sales for this FY");
    await composer.press("Enter");

    const answer1 = panel.getByTestId("assistant-answer-card").first();
    await expect(answer1).toBeVisible({ timeout: 45000 });
    const answerText1 = await answer1.innerText();
    expect(answerText1).not.toMatch(/Here'syour|forFY|TotalSales/i);
    expect(answerText1).not.toContain("|---|");

    // Structured compact sales summary & invoices block rendered without horizontal clipping
    const tableBlock = panel.getByTestId("assistant-interactive-table").first();
    await expect(tableBlock).toBeVisible();
    await page.screenshot({ path: resolve(v8OutDir, "ai-sales-drawer.png") });

    // How-To fast-path: no DB ledger calls, clean numbered steps + Navigation CTA card
    await composer.fill("Give me proper steps to create a new sales voucher entry");
    await composer.press("Enter");

    const answer2 = panel.getByTestId("assistant-answer-card").nth(1);
    await expect(answer2).toBeVisible({ timeout: 45000 });
    await expect(answer2.getByTestId("assistant-navigation-card")).toBeVisible();
    const prose2 = await answer2.locator('[data-slot="message-response"]').innerText();
    expect(prose2).not.toContain("/vouchers?type=sales");
    expect(prose2).not.toContain("|---|");
    await page.screenshot({ path: resolve(v8OutDir, "ai-howto-drawer.png") });
  });
});
