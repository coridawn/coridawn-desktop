"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function GstError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="GST" error={error} reset={reset} />;
}
