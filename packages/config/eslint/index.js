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
import noArbitraryUiStyles from "./no-arbitrary-ui-styles.js";
import noBorderWithShadow from "./no-border-with-shadow.js";
import noJsNumberMoney from "./no-js-number-money.js";

export const indisoftproPlugin = {
  meta: { name: "indisoftpro" },
  rules: {
    "no-raw-design-tokens": noRawDesignTokens,
    "no-direct-icon-imports": noDirectIconImports,
    "no-mock-imports": noMockImports,
    "no-native-dialogs": noNativeDialogs,
    "no-console-in-product": noConsoleInProduct,
    "no-arbitrary-ui-styles": noArbitraryUiStyles,
    "no-border-with-shadow": noBorderWithShadow,
    "no-js-number-money": noJsNumberMoney,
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
      "indisoftpro/no-arbitrary-ui-styles": "warn",
      "indisoftpro/no-border-with-shadow": "error",
      "indisoftpro/no-js-number-money": "warn",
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
  {
    files: [
      "src/components/ui/{input,input-group,textarea,number-field,checkbox,switch,card,tabs,empty,multi-select,percent-text}.tsx",
      "src/components/patterns/{currency-input,numeric-input,phone-input,states,stat-strip}.tsx",
      "src/components/assistant/cards/kpi-card.tsx",
      "src/components/patterns/{entity-combobox,centre-picker,gstin-field,kpi-tile}.tsx",
    ],
    rules: {
      "indisoftpro/no-arbitrary-ui-styles": "error",
    },
  },
  {
    files: ["packages/testing/src/**/*.ts"],
    rules: {
      "indisoftpro/no-js-number-money": "error",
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
