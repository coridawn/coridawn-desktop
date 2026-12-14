"use client";

import { Button } from "@coridawn/ui/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoBanner } from "@/components/patterns/info-banner";
import { deleteDemoCompany } from "./actions";

/**
 * Shown only for the synthetic company from `pnpm seed:demo`. Deletion asks
 * twice, because it removes every voucher in that company.
 */
export function DemoBanner() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    const result = await deleteDemoCompany();
    setBusy(false);
    if (result.ok) {
      router.refresh();
      return;
    }
    setConfirming(false);
    setError(result.error);
  };

  return (
    <InfoBanner
      action={
        confirming ? (
          <span className="flex shrink-0 items-center gap-2">
            <Button
              disabled={busy}
              onClick={remove}
              size="sm"
              variant="primary"
              tone="critical"
              loading={busy}
            >
              Confirm delete
            </Button>
            <Button
              disabled={busy}
              onClick={() => setConfirming(false)}
              size="sm"
              variant="tertiary"
            >
              Cancel
            </Button>
          </span>
        ) : (
          <Button
            className="shrink-0"
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            size="sm"
            variant="secondary"
          >
            Delete demo company
          </Button>
        )
      }
    >
      Demo company — synthetic data for evaluation, not a real business.
      {error && <span className="ms-2 text-destructive">{error}</span>}
    </InfoBanner>
  );
}
