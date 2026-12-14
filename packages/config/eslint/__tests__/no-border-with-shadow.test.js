import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, it } from "vitest";
import rule from "../no-border-with-shadow.js";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const file = "/repo/apps/app/src/page.tsx";

tester.run("no-border-with-shadow", rule, {
  valid: [
    {
      filename: file,
      code: `const el = <div className="bg-page-bg shadow-container" />;`,
    },
    {
      filename: file,
      code: `const el = <div className="border border-border bg-card" />;`,
    },
    {
      filename: file,
      code: `const el = <div className="border-0 bg-card shadow-container" />;`,
    },
    {
      filename: file,
      code: `const el = <div className="border-b border-border bg-card shadow-sm" />;`,
    },
    {
      filename: file,
      code: `const el = <div className="border-b border-dashed border-border shadow-r-md" />;`,
    },
    {
      filename: file,
      code: `const el = <div className="border-transparent shadow-input-focus" />;`,
    },
    {
      filename: file,
      code: `const el = <div className="focus-visible:border-transparent focus-visible:shadow-input-focus" />;`,
    },
    {
      filename: file,
      code: `const el = <Card className="border border-border shadow-none" />;`,
    },
    {
      filename: file,
      code: `const el = <div className={isSelected ? "bg-surface shadow-container" : "border border-border bg-card"} />;`,
    },
  ],
  invalid: [
    {
      filename: file,
      code: `const el = <div className="border border-border bg-page-bg shadow-container" />;`,
      errors: [{ messageId: "noBorderWithShadow" }],
    },
    {
      filename: file,
      code: `const el = <div className="border-2 border-primary shadow-md" />;`,
      errors: [{ messageId: "noBorderWithShadow" }],
    },
    {
      filename: file,
      code: `const el = <div className={cn("border border-border", "shadow-popover")} />;`,
      errors: [{ messageId: "noBorderWithShadow" }],
    },
    {
      filename: file,
      code: `const el = <Card className="border border-border bg-card" />;`,
      errors: [{ messageId: "noBorderWithShadow" }],
    },
    {
      filename: file,
      code: `const el = <PopoverContent className="border bg-popover" />;`,
      errors: [{ messageId: "noBorderWithShadow" }],
    },
  ],
});
