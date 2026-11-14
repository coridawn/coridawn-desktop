"use client";

import type * as React from "react";
import { AppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";

/**
 * Root Polaris AppProvider wrapper for Indisoftpro's standalone Next.js workspace.
 * Note: `@shopify/polaris/build/esm/styles.css` is imported via `@layer polaris`
 * in `apps/app/src/app/globals.css` so Polaris styles load cleanly without
 * unlayered element resets (`h1..p`) overriding Tailwind v4 utilities.
 */
export function PolarisProvider({ children }: { children: React.ReactNode }) {
  return <AppProvider i18n={enTranslations}>{children}</AppProvider>;
}
