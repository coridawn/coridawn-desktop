import { spawn, execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

async function waitForHttpReady(url: string, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // keep polling until ready
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killProcessTree(pid: number | undefined) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: "ignore" });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    // ignore already-exited
  }
}

test.describe("Phase 6: Alerts & Toasts Tokens, Design Canvas & Prod /dev/ui 404 (LB-14)", () => {
  test("verifies /dev/ui, /dev/icons, and /api/dev/ui-tokens return 404 in production build", async ({
    page,
  }) => {
    const prodDevUi = await page.request.get(`${appUrl}/dev/ui`);
    expect(prodDevUi.status(), "/dev/ui must be 404 in production").toBe(404);

    const prodDevIcons = await page.request.get(`${appUrl}/dev/icons`);
    expect(prodDevIcons.status(), "/dev/icons must be 404 in production").toBe(
      404,
    );

    const prodTokensGet = await page.request.get(`${appUrl}/api/dev/ui-tokens`);
    expect(
      prodTokensGet.status(),
      "/api/dev/ui-tokens GET must be 404 in production",
    ).toBe(404);

    const prodTokensPost = await page.request.post(
      `${appUrl}/api/dev/ui-tokens`,
      {
        data: {},
      },
    );
    expect(
      prodTokensPost.status(),
      "/api/dev/ui-tokens POST must be 404 in production",
    ).toBe(404);
  });

  test("verifies /dev/ui studio presets, toast variants, chart contrast swatches, and branded email preview in dev mode", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(screensDir, { recursive: true });

    const devPort = "3305";
    const devUrl = `http://localhost:${devPort}`;
    const devProc = spawn("pnpm", ["exec", "next", "dev", "--port", devPort], {
      cwd: process.cwd(),
      shell: true,
      detached: process.platform !== "win32",
      stdio: "ignore",
      env: {
        ...process.env,
        NODE_ENV: "development",
        NEXT_DIST_DIR: ".next-dev-qa",
      },
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    try {
      await waitForHttpReady(`${devUrl}/api/health`);
      await signInAs(context, { role: "owner", name: "Studio Reviewer" });
      await createCompany(context.request);

      await page.goto(`${devUrl}/dev/ui`, { waitUntil: "networkidle" });
      await expect(
        page.getByText("Alerts & Toasts Studio", { exact: true }),
      ).toBeVisible({ timeout: 20_000 });

      // Switch motion presets, extend timeout for screenshot stability, and trigger live Base UI toasts
      await page.getByRole("button", { name: /^Spring /i }).click();
      await expect(
        page.getByRole("button", { name: /^Spring /i }),
      ).toHaveAttribute("aria-pressed", "true");
      const timeoutSpin = page.getByRole("spinbutton", {
        name: "Auto-dismiss (ms)",
      });
      await timeoutSpin.fill("20000");
      await timeoutSpin.blur();
      await page.getByRole("button", { name: "Success", exact: true }).click();
      await expect(page.getByText("Voucher posted cleanly")).toBeVisible({
        timeout: 10_000,
      });

      await page.screenshot({
        path: resolve(screensDir, "p6-dev-ui-studio.png"),
        fullPage: false,
      });

      // Hover toast to expand (exposes Toast.Close in Base UI a11y tree) and dismiss cleanly
      await page.getByText("Voucher posted cleanly").hover();
      await page
        .getByRole("button", { name: "Dismiss notification" })
        .first()
        .click();
      await expect(page.getByText("Voucher posted cleanly")).toHaveCount(0, {
        timeout: 5_000,
      });

      // Verify Chart Palette Swatches (Light & Dark)
      const chartSection = page.getByText("Chart Palette & WCAG 3:1 Swatches", {
        exact: true,
      });
      await chartSection.scrollIntoViewIfNeeded();
      await expect(chartSection).toBeVisible();
      await expect(
        page.getByText("--chart-neutral-strong").first(),
      ).toBeVisible();
      await expect(page.getByText("--chart-8").first()).toBeVisible();

      // Verify Email Preview studio
      const emailSection = page.getByText("Branded Email Preview", {
        exact: true,
      });
      await emailSection.scrollIntoViewIfNeeded();
      await expect(emailSection).toBeVisible();
      await page.getByRole("button", { name: "External CA Invite" }).click();
      await expect(
        page.getByText(/Arjun Mehta invited you to Aranya Crafts/i),
      ).toBeVisible();
      const iframe = page.locator("iframe[sandbox='']");
      await expect(iframe).toBeVisible();

      await page.screenshot({
        path: resolve(screensDir, "p6-dev-ui-charts-emails.png"),
        fullPage: false,
      });
    } finally {
      await context.close();
      killProcessTree(devProc.pid);
    }
  });
});
