"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function ItemsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="Items" error={error} reset={reset} />;
}
