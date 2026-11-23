"use client";

import { RouteSegmentError } from "@/components/patterns/route-segment-states";

export default function AccountsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteSegmentError title="Chart of Accounts" error={error} reset={reset} />
  );
}
