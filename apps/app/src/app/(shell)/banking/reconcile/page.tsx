import type { Metadata } from "next";
import { BankReconcileClient } from "@/components/features/bank-reconcile-client";

export const metadata: Metadata = {
  title: "Bank Reconciliation — Coridawn",
};

export default function BankReconcilePage() {
  return <BankReconcileClient />;
}
