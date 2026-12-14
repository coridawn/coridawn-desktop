import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m5",
);

test.describe("M5 Work Hub — Board, List, Peek, Auto-Tasks, Two-Tab SSE & Mobile", () => {
  test("propagates moves between owner & staff in <=2s, supports keyboard/peek/auto-tasks/Home My Day, and passes 1440/1024/390 light screenshots", async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    assertQaDatabase();
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const ownerCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const staffCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });

    const ownerErrors: string[] = [];
    const staffErrors: string[] = [];

    const ownerPage = await ownerCtx.newPage();
    const staffPage = await staffCtx.newPage();

    ownerPage.on("pageerror", (e) => ownerErrors.push(e.message));
    ownerPage.on("console", (m) => {
      if (m.type() === "error") ownerErrors.push(m.text());
    });
    staffPage.on("pageerror", (e) => staffErrors.push(e.message));
    staffPage.on("console", (m) => {
      if (m.type() === "error") staffErrors.push(m.text());
    });

    const ownerSession = await signInAs(ownerCtx, {
      role: "owner",
      name: "M5 Owner",
    });
    const company = await createCompany(ownerCtx.request, {
      legalName: `QA M5 WorkHub ${randomUUID().slice(0, 8)}`,
    });

    // Sign in second user as staff in same company
    await signInAs(staffCtx, {
      role: "staff",
      companyId: company.companyId,
      name: "M5 Staff",
    });

    const dbSql = createSql();
    try {
      // Seed one draft voucher so Sync Catch-Up creates a deterministic auto-task
      const draftId = randomUUID();
      await withTenantTx(
        dbSql,
        company.companyId,
        ownerSession.userId,
        async (tx) => {
          await tx.execute(sql`
            INSERT INTO voucher (id, company_id, voucher_type, voucher_number, date, status, total_amount, created_by)
            VALUES (${draftId}::uuid, ${company.companyId}::uuid, 'sales', 'M5-DRAFT-101', '2026-11-27', 'draft', 14500.00, ${ownerSession.userId})
          `);
        },
      );

      // 1. Open /work on both Owner and Staff simultaneously
      await Promise.all([
        ownerPage.goto(`${appBaseUrl()}/work`, { waitUntil: "networkidle" }),
        staffPage.goto(`${appBaseUrl()}/work`, { waitUntil: "networkidle" }),
      ]);

      await expect(
        ownerPage.getByRole("heading", { name: "Work Hub" }),
      ).toBeVisible();
      await expect(ownerPage.getByTestId("work-live-status")).toBeVisible();
      await expect(staffPage.getByTestId("work-live-status")).toBeVisible();

      // 2. Owner clicks Sync catch-up -> auto-task created cleanly with zero amount strings
      await ownerPage.getByRole("button", { name: /Sync catch-up/i }).click();
      await expect(ownerPage.getByText(/M5-DRAFT-101/i).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(ownerPage.getByText(/14500|14,500/)).toHaveCount(0);

      // 3. Owner quick-creates a task -> verify live sync to Staff tab in <= 2s
      await ownerPage
        .getByLabel("New task title")
        .fill("Reconcile November GST 2B");
      await ownerPage.getByRole("button", { name: /Add task/i }).click();

      await expect(
        ownerPage
          .getByTestId("work-col-todo")
          .getByText("Reconcile November GST 2B"),
      ).toBeVisible({ timeout: 5_000 });

      await expect(
        staffPage
          .getByTestId("work-col-todo")
          .getByText("Reconcile November GST 2B"),
      ).toBeVisible({ timeout: 3_000 });

      // Measure card status move propagation latency Owner -> Staff
      const t0 = Date.now();
      await ownerPage
        .getByRole("button", {
          name: "Advance status for Reconcile November GST 2B",
        })
        .click();

      await expect(
        staffPage
          .getByTestId("work-col-doing")
          .getByText("Reconcile November GST 2B"),
      ).toBeVisible({ timeout: 2_500 });
      const propagationMs = Date.now() - t0;
      console.log(
        `[M5 SSE propagation] owner->staff card move=${propagationMs}ms`,
      );
      expect(propagationMs).toBeLessThanOrEqual(2000);

      // 4. Keyboard move test on Staff tab: focus Advance button and press Enter -> moves to In review
      const advanceBtn = staffPage.getByRole("button", {
        name: "Advance status for Reconcile November GST 2B",
      });
      await advanceBtn.focus();
      await staffPage.keyboard.press("Enter");
      await expect(
        ownerPage
          .getByTestId("work-col-review")
          .getByText("Reconcile November GST 2B"),
      ).toBeVisible({ timeout: 2_500 });

      // 5. Light-mode screenshots at 1440 & 1024 + Peek panel comment
      await ownerPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "work-board-1440.png"),
        fullPage: true,
      });

      await ownerPage
        .getByRole("button", { name: "Reconcile November GST 2B", exact: true })
        .click();
      await expect(
        ownerPage.getByText("Properties, team discussion, and audit trail."),
      ).toBeVisible();
      await ownerPage
        .getByLabel("Add comment")
        .fill("Verified Supplier A & B.");
      await ownerPage
        .getByRole("button", { name: "Post", exact: true })
        .click();
      await expect(ownerPage.getByText("Verified Supplier A & B.")).toBeVisible(
        { timeout: 5_000 },
      );
      await ownerPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "work-peek-1440.png"),
      });
      await ownerPage.keyboard.press("Escape");

      await ownerPage.setViewportSize({ width: 1024, height: 900 });
      await ownerPage.waitForTimeout(150);
      await ownerPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "work-board-1024.png"),
        fullPage: true,
      });

      // 6. Mobile 390px List view -> zero horizontal overflow
      await ownerPage.setViewportSize({ width: 390, height: 844 });
      await ownerPage.getByRole("tab", { name: "List" }).click();
      await ownerPage.waitForTimeout(200);
      const overflow390 = await ownerPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow390).toBe(false);
      await ownerPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "work-list-390.png"),
        fullPage: true,
      });

      // 7. Home "My day" card at 1440px
      await ownerPage.setViewportSize({ width: 1440, height: 900 });
      await ownerPage.goto(`${appBaseUrl()}/`, { waitUntil: "networkidle" });
      await expect(ownerPage.getByTestId("home-my-day-card")).toBeVisible();
      await expect(
        ownerPage
          .getByTestId("home-my-day-card")
          .getByText("Reconcile November GST 2B"),
      ).toBeVisible();
      await ownerPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "home-myday-1440.png"),
      });

      expect(
        await ownerPage.locator("nextjs-portal, [data-nextjs-toast]").count(),
      ).toBe(0);
      expect(ownerErrors).toEqual([]);
      expect(staffErrors).toEqual([]);
    } finally {
      await ownerCtx.close();
      await staffCtx.close();
      await resetCompany(company.companyId);
    }
  });
});
