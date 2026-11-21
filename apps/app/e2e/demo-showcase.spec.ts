import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createQaSessionForExistingUser } from "@indisoftpro/auth/testing/session";
import { createSql } from "@indisoftpro/db";
import { setDemoCommunicationForceMock } from "@indisoftpro/services";
import { computeDemoFyWindows } from "../../../scripts/demo/framework/clock";
import {
  DEMO_SHOWCASE_SPEC,
  markDemoSeedCompleted,
} from "../../../scripts/demo/framework/safety";
import { seedShowcaseCpcLayer } from "../../../scripts/demo/showcase/cpc-layer";
import {
  seedShowcaseFoundation,
  type ShowcaseFoundationState,
} from "../../../scripts/demo/showcase/foundation";
import { seedShowcaseTransactions } from "../../../scripts/demo/showcase/simulator";
import { verifyDemoShowcase } from "../../../scripts/demo/verify";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const screensDir = resolve(process.cwd(), "../../docs/demo/screens");
const AS_OF = "2026-11-21";
const SEED = 20250401;

async function authenticatePersona(
  page: Page,
  companyId: string,
  userId: string,
) {
  await page.goto("about:blank");
  const context = page.context();
  await context.clearCookies();
  const secret = process.env.QA_SESSION_SECRET ?? "";
  const sess = await createQaSessionForExistingUser(
    { companyId, userId },
    secret,
  );
  await context.addCookies([
    {
      name: sess.cookieName,
      value: sess.cookieValue,
      url: appUrl,
      httpOnly: true,
      sameSite: "Lax",
    },
    {
      name: sess.cookieName,
      value: sess.cookieValue,
      url: accountsUrl,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

test.describe("Showcase Demo Company E2E & Screenshot Suite", () => {
  const companyId = DEMO_SHOWCASE_SPEC.companyId;
  const personaIds: Record<string, string> = {};

  test.beforeAll(async () => {
    test.setTimeout(360_000);
    mkdirSync(screensDir, { recursive: true });
    setDemoCommunicationForceMock(true);
    const sql = createSql();
    const check = await verifyDemoShowcase(sql, DEMO_SHOWCASE_SPEC, AS_OF);
    if (!check.passed) {
      const fyWindow = computeDemoFyWindows(AS_OF);
      const foundation: ShowcaseFoundationState = await seedShowcaseFoundation(
        sql,
        DEMO_SHOWCASE_SPEC,
        fyWindow,
        SEED,
      );
      await seedShowcaseTransactions(sql, foundation, SEED);
      await seedShowcaseCpcLayer(sql, foundation);
      await markDemoSeedCompleted(
        sql,
        foundation.companyId,
        foundation.personasByKey.owner!.userId,
        { slug: DEMO_SHOWCASE_SPEC.slug, asOf: AS_OF, seed: SEED },
      );
    }
    const rows = await sql<{ email: string; user_id: string }[]>`
      SELECT u.email, m.user_id
      FROM membership m
      JOIN "user" u ON u.id = m.user_id
      WHERE m.company_id = ${companyId}::uuid
        AND m.is_active = true
    `;
    for (const r of rows) {
      personaIds[r.email] = r.user_id;
    }
  });

  test("crawls showcase routes across 4 personas and captures verification screenshots", async ({
    page,
  }) => {
    test.setTimeout(360_000);

    const errors: string[] = [];
    let currentRoute = "";
    page.on("pageerror", (err) =>
      errors.push(`${currentRoute} pageerror: ${err.message}`),
    );
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(`${currentRoute} console.error: ${msg.text()}`);
      }
    });

    const visitAndCapture = async (
      path: string,
      screenshotName: string,
    ): Promise<void> => {
      currentRoute = path;
      const res = await page.goto(`${appUrl}${path}`, {
        waitUntil: "networkidle",
      });
      expect(res?.status(), path).toBeLessThan(400);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: resolve(screensDir, screenshotName),
        fullPage: false,
      });
    };

    // 1. Owner (Arjun Mehta)
    await authenticatePersona(
      page,
      companyId,
      personaIds["arjun.mehta@aranya.demo.example"]!,
    );
    await visitAndCapture("/", "01-owner-home.png");
    await expect(page.locator("[data-demo-badge]")).toBeVisible();
    // Production build (`next start`) must never expose Switch Persona button
    await expect(page.locator("[data-demo-persona-switcher]")).toHaveCount(0);

    await visitAndCapture("/sales", "02-owner-sales.png");
    await visitAndCapture("/purchases/orders", "03-owner-po-orders.png");
    await visitAndCapture("/purchases/grn", "04-owner-grn.png");
    await visitAndCapture("/items", "05-owner-inventory-items.png");
    await visitAndCapture("/stock", "06-owner-stock-levels.png");
    await visitAndCapture(
      "/accounting/cost-centres",
      "07-owner-cost-centres.png",
    );
    await visitAndCapture(
      "/accounting/profit-centres",
      "08-owner-profit-centres.png",
    );
    await visitAndCapture("/accounting/budgets", "09-owner-budgets.png");
    await visitAndCapture("/reports/profit-loss", "10-owner-pnl.png");

    // 2. Senior Accountant (Priya Nair)
    await authenticatePersona(
      page,
      companyId,
      personaIds["priya.nair@aranya.demo.example"]!,
    );
    await visitAndCapture("/vouchers", "11-acc-daybook.png");
    await visitAndCapture(
      "/reports/needs-allocation",
      "12-acc-needs-allocation.png",
    );
    await visitAndCapture(
      "/accounting/cost-allocation",
      "13-acc-cost-allocation.png",
    );
    await visitAndCapture("/banking", "14-acc-banking.png");
    await visitAndCapture("/gst", "15-acc-gst.png");
    await visitAndCapture("/gst/e-invoices", "16-acc-einvoices.png");

    // 3. Production Head (Devendra Sharma — CC-PROD* subtree restricted)
    await authenticatePersona(
      page,
      companyId,
      personaIds["devendra.sharma@aranya.demo.example"]!,
    );
    await visitAndCapture(
      "/accounting/cost-centres",
      "17-prod-head-cost-centres.png",
    );
    await visitAndCapture("/reports/cc-summary", "18-prod-head-cc-summary.png");

    // 4. CA Auditor (CA Rajesh Gupta)
    await authenticatePersona(
      page,
      companyId,
      personaIds["ca.rajesh.gupta@aranya.demo.example"]!,
    );
    await visitAndCapture(
      "/reports/trial-balance",
      "19-auditor-trial-balance.png",
    );
    await visitAndCapture(
      "/reports/balance-sheet",
      "20-auditor-balance-sheet.png",
    );
    await visitAndCapture("/activity", "21-auditor-activity.png");

    expect(errors).toEqual([]);
  });
});
