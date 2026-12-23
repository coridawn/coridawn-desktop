import type { Metadata } from "next";
import { ManufacturingClient } from "@/components/features/manufacturing-client";

export const metadata: Metadata = {
  title: "Manufacturing BOM — Coridawn",
};

export default function ManufacturingPage() {
  return <ManufacturingClient />;
}
