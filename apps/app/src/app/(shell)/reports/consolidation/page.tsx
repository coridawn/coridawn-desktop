import type { Metadata } from "next";
import { ConsolidationClient } from "@/components/features/consolidation-client";

export const metadata: Metadata = {
  title: "Multi-Entity Consolidation — Coridawn",
};

export default function ConsolidationPage() {
  return <ConsolidationClient />;
}
