"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function ReportsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="Reports" error={error} reset={reset} />;
}
