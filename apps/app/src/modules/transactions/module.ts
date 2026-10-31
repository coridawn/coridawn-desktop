import { FileTextIcon } from "@indisoftpro/ui/components/ui/icons";
import { ENTRY_FLOWS } from "@indisoftpro/services/transactions/flows";
import type { AppModule } from "../types";

const transactions: AppModule = {
  id: "transactions",
  nav: [
    {
      href: "/vouchers",
      label: "Entries",
      icon: FileTextIcon,
      description:
        "Every sale, purchase, receipt and payment you have recorded.",
    },
  ],
  commands: ENTRY_FLOWS.map((flow) => ({
    id: flow.id,
    label: flow.label,
    href: `/vouchers/new?flow=${flow.id}`,
    keywords: [flow.noun, flow.voucherType, "entry", "add"],
  })),
};

export default transactions;
