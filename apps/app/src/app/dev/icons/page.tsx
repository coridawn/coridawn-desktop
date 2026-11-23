import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IconContactSheet } from "./contact-sheet";

export const metadata: Metadata = {
  title: "Icon contact sheet (dev)",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

export default function DevIconsPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  ) {
    notFound();
  }

  return <IconContactSheet />;
}
