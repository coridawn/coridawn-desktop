import { base } from "@coridawn/config/eslint";

// Identicon colours are part of the image algorithm (GitHub's own palette),
// not UI design tokens, so the raw-hex rule does not apply here.
export default [
  ...base,
  { files: ["src/**"], rules: { "coridawn/no-raw-design-tokens": "off" } },
];
