"use client";

import {
  buildDynamicPageCss,
  getPrintPaperSpec,
  type PrintPaperId,
} from "@coridawn/ui/print";

export interface PrintJobOptions {
  paperId: PrintPaperId;
  title?: string;
  copies?: number;
  deviceName?: string;
}

interface CoridawnDesktopPrintBridge {
  print?: (opts: {
    html: string;
    pageSize: { width: number; height: number };
    landscape: boolean;
    margins: { marginType: "none" };
    scaleFactor: 100;
    copies: number;
    deviceName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

/**
 * Isolated hidden-iframe Dynamic `@page` Print Orchestrator.
 * - NEVER calls `window.print()` on the live app window.
 * - Dynamically injects exact `@page { size: <w> <h>; margin: 0; }` matching `PrintPaperSpec`,
 *   automatically suppressing browser URL/date/page-title headers & footers.
 * - Emits structured micron-precision print jobs to `window.coridawnDesktop.print` when present.
 */
export async function printElementInIsolatedIframe(
  element: HTMLElement,
  options: PrintJobOptions,
): Promise<{ ok: boolean; mode: "desktop" | "iframe"; error?: string }> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { ok: false, mode: "iframe", error: "Print unavailable on server." };
  }

  const spec = getPrintPaperSpec(options.paperId);
  // Measure exact rendered receipt height in mm for thermal rolls because Chromium ignores `size: 80mm auto`.
  const measuredHeightMm = spec.isThermal
    ? Math.max(
        60,
        Math.ceil((element.scrollHeight * 25.4) / 96) +
          spec.paddingMm.bottom +
          4,
      )
    : null;
  const pageCss = buildDynamicPageCss(spec, measuredHeightMm);
  const htmlMarkup = element.outerHTML;
  const fullHtml = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    `<title>${options.title ?? "Coridawn Print"}</title>`,
    `<style>${pageCss}</style>`,
    "</head>",
    `<body>${htmlMarkup}</body>`,
    "</html>",
  ].join("\n");

  // 1. Check Coridawn Desktop native print bridge first
  const win = window as Window & {
    coridawnDesktop?: CoridawnDesktopPrintBridge;
  };
  if (typeof win.coridawnDesktop?.print === "function") {
    const res = await win.coridawnDesktop.print({
      html: fullHtml,
      pageSize: {
        width: spec.widthMicrons,
        height: spec.heightMicrons ?? 297_000,
      },
      landscape: spec.landscape,
      margins: { marginType: "none" },
      scaleFactor: 100,
      copies: Math.max(1, options.copies ?? 1),
      deviceName: options.deviceName,
    });
    return { ok: res.ok, mode: "desktop", error: res.error };
  }

  // 2. Web isolated hidden iframe with cloned stylesheets + dynamic @page override
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
    document.body.appendChild(iframe);

    const cleanup = () => {
      window.setTimeout(() => {
        iframe.remove();
      }, 600);
    };

    try {
      const iframeDoc =
        iframe.contentDocument ?? iframe.contentWindow?.document;
      const iframeWin = iframe.contentWindow;
      if (!iframeDoc || !iframeWin) {
        cleanup();
        resolve({
          ok: false,
          mode: "iframe",
          error: "Could not initialize isolated print frame.",
        });
        return;
      }

      // Collect existing app stylesheet links/tags so Tailwind utility classes render identically
      const headStyles = Array.from(
        document.querySelectorAll('link[rel="stylesheet"], style'),
      )
        .map((node) => node.outerHTML)
        .join("\n");

      iframeDoc.open();
      iframeDoc.write(
        [
          "<!doctype html>",
          '<html lang="en">',
          "<head>",
          '<meta charset="utf-8" />',
          `<title>${options.title ?? "Coridawn Print"}</title>`,
          headStyles,
          `<style id="cd-dynamic-page-css">${pageCss}</style>`,
          "</head>",
          `<body>${htmlMarkup}</body>`,
          "</html>",
        ].join("\n"),
      );
      iframeDoc.close();

      const waitAndPrint = async () => {
        try {
          if (iframeDoc.fonts?.ready) {
            await iframeDoc.fonts.ready;
          }
          const imgs = Array.from(iframeDoc.querySelectorAll("img"));
          await Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((res) => {
                    img.addEventListener("load", () => res(), { once: true });
                    img.addEventListener("error", () => res(), { once: true });
                  }),
            ),
          );
          iframeWin.focus();
          iframeWin.print();
          cleanup();
          resolve({ ok: true, mode: "iframe" });
        } catch (err) {
          cleanup();
          resolve({
            ok: false,
            mode: "iframe",
            error: err instanceof Error ? err.message : "Print failed.",
          });
        }
      };

      window.setTimeout(() => {
        void waitAndPrint();
      }, 60);
    } catch (err) {
      cleanup();
      resolve({
        ok: false,
        mode: "iframe",
        error: err instanceof Error ? err.message : "Print frame error.",
      });
    }
  });
}
