import { expect, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import jsQR from "jsqr";

/**
 * Asserts no unexpected horizontal scroll / overflow exists on the page.
 */
export async function assertNoOverflow(page: Page): Promise<void> {
  const isOverflowing = await page.evaluate(() => {
    const docElem = document.documentElement;
    const body = document.body;
    return (
      docElem.scrollWidth > docElem.clientWidth ||
      body.scrollWidth > window.innerWidth
    );
  });
  expect(isOverflowing, "Page has unexpected horizontal overflow").toBe(false);
}

/**
 * Asserts two locator elements do not overlap on screen.
 */
export async function assertNoOverlap(a: Locator, b: Locator): Promise<void> {
  const boxA = await a.boundingBox();
  const boxB = await b.boundingBox();
  if (!boxA || !boxB) return;

  const overlap = !(
    boxA.x + boxA.width <= boxB.x ||
    boxB.x + boxB.width <= boxA.x ||
    boxA.y + boxA.height <= boxB.y ||
    boxB.y + boxB.height <= boxA.y
  );

  expect(
    overlap,
    `Elements overlap: A(${JSON.stringify(boxA)}) vs B(${JSON.stringify(boxB)})`,
  ).toBe(false);
}

/**
 * Asserts a touch target is at least 44x44px on touch viewports.
 */
export async function assertTapTarget(el: Locator): Promise<void> {
  const box = await el.boundingBox();
  expect(box, "Element has no bounding box").not.toBeNull();
  if (box) {
    expect(
      box.width,
      `Target width ${box.width} is < 44px`,
    ).toBeGreaterThanOrEqual(44);
    expect(
      box.height,
      `Target height ${box.height} is < 44px`,
    ).toBeGreaterThanOrEqual(44);
  }
}

/**
 * Attaches console error/warn and page error listener, failing on errors.
 */
export function attachConsoleListener(page: Page): {
  getErrors: () => string[];
} {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`Console error: ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => {
    errors.push(`Page error: ${err.message}`);
  });
  return {
    getErrors: () => errors,
  };
}

export function assertNoConsoleErrors(listener: {
  getErrors: () => string[];
}): void {
  const errors = listener.getErrors();
  expect(
    errors,
    `Expected zero console errors but found: ${errors.join(", ")}`,
  ).toEqual([]);
}

/**
 * Asserts page body or text contains no leaked internal identifiers or raw errors.
 */
export async function assertNoLeak(pageOrText: Page | string): Promise<void> {
  const text =
    typeof pageOrText === "string"
      ? pageOrText
      : await pageOrText.locator("body").innerText();

  const leakRegex =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|invalid_|path:|Seed the masters|localhost|\bundefined\b|\bNaN\b|\[object|\bnull\b/i;

  const match = text.match(leakRegex);
  expect(
    match,
    `Internal leak or raw error found in content: "${match?.[0]}"`,
  ).toBeNull();
}

/**
 * Decodes a QR code from a PNG buffer using jsQR and pngjs.
 */
export function decodeQr(pngBuffer: Buffer): string | null {
  const png = PNG.sync.read(pngBuffer);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return code ? code.data : null;
}
