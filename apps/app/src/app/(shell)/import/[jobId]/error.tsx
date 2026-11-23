"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { TriangleAlertIcon } from "@indisoftpro/ui/components/ui/icons";

export default function ImportError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex flex-col items-center gap-3 p-10 text-center">
      <TriangleAlertIcon
        aria-hidden="true"
        className="size-6 text-destructive"
      />
      <h1 className="font-semibold text-lg">
        The import centre could not load
      </h1>
      <p className="max-w-md text-muted-foreground text-sm">
        Nothing was changed in your books. Reload this page to try again; if it
        keeps failing, send support the reference below.
      </p>
      {error.digest && <code className="text-xs">{error.digest}</code>}
      <Button onClick={reset} size="sm" variant="secondary">
        Reload
      </Button>
    </main>
  );
}
