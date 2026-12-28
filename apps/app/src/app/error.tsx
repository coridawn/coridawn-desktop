"use client";

import { useState } from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Code } from "@coridawn/ui/components/ui/code";
import {
  CheckIcon,
  CopyIcon,
  TriangleAlertIcon,
} from "@coridawn/ui/components/ui/icons";
import { Illustration } from "@coridawn/ui/components/ui/illustration";

export default function AppRootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const requestId = error.digest ?? "unknown";

  const copyDetails = async () => {
    const safeMsg =
      /failed query:|select\s+.*from|params:|postgres|drizzle|relation\s+"/i.test(
        error.message ?? "",
      )
        ? "Internal query error (details redacted)"
        : (error.message ?? "Unexpected error");
    const details = `Error: ${safeMsg}\nRequest ID: ${requestId}\nDigest: ${error.digest ?? "none"}`;
    try {
      await navigator.clipboard.writeText(details);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard failures in non-secure contexts
    }
  };

  return (
    <main className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <Illustration
        name="system-error"
        size="md"
        fallback={
          <TriangleAlertIcon
            aria-hidden="true"
            className="size-10 text-destructive"
          />
        }
      />
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        An unexpected error occurred. Nothing in your books was modified. You
        can reload the page or copy the details to share with support.
      </p>
      {requestId && (
        <div className="flex items-center gap-2 rounded bg-muted px-3 py-1.5 text-muted-foreground text-xs">
          <span>Request ID:</span>
          <Code>{requestId}</Code>
        </div>
      )}
      <div className="mt-2 flex items-center gap-3">
        <Button onClick={reset} size="sm">
          Try again
        </Button>
        <Button onClick={copyDetails} size="sm" variant="secondary">
          {copied ? (
            <>
              <CheckIcon aria-hidden="true" className="mr-1.5 size-4" />
              Copied
            </>
          ) : (
            <>
              <CopyIcon aria-hidden="true" className="mr-1.5 size-4" />
              Copy details
            </>
          )}
        </Button>
      </div>
    </main>
  );
}
