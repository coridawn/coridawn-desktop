import { base } from "@indisoftpro/config/eslint";

export default [
  ...base,
  {
    files: ["src/**/*.ts"],
    rules: {
      "indisoftpro/no-js-number-money": "error",
    },
  },
];
