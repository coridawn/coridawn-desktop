import type { Metadata } from "next";
import { FixedAssetsClient } from "@/components/features/fixed-assets-client";

export const metadata: Metadata = {
  title: "Fixed Assets Register — Coridawn",
};

export default function FixedAssetsPage() {
  return <FixedAssetsClient />;
}
