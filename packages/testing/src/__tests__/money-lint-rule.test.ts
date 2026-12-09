import { resolve } from "node:path";
import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import noJsNumberMoney from "@coridawn/config/eslint/money-rule";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");

function lintWithMoneyRule(code: string, relativePath: string) {
  const linter = new Linter({ cwd: REPO_ROOT });
  const filename = resolve(REPO_ROOT, relativePath);
  return linter.verify(
    code,
    [
      {
        files: ["**/*.ts", "**/*.js"],
        languageOptions: {
          ecmaVersion: "latest",
          sourceType: "module",
        },
        plugins: {
          coridawn: {
            rules: {
              "no-js-number-money": noJsNumberMoney,
            },
          },
        },
        rules: {
          "coridawn/no-js-number-money": "error",
        },
      },
    ],
    filename,
  );
}

describe("ESLint Money Law fixture enforcement (I19)", () => {
  it("fails on parseFloat, Number(), .toFixed(), and Math.round() inside scoped money packages", () => {
    const violations = [
      {
        relativePath: "packages/kernel/src/posting.ts",
        code: `export const x = parseFloat("125.50");`,
        expectedId: "noJsNumberCoercion",
      },
      {
        relativePath: "packages/tax/src/gst.ts",
        code: `export const x = Number("18.00");`,
        expectedId: "noJsNumberCoercion",
      },
      {
        relativePath: "packages/services/src/stock/valuation.ts",
        code: `export const x = (12.345).toFixed(2);`,
        expectedId: "noToFixed",
      },
      {
        relativePath: "packages/services/src/transactions/totals.ts",
        code: `export const x = Math.round(125.5);`,
        expectedId: "noMathRound",
      },
      {
        relativePath: "packages/services/src/charges/calc.ts",
        code: `export const x = Number.parseFloat("10.5");`,
        expectedId: "noJsNumberCoercion",
      },
      {
        relativePath: "packages/services/src/cpc/split.ts",
        code: `export const x = parseFloat("33.33");`,
        expectedId: "noJsNumberCoercion",
      },
      {
        relativePath: "packages/services/src/billwise/ledger.ts",
        code: `export const x = Number("100.00");`,
        expectedId: "noJsNumberCoercion",
      },
      {
        relativePath: "packages/services/src/gst/einvoice.ts",
        code: `export const x = (12.3).toFixed(2);`,
        expectedId: "noToFixed",
      },
      {
        relativePath: "packages/services/src/procurement/index.ts",
        code: `export const x = Math.round(12.3);`,
        expectedId: "noMathRound",
      },
      {
        relativePath: "packages/services/src/sales-order/index.ts",
        code: `export const x = parseFloat("12.3");`,
        expectedId: "noJsNumberCoercion",
      },
    ];

    for (const sample of violations) {
      const messages = lintWithMoneyRule(sample.code, sample.relativePath);
      expect(messages).toHaveLength(1);
      expect(messages[0]?.ruleId).toBe("coridawn/no-js-number-money");
      expect(messages[0]?.severity).toBe(2);
      expect(messages[0]?.messageId).toBe(sample.expectedId);
    }
  });

  it("allows Decimal.js money code in scoped packages and JS math outside scope", () => {
    const cleanScoped = lintWithMoneyRule(
      `export const total = new Decimal("100.00").toDecimalPlaces(2, Decimal.ROUND_HALF_UP);`,
      "packages/kernel/src/posting.ts",
    );
    expect(cleanScoped).toHaveLength(0);

    const outOfScopeUi = lintWithMoneyRule(
      `export const px = Math.round(Number("12")).toFixed(0);`,
      "apps/app/src/components/chart.ts",
    );
    expect(outOfScopeUi).toHaveLength(0);
  });
});
