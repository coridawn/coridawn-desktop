/**
 * Tests for no-direct-icon-imports lint rule
 */

import { RuleTester } from "eslint";
import { afterAll, describe, it } from "vitest";
import rule from "../no-direct-icon-imports.js";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module" },
});

tester.run("no-direct-icon-imports", rule, {
  valid: [
    // Allowed: import from @indisoftpro/ui/components/ui/icons
    {
      code: 'import { SearchIcon } from "@indisoftpro/ui/components/ui/icons";',
      filename: "apps/app/src/components/test.tsx",
    },
    // Allowed: other non-icon imports
    {
      code: 'import { Button } from "@indisoftpro/ui/components/ui/button";',
      filename: "apps/app/src/components/test.tsx",
    },
    {
      code: 'import { useState } from "react";',
      filename: "apps/app/src/components/test.tsx",
    },
    // Allowed: direct imports in icons.tsx file
    {
      code: 'import { SearchIcon } from "@hugeicons/core-free-icons";',
      filename: "packages/ui/src/components/ui/icons.tsx",
    },
    {
      code: 'import { CheckCircle } from "@phosphor-icons/react";',
      filename: "packages/ui/src/components/ui/icons.tsx",
    },
    // Allowed: package-owned vendor adapters used by the public icons barrel.
    {
      code: 'import * as Phosphor from "@phosphor-icons/react";',
      filename: "packages/ui/src/components/ui/icons/fill.tsx",
    },
    {
      code: 'import * as Phosphor from "@phosphor-icons/react";',
      filename: "packages/ui/src/components/ui/icons/duotone.tsx",
    },
  ],
  invalid: [
    // Prohibited: lucide-react import
    {
      code: 'import { SearchIcon } from "lucide-react";',
      filename: "apps/app/src/components/test.tsx",
      errors: [
        {
          message:
            'Direct import from "lucide-react" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.',
        },
      ],
    },
    // Prohibited: @hugeicons/* import
    {
      code: 'import { SearchIcon } from "@hugeicons/core-free-icons";',
      filename: "apps/app/src/components/test.tsx",
      errors: [
        {
          message:
            'Direct import from "@hugeicons/core-free-icons" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.',
        },
      ],
    },
    // Prohibited: @phosphor-icons/* import
    {
      code: 'import { CheckCircle } from "@phosphor-icons/react";',
      filename: "apps/app/src/components/test.tsx",
      errors: [
        {
          message:
            'Direct import from "@phosphor-icons/react" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.',
        },
      ],
    },
    {
      code: 'import { CheckCircle } from "@phosphor-icons/react";',
      filename: "packages/ui/src/components/ui/badge.tsx",
      errors: [
        {
          message:
            'Direct import from "@phosphor-icons/react" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.',
        },
      ],
    },
    // Prohibited: @hugeicons-pro/* import
    {
      code: 'import { SearchIcon } from "@hugeicons-pro/core-stroke-rounded";',
      filename: "apps/app/src/components/test.tsx",
      errors: [
        {
          message:
            'Direct import from "@hugeicons-pro/core-stroke-rounded" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.',
        },
      ],
    },
  ],
});
