import { expect, test } from "@playwright/test";
import {
  accountsBaseUrl,
  appBaseUrl,
  assertQaDatabase,
  ensurePhaseFourOneEvidenceDirectory,
} from "../support/qa-session";

function expectSecurityHeaders(headers: Record<string, string>): void {
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["content-security-policy"]).toContain("object-src 'none'");
  expect(headers["permissions-policy"]).toBe(
    "camera=(), geolocation=(), microphone=()",
  );
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-powered-by"]).toBeUndefined();
  if (process.env.VERCEL === "1") {
    expect(headers["strict-transport-security"]).toBe(
      "max-age=31536000; includeSubDomains",
    );
  } else {
    expect(headers["strict-transport-security"]).toBeUndefined();
  }
}

test("app and accounts responses set baseline security headers", async ({
  page,
  request,
}) => {
  assertQaDatabase();
  const appResponse = await request.get(
    `${appBaseUrl()}/api/auth/get-session`,
  );
  const accountsResponse = await request.get(
    `${accountsBaseUrl()}/api/auth/get-session`,
  );

  expect(appResponse.ok()).toBe(true);
  expect(accountsResponse.ok()).toBe(true);
  expectSecurityHeaders(appResponse.headers());
  expectSecurityHeaders(accountsResponse.headers());

  await page.goto(`${appBaseUrl()}/dashboard`);
  const screenshotName =
    process.env.VERCEL === "1"
      ? "security-headers-vercel.png"
      : "security-headers.png";
  await page.screenshot({
    path: `${ensurePhaseFourOneEvidenceDirectory()}/${screenshotName}`,
    fullPage: true,
  });
});
