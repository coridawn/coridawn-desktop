/**
 * Lint rule: no-js-number-money (Invariant I19 / Money Law)
 *
 * Forbids JS number coercions and float rounding (`parseFloat`, `Number()`,
 * `.toFixed()`, `Math.round()`) in money-handling packages so amounts, rates,
 * quantities, and ratios stay in `decimal.js` (precision 40, ROUND_HALF_UP).
 *
 * Scope:
 * - packages/kernel/src/**
 * - packages/tax/src/**
 * - packages/services/src/{stock,billwise,cpc,charges,transactions,gst,procurement,sales-order}/**
 * - packages/testing/src/**
 *
 * Excludes test files and audit fixtures.
 */

function isGlobalBuiltin(scope, name) {
  for (let current = scope; current; current = current.upper) {
    if (
      current.variables.some(
        (variable) => variable.name === name && variable.defs.length > 0,
      )
    ) {
      return false;
    }
  }
  return true;
}

const MONEY_PATH_RE =
  /(?:^|\/)packages\/(?:kernel\/src|tax\/src|testing\/src|services\/src\/(?:stock|billwise|cpc|charges|transactions|gst|procurement|sales-order))\//;

function inScope(filename) {
  const path = filename.replaceAll("\\", "/");
  if (!MONEY_PATH_RE.test(path)) return false;
  return !/(?:\.test\.|\.spec\.|__tests__\/|test\/audit\/|__fixtures__\/)/.test(
    path,
  );
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid parseFloat, Number(), toFixed(), and Math.round() in money-handling packages",
      category: "Best Practices",
      recommended: true,
    },
    messages: {
      noJsNumberCoercion:
        "Money Law (I19): Avoid `{{fn}}()` in money paths. Keep values as decimal strings and use `Decimal` (precision 40, ROUND_HALF_UP).",
      noToFixed:
        "Money Law (I19): Avoid `.toFixed()` in money paths. Use explicit `.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP)` / Decimal formatting helpers.",
      noMathRound:
        "Money Law (I19): Avoid `Math.round()` in money paths. Use `Decimal#toDecimalPlaces(dp, Decimal.ROUND_HALF_UP)`.",
    },
    schema: [],
  },
  create(context) {
    if (!inScope(context.filename ?? "")) return {};

    return {
      CallExpression(node) {
        const callee = node.callee;

        if (callee.type === "Identifier") {
          if (callee.name !== "parseFloat" && callee.name !== "Number") return;
          if (!isGlobalBuiltin(context.sourceCode.getScope(node), callee.name))
            return;
          context.report({
            node,
            messageId: "noJsNumberCoercion",
            data: { fn: callee.name },
          });
          return;
        }

        if (callee.type === "MemberExpression" && !callee.computed) {
          const propName =
            callee.property.type === "Identifier" ? callee.property.name : null;
          if (!propName) return;

          if (propName === "toFixed") {
            context.report({ node, messageId: "noToFixed" });
            return;
          }

          if (
            callee.object.type === "Identifier" &&
            callee.object.name === "Math" &&
            propName === "round" &&
            isGlobalBuiltin(context.sourceCode.getScope(node), "Math")
          ) {
            context.report({ node, messageId: "noMathRound" });
            return;
          }

          if (
            callee.object.type === "Identifier" &&
            callee.object.name === "Number" &&
            propName === "parseFloat" &&
            isGlobalBuiltin(context.sourceCode.getScope(node), "Number")
          ) {
            context.report({
              node,
              messageId: "noJsNumberCoercion",
              data: { fn: "Number.parseFloat" },
            });
          }
        }
      },
    };
  },
};

export default rule;
