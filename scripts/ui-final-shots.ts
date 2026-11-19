#!/usr/bin/env tsx
/**
 * `pnpm exec tsx scripts/ui-final-shots.ts [--slice <id>]`
 *
 * Implements Truth Rule T1 & Method M2:
 * - Exact 1920x1080 unscaled production build screenshots
 * - Exact 390x844 mobile viewport screenshots
 * - True 50% alpha blend overlay (<slug>-overlay.png) via pngjs
 * - Side-by-side comparison (<slug>-side-by-side.png)
 * - Writes and regenerates docs/ui/final/INDEX.html
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { relative, resolve } from "node:path";
import { PNG } from "pngjs";
import {
  ACCOUNTS_URL,
  APP_URL,
  ROOT,
  authenticateContextWithDemoCompany,
  resolveDemoEntities,
  withProductionServers,
} from "./ui-harness";

const demoEntities = await resolveDemoEntities();

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");

export interface FinalShotSpec {
  slice: string;
  slug: string;
  route: string;
  twin: string;
  title: string;
  subtitle: string;
  refFile: string;
  url: string;
  authenticated: boolean;
  prepare1920?: (page: import("@playwright/test").Page) => Promise<void>;
  prepare390?: (page: import("@playwright/test").Page) => Promise<void>;
}

const sliceFilterIdx = process.argv.indexOf("--slice");
const sliceFilter =
  sliceFilterIdx !== -1 && process.argv[sliceFilterIdx + 1]
    ? process.argv[sliceFilterIdx + 1]!
    : null;

export const SHOTS: FinalShotSpec[] = [
  {
    slice: "workstream-a",
    slug: "shell-expanded",
    route: "/dashboard (expanded 275px + right panel)",
    twin: "Twin 05 (05-home-suggestions.png)",
    title: "Shell — Expanded 275px Sidebar + 5px Frame Inset (1920x1080)",
    subtitle:
      "Exact 1920x1080: #0a0a0a outer shell, 275px sidebar with 37.5px row pitch & soft bottom glow, 5px inset white L1 frame (12px radius).",
    refFile: "docs/reference/shopify/05-home-suggestions.png",
    url: `${APP_URL}/dashboard`,
    authenticated: true,
  },
  {
    slice: "workstream-a",
    slug: "shell-collapsed",
    route: "/dashboard (collapsed 75px rail)",
    twin: "Twin 12 (12-collapsed-sidebar.png)",
    title: "Shell — Collapsed 75px Icon-Rail Sidebar (1920x1080)",
    subtitle:
      "Exact 1920x1080: 75px collapsed icon rail with centered 18px icons, #252525 active pill, and expanded white L1 frame.",
    refFile: "docs/reference/shopify/12-collapsed-sidebar.png",
    url: `${APP_URL}/dashboard`,
    authenticated: true,
    prepare1920: async (page) => {
      // Toggle to collapsed
      await page.keyboard.press("Control+b");
      await page.waitForTimeout(300);
    },
  },
  {
    slice: "workstream-a",
    slug: "home-suggestions",
    route: "/ (home suggestions)",
    twin: "Twin 05 (05-home-suggestions.png)",
    title: "Home — Arrow-Prefixed Suggestions & Composer (1920x1080)",
    subtitle:
      "Twin 05: centered composer card with focus reveal, prominent arrow rows (→), 15px text, and full hover pills.",
    refFile: "docs/reference/shopify/05-home-suggestions.png",
    url: `${APP_URL}/`,
    authenticated: true,
    prepare1920: async (page) => {
      const input = page.getByLabel("Work with Assistant");
      if (await input.isVisible()) {
        await input.focus();
        await page.waitForTimeout(300);
      }
    },
    prepare390: async (page) => {
      const input = page.getByLabel("Work with Assistant");
      if (await input.isVisible()) {
        await input.focus();
        await page.waitForTimeout(300);
      }
    },
  },
  {
    slice: "workstream-a",
    slug: "home-setup-cards",
    route: "/ (setup cards grid)",
    twin: "Twin 06 (06-home-setup-cards.png)",
    title: "Home — 3-Column Setup Cards Grid (1920x1080)",
    subtitle:
      "Twin 06: 3-column setup cards grid below composer with soft rounded icon tiles, status pills, and white capsule buttons.",
    refFile: "docs/reference/shopify/06-home-setup-cards.png",
    url: `${APP_URL}/`,
    authenticated: true,
  },
  {
    slice: "workstream-a",
    slug: "mobile-shell",
    route: "/ (Mobile 390x844 Shell)",
    twin: "Mobile Twin (390x844 viewport)",
    title: "Mobile Shell (390×844) — Fluid Layout & Touch Targets",
    subtitle:
      "Exact 390x844 mobile viewport: responsive header, drawer sheet, fluid cards, and touch-friendly controls.",
    refFile: "docs/reference/shopify/05-home-suggestions.png",
    url: `${APP_URL}/`,
    authenticated: true,
  },
  {
    slice: "workstream-b",
    slug: "vouchers-list",
    route: "/vouchers (Universal DataTable + Saved Views + Filters)",
    twin: "Twin 11 (11-order-detail.png)",
    title:
      "Entries — Left-Aligned Saved Views, Filter Popover, Sort, Columns & Totals (1920x1080)",
    subtitle:
      "Workstream B: compact left-aligned saved-view pills (+ Save view), searchable Add filter + popover, search modifier tokens, multi-sort, column chooser & totals footer.",
    refFile: "docs/reference/shopify/11-order-detail.png",
    url: `${APP_URL}/vouchers`,
    authenticated: true,
  },
  {
    slice: "workstream-b",
    slug: "items-list",
    route: "/items (Items DataTable + Negative Stock Chip)",
    twin: "Twin 03 (03-add-product-panel-popover.png)",
    title:
      "Items — Universal DataTable, Filters, Sort & Tokenized Negative Stock Chip (1920x1080)",
    subtitle:
      "Workstream B & F4: Items register on universal DataTable with tokenized negative opening stock chip, filter pills, multi-sort, and totals footer.",
    refFile: "docs/reference/shopify/03-add-product-panel-popover.png",
    url: `${APP_URL}/items`,
    authenticated: true,
  },
  {
    slice: "workstream-b",
    slug: "parties-list",
    route: "/parties (Customers & Suppliers DataTable)",
    twin: "Twin 11 (11-order-detail.png)",
    title:
      "Parties — Customers & Suppliers Register on Universal DataTable (1920x1080)",
    subtitle:
      "Workstream B: Parties list migrated to DataTable with Balance & Overdue footer totals, saved views, search modifiers, and column chooser.",
    refFile: "docs/reference/shopify/11-order-detail.png",
    url: `${APP_URL}/parties`,
    authenticated: true,
  },
  {
    slice: "workstream-c",
    slug: "vouchers-new-sales",
    route: "/vouchers/new?type=sales (Add Sale Flow)",
    twin: "Twin 03 (03-add-product-panel-popover.png)",
    title:
      "Add Sale — Contained Line-Item Table, Explainable Disabled Button & Right Rail (1920x1080)",
    subtitle:
      "Workstream C1: line-item table stays strictly inside its card, 14px inputs, and explainable disabled reason below Save and post.",
    refFile: "docs/reference/shopify/03-add-product-panel-popover.png",
    url: `${APP_URL}/vouchers/new?type=sales`,
    authenticated: true,
  },
  {
    slice: "workstream-c",
    slug: "item-new",
    route: "/items/new (Add Item Form)",
    twin: "Twin 03 (03-add-product-panel-popover.png)",
    title:
      "Add Item — Two-Column Form, Expansion Chips, Searchable Popovers & Soft Icon Tiles (1920x1080)",
    subtitle:
      "Workstream C2: Item form with Title, Description, Pricing (+ Compare-at, + Cost per item), Inventory (+ SKU), and Right-Rail Organization.",
    refFile: "docs/reference/shopify/03-add-product-panel-popover.png",
    url: `${APP_URL}/items/new`,
    authenticated: true,
  },
  {
    slice: "workstream-c",
    slug: "voucher-detail",
    route: `/vouchers/${demoEntities.voucherId} (Entry Detail Twin)`,
    twin: "Twin 11 (11-order-detail.png)",
    title:
      "Entry Detail — Two-Column Order Twin, Payment Summary & Audited Timeline (1920x1080)",
    subtitle:
      "Workstream C3: Header with status chips & prev/next arrows, line-item card, payment summary with bold Total, right rail with audited timeline comments.",
    refFile: "docs/reference/shopify/11-order-detail.png",
    url: `${APP_URL}/vouchers/${demoEntities.voucherId}`,
    authenticated: true,
  },
  {
    slice: "workstream-d",
    slug: "assistant-full",
    route:
      "/assistant (Full-Page Assistant + Scope Switch + Rendered Table & Chart)",
    twin: "Twin 02 (02-assistant-fullpage-working.png)",
    title:
      "Assistant — Real Gemini SSE Streaming, Scope Switch, Interactive DataTable & Chart (1920x1080)",
    subtitle:
      "Workstream D: SSE token streaming, 'This business' / 'All my businesses' scope pill, embedded DataTable & Chart cards, digit guard, and feedback.",
    refFile: "docs/reference/shopify/02-assistant-fullpage-working.png",
    url: `${APP_URL}/assistant`,
    authenticated: true,
    prepare1920: async (page) => {
      const input = page.getByPlaceholder(
        "Ask Assistant about your business...",
      );
      if (await input.isVisible()) {
        await input.fill(
          "Give me a business summary with sales and receivables",
        );
        await page.getByRole("button", { name: "Send" }).click();
        await page.waitForTimeout(2600);
      }
    },
  },
  {
    slice: "workstream-d",
    slug: "assistant-panel",
    route: `/vouchers/${demoEntities.voucherId} + Assistant Right Panel (445px Push Layout)`,
    twin: "Twin 10 (10-order-detail-assistant-collapsed.png)",
    title:
      "Assistant Right Panel — 445px Separate Frame Pushing Main Frame (1920x1080)",
    subtitle:
      "Workstream D & A3: Separate 445px white rounded frame with 5px gap pushing the main frame, scope switch, streaming steps, and bill attachment.",
    refFile: "docs/reference/shopify/10-order-detail-assistant-collapsed.png",
    url: `${APP_URL}/vouchers/${demoEntities.voucherId}`,
    authenticated: true,
    prepare1920: async (page) => {
      await page.keyboard.press("Control+j");
      await page.waitForTimeout(400);
    },
  },
  {
    slice: "workstream-e",
    slug: "plans-page",
    route: "/billing/plans",
    twin: "Twin 07 (07-plans-collapsed.png)",
    title:
      "Billing Plans — 4-Tier Cards, Monthly/Yearly Toggle & Feature Comparison (1920x1080)",
    subtitle:
      "Workstream E & Twin 07: Clean standalone /billing/plans route with breadcrumb, Save 20% yearly toggle, Starter/Growth/Pro/Enterprise cards, and full capability matrix.",
    refFile: "docs/reference/shopify/07-plans-collapsed.png",
    url: `${APP_URL}/billing/plans`,
    authenticated: true,
  },
  {
    slice: "workstream-e",
    slug: "subscribe-modal",
    route: "/billing/plans (Subscribe Modal)",
    twin: "Twin 09 (09-subscribe-modal.png)",
    title:
      "Subscribe Modal — Near-Full-Viewport Two-Pane Modal & Cashfree Checkout (1920x1080)",
    subtitle:
      "Workstream E & Twin 09: Dark charcoal left canvas with trial status and trust indicators, white right card with UPI AutoPay / Card / Net Banking and statutory GST breakdown.",
    refFile: "docs/reference/shopify/09-subscribe-modal.png",
    url: `${APP_URL}/billing/plans`,
    authenticated: true,
    prepare1920: async (page) => {
      const btn = page.getByRole("button", { name: "Try Pro free" }).first();
      if (await btn.isVisible()) {
        await btn.click();
        await page.waitForTimeout(500);
      }
    },
    prepare390: async (page) => {
      const btn = page.getByRole("button", { name: "Try Pro free" }).first();
      if (await btn.isVisible()) {
        await btn.click();
        await page.waitForTimeout(500);
      }
    },
  },
  {
    slice: "workstream-e",
    slug: "billing-settings",
    route: "/billing",
    twin: "Twin 07 (07-plans-collapsed.png)",
    title:
      "Billing Settings — Active Subscription, Usage Meters & Invoices (1920x1080)",
    subtitle:
      "Workstream E: Active Pro trial card, monthly usage meters, GST invoice history table, and 1-click cancellation dialog.",
    refFile: "docs/reference/shopify/07-plans-collapsed.png",
    url: `${APP_URL}/billing`,
    authenticated: true,
  },
];

async function safeScreenshot(
  page: import("@playwright/test").Page,
  destPath: string,
  fullPage = false,
) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (existsSync(destPath)) {
        try {
          unlinkSync(destPath);
        } catch {}
      }
      await page.screenshot({ path: destPath, fullPage });
      return;
    } catch (err) {
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

function createBlendOverlay(
  refPngBuffer: Buffer,
  oursPngBuffer: Buffer,
): Buffer {
  const ref = PNG.sync.read(refPngBuffer);
  const ours = PNG.sync.read(oursPngBuffer);
  const width = Math.min(ref.width, ours.width);
  const height = Math.min(ref.height, ours.height);
  const out = new PNG({ width, height });

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      const refIdx = (ref.width * y + x) << 2;
      const oursIdx = (ours.width * y + x) << 2;

      out.data[idx] = Math.round((ref.data[refIdx]! + ours.data[oursIdx]!) / 2);
      out.data[idx + 1] = Math.round(
        (ref.data[refIdx + 1]! + ours.data[oursIdx + 1]!) / 2,
      );
      out.data[idx + 2] = Math.round(
        (ref.data[refIdx + 2]! + ours.data[oursIdx + 2]!) / 2,
      );
      out.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(out);
}

async function buildSideBySide(
  browser: import("@playwright/test").Browser,
  refPath: string,
  oursPath: string,
  outPath: string,
  title: string,
) {
  const refB64 = readFileSync(refPath).toString("base64");
  const oursB64 = readFileSync(oursPath).toString("base64");
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 600 },
  });
  const page = await ctx.newPage();
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #0a0a0a;
    color: #f2f2f2;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    padding: 16px;
  }
  .header {
    margin-bottom: 12px;
  }
  .title {
    font-size: 16px;
    font-weight: 600;
    color: #ffffff;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }
  .col {
    background: #141414;
    border: 1px solid #262626;
    border-radius: 10px;
    padding: 10px;
  }
  .label {
    font-size: 12px;
    font-weight: 600;
    color: #b5b5b5;
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .label span {
    color: #30a46c;
  }
  img {
    width: 100%;
    height: 500px;
    object-fit: contain;
    background: #0a0a0a;
    border-radius: 6px;
    display: block;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">${title}</div>
  </div>
  <div class="grid">
    <div class="col">
      <div class="label">Reference (1920×1080)</div>
      <img src="data:image/png;base64,${refB64}" />
    </div>
    <div class="col">
      <div class="label">Our Build (1920×1080 unscaled)</div>
      <img src="data:image/png;base64,${oursB64}" />
    </div>
  </div>
</body>
</html>`;
  await page.setContent(html, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await safeScreenshot(page, outPath, true);
  await ctx.close();
}

function generateIndexHtml(shots: FinalShotSpec[]) {
  const finalDir = resolve(ROOT, "docs/ui/final");
  const rows = shots
    .map((s) => {
      const relRef = `${s.slice}/${s.slug}-ref.png`;
      const relOurs = `${s.slice}/${s.slug}-ours.png`;
      const relOverlay = `${s.slice}/${s.slug}-overlay.png`;
      const relSide = `${s.slice}/${s.slug}-side-by-side.png`;
      const relMobile = `${s.slice}/${s.slug}-ours-mobile.png`;

      return `
      <section class="card" id="${s.slug}">
        <div class="card-header">
          <div>
            <div class="badge">${s.slice} · ${s.twin}</div>
            <h2>${s.title}</h2>
            <p class="subtitle">${s.subtitle}</p>
          </div>
          <div class="route-pill">${s.route}</div>
        </div>
        <div class="thumb-grid">
          <div class="thumb-col">
            <div class="thumb-title">Reference (1920×1080)</div>
            <a href="${relRef}" target="_blank">
              <img src="${relRef}" loading="lazy" alt="Reference" />
            </a>
          </div>
          <div class="thumb-col">
            <div class="thumb-title">Our Build (1920×1080)</div>
            <a href="${relOurs}" target="_blank">
              <img src="${relOurs}" loading="lazy" alt="Ours Desktop" />
            </a>
          </div>
          <div class="thumb-col">
            <div class="thumb-title">50% Blend Overlay</div>
            <a href="${relOverlay}" target="_blank">
              <img src="${relOverlay}" loading="lazy" alt="Blend Overlay" />
            </a>
          </div>
          <div class="thumb-col">
            <div class="thumb-title">Mobile (390×844)</div>
            <a href="${relMobile}" target="_blank">
              <img src="${relMobile}" loading="lazy" alt="Ours Mobile" />
            </a>
          </div>
        </div>
      </section>
      `;
    })
    .join("\n");

  const streamSection = existsSync(
    resolve(finalDir, "assistant/stream-final.png"),
  )
    ? `<section class="card">
        <div class="card-header">
          <div>
            <span class="badge">Checkpoint C — Workstream D</span>
            <h2>Assistant SSE Streaming Session (500ms Intervals + Interactive Table & Chart)</h2>
            <p class="subtitle">Recorded browser session capturing incremental streaming reveal every 500ms plus rendered DataTable and Chart cards.</p>
          </div>
          <div class="route-pill">/assistant</div>
        </div>
        <div class="thumb-grid" style="grid-template-columns: repeat(6, 1fr);">
          ${["0000ms", "0500ms", "1000ms", "1500ms", "2000ms", "final"]
            .map(
              (f) => `<div class="thumb-col">
            <div class="thumb-title">Frame ${f}</div>
            <a href="assistant/stream-${f}.png" target="_blank">
              <img src="assistant/stream-${f}.png" loading="lazy" alt="Stream ${f}" />
            </a>
          </div>`,
            )
            .join("")}
        </div>
      </section>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Final Overhaul Evidence Index — Indisoftpro</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #0a0a0a;
    color: #e5e5e5;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    padding: 32px;
  }
  header {
    margin-bottom: 32px;
    padding-bottom: 24px;
    border-bottom: 1px solid #262626;
  }
  h1 { font-size: 24px; font-weight: 700; color: #ffffff; }
  .meta { color: #8c8c8c; font-size: 14px; margin-top: 6px; }
  .grid { display: flex; flex-direction: column; gap: 32px; }
  .card {
    background: #141414;
    border: 1px solid #262626;
    border-radius: 12px;
    padding: 20px;
  }
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 16px;
    gap: 16px;
  }
  h2 { font-size: 18px; font-weight: 600; color: #ffffff; }
  .subtitle { font-size: 13px; color: #a3a3a3; margin-top: 4px; }
  .badge {
    display: inline-block;
    background: #252525;
    color: #00c65a;
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 9999px;
    margin-bottom: 6px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .route-pill {
    background: #1a1a1a;
    border: 1px solid #333;
    padding: 4px 10px;
    border-radius: 6px;
    font-family: monospace;
    font-size: 12px;
    color: #bbb;
    white-space: nowrap;
  }
  .thumb-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
  }
  .thumb-col {
    background: #0d0d0d;
    border: 1px solid #222;
    border-radius: 8px;
    padding: 10px;
  }
  .thumb-title {
    font-size: 12px;
    font-weight: 600;
    color: #888;
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  img {
    width: 100%;
    height: 220px;
    object-fit: contain;
    background: #050505;
    border-radius: 4px;
    display: block;
  }
</style>
</head>
<body>
  <header>
    <h1>Indisoftpro Final Overhaul Evidence Index</h1>
    <p class="meta">Truth Rule T1 & Method M2: Exact 1920×1080 desktop + 390×844 mobile unscaled production screenshots with 50% blend overlays.</p>
  </header>
  <main class="grid">
    ${streamSection}
    ${rows}
  </main>
</body>
</html>`;

  writeFileSync(resolve(finalDir, "INDEX.html"), html, "utf8");
}

const shotsToCapture = sliceFilter
  ? SHOTS.filter((s) => s.slice === sliceFilter)
  : SHOTS;

await withProductionServers(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const shot of shotsToCapture) {
      const sliceDir = resolve(ROOT, "docs/ui/final", shot.slice);
      mkdirSync(sliceDir, { recursive: true });

      const refDest = resolve(sliceDir, `${shot.slug}-ref.png`);
      const oursDest = resolve(sliceDir, `${shot.slug}-ours.png`);
      const mobileDest = resolve(sliceDir, `${shot.slug}-ours-mobile.png`);
      const overlayDest = resolve(sliceDir, `${shot.slug}-overlay.png`);
      const sideBySideDest = resolve(sliceDir, `${shot.slug}-side-by-side.png`);

      copyFileSync(resolve(ROOT, shot.refFile), refDest);

      // 1. Exact 1920x1080 Desktop Screenshot
      {
        const ctx = await browser.newContext({
          viewport: { width: 1920, height: 1080 },
        });
        if (shot.authenticated) {
          await authenticateContextWithDemoCompany(ctx);
        }
        const page = await ctx.newPage();
        await page.goto(shot.url, {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.waitForTimeout(800);
        if (shot.prepare1920) {
          await shot.prepare1920(page);
        }
        await safeScreenshot(page, oursDest, false);
        await ctx.close();
      }

      // 2. Exact 390x844 Mobile Screenshot
      {
        const ctx = await browser.newContext({
          viewport: { width: 390, height: 844 },
        });
        if (shot.authenticated) {
          await authenticateContextWithDemoCompany(ctx);
        }
        const page = await ctx.newPage();
        await page.goto(shot.url, {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.waitForTimeout(800);
        if (shot.prepare390) {
          await shot.prepare390(page);
        }
        await safeScreenshot(page, mobileDest, false);
        await ctx.close();
      }

      // 3. 50% Blend Overlay via pngjs
      try {
        const refBuf = readFileSync(refDest);
        const oursBuf = readFileSync(oursDest);
        const blendBuf = createBlendOverlay(refBuf, oursBuf);
        writeFileSync(overlayDest, blendBuf);
      } catch (err) {
        console.warn(
          `[ui-final-shots] overlay blend skipped for ${shot.slug}:`,
          err,
        );
      }

      // 4. Side-by-Side Canvas
      await buildSideBySide(
        browser,
        refDest,
        oursDest,
        sideBySideDest,
        shot.title,
      );

      console.log(
        `[ui-final-shots] Captured: ${shot.slug} (1920x1080 + 390x844 + overlay + side-by-side)`,
      );
    }

    generateIndexHtml(SHOTS);
    console.log(`[ui-final-shots] Generated docs/ui/final/INDEX.html`);
  } finally {
    await browser.close();
  }
});
