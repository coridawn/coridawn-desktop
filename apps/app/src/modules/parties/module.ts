import type { AppModule } from "../types";

/** `/parties` is already in the sidebar, so this lane only adds the palette. */
const parties: AppModule = {
  id: "parties",
  nav: [],
  commands: [
    {
      id: "customers",
      label: "Customers",
      href: "/parties?side=debtor",
      keywords: ["debtors", "receivable", "party"],
    },
    {
      id: "suppliers",
      label: "Suppliers",
      href: "/parties?side=creditor",
      keywords: ["creditors", "payable", "party"],
    },
    {
      id: "receivables",
      label: "Receivables ageing",
      href: "/reports/receivables",
      keywords: ["report", "overdue", "ageing"],
    },
  ],
};

export default parties;
