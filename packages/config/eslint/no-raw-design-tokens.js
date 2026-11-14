// Bans raw hex colours and raw <button>/<input>/<table> outside packages/ui.
// Product code must use Tailwind tokens and @indisoftpro/ui components.
const HEX =
  /(^|[^&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/;
const RAW_TAGS = new Set(["button", "input", "table"]);
const ENTRY_FLOW_PATHS = [
  /(^|\/)apps\/app\/src\/modules\/transactions\/components\/entry-flow\//,
  /(^|\/)apps\/app\/src\/components\/vouchers\//,
];
const RAW_PALETTE_UTILITY =
  /(?:^|[\s"'`])(?:[^\s"'`]+:)*(?:bg|text|border|ring|outline|fill|stroke|decoration|divide|from|via|to|placeholder|caret|accent)-(?:zinc|slate|gray|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-\d{2,3}(?:\/\d{1,3})?(?=$|[\s"'`])|(?:^|[\s"'`])(?:[^\s"'`]+:)*(?:bg|text|border|ring|outline|fill|stroke|decoration|divide|from|via|to|placeholder|caret|accent)-(?:black|white)(?:\/\d{1,3})?(?=$|[\s"'`])/g;

export function isInUiPackage(filename) {
  return /(^|\/)packages\/ui\//.test(String(filename).replaceAll("\\", "/"));
}

function findHex(text) {
  const m = HEX.exec(text);
  return m ? m[0].slice(m[1].length) : null;
}

function isEntryFlowFile(filename) {
  const normalized = String(filename).replaceAll("\\", "/");
  return ENTRY_FLOW_PATHS.some((path) => path.test(normalized));
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow raw hex colours, entry-flow palette utilities, and raw button/input/table elements outside packages/ui",
    },
    schema: [],
    messages: {
      noHex:
        "Raw hex colour '{{color}}'. Use a design token from @indisoftpro/ui instead.",
      noRawElement:
        "Raw <{{tag}}> outside packages/ui. Use the @indisoftpro/ui component instead.",
      noRawPalette:
        "Raw palette utility '{{utility}}' in the voucher-entry flow. Use a semantic token from globals.css.",
    },
  },
  create(context) {
    if (isInUiPackage(context.filename)) return {};
    const check = (node, text) => {
      if (typeof text !== "string") return;
      const color = findHex(text);
      if (color) context.report({ node, messageId: "noHex", data: { color } });
      if (isEntryFlowFile(context.filename)) {
        for (const match of text.matchAll(RAW_PALETTE_UTILITY)) {
          const utility = match[0].trim();
          context.report({
            node,
            messageId: "noRawPalette",
            data: { utility },
          });
        }
      }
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
