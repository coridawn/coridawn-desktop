import { BoxesIcon } from "@indisoftpro/ui/components/ui/icons";
import type { AppModule } from "../types";

/** `/items` is already in the sidebar, so this lane adds the stock screen and the palette. */
const stock: AppModule = {
  id: "stock",
  nav: [
    {
      href: "/stock",
      label: "Stock",
      icon: BoxesIcon,
      description:
        "Levels by godown, valuation and the count and transfer desk.",
    },
  ],
  commands: [
    {
      id: "items",
      label: "Items",
      href: "/items",
      keywords: ["product", "sku", "hsn", "master"],
    },
    {
      id: "stock",
      label: "Stock overview",
      href: "/stock",
      keywords: ["levels", "godown", "valuation", "low stock"],
    },
    {
      id: "count",
      label: "Count stock",
      href: "/stock",
      keywords: ["physical", "variance", "audit"],
    },
    {
      id: "transfer",
      label: "Transfer stock",
      href: "/stock",
      keywords: ["godown", "move", "shift"],
    },
    {
      id: "stock-summary",
      label: "Stock summary report",
      href: "/reports/stock-summary",
      keywords: ["report", "value"],
    },
  ],
};

export default stock;
