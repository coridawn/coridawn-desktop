import type { Metadata } from "next";
import { ThreeWayMatchClient } from "@/components/features/three-way-match-client";

export const metadata: Metadata = {
  title: "3-Way Match — Coridawn",
};

export default function ThreeWayMatchPage() {
  return <ThreeWayMatchClient />;
}
