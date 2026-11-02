"use client";

import { useState, useTransition } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import type { GateResult } from "@/lib/tenant-gate";
import {
  setHostedAiConsentAction,
  type AiSettingsData,
} from "@/app/(shell)/settings/[[...section]]/actions";

export function AiSettings({
  initial,
}: {
  initial: GateResult<AiSettingsData>;
}) {
  const [pending, startTransition] = useTransition();
  const [config, setConfig] = useState(initial.ok ? initial.data.config : null);
  const [error, setError] = useState(initial.ok ? null : initial.error);
  const canManage = initial.ok && initial.data.canManage;

  function updateConsent(enabled: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setHostedAiConsentAction({ enabled });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfig(result.data);
    });
  }

  if (!initial.ok || !config) {
    return (
      <p className="text-sm text-destructive" role="alert">
        {error ?? "AI settings are unavailable."}
      </p>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-semibold text-lg">Hosted AI</h2>
        <p className="text-muted-foreground text-sm">
          When enabled, questions may be sent to the configured hosted model.
          Book figures are still calculated from your company records.
        </p>
      </div>
      <Card className="py-0">
        <CardPanel className="flex flex-col items-start gap-3 p-4">
          <p className="text-sm">
            {config.hostedEnabled && !initial.data.providerConfigured
              ? "Owner consent is saved, but the hosted provider is not configured. The assistant continues with built-in rules."
              : config.hostedEnabled
                ? `Enabled by the owner. ${config.hostedDailyDate === initial.data.todayIndia ? config.hostedDailyCount : 0} of ${config.hostedDailyCap} hosted requests used today.`
                : "Disabled. The assistant uses built-in rules and does not call the hosted model."}
          </p>
          <p className="text-muted-foreground text-xs">
            The hosted request limit resets at midnight India Standard Time.
          </p>
          {canManage ? (
            <Button
              disabled={pending}
              onClick={() => updateConsent(!config.hostedEnabled)}
              variant={config.hostedEnabled ? "outline" : "default"}
            >
              {pending
                ? "Saving…"
                : config.hostedEnabled
                  ? "Revoke hosted AI consent"
                  : "Enable hosted AI"}
            </Button>
          ) : (
            <p className="text-muted-foreground text-sm">
              Only the company owner can change hosted AI consent.
            </p>
          )}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </CardPanel>
      </Card>
    </section>
  );
}
