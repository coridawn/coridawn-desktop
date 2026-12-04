import { base } from "@coridawn/config/eslint";

export default [
  ...base,
  {
    rules: {
      "coridawn/no-js-number-money": "error",
    },
  },
];
