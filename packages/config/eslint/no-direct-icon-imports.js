/**
 * Lint rule: no-direct-icon-imports
 *
 * Prohibits direct imports from icon libraries outside of packages/ui.
 * All icons must be imported from @indisoftpro/ui/components/ui/icons.
 *
 * Prohibited:
 * - import ... from "lucide-react"
 * - import ... from "@hugeicons/*"
 * - import ... from "@phosphor-icons/*"
 *
 * Allowed:
 * - Direct imports inside packages/ui/src/components/ui/icons.tsx
 * - Imports from @indisoftpro/ui/components/ui/icons
 */

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Prohibit direct icon library imports outside of packages/ui",
      category: "Best Practices",
      recommended: true,
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename?.replaceAll("\\", "/") || "";
    const isIconsFile = filename.includes(
      "packages/ui/src/components/ui/icons.tsx",
    );
    // These package-owned adapters implement exports from the public icons barrel.
    const isIconAdapter = filename.includes(
      "packages/ui/src/components/ui/icons/",
    );

    if (isIconsFile || isIconAdapter) {
      return {};
    }

    return {
      ImportDeclaration(node) {
        const source = node.source.value;

        // Prohibited import patterns
        if (source === "lucide-react" || source === "hugeicons-react") {
          context.report({
            node,
            message: `Direct import from "${source}" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.`,
          });
        }
        if (
          source.startsWith("@hugeicons/") ||
          source.startsWith("@hugeicons-pro/")
        ) {
          context.report({
            node,
            message: `Direct import from "${source}" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.`,
          });
        }
        if (source.startsWith("@phosphor-icons/")) {
          context.report({
            node,
            message: `Direct import from "${source}" is prohibited. Import icons from "@indisoftpro/ui/components/ui/icons" instead.`,
          });
        }
      },
    };
  },
};

export default rule;
