import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("DataGrid accepts imperative refs without React warnings", async ({
  page,
}) => {
  assertQaDatabase();
  await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request);
  const reactWarnings: string[] = [];

  page.on("console", (message) => {
    if (/forwardref|cannot be given refs/i.test(message.text())) {
      reactWarnings.push(message.text());
    }
  });

  try {
    await page.goto(`${appBaseUrl()}/vouchers`);
    await expect(
      page.getByRole("table", { name: "Accounting entries" }),
    ).toBeVisible();
    expect(reactWarnings).toEqual([]);
  } finally {
    await resetCompany(company.companyId);
  }
});
