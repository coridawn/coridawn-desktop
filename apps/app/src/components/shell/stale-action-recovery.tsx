"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { RefreshCwIcon, XIcon } from "@coridawn/ui/components/ui/icons";

function isStaleDeploymentError(reason: unknown): boolean {
  const msg =
    reason instanceof Error
      ? reason.message
      : typeof reason === "string"
        ? reason
        : "";
  return (
    /Failed to find Server Action/i.test(msg) ||
    /ChunkLoadError/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg)
  );
}

/**
 * Displays a calm, non-intrusive refresh prompt when the browser holds an older
 * deployment bundle whose Next.js Server Action hashes no longer match the live release.
 */
export function StaleActionRecovery() {
  const [staleDetected, setStaleDetected] = React.useState(false);

  React.useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (
        isStaleDeploymentError(event.error) ||
        isStaleDeploymentError(event.message)
      ) {
        setStaleDetected(true);
      }
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStaleDeploymentError(event.reason)) {
        setStaleDetected(true);
      }
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  if (!staleDetected) return null;

  return (
    <div
      role="status"
      data-testid="stale-deployment-banner"
      className="fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-3 rounded-xl bg-card px-4 py-3 text-sm text-foreground shadow-popover print:hidden"
    >
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">New update available</p>
        <p className="text-xs text-muted-foreground">
          Refresh the page to load the latest deployment.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={() => window.location.reload()}
          className="gap-1.5"
        >
          <RefreshCwIcon className="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </Button>
        <Button
          type="button"
          size="icon"
          variant="tertiary"
          aria-label="Dismiss update notice"
          onClick={() => setStaleDetected(false)}
        >
          <XIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
