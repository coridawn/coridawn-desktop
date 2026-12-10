import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, it } from "vitest";
import rule from "../no-nested-surface.js";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const file = "/repo/apps/app/src/detail.tsx";

tester.run("no-nested-surface", rule, {
  valid: [
    {
      filename: file,
      code: `const el = (
        <Section title="Summary" surface>
          <div className="divide-y divide-border">
            <div className="py-2">Row 1</div>
            <div className="border-t border-border pt-2">Total</div>
          </div>
        </Section>
      );`,
    },
    {
      filename: file,
      code: `const el = (
        <Surface>
          <Button className="border border-border rounded-full">Action</Button>
          <Badge className="border border-border rounded-md">Active</Badge>
          <span className="border border-border rounded-full px-2">Pill</span>
          <p className="text-xs text-muted-foreground">Plain note text</p>
        </Surface>
      );`,
    },
  ],
  invalid: [
    {
      filename: file,
      code: `const el = (
        <Surface>
          <Surface>Nested</Surface>
        </Surface>
      );`,
      errors: [{ messageId: "nestedSurface" }],
    },
    {
      filename: file,
      code: `const el = (
        <Section surface>
          <Section surface>Nested Section Surface</Section>
        </Section>
      );`,
      errors: [{ messageId: "nestedSurface" }],
    },
    {
      filename: file,
      code: `const el = (
        <Surface>
          <div className="rounded-lg border border-border p-3">Nested box</div>
        </Surface>
      );`,
      errors: [{ messageId: "nestedBorderedBoxInSurface" }],
    },
    {
      filename: file,
      code: `const el = (
        <Surface>
          <Card>Nested card</Card>
        </Surface>
      );`,
      errors: [{ messageId: "nestedCardInSurface" }],
    },
  ],
});
