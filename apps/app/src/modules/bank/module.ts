import type { AppModule } from "../types";

/** `/banking` is already in the sidebar, so this lane only adds the palette. */
const bank: AppModule = {
  id: "bank",
  nav: [],
  commands: [
    {
      id: "import",
      label: "Import a bank statement",
      href: "/banking",
      keywords: ["csv", "excel", "statement", "upload"],
    },
    {
      id: "match",
      label: "Match statement lines",
      href: "/banking",
      keywords: ["reconciliation", "suggestions", "confirm"],
    },
  ],
};

export default bank;
