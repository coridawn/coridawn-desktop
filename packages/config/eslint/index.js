import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";
import noRawDesignTokens from "./no-raw-design-tokens.js";
import noDirectIconImports from "./no-direct-icon-imports.js";
import noMockImports from "./no-mock-imports.js";
import noNativeDialogs from "./no-native-dialogs.js";
import noConsoleInProduct from "./no-console-in-product.js";

export const indisoftproPlugin = {
  meta: { name: "indisoftpro" },
  rules: {
    "no-raw-design-tokens": noRawDesignTokens,
    "no-direct-icon-imports": noDirectIconImports,
    "no-mock-imports": noMockImports,
    "no-native-dialogs": noNativeDialogs,
    "no-console-in-product": noConsoleInProduct,
  },
};

export const ignores = {
  ignores: [
    "**/node_modules/**",
    "**/.next/**",
    "**/.next*/**",
    "**/dist/**",
    "**/.turbo/**",
    "**/coverage/**",
    "**/next-env.d.ts",
    "**/playwright-report/**",
    "**/test-results/**",
    "**/modules.generated.ts",
    "**/.gate/**",
  ],
};

/** Base config for every workspace package. */
export const base = tseslint.config(
  ignores,
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    plugins: { indisoftpro: indisoftproPlugin },
    rules: {
      "indisoftpro/no-raw-design-tokens": "error",
      "indisoftpro/no-direct-icon-imports": "error",
      "indisoftpro/no-mock-imports": "error",
      "indisoftpro/no-native-dialogs": "error",
      "indisoftpro/no-console-in-product": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "sonner",
              message:
                "Use @indisoftpro/ui/components/ui/toast instead of external toast libraries.",
            },
            {
              name: "react-hot-toast",
              message:
                "Use @indisoftpro/ui/components/ui/toast instead of external toast libraries.",
            },
            {
              name: "react-toastify",
              message:
                "Use @indisoftpro/ui/components/ui/toast instead of external toast libraries.",
            },
          ],
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);

/** React library config (packages/ui). */
export const react = tseslint.config(...base, {
  files: ["**/*.{ts,tsx}"],
  plugins: { "react-hooks": reactHooks },
  rules: {
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "warn",
  },
});

/** Next.js app config. */
export const next = tseslint.config(...react, {
  plugins: { "@next/next": nextPlugin },
  rules: {
    ...nextPlugin.configs.recommended.rules,
    ...nextPlugin.configs["core-web-vitals"].rules,
  },
});

export default base;
