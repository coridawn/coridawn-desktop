import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, it } from "vitest";
import rule from "../no-js-number-money.js";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
  },
});

const kernelFile = "/repo/packages/kernel/src/index.ts";
const taxFile = "/repo/packages/tax/src/engine.ts";
const stockFile = "/repo/packages/services/src/stock/valuation.ts";
const txFile = "/repo/packages/services/src/transactions/document-engine.ts";
const nonMoneyUiFile = "/repo/apps/app/src/components/ui/button.tsx";

tester.run("no-js-number-money", rule, {
  valid: [
    {
      filename: kernelFile,
      code: `const total = new Decimal(amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);`,
    },
    {
      filename: taxFile,
      code: `const ratio = num.div(den).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);`,
    },
    {
      filename: nonMoneyUiFile,
      code: `const px = Math.round(Number(width)); const label = px.toFixed(2);`,
    },
    {
      filename: "/repo/packages/services/src/stock/__tests__/valuation.test.ts",
      code: `const x = Number("10.00");`,
    },
  ],
  invalid: [
    {
      filename: kernelFile,
      code: `const x = parseFloat(amount);`,
      errors: [{ messageId: "noJsNumberCoercion" }],
    },
    {
      filename: taxFile,
      code: `const x = Number(ratePct);`,
      errors: [{ messageId: "noJsNumberCoercion" }],
    },
    {
      filename: stockFile,
      code: `const x = avg.toFixed(2);`,
      errors: [{ messageId: "noToFixed" }],
    },
    {
      filename: txFile,
      code: `const paise = Math.round(val);`,
      errors: [{ messageId: "noMathRound" }],
    },
    {
      filename: "/repo/packages/services/src/billwise/types.ts",
      code: `const n = Number.parseFloat(raw);`,
      errors: [{ messageId: "noJsNumberCoercion" }],
    },
  ],
});
