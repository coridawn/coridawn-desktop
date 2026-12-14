// Disallows nesting <Surface> inside <Surface>, or placing bordered+rounded card-like boxes
// inside a <Surface> subtree (POLARIS 2.0 single-surface invariant).

const NESTED_CARD_COMPONENTS = new Set([
  "Card",
  "CardPanel",
  "FormCard",
  "Frame",
  "FramePanel",
  "RailCard",
]);

const CONTROL_EXEMPT_TAGS = new Set([
  "Button",
  "Input",
  "Textarea",
  "SelectTrigger",
  "ComboboxInput",
  "Badge",
  "Switch",
  "Checkbox",
  "Radio",
  "Skeleton",
  "Avatar",
  "Toggle",
  "input",
  "textarea",
  "select",
  "button",
]);

const BOX_BORDER_RE =
  /(?:^|[\s"'`])(?:[a-z0-9-]+:)*border(?:-(?!0\b|none\b|collapse\b|separate\b|spacing\b|b\b|t\b|l\b|r\b|x\b|y\b|s\b|e\b|dashed\b|dotted\b|solid\b)[a-zA-Z0-9_/-]+)?(?=$|[\s"'`])/;

const NON_PILL_ROUNDED_RE =
  /(?:^|[\s"'`])(?:[a-z0-9-]+:)*rounded(?:-(?!none\b|full\b)[a-zA-Z0-9_-]+)?(?=$|[\s"'`])/;

function getJsxTagName(openingEl) {
  if (!openingEl || !openingEl.name) return "";
  if (openingEl.name.type === "JSXIdentifier") return openingEl.name.name;
  if (openingEl.name.type === "JSXMemberExpression") {
    return openingEl.name.property?.name ?? "";
  }
  return "";
}

function hasTruthyAttribute(openingEl, attrName) {
  for (const attr of openingEl.attributes ?? []) {
    if (
      attr.type !== "JSXAttribute" ||
      attr.name?.type !== "JSXIdentifier" ||
      attr.name.name !== attrName
    ) {
      continue;
    }
    if (!attr.value) return true; // shorthand boolean e.g. <Section surface>
    if (
      attr.value.type === "JSXExpressionContainer" &&
      attr.value.expression?.type === "Literal"
    ) {
      return Boolean(attr.value.expression.value);
    }
    return true;
  }
  return false;
}

function extractStaticStrings(node) {
  if (!node) return "";
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral") {
    return node.quasis
      .map((q) => q.value.cooked ?? q.value.raw ?? "")
      .join(" ");
  }
  if (node.type === "JSXExpressionContainer") {
    return extractStaticStrings(node.expression);
  }
  if (node.type === "CallExpression") {
    return node.arguments.map(extractStaticStrings).filter(Boolean).join(" ");
  }
  if (node.type === "ConditionalExpression") {
    // Only combine branches separately elsewhere; skip false positives on ternaries
    return "";
  }
  return "";
}

function extractClassStrings(openingEl) {
  const classAttr = (openingEl.attributes ?? []).find(
    (a) =>
      a.type === "JSXAttribute" &&
      a.name?.type === "JSXIdentifier" &&
      a.name.name === "className",
  );
  if (!classAttr || !classAttr.value) return "";
  return extractStaticStrings(classAttr.value);
}

function isSurfaceOpener(openingEl) {
  const tag = getJsxTagName(openingEl);
  if (tag === "Surface") return true;
  if (tag === "Section" && hasTruthyAttribute(openingEl, "surface")) {
    return true;
  }
  return false;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow nested <Surface> containers or bordered+rounded sub-cards inside a <Surface> subtree",
    },
    schema: [],
    messages: {
      nestedSurface:
        "Do not nest <{{tag}}> inside another <Surface>. Use hairline dividers or whitespace within one Surface.",
      nestedCardInSurface:
        "Do not render <{{tag}}> inside a <Surface>. Keep one bordered Surface per section.",
      nestedBorderedBoxInSurface:
        "Do not render a bordered+rounded container inside a <Surface>. Use divide-y / border-t hairline separators or plain typography.",
    },
  },
  create(context) {
    /** @type {boolean[]} */
    const surfaceStack = [];

    return {
      JSXElement(node) {
        const opening = node.openingElement;
        const insideSurface = surfaceStack.some(Boolean);
        const opensSurface = isSurfaceOpener(opening);
        const tag = getJsxTagName(opening);

        if (insideSurface) {
          if (opensSurface) {
            context.report({
              node: opening,
              messageId: "nestedSurface",
              data: { tag },
            });
          } else if (NESTED_CARD_COMPONENTS.has(tag)) {
            context.report({
              node: opening,
              messageId: "nestedCardInSurface",
              data: { tag },
            });
          } else if (!CONTROL_EXEMPT_TAGS.has(tag)) {
            const cls = extractClassStrings(opening);
            if (
              cls &&
              BOX_BORDER_RE.test(cls) &&
              NON_PILL_ROUNDED_RE.test(cls)
            ) {
              context.report({
                node: opening,
                messageId: "nestedBorderedBoxInSurface",
              });
            }
          }
        }

        surfaceStack.push(opensSurface);
      },
      "JSXElement:exit"() {
        surfaceStack.pop();
      },
    };
  },
};

export default rule;
