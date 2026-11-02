import { randomBytes } from "node:crypto";
import { expect, test, type Page, type Request } from "@playwright/test";
import sharp from "sharp";
import {
  accountsBaseUrl,
  ensurePhaseThreeTwoEvidenceDirectory,
  signInAs,
} from "../../../../app/e2e/support/qa-session";

const accounts = accountsBaseUrl();

async function openLogoStep(page: Page): Promise<void> {
  await signInAs(page.context(), { role: "owner" });
  await page.goto(`${accounts}/onboarding`);
  await page.getByText("Start fresh", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Legal Company Name").fill("QA Logo Upload Company");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(
    page.getByRole("heading", { name: "Company Logo & Branding" }),
  ).toBeVisible();
}

async function chooseLogo(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload Logo Image" }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(file);
}

test.describe("R3 Onboarding logo upload E2E", () => {
  test("accepts a 1x1 PNG and rejects unsafe, invalid, and oversized uploads", async ({
    page,
  }) => {
    const uploadRequests: Request[] = [];
    const recordUploadRequest = (request: Request) => {
      if (
        request.url() === `${accounts}/api/onboarding/logo` &&
        request.headers()["content-type"]?.startsWith("multipart/form-data")
      ) {
        uploadRequests.push(request);
      }
    };
    page.on("request", recordUploadRequest);
    await openLogoStep(page);

    const foreignOriginResponse = await page.context().request.post(
      `${accounts}/api/onboarding/logo`,
      {
        headers: { origin: "https://evil.example" },
        data: { seed: "qa-foreign-origin-logo" },
      },
    );
    expect(foreignOriginResponse.status()).toBe(403);
    await expect(foreignOriginResponse.json()).resolves.toMatchObject({
      code: "INVALID_ORIGIN",
      error: "Invalid request origin",
    });

    const onePixelPng = await sharp({
      create: {
        width: 1,
        height: 1,
        channels: 4,
        background: { r: 12, g: 34, b: 56, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const onePixelResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/logo` &&
        response.request().method() === "POST" &&
        response.request().headers()["content-type"]?.startsWith(
          "multipart/form-data",
        ) === true,
    );
    await chooseLogo(page, {
      name: "one-pixel.png",
      mimeType: "image/png",
      buffer: onePixelPng,
    });
    const onePixelResponse = await onePixelResponsePromise;
    expect(onePixelResponse.status()).toBe(200);
    expect(await onePixelResponse.json()).toMatchObject({
      success: true,
      format: "webp",
      width: 512,
      height: 512,
      isIdenticon: false,
    });
    await expect(page.getByAltText("Selected logo")).toBeVisible();
    await expect(page.getByText("Custom logo uploaded")).toBeVisible();

    const maliciousSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert("x")</script></svg>',
    );
    const maliciousResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/logo` &&
        response.request().method() === "POST" &&
        response.request().headers()["content-type"]?.startsWith(
          "multipart/form-data",
        ) === true,
    );
    await chooseLogo(page, {
      name: "malicious.svg",
      mimeType: "image/svg+xml",
      buffer: maliciousSvg,
    });
    const maliciousResponse = await maliciousResponsePromise;
    expect(maliciousResponse.status()).toBe(400);
    await expect(
      page.getByText(/SVG rejected: SVG contains prohibited scripts/i),
    ).toBeVisible();

    const wrongMagicResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/logo` &&
        response.request().method() === "POST" &&
        response.request().headers()["content-type"]?.startsWith(
          "multipart/form-data",
        ) === true,
    );
    await chooseLogo(page, {
      name: "fake.png",
      mimeType: "image/png",
      buffer: Buffer.from("not a PNG image"),
    });
    const wrongMagicResponse = await wrongMagicResponsePromise;
    expect(wrongMagicResponse.status()).toBe(400);
    await expect(
      page.getByText(/Unsupported image format/i),
    ).toBeVisible();

    const largePng = await sharp(randomBytes(1024 * 512 * 4), {
      raw: { width: 1024, height: 512, channels: 4 },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    expect(largePng.byteLength).toBeGreaterThan(1024 * 1024);
    await chooseLogo(page, {
      name: "oversized.png",
      mimeType: "image/png",
      buffer: largePng,
    });
    await expect(
      page.getByText("Image file exceeds 1 MB limit. Please select a smaller image."),
    ).toBeVisible();
    expect(uploadRequests).toHaveLength(3);
    page.off("request", recordUploadRequest);

    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/logo-upload-validation.png`,
      fullPage: true,
    });
  });
});
