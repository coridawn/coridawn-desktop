"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function AccountingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteSegmentError title="Accounting" error={error} reset={reset} />;
}
