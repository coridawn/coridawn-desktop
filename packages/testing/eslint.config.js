import { base } from "@coridawn/config/eslint";

export default [
  ...base,
  {
    files: ["src/**/*.ts"],
    rules: {
      "coridawn/no-js-number-money": "error",
    },
  },
];
