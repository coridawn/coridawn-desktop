// Flags raw Tailwind palette utilities and arbitrary px/rem utility values in UI components.
// Configured as "warn" during Waves 0-3 and promoted to "error" in Wave 4.

const UI_COMPONENT_PATH =
  /(^|\/)(?:packages\/ui\/src\/components|apps\/[^/]+\/src\/components)\//;

const RAW_PALETTE_UTILITY =
  /(?:^|[\s"'`])(?:[^\s"'`]+:)*(?:bg|text|border|ring|outline|fill|stroke|decoration|divide|from|via|to|placeholder|caret|accent)-(?:zinc|slate|gray|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-\d{2,3}(?:\/\d{1,3})?(?=$|[\s"'`])|(?:^|[\s"'`])(?:[^\s"'`]+:)*(?:bg|text|border|ring|outline|fill|stroke|decoration|divide|from|via|to|placeholder|caret|accent)-(?:black|white)(?:\/\d{1,3})?(?=$|[\s"'`])/g;

const ARBITRARY_UI_VALUE =
  /(?:^|[\s"'`])(?:[^\s"'`]+:)*(?:h|min-h|max-h|w|min-w|max-w|size|rounded|text|ring|translate-x|translate-y|p|px|py|ps|pe|pt|pb|gap)-\[(?!inherit\])[^\]]+\](?=$|[\s"'`])/g;

function isUiComponentFile(filename) {
  const normalized = String(filename).replaceAll("\\", "/");
  return UI_COMPONENT_PATH.test(normalized);
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow raw Tailwind palette classes and arbitrary bracket dimensions in UI components",
    },
    schema: [],
    messages: {
      noRawPalette:
        "Raw palette utility '{{utility}}' in UI component. Use semantic tokens from globals.css.",
      noArbitraryValue:
        "Arbitrary utility '{{utility}}' in UI component. Use semantic tokens from globals.css.",
    },
  },
  create(context) {
    if (!isUiComponentFile(context.filename)) return {};

    const check = (node, text) => {
      if (typeof text !== "string") return;
      for (const match of text.matchAll(RAW_PALETTE_UTILITY)) {
        const utility = match[0].trim();
        context.report({
          node,
          messageId: "noRawPalette",
          data: { utility },
        });
      }
      for (const match of text.matchAll(ARBITRARY_UI_VALUE)) {
        const utility = match[0].trim();
        context.report({
          node,
          messageId: "noArbitraryValue",
          data: { utility },
        });
      }
    };

    return {
      Literal(node) {
        check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};

export default rule;
