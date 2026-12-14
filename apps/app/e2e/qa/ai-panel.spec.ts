import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const evidenceDir = resolve(process.cwd(), "../../docs/QA/evidence/phase-3-9");

test("shell AI panel answers a book question and opens the saved conversation", async ({
  page,
}) => {
  assertQaDatabase();
  await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA AI panel ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/dashboard`);
    await page.getByRole("button", { name: "AI assistant" }).first().click();

    const panel = page.getByRole("complementary", {
      name: "Scout AI assistant",
    });
    await expect(panel).toBeVisible();
    await panel
      .getByRole("textbox", { name: "Ask Scout" })
      .fill("What were my sales this month?");
    await panel
      .getByRole("button", { name: "Send message", exact: true })
      .click();

    await expect(panel.getByRole("article")).toBeVisible({
      timeout: 20_000,
    });
    const conversationLink = panel.getByRole("link", {
      name: "Expand to full page",
    });
    await expect(conversationLink).toHaveAttribute(
      "href",
      /\/assistant\/[0-9a-f-]+$/,
    );

    mkdirSync(evidenceDir, { recursive: true });
    await page.screenshot({
      path: resolve(evidenceDir, "ai-panel-answer.png"),
      fullPage: true,
    });

    await conversationLink.click();
    await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]+$/);
    await expect(
      page
        .getByRole("main")
        .last()
        .getByText("What were my sales this month?", {
          exact: true,
        }),
    ).toBeVisible();
    await expect(
      page.getByRole("main").last().getByRole("article"),
    ).toBeVisible();
  } finally {
    await resetCompany(company.companyId);
  }
});
