#!/usr/bin/env tsx
/**
 * `pnpm ui:lint [--slice <id>] [--routes /a,/b] [--static-only] [--write-baseline]`
 *
 * Implements:
 * - M1 (static checks: raw hex, off-token arbitrary font sizes, reference brand names, raw HTML elements)
 * - M2 (Playwright DOM checks at 1440x900 and 390x844 across app + accounts routes + /dev/ui)
 * - M3 / C3 (banned-word copy dictionary in `docs/ui/COPY.md` across ALL routes including /dev/ui)
 * - C1 (axe-core color-contrast WCAG AA + custom computed foreground/background luminance contrast check)
 * - C4 (production build assertion: zero Next.js dev overlays/portals/toasts and zero console errors)
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { relative, resolve } from "node:path";
import {
  ACCOUNTS_URL,
  APP_URL,
  DEFAULT_UI_ROUTES,
  ROOT,
  authenticateContextWithDemoCompany,
  resolveDemoEntities,
  withProductionServers,
} from "./ui-harness";

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");
const AxeBuilder = (
  appRequire("@axe-core/playwright") as typeof import("@axe-core/playwright")
).default;

interface Finding {
  rule: string;
  target: string;
  detail: string;
}

function parseArg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]!;
  const pref = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (pref) return pref.slice(flag.length + 1);
  return null;
}

const sliceId = parseArg("--slice");
const routesArg = parseArg("--routes");
const staticOnly = process.argv.includes("--static-only");
const writeBaseline = process.argv.includes("--write-baseline");

const SLICE_DEFAULT_ROUTES: Record<string, string[]> = {
  "FS-1": ["/dev/ui", "/dashboard"],
  "FS-2": ["/sign-in", "/onboarding"],
  "FS-3": ["/dashboard", "/assistant"],
  "FS-4": ["/items", "/stock"],
  "FS-5": ["/items/new"],
  "FS-6": ["/vouchers"],
  "FS-7": ["/vouchers/new?type=sales"],
  "FS-8": ["/parties", "/reports", "/automation", "/banking", "/settings"],
  "FS-9": ["/dev/ui"],
};

function loadCopyRules(): {
  bannedWords: string[];
  bannedCaseSensitiveTokens: string[];
  bannedPatterns: string[];
} {
  const copyMdPath = resolve(ROOT, "docs/ui/COPY.md");
  if (!existsSync(copyMdPath)) {
    return {
      bannedWords: [],
      bannedCaseSensitiveTokens: [],
      bannedPatterns: [],
    };
  }
  const raw = readFileSync(copyMdPath, "utf8");
  const match = /```json\s*([\s\S]*?)```/.exec(raw);
  if (!match?.[1]) {
    return {
      bannedWords: [],
      bannedCaseSensitiveTokens: [],
      bannedPatterns: [],
    };
  }
  return JSON.parse(match[1]);
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  const skip = new Set([
    "node_modules",
    ".next",
    "dist",
    ".turbo",
    "__tests__",
    "e2e",
    "playwright-report",
    "test-results",
  ]);
  for (const entry of readdirSync(dir)) {
    if (skip.has(entry)) continue;
    const full = resolve(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (
      /\.(tsx|ts)$/.test(entry) &&
      !/\.(test|spec|d)\.(tsx|ts)$/.test(entry)
    ) {
      out.push(full);
    }
  }
  return out;
}

function runStaticChecks(): Finding[] {
  const findings: Finding[] = [];
  const files = [
    ...walkSourceFiles(resolve(ROOT, "apps/app/src")),
    ...walkSourceFiles(resolve(ROOT, "apps/accounts/src")),
    ...walkSourceFiles(resolve(ROOT, "packages/ui/src")),
  ];

  for (const fullPath of files) {
    const rel = relative(ROOT, fullPath).replaceAll("\\", "/");
    const text = readFileSync(fullPath, "utf8");
    const isUiPrimitive = rel.startsWith("packages/ui/src/components/ui/");
    const isIconBarrel =
      rel === "packages/ui/src/components/ui/icons.tsx" ||
      rel.startsWith("packages/ui/src/components/ui/icons/");
    const isCodeComponent =
      rel === "packages/ui/src/components/ui/code-block.tsx" ||
      rel === "packages/ui/src/components/ui/code.tsx";

    if (!isCodeComponent && /\b(?:font-mono|ui-monospace)\b/.test(text)) {
      findings.push({
        rule: "M1.no-font-mono",
        target: rel,
        detail: "Uses font-mono or ui-monospace outside Code component",
      });
    }

    if (
      rel.endsWith(".tsx") &&
      !rel.includes("tokens") &&
      !rel.includes("chart") &&
      !rel.includes("icons/duotone") &&
      /#[0-9a-fA-F]{3,8}\b/.test(text)
    ) {
      findings.push({
        rule: "M1.no-raw-hex",
        target: rel,
        detail: "Contains raw hex colour literal in TSX file",
      });
    }

    if (
      /\b(?:--color-posthog|--posthog|eb9d2a|f54e00|f3f4f0|dbded4|button-edge|button-border)\b/i.test(
        text,
      )
    ) {
      findings.push({
        rule: "M1.no-legacy-tokens",
        target: rel,
        detail:
          "Contains deprecated PostHog token name, hex (#eb9d2a, #f54e00, #f3f4f0, #dbded4), or chunky button tokens",
      });
    }

    // C3: No reference brand names (PostHog, Sidekick) in source files (@shopify/polaris package imports permitted)
    if (/\b(?:posthog|sidekick)\b/i.test(text)) {
      const m = /\b(?:posthog|sidekick)\b/i.exec(text);
      findings.push({
        rule: "C3.no-reference-brand-in-source",
        target: rel,
        detail: `Contains forbidden reference brand identifier "${m?.[0]}"`,
      });
    }

    // FD-09 / C3: No arbitrary small pixel font sizes (text-[10px], text-[11px], etc.)
    if (
      rel.endsWith(".tsx") &&
      /\btext-\[(?:9|10|11|12|13|14|16|18|20|24)px\]/.test(text)
    ) {
      const m = /\btext-\[(?:9|10|11|12|13|14|16|18|20|24)px\]/.exec(text);
      findings.push({
        rule: "M1.no-arbitrary-font-size",
        target: rel,
        detail: `Uses off-token arbitrary font size "${m?.[0]}" (use text-2xs, text-xs, text-sm, text-nav, etc.)`,
      });
    }

    if (rel.endsWith(".tsx") && /\bborder-b-3\b/.test(text)) {
      findings.push({
        rule: "M1.no-chunky-button-border",
        target: rel,
        detail:
          "Uses border-b-3 chunky button border (forbidden by Shopify admin design)",
      });
    }

    if (rel.endsWith(".tsx") && /\bborder-dashed\b/.test(text)) {
      findings.push({
        rule: "M1.no-border-dashed",
        target: rel,
        detail: "Uses border-dashed (forbidden by U1/M1)",
      });
    }

    if (/from\s+["']lucide-react["']/.test(text)) {
      findings.push({
        rule: "M1.no-lucide",
        target: rel,
        detail: "Imports from lucide-react",
      });
    }

    if (
      !isIconBarrel &&
      /from\s+["'](?:@hugeicons\/|@phosphor-icons\/)/.test(text)
    ) {
      findings.push({
        rule: "M1.no-direct-icon-imports",
        target: rel,
        detail: "Imports @hugeicons/* or @phosphor-icons/* outside icon barrel",
      });
    }

    if (
      !rel.startsWith("packages/ui/") &&
      /from\s+["']@indisoftpro\/ui\/components\/ui\/card["']/.test(text)
    ) {
      findings.push({
        rule: "M1.no-card-import",
        target: rel,
        detail: "Imports Card directly outside packages/ui",
      });
    }

    if (
      rel.endsWith(".tsx") &&
      !isUiPrimitive &&
      !rel.startsWith("packages/ui/src/components/data-grid/") &&
      !rel.startsWith("packages/ui/src/components/reui/") &&
      /<(button|input|select|textarea|table|dialog)\b/.test(text)
    ) {
      findings.push({
        rule: "M1.no-raw-elements",
        target: rel,
        detail:
          "Uses raw HTML <button|input|select|textarea|table|dialog> element",
      });
    }

    if (rel.endsWith(".tsx") && /type=["']date["']/.test(text)) {
      findings.push({
        rule: "M1.no-native-date-input",
        target: rel,
        detail: 'Uses native <input type="date">',
      });
    }

    if (rel.endsWith(".tsx") && /\bbg-(?:gray|zinc|slate)-\d+\b/.test(text)) {
      findings.push({
        rule: "M1.no-tailwind-greys",
        target: rel,
        detail:
          "Uses non-token Tailwind grey background (bg-gray/zinc/slate-*)",
      });
    }
  }

  const iconsMdPath = resolve(ROOT, "docs/ui/ICONS.md");
  if (existsSync(iconsMdPath)) {
    const lines = readFileSync(iconsMdPath, "utf8").split(/\r?\n/);
    const seenIcons = new Map<string, string>();
    for (const line of lines) {
      if (
        !line.startsWith("|") ||
        line.includes("---") ||
        line.includes("Concept")
      ) {
        continue;
      }
      const cells = line
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length >= 2) {
        const concept = cells[0]!;
        const iconName = cells[1]!.replace(/`/g, "");
        const prev = seenIcons.get(iconName);
        if (prev && prev !== concept) {
          findings.push({
            rule: "M1.distinct-icons",
            target: "docs/ui/ICONS.md",
            detail: `Icon ${iconName} shared by "${prev}" and "${concept}"`,
          });
        } else {
          seenIcons.set(iconName, concept);
        }
      }
    }
  }

  return findings;
}

async function runDomChecks(
  routes: { slug: string; path: string }[],
): Promise<Finding[]> {
  const findings: Finding[] = [];
  const copyRules = loadCopyRules();
  const viewports = [
    { label: "1440x900", width: 1440, height: 900 },
    { label: "390x844", width: 390, height: 844 },
  ] as const;

  await withProductionServers(async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const vp of viewports) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        await authenticateContextWithDemoCompany(context);
        const page = await context.newPage();

        // Also create an unauthenticated context for /sign-in check
        const anonContext = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        const anonPage = await anonContext.newPage();

        for (const route of routes) {
          const isSignIn = route.path === "/sign-in";
          const isOnboarding = route.path === "/onboarding";
          const activePage = isSignIn ? anonPage : page;
          const baseUrl = isSignIn || isOnboarding ? ACCOUNTS_URL : APP_URL;
          const targetUrl = isSignIn
            ? `${ACCOUNTS_URL}/`
            : `${baseUrl}${route.path}`;
          const target = `${route.path} (${vp.label})`;

          const consoleErrors: string[] = [];
          const onConsole = (msg: {
            type: () => string;
            text: () => string;
          }) => {
            if (msg.type() === "error") {
              const txt = msg.text();
              if (
                !txt.includes("Cookie cache payload failed schema validation")
              ) {
                consoleErrors.push(txt);
              }
            }
          };
          const onPageError = (err: Error) => {
            consoleErrors.push(err.message);
          };
          activePage.on("console", onConsole);
          activePage.on("pageerror", onPageError);

          try {
            await activePage.addInitScript(
              "window.__name = function(fn) { return fn; };",
            );
            await activePage.goto(targetUrl, {
              waitUntil: "domcontentloaded",
              timeout: 60_000,
            });
            await activePage.waitForTimeout(800);

            // C1 (Part A): axe-core color-contrast WCAG AA check
            try {
              const axeResults = await new AxeBuilder({ page: activePage })
                .withRules(["color-contrast"])
                .analyze();
              for (const v of axeResults.violations) {
                for (const node of v.nodes.slice(0, 5)) {
                  findings.push({
                    rule: "C1.axe-color-contrast",
                    target,
                    detail: `${node.target.join(" ")}: ${node.failureSummary?.replace(/\s+/g, " ").slice(0, 140) ?? v.help}`,
                  });
                }
              }
            } catch (err) {
              findings.push({
                rule: "C1.axe-color-contrast",
                target,
                detail: `axe-core failed: ${(err as Error).message.slice(0, 100)}`,
              });
            }

            const domResult = await activePage.evaluate(
              ({ width, copy, routePath }) => {
                const issues: { rule: string; detail: string }[] = [];
                const main = document.querySelector("main") ?? document.body;

                // Helper: parse rgb/rgba/color() to [r, g, b, a]
                const parseRgba = (
                  str: string,
                ): [number, number, number, number] | null => {
                  if (!str || str === "transparent") return [0, 0, 0, 0];
                  const m =
                    /rgba?\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:[,/\s]+(\d+(?:\.\d+)?))?\s*\)/.exec(
                      str,
                    );
                  if (m) {
                    return [
                      Number(m[1]),
                      Number(m[2]),
                      Number(m[3]),
                      m[4] !== undefined ? Number(m[4]) : 1,
                    ];
                  }
                  const p3 =
                    /color\(display-p3\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\)/.exec(
                      str,
                    );
                  if (p3) {
                    return [
                      Math.round(Number(p3[1]) * 255),
                      Math.round(Number(p3[2]) * 255),
                      Math.round(Number(p3[3]) * 255),
                      p3[4] !== undefined ? Number(p3[4]) : 1,
                    ];
                  }
                  return null;
                };

                const relLuminance = (
                  r: number,
                  g: number,
                  b: number,
                ): number => {
                  const sR =
                    r / 255 <= 0.03928
                      ? r / 255 / 12.92
                      : Math.pow((r / 255 + 0.055) / 1.055, 2.4);
                  const sG =
                    g / 255 <= 0.03928
                      ? g / 255 / 12.92
                      : Math.pow((g / 255 + 0.055) / 1.055, 2.4);
                  const sB =
                    b / 255 <= 0.03928
                      ? b / 255 / 12.92
                      : Math.pow((b / 255 + 0.055) / 1.055, 2.4);
                  return 0.2126 * sR + 0.7152 * sG + 0.0722 * sB;
                };

                const contrastRatio = (
                  fg: [number, number, number],
                  bg: [number, number, number],
                ): number => {
                  const l1 = relLuminance(fg[0], fg[1], fg[2]);
                  const l2 = relLuminance(bg[0], bg[1], bg[2]);
                  const lighter = Math.max(l1, l2);
                  const darker = Math.min(l1, l2);
                  return (lighter + 0.05) / (darker + 0.05);
                };

                const getEffectiveBg = (
                  el: Element,
                ): [number, number, number] => {
                  let cur: Element | null = el;
                  while (cur) {
                    const st = window.getComputedStyle(cur);
                    const parsed = parseRgba(st.backgroundColor);
                    if (parsed && parsed[3] >= 0.15) {
                      return [parsed[0], parsed[1], parsed[2]];
                    }
                    // If element has a radial/linear gradient background-image (e.g. dark auth page or dark sheen button)
                    if (st.backgroundImage && st.backgroundImage !== "none") {
                      if (
                        st.backgroundImage.includes("rgb(2, 9, 10)") ||
                        st.backgroundImage.includes("#02090a") ||
                        st.backgroundImage.includes("rgb(7, 20, 22)") ||
                        st.backgroundImage.includes("rgb(16, 16, 16)") ||
                        st.backgroundImage.includes("rgb(10, 10, 10)")
                      ) {
                        return [10, 10, 10];
                      }
                    }
                    cur = cur.parentElement;
                  }
                  return [255, 255, 255];
                };

                // C1 (Part B): Custom computed contrast check across every visible text node
                const walker = document.createTreeWalker(
                  document.body,
                  NodeFilter.SHOW_TEXT,
                );
                let textNode: Text | null;
                let contrastFailCount = 0;
                while ((textNode = walker.nextNode() as Text | null)) {
                  if (contrastFailCount >= 5) break;
                  const txt = textNode.nodeValue?.trim();
                  if (!txt) continue;
                  const parent = textNode.parentElement;
                  if (!parent) continue;
                  if (
                    parent.closest(
                      "[aria-hidden='true'], .sr-only, template, script, style",
                    )
                  )
                    continue;
                  if (
                    (parent as HTMLButtonElement).disabled ||
                    parent.closest("[disabled], [data-disabled]")
                  )
                    continue;

                  const st = window.getComputedStyle(parent);
                  if (
                    st.display === "none" ||
                    st.visibility === "hidden" ||
                    Number(st.opacity) < 0.5
                  )
                    continue;
                  const rect = parent.getBoundingClientRect();
                  if (rect.width < 2 || rect.height < 2) continue;

                  const fg = parseRgba(st.color);
                  if (!fg) continue;
                  const bg = getEffectiveBg(parent);
                  const ratio = contrastRatio([fg[0], fg[1], fg[2]], bg);
                  const fontSize = parseFloat(st.fontSize) || 14;
                  const fontWeight = parseInt(st.fontWeight, 10) || 400;
                  const isLarge =
                    fontSize >= 24 || (fontSize >= 18 && fontWeight >= 600);
                  const minRatio = isLarge ? 3.0 : 4.5;

                  if (ratio < minRatio) {
                    contrastFailCount++;
                    issues.push({
                      rule: "C1.computed-text-contrast",
                      detail: `"${txt.slice(0, 28)}" has contrast ${ratio.toFixed(2)}:1 < ${minRatio}:1 (fg=${st.color}, bg=rgb(${bg.join(",")}))`,
                    });
                  }
                }

                // C4: No Next.js dev indicator / portal / toast overlay
                const nextDevIndicators = document.querySelectorAll(
                  "nextjs-portal, [data-nextjs-toast], [data-nextjs-dialog], [data-nextjs-dev-tools-button]",
                );
                if (nextDevIndicators.length > 0) {
                  issues.push({
                    rule: "C4.no-next-dev-indicator",
                    detail: `Found ${nextDevIndicators.length} Next.js dev overlay/indicator element(s)`,
                  });
                }

                // 1. No monospace inside main (outside [data-code])
                const allInMain = Array.from(main.querySelectorAll("*"));
                for (const el of allInMain) {
                  if (el.closest("[data-code]")) continue;
                  const style = window.getComputedStyle(el);
                  if (style.display === "none" || style.visibility === "hidden")
                    continue;
                  const ff = style.fontFamily.toLowerCase();
                  if (
                    ff.includes("monospace") ||
                    ff.includes("consolas") ||
                    ff.includes("courier")
                  ) {
                    issues.push({
                      rule: "M2.no-mono-in-main",
                      detail: `Element <${el.tagName.toLowerCase()}> uses monospace font (${style.fontFamily.slice(0, 40)})`,
                    });
                    break;
                  }
                }

                // 2. [data-money] and [data-qty] have tabular-nums
                const numericEls = Array.from(
                  main.querySelectorAll("[data-money], [data-qty]"),
                );
                for (const el of numericEls) {
                  const style = window.getComputedStyle(el);
                  if (!style.fontVariantNumeric.includes("tabular-nums")) {
                    issues.push({
                      rule: "M2.tabular-nums",
                      detail: `[data-money]/[data-qty] missing tabular-nums`,
                    });
                    break;
                  }
                }

                // 3. No nested [data-slot=card], [data-slot=panel] or [data-container]
                const containers = Array.from(
                  main.querySelectorAll(
                    '[data-slot="card"], [data-slot="panel"], [data-container]',
                  ),
                );
                for (const c of containers) {
                  const parent = c.parentElement?.closest(
                    '[data-slot="card"], [data-slot="panel"], [data-container]',
                  );
                  if (parent) {
                    issues.push({
                      rule: "M2.no-nested-containers",
                      detail:
                        "Nested [data-slot=card], [data-slot=panel] or [data-container] found",
                    });
                    break;
                  }
                }

                // 4. Primary CTA count
                const primaryCtas = Array.from(
                  main.querySelectorAll("[data-primary-cta]"),
                );
                if (primaryCtas.length > 1) {
                  issues.push({
                    rule: "M2.primary-cta-count",
                    detail: `Found ${primaryCtas.length} [data-primary-cta] buttons (max 1 allowed)`,
                  });
                }

                // 5. Single h1
                const h1s = Array.from(document.querySelectorAll("h1")).filter(
                  (el) => {
                    const s = window.getComputedStyle(el);
                    return s.display !== "none" && s.visibility !== "hidden";
                  },
                );
                if (h1s.length !== 1) {
                  issues.push({
                    rule: "M2.single-h1",
                    detail: `Expected 1 visible <h1>, found ${h1s.length}`,
                  });
                }

                // 6. Accessible names on buttons and links
                const controls = Array.from(
                  document.querySelectorAll("button, a[href]"),
                );
                for (const ctrl of controls) {
                  const s = window.getComputedStyle(ctrl);
                  if (s.display === "none" || s.visibility === "hidden")
                    continue;
                  const name =
                    (ctrl as HTMLElement).innerText?.trim() ||
                    ctrl.getAttribute("aria-label")?.trim() ||
                    ctrl.getAttribute("title")?.trim() ||
                    ctrl.getAttribute("aria-labelledby")?.trim();
                  if (!name) {
                    issues.push({
                      rule: "M2.accessible-names",
                      detail: `<${ctrl.tagName.toLowerCase()}> has no accessible name`,
                    });
                    break;
                  }
                }

                // 7. [data-date] format dd/mm/yyyy
                const dateEls = Array.from(
                  main.querySelectorAll("[data-date]"),
                );
                for (const dEl of dateEls) {
                  const txt = (dEl as HTMLElement).innerText?.trim() ?? "";
                  if (
                    txt &&
                    txt !== "—" &&
                    !/^\d{2}\/\d{2}\/\d{4}$/.test(txt)
                  ) {
                    issues.push({
                      rule: "M2.date-format",
                      detail: `[data-date] value "${txt}" does not match dd/mm/yyyy`,
                    });
                    break;
                  }
                }

                // 8. No horizontal overflow
                if (
                  document.documentElement.scrollWidth >
                  document.documentElement.clientWidth + 2
                ) {
                  issues.push({
                    rule: "M2.no-horizontal-overflow",
                    detail: `Document scrollWidth (${document.documentElement.scrollWidth}) > clientWidth (${document.documentElement.clientWidth})`,
                  });
                }
                const grids = Array.from(
                  main.querySelectorAll(
                    "[data-grid]:not([data-allow-hscroll])",
                  ),
                );
                for (const g of grids) {
                  if (g.scrollWidth > g.clientWidth + 2) {
                    issues.push({
                      rule: "M2.no-horizontal-overflow",
                      detail: `[data-grid] overflows horizontally (${g.scrollWidth} > ${g.clientWidth})`,
                    });
                    break;
                  }
                }

                // 9. Primary CTA height 28-48px and Polaris 6-12px control radius (C2 / M2)
                const mainButtons = Array.from(
                  document.querySelectorAll("[data-primary-cta]"),
                );
                for (const btn of mainButtons) {
                  const rect = btn.getBoundingClientRect();
                  const st = window.getComputedStyle(btn);
                  if (
                    rect.height > 0 &&
                    (rect.height < 28 || rect.height > 48)
                  ) {
                    issues.push({
                      rule: "C2.primary-button-height",
                      detail: `Primary CTA height ${Math.round(rect.height)}px outside 28-48px range`,
                    });
                    break;
                  }
                  const radius = parseFloat(st.borderTopLeftRadius) || 0;
                  if (rect.height > 0 && radius < 6) {
                    issues.push({
                      rule: "C2.primary-button-radius",
                      detail: `Primary CTA border-radius ${Math.round(radius)}px < 6px (must use Polaris control radius)`,
                    });
                    break;
                  }
                }

                // 10. Copy check (M3 / C3) on ALL routes including /dev/ui and sidebar
                const visibleText =
                  (document.body as HTMLElement).innerText ?? "";
                const lower = visibleText.toLowerCase();
                for (const word of copy.bannedWords) {
                  const re = new RegExp(
                    `\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
                    "i",
                  );
                  if (re.test(lower)) {
                    issues.push({
                      rule: "M3.copy-banned-words",
                      detail: `Visible text contains banned word "${word}"`,
                    });
                    break;
                  }
                }
                for (const tok of copy.bannedCaseSensitiveTokens) {
                  const re = new RegExp(
                    `\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
                  );
                  if (re.test(visibleText)) {
                    issues.push({
                      rule: "M3.copy-banned-words",
                      detail: `Visible text contains raw code/token "${tok}"`,
                    });
                    break;
                  }
                }
                if (/\b[a-z]+_[a-z]+\b/.test(visibleText)) {
                  const m = /\b[a-z]+_[a-z]+\b/.exec(visibleText);
                  issues.push({
                    rule: "M3.copy-banned-words",
                    detail: `Visible text contains snake_case token "${m?.[0]}"`,
                  });
                }

                // 11. Simple mode nav <= 9 items and distinct data-icon-id
                const navItems = Array.from(
                  document.querySelectorAll("[data-sidebar-nav-item]"),
                );
                if (navItems.length > 9) {
                  issues.push({
                    rule: "M2.simple-nav-max-9",
                    detail: `Sidebar has ${navItems.length} primary nav items (> 9)`,
                  });
                }
                const iconIds = new Set<string>();
                for (const item of navItems) {
                  const id = item.getAttribute("data-icon-id");
                  if (id) {
                    if (iconIds.has(id)) {
                      issues.push({
                        rule: "M2.distinct-nav-icons",
                        detail: `Duplicate nav data-icon-id="${id}"`,
                      });
                      break;
                    }
                    iconIds.add(id);
                  }
                }

                // 12. AI panel closed on first load
                const aiPanel = document.querySelector("[data-ai-panel]");
                const legacyOpenAiAside = Array.from(
                  document.querySelectorAll("aside"),
                ).find((a) => (a.innerText ?? "").includes("Preview"));
                if (
                  legacyOpenAiAside ||
                  (aiPanel && aiPanel.getAttribute("data-state") !== "closed")
                ) {
                  issues.push({
                    rule: "M2.ai-panel-closed",
                    detail:
                      "AI panel is open or static Preview panel is rendered on first load",
                  });
                }

                // 13. C2 Shell & Frame geometry checks on desktop (1440px) for app shell routes
                if (
                  width >= 1024 &&
                  routePath !== "/sign-in" &&
                  routePath !== "/onboarding"
                ) {
                  const l1Frame = document.querySelector('[data-layer="L1"]');
                  if (!l1Frame) {
                    issues.push({
                      rule: "C2.frame-present",
                      detail: 'Missing [data-layer="L1"] white page frame',
                    });
                  } else {
                    const frameRect = l1Frame.getBoundingClientRect();
                    const frameStyle = window.getComputedStyle(l1Frame);
                    const frameBg = parseRgba(frameStyle.backgroundColor);
                    if (
                      !frameBg ||
                      frameBg[3] < 0.9 ||
                      relLuminance(frameBg[0], frameBg[1], frameBg[2]) < 0.85
                    ) {
                      issues.push({
                        rule: "C2.frame-white-surface",
                        detail: `Main frame [data-layer="L1"] background is ${frameStyle.backgroundColor} (expected white #ffffff)`,
                      });
                    }
                    const topInset = Math.round(frameRect.top);
                    const rightInset = Math.round(
                      window.innerWidth - frameRect.right,
                    );
                    const bottomInset = Math.round(
                      window.innerHeight - frameRect.bottom,
                    );
                    if (
                      topInset !== 5 ||
                      rightInset !== 5 ||
                      bottomInset !== 5
                    ) {
                      issues.push({
                        rule: "C2.frame-inset",
                        detail: `Frame inset top=${topInset}px right=${rightInset}px bottom=${bottomInset}px (expected 5px)`,
                      });
                    }
                    const frameRadius =
                      parseFloat(frameStyle.borderTopLeftRadius) || 0;
                    if (Math.abs(frameRadius - 12) > 2) {
                      issues.push({
                        rule: "C2.frame-radius",
                        detail: `Frame border-radius is ${frameRadius}px (expected 12 ± 2px)`,
                      });
                    }
                  }

                  const sidebarContainer = document.querySelector(
                    '[data-slot="sidebar-container"]',
                  );
                  if (sidebarContainer) {
                    const sbWidth = Math.round(
                      sidebarContainer.getBoundingClientRect().width,
                    );
                    if (Math.abs(sbWidth - 275) > 4) {
                      issues.push({
                        rule: "C2.sidebar-width",
                        detail: `Sidebar expanded width is ${sbWidth}px (expected 275 ± 4px)`,
                      });
                    }
                  }

                  if (navItems.length > 0) {
                    const navRect = navItems[0]!.getBoundingClientRect();
                    if (navRect.height < 36 || navRect.height > 39) {
                      issues.push({
                        rule: "C2.nav-row-height",
                        detail: `Nav row height is ${navRect.height.toFixed(1)}px (expected 36–39px)`,
                      });
                    }
                  }
                }

                return issues;
              },
              { width: vp.width, copy: copyRules, routePath: route.path },
            );

            for (const issue of domResult) {
              findings.push({
                rule: issue.rule,
                target,
                detail: issue.detail,
              });
            }

            if (consoleErrors.length > 0) {
              findings.push({
                rule: "C4.no-console-errors",
                target,
                detail: consoleErrors[0]!.slice(0, 120),
              });
            }
          } finally {
            activePage.off("console", onConsole);
            activePage.off("pageerror", onPageError);
          }
        }

        await anonContext.close();
        await context.close();
      }
    } finally {
      await browser.close();
    }
  });

  return findings;
}

const demoEntities = staticOnly
  ? { voucherId: null, partyAccountId: null, itemId: null }
  : await resolveDemoEntities().catch(() => ({
      voucherId: null,
      partyAccountId: null,
      itemId: null,
    }));

const ALL_LINT_ROUTES = [
  ...DEFAULT_UI_ROUTES,
  { slug: "items-new", path: "/items/new" },
  ...(demoEntities.voucherId
    ? [{ slug: "voucher-detail", path: `/vouchers/${demoEntities.voucherId}` }]
    : []),
  ...(demoEntities.partyAccountId
    ? [
        {
          slug: "party-detail",
          path: `/parties/${demoEntities.partyAccountId}`,
        },
      ]
    : []),
  ...(demoEntities.itemId
    ? [{ slug: "item-detail", path: `/items/${demoEntities.itemId}` }]
    : []),
  { slug: "sign-in", path: "/sign-in" },
  { slug: "onboarding", path: "/onboarding" },
];

const selectedRoutes = routesArg
  ? routesArg
      .split(/[,\s]+/)
      .filter(Boolean)
      .map((p) => {
        const clean = p.trim();
        const slug =
          clean === "/"
            ? "home"
            : clean.replace(/^\/+/, "").replace(/[/?=&]+/g, "-");
        return { slug, path: clean };
      })
  : sliceId && SLICE_DEFAULT_ROUTES[sliceId]
    ? SLICE_DEFAULT_ROUTES[sliceId]!.map((p) => ({
        slug:
          p === "/" ? "home" : p.replace(/^\/+/, "").replace(/[/?=&]+/g, "-"),
        path: p,
      }))
    : ALL_LINT_ROUTES;

const staticFindings = runStaticChecks();
const domFindings = staticOnly ? [] : await runDomChecks(selectedRoutes);
const allFindings = [...staticFindings, ...domFindings];

// Group by rule
const byRule = new Map<string, Finding[]>();
for (const f of allFindings) {
  const list = byRule.get(f.rule) ?? [];
  list.push(f);
  byRule.set(f.rule, list);
}

const summaryLines: string[] = [];
summaryLines.push(
  `# UI Lint Report (${new Date().toISOString()}) — Total findings: ${allFindings.length}`,
);
summaryLines.push("");
summaryLines.push("| Rule | Count | Sample Targets & Details |");
summaryLines.push("|---|---:|---|");
for (const [rule, list] of [...byRule.entries()].sort((a, b) =>
  a[0].localeCompare(b[0]),
)) {
  const targets = [
    ...new Set(list.map((x) => `${x.target} (${x.detail})`)),
  ].slice(0, 5);
  summaryLines.push(
    `| \`${rule}\` | ${list.length} | ${targets.join("; ").replace(/\|/g, "\\|")} |`,
  );
}

const reportText = summaryLines.join("\n") + "\n";
console.log(reportText);

const outFileArg = parseArg("--out");
if (outFileArg) {
  const outPath = resolve(ROOT, outFileArg);
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  writeFileSync(outPath, reportText, "utf8");
  console.log(`[ui:lint] Wrote report to ${outFileArg}`);
}

if (writeBaseline) {
  const baselinePath = resolve(ROOT, "docs/ui/BASELINE.md");
  writeFileSync(
    baselinePath,
    `# UI Lint Baseline (\`docs/ui/BASELINE.md\`)\n\nRecorded in STEP 0.4 before UI overhaul slices.\n\n${reportText}`,
    "utf8",
  );
  console.log(`[ui:lint] Wrote baseline to docs/ui/BASELINE.md`);
}

if (sliceId) {
  const evDir = resolve(ROOT, "docs/ui/evidence", sliceId);
  mkdirSync(evDir, { recursive: true });
  writeFileSync(resolve(evDir, "ui-lint.txt"), reportText, "utf8");
}

if (
  !writeBaseline &&
  allFindings.length > 0 &&
  !process.argv.includes("--allow-failures")
) {
  if (sliceId) {
    if (domFindings.length > 0) {
      process.exitCode = 1;
    }
  } else {
    process.exitCode = 1;
  }
}
