import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const APP_DIR = resolve(import.meta.dirname, "../../apps/app");
const PACKAGES_DIR = resolve(import.meta.dirname, "..");

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${resolve(APP_DIR, "src")}/` },
      {
        find: /^next\/navigation$/,
        replacement: resolve(APP_DIR, "node_modules/next/navigation.js"),
      },
      {
        find: /^next\/link$/,
        replacement: resolve(APP_DIR, "node_modules/next/link.js"),
      },
      {
        find: /^react$/,
        replacement: resolve(APP_DIR, "node_modules/react/index.js"),
      },
      {
        find: /^react\/jsx-runtime$/,
        replacement: resolve(APP_DIR, "node_modules/react/jsx-runtime.js"),
      },
      {
        find: /^react\/jsx-dev-runtime$/,
        replacement: resolve(APP_DIR, "node_modules/react/jsx-dev-runtime.js"),
      },
      {
        find: /^react-dom\/server$/,
        replacement: resolve(APP_DIR, "node_modules/react-dom/server.node.js"),
      },
      {
        find: /^react-dom$/,
        replacement: resolve(APP_DIR, "node_modules/react-dom/index.js"),
      },
      {
        find: /^@coridawn\/ui$/,
        replacement: resolve(PACKAGES_DIR, "ui/src/index.ts"),
      },
      {
        find: /^@coridawn\/ui\/print$/,
        replacement: resolve(PACKAGES_DIR, "ui/src/print/index.ts"),
      },
      {
        find: /^@coridawn\/ui\/(.*)$/,
        replacement: resolve(PACKAGES_DIR, "ui/src/$1"),
      },
      {
        find: /^@coridawn\/contracts$/,
        replacement: resolve(PACKAGES_DIR, "contracts/src/index.ts"),
      },
      {
        find: /^@coridawn\/i18n$/,
        replacement: resolve(PACKAGES_DIR, "i18n/src/index.ts"),
      },
      {
        find: /^@coridawn\/tax$/,
        replacement: resolve(PACKAGES_DIR, "tax/src/index.ts"),
      },
      {
        find: /^@coridawn\/ai$/,
        replacement: resolve(PACKAGES_DIR, "ai/src/index.ts"),
      },
      {
        find: /^@coridawn\/services\/ai$/,
        replacement: resolve(PACKAGES_DIR, "services/src/ai/index.ts"),
      },
      {
        find: /^@coridawn\/services\/integrations$/,
        replacement: resolve(
          PACKAGES_DIR,
          "services/src/integrations/google-maps.ts",
        ),
      },
    ],
  },
  test: {
    environment: "node",
    testTimeout: 30_000,
    include: [
      "src/__tests__/ui-surfaces-dom.test.tsx",
      "src/__tests__/map-corner.test.tsx",
      "src/__tests__/item-picker-surface.test.tsx",
      "src/__tests__/record-datagrid-provider.test.tsx",
      "src/__tests__/sidebar-fluid-dom.test.tsx",
      "src/__tests__/rail-flyout-dom.test.tsx",
      "src/__tests__/workstreams-ui-dom.test.tsx",
      "src/__tests__/print-engine.test.ts",
      "src/__tests__/ui-a11y-primitives.test.tsx",
    ],
  },
});
