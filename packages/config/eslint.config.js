import { base } from "./eslint/index.js";

export default [
  ...base,
  // Rule fixtures intentionally contain the banned patterns.
  {
    files: ["eslint/__tests__/**"],
    rules: {
      "coridawn/no-raw-design-tokens": "off",
      "coridawn/no-border-with-shadow": "off",
    },
  },
];
