"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function PartiesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="Parties" error={error} reset={reset} />;
}
