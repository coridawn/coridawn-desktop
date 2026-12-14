// Disallows combining a box border (`border`, `border-border`, etc.) with a `shadow-*` utility
// on the same element. Polaris elevation shadows already include a crisp edge ring.

const NON_NONE_SHADOW =
  /(?:^|[\s"'`])(?:[a-z0-9-]+:)*shadow-(?!none\b)[a-zA-Z0-9_-]+(?=$|[\s"'`])/;

const BOX_BORDER =
  /(?:^|[\s"'`])(?:[a-z0-9-]+:)*border(?:-(?:[1-9][0-9]*|\[[^\]]+\]))?(?=$|[\s"'`])/;

const SHADOWED_PRIMITIVES = new Set([
  "Card",
  "CardFrame",
  "FramePanel",
  "PopoverContent",
  "PopoverPopup",
  "DialogPopup",
  "DialogContent",
  "SelectPopup",
  "SelectContent",
  "ComboboxPopup",
  "AlertDialogPopup",
]);

function extractStaticText(node) {
  if (!node) return "";
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("");
  }
  return "";
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow combining border utilities with shadow utilities on the same element",
    },
    schema: [],
    messages: {
      noBorderWithShadow:
        "Do not combine a border with a shadow on the same element. Remove the border or use shadow-none.",
    },
  },
  create(context) {
    const checkText = (node, text) => {
      if (!text) return;
      if (NON_NONE_SHADOW.test(text) && BOX_BORDER.test(text)) {
        context.report({ node, messageId: "noBorderWithShadow" });
      }
    };

    return {
      Literal(node) {
        if (typeof node.value === "string") {
          checkText(node, node.value);
        }
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0) {
          checkText(
            node,
            node.quasis.map((q) => q.value.cooked ?? q.value.raw).join(""),
          );
        } else {
          // Check combined static quasis when not obviously inside mutually-exclusive ternary branches
          const staticParts = node.quasis
            .map((q) => q.value.cooked ?? q.value.raw)
            .join(" ");
          checkText(node, staticParts);
        }
      },
      CallExpression(node) {
        const calleeName =
          node.callee.type === "Identifier" ? node.callee.name : null;
        if (calleeName !== "cn" && calleeName !== "cva") return;
        const args =
          calleeName === "cva" ? node.arguments.slice(0, 1) : node.arguments;
        const combined = args.map(extractStaticText).filter(Boolean).join(" ");
        checkText(node, combined);
      },
      JSXOpeningElement(node) {
        if (
          node.name.type !== "JSXIdentifier" ||
          !SHADOWED_PRIMITIVES.has(node.name.name)
        ) {
          return;
        }
        const classAttr = node.attributes.find(
          (a) =>
            a.type === "JSXAttribute" &&
            a.name.type === "JSXIdentifier" &&
            a.name.name === "className",
        );
        if (!classAttr || !classAttr.value) return;
        let clsText = "";
        if (classAttr.value.type === "Literal") {
          clsText = extractStaticText(classAttr.value);
        } else if (classAttr.value.type === "JSXExpressionContainer") {
          const expr = classAttr.value.expression;
          if (expr.type === "Literal" || expr.type === "TemplateLiteral") {
            clsText = extractStaticText(expr);
          } else if (
            expr.type === "CallExpression" &&
            expr.callee.type === "Identifier" &&
            expr.callee.name === "cn"
          ) {
            clsText = expr.arguments
              .map(extractStaticText)
              .filter(Boolean)
              .join(" ");
          }
        }
        if (
          clsText &&
          BOX_BORDER.test(clsText) &&
          !/\bshadow-none\b/.test(clsText)
        ) {
          context.report({ node: classAttr, messageId: "noBorderWithShadow" });
        }
      },
    };
  },
};

export default rule;
