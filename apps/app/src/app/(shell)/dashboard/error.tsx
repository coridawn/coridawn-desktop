"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="Dashboard" error={error} reset={reset} />;
}
