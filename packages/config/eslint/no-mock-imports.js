/**
 * Lint rule: no-mock-imports
 *
 * Product routes must render real data with real empty, loading and error states.
 * A hardcoded fixture makes a screen look finished while nothing behind it works,
 * so importing one from app or component code is an error.
 *
 * Prohibited inside apps/*\/src/{app,components}/** (except the /dev/ showcase):
 * - import ... from "@/lib/mock"
 * - import ... from "./mocks/invoices"
 * - const data = await import("@/lib/mock")
 *
 * Allowed: fixtures under __tests__, __fixtures__, *.test.ts, *.spec.ts and the
 * /dev/ route, which exists to demo components rather than ship a product screen.
 */

const MOCK_SEGMENT =
  /(?:^|\/)(?:mock|mocks|mock-data|mockdata|fixtures?)(?:$|\/)/;

/** True when the file is a shipped product route or a component it renders. */
function isProductRoute(filename) {
  const path = filename.replaceAll("\\", "/");
  if (!path.includes("/apps/")) return false;
  if (!/\/src\/(?:app|components)\//.test(path)) return false;
  if (path.includes("/dev/")) return false;
  return !/(?:\.test\.|\.spec\.|__tests__\/|__fixtures__\/)/.test(path);
}

function mockSpecifier(source) {
  if (typeof source !== "string") return false;
  return MOCK_SEGMENT.test(source);
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Prohibit mock or fixture data imports in product routes",
      category: "Best Practices",
      recommended: true,
    },
    schema: [],
  },
  create(context) {
    if (!isProductRoute(context.filename ?? "")) return {};

    const report = (node, source) =>
      context.report({
        node,
        message: `Product route imports mock data from "${source}". Load real data and render empty, loading and error states instead.`,
      });

    return {
      ImportDeclaration(node) {
        if (mockSpecifier(node.source.value)) report(node, node.source.value);
      },
      ExportNamedDeclaration(node) {
        if (node.source && mockSpecifier(node.source.value)) {
          report(node, node.source.value);
        }
      },
      ExportAllDeclaration(node) {
        if (mockSpecifier(node.source.value)) report(node, node.source.value);
      },
      CallExpression(node) {
        const isImport = node.callee.type === "Import";
        const isRequire =
          node.callee.type === "Identifier" && node.callee.name === "require";
        if (!isImport && !isRequire) return;
        const [first] = node.arguments;
        if (first?.type === "Literal" && mockSpecifier(first.value)) {
          report(node, first.value);
        }
      },
    };
  },
};

export default rule;
