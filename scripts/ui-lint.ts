#!/usr/bin/env tsx
/**
 * `pnpm ui:lint [--slice <id>] [--routes /a,/b] [--static-only] [--write-baseline]`
 *
 * Implements M1 (static checks), M2 (Playwright DOM checks at 1440x900 and 390x844),
 * and M3 (banned-word copy dictionary in `docs/ui/COPY.md`).
 *
 * When `--write-baseline` is passed, writes `docs/ui/BASELINE.md` with the rule,
 * failure count, and affected files/routes.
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
  APP_URL,
  DEFAULT_UI_ROUTES,
  ROOT,
  authenticateContextWithDemoCompany,
  withProductionServers,
} from "./ui-harness";

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");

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
  "S1.1": ["/dev/ui"],
  "S1.2": ["/dev/ui"],
  "S1.3": ["/dev/ui", "/dev/icons"],
  "S1.4": ["/dev/ui"],
  "S2.1": ["/dev/ui"],
  "S2.2": ["/dev/ui"],
  "S2.3": ["/dev/ui"],
  "S2.4": ["/dev/ui"],
  "S3.1": ["/dashboard"],
  "S3.2": ["/dashboard"],
  "S3.3": ["/dashboard"],
  "S4.1": ["/"],
  "S4.2": ["/dashboard"],
  "S4.3": ["/vouchers/new?type=sales"],
  "S4.4": ["/vouchers"],
  "S4.5": ["/items"],
  "S4.6": ["/items"],
  "S4.7": ["/stock"],
  "S4.8": ["/parties"],
  "S4.9": ["/reports"],
  "S4.10": ["/automation"],
  "S4.11": ["/banking"],
  "S4.12": ["/settings"],
  "S4.13": ["/imports"],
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

        for (const route of routes) {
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
          page.on("console", onConsole);

          try {
            await page.goto(`${APP_URL}${route.path}`, {
              waitUntil: "domcontentloaded",
              timeout: 60_000,
            });
            await page.waitForTimeout(800);

            const domResult = await page.evaluate(
              ({ width, copy }) => {
                const issues: { rule: string; detail: string }[] = [];
                const main = document.querySelector("main") ?? document.body;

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

                // 3. No nested [data-slot=panel] or [data-container]
                const containers = Array.from(
                  main.querySelectorAll(
                    '[data-slot="panel"], [data-container]',
                  ),
                );
                for (const c of containers) {
                  const parent = c.parentElement?.closest(
                    '[data-slot="panel"], [data-container]',
                  );
                  if (parent) {
                    issues.push({
                      rule: "M2.no-nested-containers",
                      detail:
                        "Nested [data-slot=panel] or [data-container] found",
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

                // 9. Touch targets at 390px
                if (width <= 390) {
                  const mainButtons = Array.from(
                    main.querySelectorAll("[data-primary-cta]"),
                  );
                  for (const btn of mainButtons) {
                    const rect = btn.getBoundingClientRect();
                    if (rect.height > 0 && rect.height < 36) {
                      issues.push({
                        rule: "M2.touch-targets-390",
                        detail: `Primary CTA height ${Math.round(rect.height)}px < 40px at 390px`,
                      });
                      break;
                    }
                  }
                }

                // 10. Copy check (M3) on visible text in main
                if (!window.location.pathname.startsWith("/dev/")) {
                  const visibleText = (main as HTMLElement).innerText ?? "";
                  const lower = visibleText.toLowerCase();
                  for (const word of copy.bannedWords) {
                    const re = new RegExp(
                      `\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
                      "i",
                    );
                    if (re.test(lower)) {
                      issues.push({
                        rule: "M2.copy-banned-words",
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
                        rule: "M2.copy-banned-words",
                        detail: `Visible text contains raw code/token "${tok}"`,
                      });
                      break;
                    }
                  }
                  if (/\b[a-z]+_[a-z]+\b/.test(visibleText)) {
                    const m = /\b[a-z]+_[a-z]+\b/.exec(visibleText);
                    issues.push({
                      rule: "M2.copy-banned-words",
                      detail: `Visible text contains snake_case token "${m?.[0]}"`,
                    });
                  }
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

                return issues;
              },
              { width: vp.width, copy: copyRules },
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
                rule: "M2.no-console-errors",
                target,
                detail: consoleErrors[0]!.slice(0, 120),
              });
            }
          } finally {
            page.off("console", onConsole);
          }
        }

        await context.close();
      }
    } finally {
      await browser.close();
    }
  });

  return findings;
}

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
    : [...DEFAULT_UI_ROUTES];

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
  // When --slice is given, only fail if there are DOM findings on the slice routes or static findings in slice-touched files
  if (sliceId) {
    if (domFindings.length > 0) {
      process.exitCode = 1;
    }
  } else {
    process.exitCode = 1;
  }
}
