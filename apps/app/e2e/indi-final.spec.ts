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

test.describe("Scout Final Overhaul E2E", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "Scout E2E Owner" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("1. Greeting zero-LLM fast path, no CoT leak & Ctrl+Shift+D debug overlay", async ({
    page,
  }) => {
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });

    const input = page.getByTestId("ai-panel-input");
    await expect(input).toBeVisible();

    const t0 = Date.now();
    await input.fill("Hi Scout!");
    await input.press("Enter");

    const reply = page.getByTestId("scout-assistant-message").first();
    await expect(reply).toBeVisible({ timeout: 5_000 });
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeLessThan(3_000);

    const replyText = await reply.innerText();
    expect(replyText).toMatch(/Scout/i);
    expect(replyText).not.toMatch(/<think>|system\s+prompt|Thought for/i);

    await page.keyboard.press("Control+Shift+D");
    await expect(page.getByTestId("scout-debug-overlay")).toBeVisible();
  });

  test("2. Help-doc grounded answer for 'How do I add a new item?' with sources & nav CTA", async ({
    page,
  }) => {
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });
    const input = page.getByTestId("ai-panel-input");
    await input.fill("How do I add a new item?");
    await input.press("Enter");

    const reply = page.getByTestId("scout-assistant-message").first();
    await expect(reply).toBeVisible({ timeout: 25_000 });

    await expect(reply).toContainText(/New item|Items/i, { timeout: 25_000 });
    await expect(
      page.getByTestId("assistant-navigation-card").first(),
    ).toBeVisible({
      timeout: 25_000,
    });
    await expect(reply.locator("[data-slot='ai-sources']")).toBeVisible({
      timeout: 25_000,
    });
    await expect(reply.locator("[data-slot='ai-task']").first()).toBeVisible({
      timeout: 25_000,
    });
  });

  test("3. Instant navigation command renders verified Open Screen action card", async ({
    page,
  }) => {
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });
    const input = page.getByTestId("ai-panel-input");
    await input.fill("open sales");
    await input.press("Enter");

    const navCard = page.getByTestId("assistant-navigation-card").first();
    await expect(navCard).toBeVisible({ timeout: 5_000 });
    await expect(navCard).toContainText(/Sales/i);
  });

  test("4. CSV file attachment uploads, shows chip, and summarizes content", async ({
    page,
  }) => {
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });

    const fileInput = page.getByLabel("Attach document");
    await fileInput.setInputFiles({
      name: "expenses-nov.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Vendor,Amount,GST\nSharma Electricals,12000,18%\n",
        "utf8",
      ),
    });

    await expect(page.locator("[data-slot='ai-attachment']")).toContainText(
      "expenses-nov.csv",
      {
        timeout: 10_000,
      },
    );

    const input = page.getByTestId("ai-panel-input");
    await input.fill("What vendor and amount are in my attached CSV?");
    await input.press("Enter");

    const reply = page.getByTestId("scout-assistant-message").first();
    await expect(reply).toContainText(/Sharma Electricals|12,000|12000/i, {
      timeout: 30_000,
    });
  });

  test("5. Mocked Web SpeechRecognition dictation fills prompt box cleanly", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      class MockSpeechRecognition {
        continuous = true;
        interimResults = true;
        lang = "en-IN";
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        start() {
          this.onstart?.();
          setTimeout(() => {
            this.onresult?.({
              resultIndex: 0,
              results: [
                Object.assign(
                  [{ transcript: "Show GST summary", confidence: 0.99 }],
                  {
                    isFinal: true,
                  },
                ),
              ],
            });
          }, 80);
        }
        stop() {
          this.onend?.();
        }
      }
      (window as unknown as Record<string, unknown>).SpeechRecognition =
        MockSpeechRecognition;
    });

    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });
    await page.getByTestId("ai-voice-dictate-btn").click();
    await expect(page.getByTestId("ai-panel-input")).toHaveValue(
      /Show GST summary/i,
      {
        timeout: 5_000,
      },
    );
  });

  test("6. Draft write tool requires Confirmation card approval before creating draft", async ({
    page,
  }) => {
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });
    const input = page.getByTestId("ai-panel-input");
    await input.fill(
      "Prepare a draft stock item named Brass Conduit Wire with GST 18% and selling price 450",
    );
    await input.press("Enter");

    const approveBtn = page.getByTestId("scout-confirm-approve");
    await expect(approveBtn).toBeVisible({ timeout: 30_000 });
    await approveBtn.click();

    await expect(page.getByText(/Draft approved and saved/i)).toBeVisible({
      timeout: 20_000,
    });
  });

  test("7. Error handling & Retry recovery on transient server failure", async ({
    page,
  }) => {
    await page.goto(`${app}/assistant`, { waitUntil: "networkidle" });

    let failOnce = true;
    await page.route("**/api/assistant/chat", async (route) => {
      if (failOnce) {
        failOnce = false;
        await route.fulfill({
          status: 500,
          body: "Simulated provider failure",
        });
      } else {
        await route.continue();
      }
    });

    const input = page.getByTestId("ai-panel-input");
    await input.fill("Hello Scout");
    await input.press("Enter");

    const retryBtn = page.getByRole("button", { name: "Retry" });
    await expect(retryBtn).toBeVisible({ timeout: 10_000 });
    await retryBtn.click();

    await expect(
      page.getByTestId("scout-assistant-message").first(),
    ).toContainText(/Scout/i, {
      timeout: 10_000,
    });
  });

  test("8. Live Item page HSN auto-suggestion (4802 @ 18%) & real-time Scout pageContext awareness", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });

    const titleInput = page.getByRole("textbox", { name: /Item title/i });
    await titleInput.fill("A4 Copier Paper 75 GSM");

    // Instant <1ms HSN suggestion auto-fills #item-hsn with 4802 and shows suggestion chip
    const hsnInput = page.locator("#item-hsn");
    await expect(hsnInput).toHaveValue("4802", { timeout: 5_000 });
    await expect(
      page.getByRole("button", { name: /4802/i }).first(),
    ).toBeVisible();

    // Verify keyword search + Enter selects 4802 and custom HSN code + Enter does NOT clear on Enter/blur
    await hsnInput.fill("48021090");
    await hsnInput.press("Enter");
    await titleInput.click();
    await expect(hsnInput).toHaveValue("48021090");

    // Re-apply curated 4802 chip before asking Scout
    await page.getByRole("button", { name: /4802/i }).first().click();
    await expect(hsnInput).toHaveValue("4802");

    // Open Scout right-rail assistant panel on the live Item Details / New Item screen
    await page.getByRole("button", { name: "AI assistant" }).first().click();
    const panel = page.getByRole("complementary", { name: "AI assistant" });
    await expect(panel).toBeVisible();

    // Verify container-query responsiveness keeps Item Identity card roomy, docks Standard Guide below,
    // and automatically collapses the left sidebar to free horizontal room when the AI panel opens
    await expect(
      page.getByRole("button", { name: "Expand sidebar" }),
    ).toBeVisible();
    const identityBox = await page.locator("#card-identity").boundingBox();
    const guideBox = await page
      .locator("aside")
      .filter({ hasText: /Standard Guide|Advanced Guide/i })
      .boundingBox();
    expect(identityBox).not.toBeNull();
    expect(guideBox).not.toBeNull();
    expect(identityBox!.width).toBeGreaterThanOrEqual(330);
    expect(guideBox!.y).toBeGreaterThan(identityBox!.y + 100);

    const chatRequestPromise = page.waitForRequest(
      (req) =>
        req.url().includes("/api/assistant/chat") && req.method() === "POST",
    );

    const input = panel.getByTestId("ai-panel-input");
    await input.fill("What could I use as the HSN/SAC for this item?");
    await input.press("Enter");

    const chatReq = await chatRequestPromise;
    const payload = chatReq.postDataJSON() as {
      pageContext?: {
        activeEntity?: { name?: string };
        activeFields?: Array<{ label: string; value: string }>;
      };
    };

    expect(payload.pageContext?.activeEntity?.name).toBe(
      "A4 Copier Paper 75 GSM",
    );
    expect(
      payload.pageContext?.activeFields?.some(
        (f) =>
          f.label === "Item title" &&
          f.value.includes("A4 Copier Paper 75 GSM"),
      ),
    ).toBe(true);

    const reply = panel.getByTestId("scout-assistant-message").first();
    await expect(reply).toContainText(/4802/i, { timeout: 25_000 });
    await expect(reply).toContainText(/18%/i, { timeout: 25_000 });

    // Closing the AI panel automatically restores the sidebar when space is unconstrained again
    await page.keyboard.press("Control+j");
    await expect(panel).not.toBeVisible();
    await expect(
      page.getByRole("button", { name: "Collapse sidebar" }),
    ).toBeVisible();
  });
});
