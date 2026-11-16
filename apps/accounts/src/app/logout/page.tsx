import type { Metadata } from "next";
import { LogoutClient } from "./logout-client";

export const metadata: Metadata = {
  title: "Signing out — Indisoftpro",
};

export default function LogoutPage() {
  return <LogoutClient />;
}
