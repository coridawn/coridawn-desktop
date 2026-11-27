"use client";

import { useEffect, useState, useTransition } from "react";
import type {
  AssistLevel,
  UserAssistPrefDto,
  WorkScorePayloadDto,
  WorkScorePrefDto,
} from "@indisoftpro/contracts";
import { Button } from "@indisoftpro/ui/components/ui/button";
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
  const palEnabled = process.env.NEXT_PUBLIC_SIDEKICK_PAL_ENABLED === "true";
  const [palPref, setPalPref] = useState<UserAssistPrefDto>({
    assistLevel: "quiet",
    mutedKeys: [],
    updatedAt: null,
  });
  const [palSaving, setPalSaving] = useState(false);
  const [scorePref, setScorePref] = useState<WorkScorePrefDto>({
    showXpUi: true,
    pulseOptIn: false,
    updatedAt: null,
  });
  const [scoreSaving, setScoreSaving] = useState(false);
  const canManage = initial.ok && initial.data.canManage;

  useEffect(() => {
    if (palEnabled) {
      fetch("/api/assistant/pal", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { pref?: UserAssistPrefDto } | null) => {
          if (data?.pref) setPalPref(data.pref);
        })
        .catch(() => {});
    }
    fetch("/api/work/score", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: WorkScorePayloadDto | null) => {
        if (data?.pref) setScorePref(data.pref);
      })
      .catch(() => {});
  }, [palEnabled]);

  async function saveScorePref(patch: {
    showXpUi?: boolean;
    pulseOptIn?: boolean;
  }) {
    setScoreSaving(true);
    try {
      const res = await fetch("/api/work/score", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { pref?: WorkScorePrefDto };
        if (data.pref) {
          setScorePref(data.pref);
          window.dispatchEvent(new CustomEvent("indisoftpro:work-score-updated"));
        }
      }
    } finally {
      setScoreSaving(false);
    }
  }

  async function savePalPref(patch: {
    assistLevel?: AssistLevel;
    resetMuted?: boolean;
  }) {
    setPalSaving(true);
    try {
      const res = await fetch("/api/assistant/pal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { pref?: UserAssistPrefDto };
        if (data.pref) {
          setPalPref(data.pref);
          window.dispatchEvent(
            new CustomEvent("indisoftpro:pal-pref-updated", {
              detail: data.pref,
            }),
          );
        }
      }
    } finally {
      setPalSaving(false);
    }
  }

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
      <section className="rounded-lg border bg-card p-4 flex flex-col items-start gap-3">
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
            variant={config.hostedEnabled ? "secondary" : "primary"}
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
      </section>

      {palEnabled ? (
        <>
          <div>
            <h3 className="font-semibold text-base">Sidekick Pal</h3>
            <p className="text-muted-foreground text-sm">
              Choose how Sidekick Pal offers optional field hints on item and
              party forms. Duplicate detection stays active even when Sidekick
              Pal is off.
            </p>
          </div>
          <section className="rounded-lg border bg-card p-4 flex flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(["off", "quiet", "helpful"] as const).map((lvl) => (
                <Button
                  key={lvl}
                  type="button"
                  size="sm"
                  disabled={palSaving}
                  data-testid={`pal-setting-${lvl}`}
                  variant={palPref.assistLevel === lvl ? "primary" : "secondary"}
                  onClick={() => void savePalPref({ assistLevel: lvl })}
                >
                  {lvl === "off"
                    ? "Off"
                    : lvl === "quiet"
                      ? "Quiet (local hints)"
                      : "Helpful (auto-expand & AI drafts)"}
                </Button>
              ))}
            </div>
            {palPref.mutedKeys.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Muted fields: {palPref.mutedKeys.join(", ")}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  disabled={palSaving}
                  onClick={() => void savePalPref({ resetMuted: true })}
                >
                  Reset muted fields
                </Button>
              </div>
            )}
          </section>
        </>
      ) : null}

      <div>
        <h3 className="font-semibold text-base">
          Business Score &amp; Work Progress
        </h3>
        <p className="text-muted-foreground text-sm">
          Business Score summarizes operational health only. You can hide XP and
          badges anytime, or opt into Team Pulse when enabled for your workspace.
        </p>
      </div>
      <section className="rounded-lg border bg-card p-4 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={scoreSaving}
          data-testid="score-pref-show-xp"
          variant={scorePref.showXpUi ? "primary" : "secondary"}
          onClick={() => void saveScorePref({ showXpUi: !scorePref.showXpUi })}
        >
          {scorePref.showXpUi
            ? "XP & badges: Shown (click to hide)"
            : "XP & badges: Hidden (click to show)"}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={scoreSaving}
          data-testid="score-pref-pulse"
          variant={scorePref.pulseOptIn ? "primary" : "secondary"}
          onClick={() =>
            void saveScorePref({ pulseOptIn: !scorePref.pulseOptIn })
          }
        >
          {scorePref.pulseOptIn
            ? "Team Pulse: Opted in"
            : "Team Pulse: Opted out"}
        </Button>
      </section>
    </section>
  );
}
