import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("Universal Capture E2E", () => {
  test("two-context desktop <-> /s phone pairing, headers, camera fallback, offline queue & axe", async ({
    browser,
  }) => {
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const phoneCtx = await browser.newContext({
      viewport: { width: 360, height: 640 },
    });

    try {
      await signInAs(desktopCtx, { role: "owner", name: "Capture Pairing Owner" });
      const { redirectUrl } = await createCompany(desktopCtx.request, {
        legalName: "Capture Pairing Co",
      });
      await desktopCtx.request.get(redirectUrl);

      const createRes = await desktopCtx.request.post(`${app}/api/capture/sessions`, {
        headers: { origin: app },
        data: { targetContext: "voucher" },
      });
      expect(createRes.status()).toBe(201);
      const sess = (await createRes.json()) as {
        sessionId: string;
        pairUrl: string;
        pin: string;
      };

      const phonePage = await phoneCtx.newPage();
      const res = await phonePage.goto(sess.pairUrl);
      expect(res?.status()).toBe(200);
      expect(res?.headers()["permissions-policy"]).toContain("camera=(self)");
      expect(res?.headers()["referrer-policy"]).toBe("no-referrer");

      // Should auto-pair via [token] and expose manual barcode/QR fallback even without camera permission
      await expect(phonePage.locator("#manual-scan-input")).toBeVisible({
        timeout: 15_000,
      });

      const axeS = await new AxeBuilder({ page: phonePage })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      const seriousS = axeS.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(seriousS).toEqual([]);

      // Send a barcode from phone -> desktop API sees event
      await phonePage.locator("#manual-scan-input").fill("8901058000115");
      await phonePage.getByRole("button", { name: "Send" }).click();
      await expect(phonePage.getByRole("status")).toBeVisible({ timeout: 10_000 });

      const eventsRes = await desktopCtx.request.get(
        `${app}/api/capture/sessions/${sess.sessionId}/events`,
      );
      expect(eventsRes.ok()).toBe(true);
      const eventsJson = (await eventsRes.json()) as {
        events: Array<{ payloadText: string | null; type: string }>;
      };
      expect(
        eventsJson.events.some((e) => e.payloadText === "8901058000115"),
      ).toBe(true);

      // Simulate offline -> enqueue scan locally without losing data
      await phoneCtx.setOffline(true);
      await phonePage.locator("#manual-scan-input").fill("8901491101837");
      await phonePage.getByRole("button", { name: "Send" }).click();
      await expect(phonePage.getByRole("status")).toContainText(/queued offline/i);
      await phoneCtx.setOffline(false);

      // Verify tablet responsive layout too (768x1024) has zero horizontal overflow
      await phonePage.setViewportSize({ width: 768, height: 1024 });
      const overflow = await phonePage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);
    } finally {
      await desktopCtx.close();
      await phoneCtx.close();
    }
  });

  test("document inbox upload -> split-screen review -> confirm -> voucher provenance, share-target & scanner burst", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner", name: "Capture Inbox Owner" });
    const { redirectUrl } = await createCompany(page.context().request, {
      legalName: "Capture Inbox Co",
    });
    await page.goto(redirectUrl);

    await page.goto(`${app}/capture/inbox`);
    await expect(page.getByRole("heading", { name: "Capture Inbox" })).toBeVisible();

    const axeInbox = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(
      axeInbox.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      ),
    ).toEqual([]);

    // Upload PNG -> redirects to split-screen review
    await page.locator("#capture-inbox-file").setInputFiles({
      name: "bill-e2e.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(page).toHaveURL(/\/capture\/inbox\/[0-9a-f-]+$/, {
      timeout: 20_000,
    });

    await page.locator("#cap-doc-supplier").fill("Mehta Components");
    await page.locator("#cap-doc-inv-no").fill("INV-E2E-101");
    await page.locator("#cap-doc-taxable").fill("500.00");
    await page.locator("#cap-doc-total").fill("500.00");
    await page.getByRole("button", { name: "Confirm & post voucher" }).click();

    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/, {
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("capture-source-provenance"),
    ).toContainText("Created from scan — view source");

    // Verify Web Share Target POST multipart -> 303 redirect to /capture/inbox/[id]
    const shareRes = await page.request.post(`${app}/api/capture/share-target`, {
      multipart: {
        file: {
          name: "shared-bill.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        },
        title: "Supplier Share",
      },
      maxRedirects: 0,
    });
    expect(shareRes.status()).toBe(303);
    expect(shareRes.headers()["location"]).toMatch(/\/capture\/inbox\/[0-9a-f-]+$/);

    // Verify voucher page scanner settings button is keyboard-reachable
    await page.goto(`${app}/vouchers/new?type=sales`);
    const scannerBtn = page.getByRole("button", { name: "Hardware scanner settings" });
    await expect(scannerBtn).toBeVisible({ timeout: 15_000 });
    await scannerBtn.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByText("Hardware barcode & QR scanner"),
    ).toBeVisible();
  });

  test("T3: service worker never caches tenant HTML/API and logout purges caches + SW before User B login", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner", name: "User A Owner" });
    const { redirectUrl: redirA } = await createCompany(page.context().request, {
      legalName: "Tenant A Isolation Co",
    });
    await page.goto(redirA);
    await page.goto(`${app}/capture/inbox`);
    await expect(page.getByRole("heading", { name: "Capture Inbox" })).toBeVisible();

    // Seed an isolated draft visible only to User A
    const seedRes = await page.request.post(`${app}/api/capture/documents`, {
      multipart: {
        file: {
          name: "tenant-a-only.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        },
        fixtureAiResult: JSON.stringify({
          voucherType: "purchase",
          supplierName: "Secret Tenant A Supplier",
          invoiceNumber: "A-PRIV-001",
          totalAmount: "100.00",
        }),
      },
    });
    expect(seedRes.ok()).toBe(true);
    await page.reload();
    await expect(page.getByText("Secret Tenant A Supplier")).toBeVisible();

    // Verify SW registration never populates CacheStorage with HTML/RSC/API
    const cacheKeysBeforeLogout = await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.getRegistrations().catch(() => []);
      }
      return "caches" in window ? window.caches.keys() : [];
    });
    expect(cacheKeysBeforeLogout).toEqual([]);

    // Inject a sentinel cache entry and trigger UI Log out -> verifies unregisterCaptureServiceWorkersAndCaches()
    await page.evaluate(async () => {
      if ("caches" in window) {
        const c = await window.caches.open("sentinel-tenant-a");
        await c.put("/capture/inbox", new Response("stale tenant a html"));
      }
    });
    await page.locator("aside").getByText("User A Owner").click();
    await page.getByRole("button", { name: "Log out" }).click();
    await page.waitForURL(/sign-in/, { timeout: 15_000 });

    // Check caches & SW on app origin cleanly via fresh navigation attempt (same context)
    await signInAs(page.context(), { role: "owner", name: "User B Owner" });
    const { redirectUrl: redirB } = await createCompany(page.context().request, {
      legalName: "Tenant B Clean Co",
    });
    await page.goto(redirB);
    await page.goto(`${app}/capture/inbox`);
    await expect(page.getByRole("heading", { name: "Capture Inbox" })).toBeVisible();

    const cacheKeysUserB = await page.evaluate(async () =>
      "caches" in window ? window.caches.keys() : [],
    );
    expect(cacheKeysUserB).toEqual([]);
    await expect(page.getByText("Secret Tenant A Supplier")).toHaveCount(0);
  });
});
