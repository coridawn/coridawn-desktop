"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function BankingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="Banking" error={error} reset={reset} />;
}
