import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { emitNotificationEvent } from "@indisoftpro/services/notifications";
import {
  DEFAULT_PO_RELEASE_SLABS,
  savePoReleaseStrategy,
  submitPoForApproval,
} from "@indisoftpro/services/procurement";
import {
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

test.describe("Phase 7: Real-Time Notifications, SSE Stream & Actionable Inbox", () => {
  test("verifies Bell popover (w-95, SSE, inline PO approve) and /c/{handle}/notifications inbox", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    let companyId = "";
    try {
      const ownerSession = await signInAs(context, {
        role: "owner",
        name: "Ananya Owner",
      });
      const created = await createCompany(context.request, {
        legalName: `P7 Notif Co ${Date.now()}`,
      });
      companyId = created.companyId;
      const handleMatch = /\/c\/([^/]+)/.exec(created.redirectUrl);
      const companyHandle = handleMatch?.[1] ?? "";
      expect(companyHandle.length).toBeGreaterThan(0);

      // Seed release strategy + PO submitted by a separate staff user + GST compliance notice
      const ownerSql = createSql();
      const staffUserId = `p7-staff-${Date.now()}`;
      const period: Period = {
        key: "custom",
        from: "2026-04-01",
        to: "2026-04-30",
      };
      const ownerScope: ReportScope = {
        companyId,
        userId: ownerSession.userId,
        period,
      };
      const staffScope: ReportScope = {
        companyId,
        userId: staffUserId,
        period,
      };

      await savePoReleaseStrategy(ownerScope, {
        name: "QA Release Strategy",
        isActive: true,
        allowSelfApproval: false,
        slabs: DEFAULT_PO_RELEASE_SLABS,
      });

      const poNumber = `PO-P7-${Date.now().toString().slice(-5)}`;
      const poId = await withTenantTx(
        ownerSql,
        companyId,
        staffUserId,
        async (tx) => {
          await tx.execute(sql`
            INSERT INTO membership (company_id, user_id, role, is_active)
            VALUES (${companyId}::uuid, ${staffUserId}, 'staff', true)
            ON CONFLICT DO NOTHING
          `);

          const [supplier] = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id::text AS id, name
            FROM account
            WHERE company_id = ${companyId}::uuid
            ORDER BY created_at ASC
            LIMIT 1
          `);
          const [poRow] = await tx.execute<{ id: string }>(sql`
            INSERT INTO purchase_order (
              company_id, supplier_account_id, supplier_name, po_number, po_date, status,
              subtotal, tax_total, total_amount, created_by
            )
            VALUES (
              ${companyId}::uuid,
              ${supplier!.id}::uuid,
              ${supplier!.name},
              ${poNumber},
              DATE '2026-04-14',
              'draft',
              12000.00,
              2160.00,
              14160.00,
              ${staffUserId}
            )
            RETURNING id::text AS id
          `);
          return poRow!.id;
        },
      );

      await submitPoForApproval(staffScope, poId);
      await emitNotificationEvent(ownerScope, {
        eventType: "gst_filing_reminder",
        category: "gst_compliance",
        severity: "info",
        title: "GSTR-3B filing due in 4 days",
        body: "Review outward tax liability and ITC summary before portal upload.",
        link: "/gst/compliance",
        dedupeKey: `p7-gst-${Date.now()}`,
      });

      // Navigate into company URL (verifies EventSource does not hang waitUntil: "networkidle")
      await page.goto(`${appUrl}/c/${companyHandle}`, {
        waitUntil: "networkidle",
      });

      // Verify SSE endpoint streams a valid text/event-stream notifications frame
      const sseCheck = await page.evaluate(async () => {
        const ctrl = new AbortController();
        const res = await fetch("/api/notifications/stream", {
          signal: ctrl.signal,
        });
        const reader = res.body?.getReader();
        const firstRead = reader ? await reader.read() : null;
        const chunk = firstRead?.value
          ? new TextDecoder().decode(firstRead.value)
          : "";
        ctrl.abort();
        return {
          status: res.status,
          contentType: res.headers.get("content-type") ?? "",
          chunk,
        };
      });
      expect(sseCheck.status).toBe(200);
      expect(sseCheck.contentType).toContain("text/event-stream");
      expect(sseCheck.chunk).toContain("event: notifications");

      // Open Bell Popover & verify 380px width (w-95) + Approvals tab
      const bellBtn = page.getByRole("button", { name: /^Alerts/ });
      await expect(bellBtn).toBeVisible({ timeout: 15_000 });
      await expect(bellBtn).toHaveAttribute(
        "aria-label",
        /Alerts \(\d+ unread\)/,
      );
      await bellBtn.click();

      const popover = page.locator('[data-slot="popover-content"]');
      await expect(popover).toBeVisible();
      const popoverBox = await popover.boundingBox();
      expect(popoverBox?.width).toBeGreaterThanOrEqual(370);
      expect(popoverBox?.width).toBeLessThanOrEqual(392);

      await popover
        .getByRole("tablist")
        .getByRole("button", { name: /^Approvals/ })
        .click();
      await expect(popover.getByText(`Approve PO ${poNumber}`)).toBeVisible();

      await page.screenshot({
        path: resolve(screensDir, "p7-notifications-popover.png"),
        fullPage: false,
      });

      // Approve PO directly from the Bell popover
      await popover
        .getByRole("button", { name: "Approve", exact: true })
        .click();
      await expect(
        page.getByText(`PO ${poNumber} approved`).first(),
      ).toBeVisible({
        timeout: 15_000,
      });

      // Navigate to company-scoped /c/{handle}/notifications inbox
      await page.getByRole("link", { name: "View all notices" }).click();
      await expect(page).toHaveURL(
        new RegExp(`/c/${companyHandle}/notifications`),
        { timeout: 15_000 },
      );

      await expect(
        page.getByText("GSTR-3B filing due in 4 days"),
      ).toBeVisible();

      // Open Notification Preferences dialog & toggle a switch
      await page.getByRole("button", { name: "Preferences" }).click();
      await expect(
        page.getByRole("heading", { name: "Notification Preferences" }),
      ).toBeVisible();
      const firstSwitch = page.getByRole("switch").first();
      await firstSwitch.click();
      await expect(page.getByText("Preference updated")).toBeVisible({
        timeout: 10_000,
      });
      await page.getByRole("button", { name: "Done" }).click();
      await expect(
        page.getByRole("heading", { name: "Notification Preferences" }),
      ).toHaveCount(0, { timeout: 5_000 });
      await expect(
        page.getByRole("button", { name: /^Approvals \(0\)/ }),
      ).toBeVisible();

      await page.screenshot({
        path: resolve(screensDir, "p7-notifications-inbox.png"),
        fullPage: false,
      });
    } finally {
      if (companyId) {
        await resetCompany(companyId).catch(() => null);
      }
      await context.close();
    }
  });
});
