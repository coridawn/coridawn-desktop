import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { Gallery } from "./gallery";

export const metadata: Metadata = {
  title: "UI gallery (dev)",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

export default function DevUiPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  ) {
    notFound();
  }
  return (
    <AppFrame>
      <Gallery />
    </AppFrame>
  );
}
