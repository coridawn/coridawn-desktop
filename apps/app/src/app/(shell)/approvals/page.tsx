import type { Metadata } from "next";
import { ApprovalsInboxClient } from "@/components/features/approvals-inbox-client";

export const metadata: Metadata = {
  title: "Approvals & Maker-Checker — Coridawn",
};

export default function ApprovalsPage() {
  return <ApprovalsInboxClient />;
}
