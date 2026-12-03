import { base } from "./eslint/index.js";

export default [
  ...base,
  // Rule fixtures intentionally contain the banned patterns.
  {
    files: ["eslint/__tests__/**"],
    rules: {
      "indisoftpro/no-raw-design-tokens": "off",
      "indisoftpro/no-border-with-shadow": "off",
    },
  },
];
