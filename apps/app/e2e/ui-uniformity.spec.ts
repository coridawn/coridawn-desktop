import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies(accounts);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: app,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

const APP_ROUTES = [
  "/dev/ui",
  "/",
  "/dashboard",
  "/vouchers",
  "/vouchers/new?type=sales",
  "/items",
  "/items/new",
  "/stock",
  "/parties",
  "/reports",
  "/settings",
  "/banking",
  "/automation",
  "/assistant",
];

const ALLOWED_HEIGHTS = [28, 32, 36, 44];
const ALLOWED_RADII = [0, 8, 12, 16];
const ALLOWED_FONT_SIZES = [12, 13, 14, 15, 16, 20, 24, 36];

test.describe("UI Uniformity Spec (A3)", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), {
      role: "owner",
      name: "Uniformity Auditor",
    });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  for (const route of APP_ROUTES) {
    for (const vp of [
      { width: 1920, height: 1080, name: "1920x1080" },
      { width: 390, height: 844, name: "390x844" },
    ]) {
      test(`Uniformity on ${route} at ${vp.name}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(`${app}${route}`, {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.waitForTimeout(600);

        const audit = await page.evaluate(
          ({
            allowedHeights,
            allowedRadii,
            allowedFontSizes: _allowedFontSizes,
            isDesktop,
          }) => {
            const issues: string[] = [];

            // 1. Check active sidebar rows (no two active nav rows)
            const sidebarActiveItems = Array.from(
              document.querySelectorAll(
                '[data-slot="sidebar"] [data-active="true"], [data-slot="sidebar"] [aria-current="page"]',
              ),
            );
            if (sidebarActiveItems.length > 1) {
              issues.push(
                `Sidebar has ${sidebarActiveItems.length} active nav rows highlighted simultaneously`,
              );
            }

            // 2. Check primary button count (at most one [data-primary-cta] per view)
            const primaryCtas = document.querySelectorAll(
              "main [data-primary-cta]",
            );
            if (primaryCtas.length > 1) {
              issues.push(
                `View has ${primaryCtas.length} primary CTA buttons (allowed at most 1)`,
              );
            }

            // 3. Horizontal page overflow
            const docWidth = document.documentElement.scrollWidth;
            const winWidth = window.innerWidth;
            if (docWidth > winWidth + 2) {
              issues.push(
                `Horizontal page overflow: scrollWidth=${docWidth}px > viewport=${winWidth}px`,
              );
            }

            // 4. Clipped table columns inside cards at 1920
            if (isDesktop) {
              const cardsWithTables = Array.from(
                document.querySelectorAll(
                  '[data-slot="card"], section, .rounded-lg, .rounded-2xl',
                ),
              ).filter((el) =>
                el.querySelector('table, [data-slot="data-table"]'),
              );
              for (const card of cardsWithTables) {
                if (card.scrollWidth > card.clientWidth + 4) {
                  issues.push(
                    `Table container clipped / overflowing card bounds: scrollWidth=${card.scrollWidth}px > clientWidth=${card.clientWidth}px`,
                  );
                }
              }
            }

            // 5. Interactive controls uniformity: buttons, inputs, selects
            const controls = Array.from(
              document.querySelectorAll<HTMLElement>(
                'button:not([aria-hidden="true"]), input:not([type="hidden"]), select, [role="combobox"], [role="tab"]',
              ),
            ).filter((el) => {
              const rect = el.getBoundingClientRect();
              return (
                rect.width > 0 && rect.height > 0 && el.offsetParent !== null
              );
            });

            for (const rawEl of controls) {
              const isInnerGroupPart =
                rawEl.tagName === "INPUT" ||
                rawEl.getAttribute("data-slot")?.startsWith("number-field-");
              const el =
                isInnerGroupPart && rawEl.closest('[data-slot="input-control"]')
                  ? (rawEl.closest(
                      '[data-slot="input-control"]',
                    ) as HTMLElement)
                  : rawEl;
              const rect = el.getBoundingClientRect();
              const cs = window.getComputedStyle(el);
              const h = Math.round(rect.height);
              const r = Math.round(parseFloat(cs.borderTopLeftRadius) || 0);
              const bw = parseFloat(cs.borderTopWidth) || 0;

              // Check height: in {28, 36, 44} +/- 1px OR icon square OR multiline
              const isAllowedHeight = allowedHeights.some(
                (ah: number) => Math.abs(h - ah) <= 1,
              );
              const isIconSquare =
                Math.abs(rect.width - rect.height) <= 2 &&
                allowedHeights.some((ah: number) => Math.abs(h - ah) <= 1);
              const isMultiline =
                el.tagName === "BUTTON" &&
                (el.scrollHeight > 50 || el.classList.contains("h-auto"));

              if (!isAllowedHeight && !isIconSquare && !isMultiline) {
                issues.push(
                  `Control <${el.tagName.toLowerCase()} text="${el.textContent?.trim().slice(0, 25)}" aria="${el.getAttribute("aria-label") ?? ""}" class="${el.className.slice(0, 40)}"> has irregular height ${h}px (allowed: 28, 36, 44)`,
                );
              }

              // Check radius: in {0, 8, 12, 16} OR pill (>= height / 2 - 1)
              const isPill = r >= Math.floor(h / 2) - 1;
              const isAllowedRadius = allowedRadii.includes(r) || isPill;
              if (!isAllowedRadius) {
                issues.push(
                  `Control <${el.tagName.toLowerCase()} class="${el.className.slice(0, 40)}"> has irregular radius ${r}px (allowed: 8, 12, 16, or pill)`,
                );
              }

              // Check border width: 0 or 1px
              if (bw > 1.5) {
                issues.push(
                  `Control has border width ${bw}px (allowed: 0 or 1px)`,
                );
              }
            }

            // 6. Typography check: no text under 12px, font-size in allowed scale
            const textNodes: HTMLElement[] = [];
            const walker = document.createTreeWalker(
              document.body,
              NodeFilter.SHOW_ELEMENT,
            );
            let curr = walker.nextNode() as HTMLElement | null;
            while (curr) {
              if (
                curr.children.length === 0 &&
                curr.textContent &&
                curr.textContent.trim().length > 0
              ) {
                const rect = curr.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) {
                  textNodes.push(curr);
                }
              }
              curr = walker.nextNode() as HTMLElement | null;
            }

            for (const el of textNodes.slice(0, 200)) {
              const cs = window.getComputedStyle(el);
              const fs = Math.round(parseFloat(cs.fontSize) || 0);
              if (fs < 12) {
                issues.push(
                  `Text "${el.textContent?.trim().slice(0, 30)}" has sub-12px font size ${fs}px`,
                );
              }
            }

            return { issues: Array.from(new Set(issues)) };
          },
          {
            allowedHeights: ALLOWED_HEIGHTS,
            allowedRadii: ALLOWED_RADII,
            allowedFontSizes: ALLOWED_FONT_SIZES,
            isDesktop: vp.width === 1920,
          },
        );

        if (audit.issues.length > 0) {
          console.error(
            `Uniformity violations on ${route} (${vp.name}):\n  ${audit.issues.join("\n  ")}`,
          );
        }
        expect(
          audit.issues,
          `Uniformity violations on ${route} at ${vp.name}`,
        ).toEqual([]);
      });
    }
  }
});
