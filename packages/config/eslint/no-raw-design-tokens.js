// Bans raw hex colours and raw <button>/<input>/<table> outside packages/ui.
// Product code must use Tailwind tokens and @indisoftpro/ui components.
const HEX =
  /(^|[^&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/;
const RAW_TAGS = new Set(["button", "input", "table"]);

export function isInUiPackage(filename) {
  return /(^|\/)packages\/ui\//.test(String(filename).replaceAll("\\", "/"));
}

function findHex(text) {
  const m = HEX.exec(text);
  return m ? m[0].slice(m[1].length) : null;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow raw hex colours and raw button/input/table elements outside packages/ui",
    },
    schema: [],
    messages: {
      noHex:
        "Raw hex colour '{{color}}'. Use a design token from @indisoftpro/ui instead.",
      noRawElement:
        "Raw <{{tag}}> outside packages/ui. Use the @indisoftpro/ui component instead.",
    },
  },
  create(context) {
    if (isInUiPackage(context.filename)) return {};
    const check = (node, text) => {
      if (typeof text !== "string") return;
      const color = findHex(text);
      if (color) context.report({ node, messageId: "noHex", data: { color } });
    };
    return {
      Literal(node) {
        check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
      JSXText(node) {
        check(node, node.value);
      },
      JSXOpeningElement(node) {
        if (
          node.name.type === "JSXIdentifier" &&
          RAW_TAGS.has(node.name.name)
        ) {
          context.report({
            node,
            messageId: "noRawElement",
            data: { tag: node.name.name },
          });
        }
      },
      CallExpression(node) {
        const [first] = node.arguments;
        if (
          node.callee.type === "MemberExpression" &&
          node.callee.property.type === "Identifier" &&
          node.callee.property.name === "createElement" &&
          first?.type === "Literal" &&
          RAW_TAGS.has(first.value)
        ) {
          context.report({
            node,
            messageId: "noRawElement",
            data: { tag: first.value },
          });
        }
      },
    };
  },
};

export default rule;
