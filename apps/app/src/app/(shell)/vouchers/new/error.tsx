"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { TriangleAlertIcon } from "@indisoftpro/ui/components/ui/icons";

export default function NewVoucherError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex flex-col items-center justify-center gap-3 p-12 text-center">
      <TriangleAlertIcon
        aria-hidden="true"
        className="size-8 text-destructive"
      />
      <h1 className="font-semibold text-lg">
        Could not start new voucher entry
      </h1>
      <p className="max-w-md text-muted-foreground text-sm">
        Nothing was saved. Try again; if it keeps failing, contact support with
        the reference below.
      </p>
      {error.digest && (
        <code className="rounded bg-muted px-2 py-1 text-xs">
          {error.digest}
        </code>
      )}
      <Button onClick={reset} size="sm" variant="secondary">
        Try Again
      </Button>
    </main>
  );
}
