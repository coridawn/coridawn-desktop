/**
 * Lint rule: no-console-in-product
 *
 * `console.log` in shipped UI leaks internals to the browser console and survives
 * into production builds. Server routes and CLI entrypoints are a different matter:
 * their stdout and stderr are the log, so they are exempt.
 *
 * Prohibited: any `console.*` in apps/*\/src/** and packages/ui/**.
 *
 * Allowed: tests, the /dev/ component showcase, `apps/*\/src/app/**\/api/**` route
 * handlers, and everything outside those two trees (packages/db CLI scripts, etc).
 */

import { isGlobalIdentifier } from "./is-global-identifier.js";

function inScope(filename) {
  const path = filename.replaceAll("\\", "/");
  if (!/\/(?:apps\/[^/]+\/src|packages\/ui)\//.test(path)) return false;
  if (/(?:\.test\.|\.spec\.|__tests__\/|__fixtures__\/)/.test(path))
    return false;
  if (path.includes("/dev/")) return false;
  return !/\/app\/.*\/api\//.test(path);
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Prohibit console statements in product UI code",
      category: "Best Practices",
      recommended: true,
    },
    schema: [],
  },
  create(context) {
    if (!inScope(context.filename ?? "")) return {};

    return {
      MemberExpression(node) {
        if (node.object.type !== "Identifier" || node.object.name !== "console")
          return;
        const property = node.property;
        let method = null;
        if (property.type === "Identifier") method = property.name;
        else if (property.type === "Literal") method = String(property.value);
        if (method === null) return;
        if (!isGlobalIdentifier(context.sourceCode.getScope(node), "console"))
          return;

        context.report({
          node,
          message: `console.${method}() must not ship in product code. Surface the state in the UI, or log it from a server route.`,
        });
      },
    };
  },
};

export default rule;
