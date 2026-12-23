import type { Metadata } from "next";
import { IntegrationsHubClient } from "@/components/features/integrations-hub-client";
import { INTEGRATION_CATALOG } from "@/features/integrations";

export const metadata: Metadata = {
  title: "Integrations & Tally Sync — Coridawn",
};

export default function IntegrationsPage() {
  return <IntegrationsHubClient catalog={[...INTEGRATION_CATALOG]} />;
}
