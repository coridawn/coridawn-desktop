import type { Metadata } from "next";
import { CashflowForecastClient } from "@/components/features/cashflow-forecast-client";

export const metadata: Metadata = {
  title: "30/60/90-Day Cash Flow — Coridawn",
};

export default function CashflowPage() {
  return <CashflowForecastClient />;
}
