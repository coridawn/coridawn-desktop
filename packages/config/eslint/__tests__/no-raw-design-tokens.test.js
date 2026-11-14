import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, it } from "vitest";
import rule, { isInUiPackage } from "../no-raw-design-tokens.js";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const app = "/repo/apps/app/src/page.tsx";
const entryFlow =
  "/repo/apps/app/src/modules/transactions/components/entry-flow/v3/paper/PartyBlock.tsx";
const winApp = "D:\\indisoftpro\\apps\\app\\src\\page.tsx";
const ui = "/repo/packages/ui/src/components/ui/button.tsx";
const winUi = "D:\\indisoftpro\\packages\\ui\\src\\components\\ui\\button.tsx";

describe("isInUiPackage", () => {
  it("handles posix and windows paths", () => {
    if (!isInUiPackage(ui) || !isInUiPackage(winUi))
      throw new Error("ui path not detected");
    if (isInUiPackage(app) || isInUiPackage(winApp))
      throw new Error("app path misdetected");
    if (isInUiPackage("/repo/packages/uix/a.tsx"))
      throw new Error("prefix misdetected");
  });
});

tester.run("no-raw-design-tokens", rule, {
  valid: [
    { filename: app, code: `const c = "bg-card text-foreground";` },
    { filename: app, code: `const a = <a href="#top">Top</a>;` },
    { filename: app, code: `const a = <a href="#section-1">x</a>;` },
    { filename: app, code: `const s = "item#abc-def";` },
    { filename: app, code: `const el = <Button>Save</Button>;` },
    { filename: app, code: `const el = <Table />;` },
    {
      filename: app,
      code: `const c = "text-rose-600 bg-slate-100";`,
    },
    { filename: ui, code: `const el = <button className="bg-[#fff]" />;` },
    { filename: winUi, code: `const el = <input />; const c = "#ffffff";` },
  ],
  invalid: [
    {
      filename: app,
      code: `const c = "#fff";`,
      errors: [{ messageId: "noHex" }],
    },
    {
      filename: app,
      code: `const c = "bg-[#F54E00]";`,
      errors: [{ messageId: "noHex" }],
    },
    {
      filename: app,
      code: "const c = `border-[#11223344]`;",
      errors: [{ messageId: "noHex" }],
    },
    {
      filename: app,
      code: `const s = { color: "#131526" };`,
      errors: [{ messageId: "noHex" }],
    },
    {
      filename: app,
      code: `const el = <div className="text-[#abc]" />;`,
      errors: [{ messageId: "noHex" }],
    },
    {
      filename: app,
      code: `const el = <p>#ffa100</p>;`,
      errors: [{ messageId: "noHex" }],
    },
    {
      filename: entryFlow,
      code: `const c = "text-rose-600";`,
      errors: [{ messageId: "noRawPalette" }],
    },
    {
      filename: entryFlow,
      code: `const c = "dark:hover:bg-slate-900/80";`,
      errors: [{ messageId: "noRawPalette" }],
    },
    {
      filename: entryFlow,
      code: `const c = "[&>svg]:text-gray-600";`,
      errors: [{ messageId: "noRawPalette" }],
    },
    {
      filename: entryFlow,
      code: `const c = "bg-rose-50 text-rose-700";`,
      errors: [{ messageId: "noRawPalette" }, { messageId: "noRawPalette" }],
    },
    {
      filename: entryFlow,
      code: `const c = "bg-white text-black/80";`,
      errors: [{ messageId: "noRawPalette" }, { messageId: "noRawPalette" }],
    },
    {
      filename: app,
      code: `const el = <button>Go</button>;`,
      errors: [{ messageId: "noRawElement" }],
    },
    {
      filename: app,
      code: `const el = <input />;`,
      errors: [{ messageId: "noRawElement" }],
    },
    {
      filename: winApp,
      code: `const el = <table />;`,
      errors: [{ messageId: "noRawElement" }],
    },
    {
      filename: app,
      code: `React.createElement("button");`,
      errors: [{ messageId: "noRawElement" }],
    },
  ],
});
