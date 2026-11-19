import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

test.describe("Indi Sidekick Co-Pilot", () => {
  test("tracks live page context, generates business snapshot reports, and never leaks raw UUIDs", async ({
    page,
  }) => {
    assertQaDatabase();
    await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA Indi CoPilot ${randomUUID()}`,
    });

    try {
      await page.goto(`${appBaseUrl()}/vouchers?type=sales`, {
        waitUntil: "networkidle",
      });

      const toggleBtn = page
        .getByRole("button", { name: "AI assistant" })
        .first();
      await toggleBtn.click();

      const panel = page.getByTestId("ai-panel");
      await expect(panel).toBeVisible();
      await expect(panel.getByTestId("ai-panel-title")).toContainText("Indi");

      // Verify Live Page Context pill reflects Sales page and toggles cleanly
      const contextToggle = panel.getByTestId("ai-page-context-toggle");
      await expect(contextToggle).toBeVisible();
      await expect(contextToggle).toContainText("Context: Sales");
      await contextToggle.click();
      await expect(contextToggle).toContainText("Context off");
      await contextToggle.click();
      await expect(contextToggle).toContainText("Context: Sales");

      // Verify route-tailored empty state starter pills
      await expect(panel.getByTestId("indi-empty-state")).toBeVisible();

      // Ask for a Business Snapshot
      const input = panel.getByRole("textbox", { name: "Ask Indi" });
      await input.fill("Give me a business snapshot");
      await panel.getByRole("button", { name: "Send message" }).click();

      // Wait for answer & generative report card
      await expect(
        panel.getByTestId("assistant-answer-card").first(),
      ).toBeVisible({
        timeout: 25_000,
      });
      await expect(
        panel.getByTestId("assistant-report-card").first(),
      ).toBeVisible({
        timeout: 15_000,
      });

      // Ensure NO raw UUIDs leak in visible panel content
      const visibleText = await panel.innerText();
      expect(UUID_REGEX.test(visibleText)).toBe(false);

      // Navigate to Items and verify context updates dynamically
      await page.goto(`${appBaseUrl()}/items`, { waitUntil: "networkidle" });
      await expect(panel.getByTestId("ai-page-context-toggle")).toContainText(
        "Context: Items",
      );
    } finally {
      await resetCompany(company.companyId);
    }
  });
});
