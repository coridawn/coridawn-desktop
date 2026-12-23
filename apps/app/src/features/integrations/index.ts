import type { ConnectorDirection, ConnectorKind } from "@coridawn/connectors";

export interface IntegrationDescriptor {
  kind: ConnectorKind;
  backlogId: string;
  title: string;
  description: string;
  supportedDirections: readonly ConnectorDirection[];
  stage: "foundation_ready" | "planned";
  draftOnly: true;
}

/**
 * Lane E integration registry ready for Lane C UI shell consumption.
 */
export const INTEGRATION_CATALOG: readonly IntegrationDescriptor[] = [
  {
    kind: "tally_prime",
    backlogId: "P9-01",
    title: "TallyPrime Bidirectional Sync",
    description:
      "Two-way Pull/Push sync via native local Tally XML in the desktop app or Coridawn-Bridge.exe on web, with exact Trial Balance & stock parity checks.",
    supportedDirections: ["pull", "push", "bidirectional"],
    stage: "foundation_ready",
    draftOnly: true,
  },
  {
    kind: "whatsapp_cloud",
    backlogId: "P9-03",
    title: "Meta WhatsApp Business Cloud API",
    description:
      "GST invoice PDF delivery with Cashfree UPI payment links, payment/MSME reminders, and Forward-to-WhatsApp draft bill intake.",
    supportedDirections: ["pull", "push", "bidirectional"],
    stage: "foundation_ready",
    draftOnly: true,
  },
  {
    kind: "meta_commerce",
    backlogId: "P9-04",
    title: "Facebook & Instagram Commerce + Ads",
    description:
      "Auto-draft sales orders from Meta Shop/Messenger and ingest Meta Ads invoices tagged to Marketing Cost Centres.",
    supportedDirections: ["pull", "push"],
    stage: "planned",
    draftOnly: true,
  },
  {
    kind: "slack",
    backlogId: "P9-05",
    title: "Slack / Teams / Telegram Approvals",
    description:
      "One-click Maker-Checker approval cards, daily P&L digests, and budget-breach alerts.",
    supportedDirections: ["pull", "push"],
    stage: "planned",
    draftOnly: true,
  },
  {
    kind: "shopify",
    backlogId: "P9-06",
    title: "Shopify, WooCommerce & ONDC",
    description:
      "Marketplace order & settlement reconciliation drafts with TCS and fee splits.",
    supportedDirections: ["pull", "push"],
    stage: "planned",
    draftOnly: true,
  },
] as const;
