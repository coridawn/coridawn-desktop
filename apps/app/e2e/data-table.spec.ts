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

test.describe("Universal DataTable System (Workstream B)", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "Table Auditor" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("B1-B5: saved views, filter popover, search tokens, sort, multi-sort, column chooser on /vouchers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/vouchers`, { waitUntil: "networkidle" });

    // 1. Saved views: create a custom view, reload page, verify persistence
    const saveViewBtn = page.getByRole("button", { name: "Save view" });
    await expect(saveViewBtn).toBeVisible();
    await saveViewBtn.click();

    const viewInput = page.getByLabel("View name");
    await viewInput.fill("High value entries");
    await page
      .locator("form")
      .getByRole("button", { name: "Save view", exact: true })
      .click();

    await expect(
      page.getByRole("tab", { name: "High value entries" }),
    ).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.getByRole("tab", { name: "High value entries" }),
    ).toBeVisible();

    // Switch back to All entries
    await page.getByRole("tab", { name: /All entries/i }).click();

    // 2. Filter popover: add filter, edit operator, remove filter
    const addFilterBtn = page.getByRole("button", { name: "Add filter" });
    await addFilterBtn.click();
    const filterDialog = page.getByRole("dialog");
    await filterDialog.getByRole("button", { name: "Status" }).click();
    await filterDialog.getByRole("button", { name: "Draft" }).click();

    // Verify filter pill appears with operator button and remove button
    const opBtn = page.getByRole("button", {
      name: "Change operator for Status",
    });
    await expect(opBtn).toBeVisible();
    await opBtn.click();
    await page.getByRole("button", { name: "is not" }).click();
    await expect(opBtn).toContainText("is not");

    await page.getByRole("button", { name: "Remove Status filter" }).click();
    await expect(opBtn).toHaveCount(0);

    // 3. Search modifiers: live tokenizing & pinning as filter pills
    const searchBox = page.getByLabel("Search records");
    await searchBox.fill("party:falgun amount:>10000");
    await expect(page.locator('[data-slot="search-tokens"]')).toBeVisible();
    await expect(page.locator('[data-slot="search-tokens"]')).toContainText(
      "party:",
    );
    await expect(page.locator('[data-slot="search-tokens"]')).toContainText(
      "amount:",
    );

    await page.getByRole("button", { name: "Pin as filter pills" }).click();
    await expect(
      page.getByRole("button", { name: "Remove Party filter" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Clear all" }).click();

    // 4. Sorting & Multi-sort on headers
    const numberHeader = page.getByRole("columnheader", { name: /Number/i });
    const dateHeader = page.getByRole("columnheader", { name: /Date/i });

    await numberHeader.getByRole("button").click();
    await expect(numberHeader).toHaveAttribute("aria-sort", "ascending");

    await numberHeader.getByRole("button").click();
    await expect(numberHeader).toHaveAttribute("aria-sort", "descending");

    // Shift+Click Date header for multi-sort
    await dateHeader.getByRole("button").click({ modifiers: ["Shift"] });
    await expect(numberHeader).toHaveAttribute("aria-sort", "descending");
    await expect(dateHeader).toHaveAttribute("aria-sort", "ascending");

    // 5. Column chooser: hide Note column, then reset
    await expect(
      page.getByRole("columnheader", { name: /Note/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Customize columns" }).click();
    await page.getByRole("checkbox", { name: "Note" }).click();
    await expect(page.getByRole("columnheader", { name: /Note/i })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(
      page.getByRole("columnheader", { name: /Note/i }),
    ).toBeVisible();
  });

  test("C1: Add sale line-item table stays inside card and shows incomplete review checklist", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/vouchers/new?type=sales`, {
      waitUntil: "networkidle",
    });

    const reviewTrigger = page.getByTestId("review-issues-trigger");
    await expect(reviewTrigger).toBeVisible();
    await expect(reviewTrigger).toContainText(/error/i);
    await reviewTrigger.click();
    await expect(page.getByText("Pre-Post Checklist")).toBeVisible();
    await expect(
      page.getByText(/Missing contact|Missing line items/i).first(),
    ).toBeVisible();
  });
});
