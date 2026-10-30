/**
 * Lint rule: no-native-dialogs
 *
 * window.alert / confirm / prompt block the main thread, cannot be styled with our
 * tokens, cannot be tested, and read as a browser error to the owner. Every
 * confirmation and message goes through packages/ui instead.
 *
 * Prohibited:
 * - alert("..."), confirm("..."), prompt("...")
 * - window.alert(...), globalThis.confirm(...)
 *
 * Allowed: a property of anything other than window / globalThis / self, and any
 * locally declared binding of the same name, so `form.confirm()` and a test helper
 * named `alert` do not trip the rule.
 */

import { isGlobalIdentifier } from "./is-global-identifier.js";

const DIALOGS = new Set(["alert", "confirm", "prompt"]);
const GLOBAL_OBJECTS = new Set(["window", "globalThis", "self"]);

/** True when the callee is the browser dialog rather than a same-named member. */
function isNativeDialog(callee, scope) {
  if (callee.type === "Identifier") {
    if (!DIALOGS.has(callee.name)) return false;
    // A local or imported binding shadows the global; only the global is banned.
    return isGlobalIdentifier(scope, callee.name);
  }
  if (callee.type === "MemberExpression") {
    if (callee.computed) return false;
    const property = callee.property;
    if (property.type !== "Identifier" || !DIALOGS.has(property.name))
      return false;
    const object = callee.object;
    return object.type === "Identifier" && GLOBAL_OBJECTS.has(object.name);
  }
  return false;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Prohibit native alert, confirm and prompt dialogs",
      category: "Best Practices",
      recommended: true,
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isNativeDialog(node.callee, context.sourceCode.getScope(node)))
          return;
        const name =
          node.callee.type === "Identifier"
            ? node.callee.name
            : node.callee.property.name;
        context.report({
          node,
          message: `Native ${name}() is prohibited. Use the dialog and toast components from "@indisoftpro/ui" so the message is styled, dismissible and testable.`,
        });
      },
    };
  },
};

export default rule;
