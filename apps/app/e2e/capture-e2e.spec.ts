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
      await signInAs(desktopCtx, {
        role: "owner",
        name: "Capture Pairing Owner",
      });
      const { redirectUrl } = await createCompany(desktopCtx.request, {
        legalName: "Capture Pairing Co",
      });
      await desktopCtx.request.get(redirectUrl);

      const createRes = await desktopCtx.request.post(
        `${app}/api/capture/sessions`,
        {
          headers: { origin: app },
          data: { targetContext: "voucher" },
        },
      );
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
      await expect(
        phonePage.getByRole("status").filter({ hasText: /\S+/ }).first(),
      ).toBeVisible({ timeout: 10_000 });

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
      await expect(
        phonePage
          .getByRole("status")
          .filter({ hasText: /queued offline/i })
          .first(),
      ).toBeVisible({ timeout: 10_000 });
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
    await signInAs(page.context(), {
      role: "owner",
      name: "Capture Inbox Owner",
    });
    const { redirectUrl } = await createCompany(page.context().request, {
      legalName: "Capture Inbox Co",
    });
    await page.goto(redirectUrl);

    await page.goto(`${app}/capture/inbox`);
    await expect(
      page.getByRole("heading", { name: "Capture Inbox" }),
    ).toBeVisible();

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
    await expect(page.getByTestId("capture-source-provenance")).toContainText(
      "Created from scan — view source",
    );

    // Verify Web Share Target POST multipart -> 303 redirect to /capture/inbox/[id]
    const shareRes = await page.request.post(
      `${app}/api/capture/share-target`,
      {
        multipart: {
          file: {
            name: "shared-bill.png",
            mimeType: "image/png",
            buffer: TINY_PNG,
          },
          title: "Supplier Share",
        },
        maxRedirects: 0,
      },
    );
    expect(shareRes.status()).toBe(303);
    expect(shareRes.headers()["location"]).toMatch(
      /\/capture\/inbox\/[0-9a-f-]+$/,
    );

    // Verify voucher page scanner settings button is keyboard-reachable AND hardware scanner keyboard burst resolves via /api/capture/resolve-barcode
    await page.goto(`${app}/vouchers/new?type=sales`);
    const scannerBtn = page.getByRole("button", {
      name: "Hardware scanner settings",
    });
    await expect(scannerBtn).toBeVisible({ timeout: 15_000 });
    await scannerBtn.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Hardware barcode & QR scanner")).toBeVisible();
    await page.keyboard.press("Escape");
    const resolvePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/capture/resolve-barcode") &&
        res.request().method() === "POST",
    );
    await page.locator("h1").first().click();
    await page.keyboard.type("8901058000115", { delay: 4 });
    await page.keyboard.press("Enter");
    const resolveRes = await resolvePromise;
    expect(resolveRes.status()).toBe(200);
  });

  test("T3: service worker never caches tenant HTML/API and logout purges caches + SW before User B login", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner", name: "User A Owner" });
    const { redirectUrl: redirA } = await createCompany(
      page.context().request,
      {
        legalName: "Tenant A Isolation Co",
      },
    );
    await page.goto(redirA);
    await page.goto(`${app}/capture/inbox`);
    await expect(
      page.getByRole("heading", { name: "Capture Inbox" }),
    ).toBeVisible();

    // Seed an isolated draft visible only to User A (JSON body supports fixtureAiResult cleanly)
    const seedRes = await page.request.post(`${app}/api/capture/documents`, {
      headers: { origin: app },
      data: {
        fileName: "tenant-a-only.png",
        fixtureAiResult: {
          voucherType: "purchase",
          supplierName: "Secret Tenant A Supplier",
          invoiceNumber: "A-PRIV-001",
          totalAmount: "100.00",
        },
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
    await page.getByRole("button", { name: /Switch company/i }).click();
    const logoutReqPromise = page.waitForResponse(
      (r) =>
        r.url().includes("/api/auth/logout") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Log out" }).click();
    const logoutRes = await logoutReqPromise;
    expect(logoutRes.ok()).toBe(true);
    // Allow client-side unregisterCaptureServiceWorkersAndCaches() to drain before switching users
    await page.waitForTimeout(300);

    // Sign in as User B in the SAME browser context (app origin 3300) and verify zero stale caches or Tenant A data
    await signInAs(page.context(), { role: "owner", name: "User B Owner" });
    const { redirectUrl: redirB } = await createCompany(
      page.context().request,
      {
        legalName: "Tenant B Clean Co",
      },
    );
    await page.goto(redirB);
    await page.goto(`${app}/capture/inbox`);
    await expect(
      page.getByRole("heading", { name: "Capture Inbox" }),
    ).toBeVisible();

    const cacheKeysUserB = await page.evaluate(async () =>
      "caches" in window ? window.caches.keys() : [],
    );
    expect(cacheKeysUserB).toEqual([]);
    await expect(page.getByText("Secret Tenant A Supplier")).toHaveCount(0);
  });

  test("T4: unauthenticated requests & phone companion bearer tokens are blocked from desktop /capture/* and /api/capture/* routes", async ({
    browser,
  }) => {
    const anonCtx = await browser.newContext();
    const ownerCtx = await browser.newContext();

    try {
      // 1. Unauthenticated desktop page requests redirect to /sign-in
      for (const path of ["/capture/inbox", "/capture/stock-count"]) {
        const r = await anonCtx.request.get(`${app}${path}`, {
          maxRedirects: 0,
        });
        expect(r.status()).toBe(307);
        expect(r.headers()["location"]).toContain("/sign-in");
      }
      const unauthShare = await anonCtx.request.post(
        `${app}/api/capture/share-target`,
        {
          multipart: {
            file: {
              name: "unauth-share.png",
              mimeType: "image/png",
              buffer: TINY_PNG,
            },
          },
          maxRedirects: 0,
        },
      );
      expect(unauthShare.status()).toBe(401);

      // 2. Pair a real phone session so we have a real companion bearer token
      await signInAs(ownerCtx, { role: "owner", name: "T4 Matrix Owner" });
      const { redirectUrl } = await createCompany(ownerCtx.request, {
        legalName: "T4 Auth Matrix Co",
      });
      await ownerCtx.request.get(redirectUrl);

      const sessRes = await ownerCtx.request.post(
        `${app}/api/capture/sessions`,
        {
          headers: { origin: app },
          data: { targetContext: "voucher" },
        },
      );
      expect(sessRes.status()).toBe(201);
      const sess = (await sessRes.json()) as { sessionId: string; pin: string };

      const pairRes = await anonCtx.request.post(`${app}/api/capture/pair`, {
        headers: { origin: app },
        data: { pin: sess.pin, deviceLabel: "T4 Phone" },
      });
      expect(pairRes.status()).toBe(200);
      const { bearerToken } = (await pairRes.json()) as { bearerToken: string };
      expect(bearerToken.length).toBeGreaterThan(16);

      // 3. Phone bearer can call /api/capture/ingest, but MUST get 401 on ALL desktop read/write capture endpoints
      const ingestOk = await anonCtx.request.post(`${app}/api/capture/ingest`, {
        headers: { origin: app, authorization: `Bearer ${bearerToken}` },
        data: {
          idempotencyKey: "t4-auth-matrix-scan-1",
          type: "barcode",
          source: "companion_scan",
          payloadText: "8901058000115",
        },
      });
      expect(ingestOk.status()).toBe(201);

      const blockedCalls: Array<Promise<{ status: () => number }>> = [
        anonCtx.request.post(`${app}/api/capture/sessions`, {
          headers: { authorization: `Bearer ${bearerToken}` },
          data: { targetContext: "voucher" },
        }),
        anonCtx.request.get(
          `${app}/api/capture/sessions/${sess.sessionId}/events`,
          {
            headers: { authorization: `Bearer ${bearerToken}` },
          },
        ),
        anonCtx.request.get(`${app}/api/capture/documents`, {
          headers: { authorization: `Bearer ${bearerToken}` },
        }),
        anonCtx.request.post(`${app}/api/capture/resolve-barcode`, {
          headers: { origin: app, authorization: `Bearer ${bearerToken}` },
          data: { barcode: "8901058000115" },
        }),
        anonCtx.request.post(`${app}/api/capture/extract-product-label`, {
          headers: { origin: app, authorization: `Bearer ${bearerToken}` },
          data: { barcodeHint: "8901058000115" },
        }),
        anonCtx.request.get(
          `${app}/api/capture/stock-counts?sessionId=${sess.sessionId}`,
          {
            headers: { authorization: `Bearer ${bearerToken}` },
          },
        ),
        anonCtx.request.post(`${app}/api/capture/share-target`, {
          headers: { authorization: `Bearer ${bearerToken}` },
        }),
      ];

      const results = await Promise.all(blockedCalls);
      for (const res of results) {
        expect(res.status()).toBe(401);
      }
    } finally {
      await anonCtx.close();
      await ownerCtx.close();
    }
  });
});
