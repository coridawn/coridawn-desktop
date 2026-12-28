"use client";

import { useEffect, useState, useTransition } from "react";
import type {
  AssistLevel,
  UserAssistPrefDto,
  WorkScorePayloadDto,
  WorkScorePrefDto,
} from "@coridawn/contracts";
import type { AdaptationProfileSummaryDto } from "@coridawn/services/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { TrashIcon } from "@coridawn/ui/components/ui/icons";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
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
  const [adaptation, setAdaptation] = useState<AdaptationProfileSummaryDto>({
    learningEnabled: true,
    totalPatterns: 0,
    suppressedCount: 0,
    patterns: [],
    promptLines: [],
  });
  const [adaptationSaving, setAdaptationSaving] = useState(false);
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
    fetch("/api/assistant/adaptation", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: (AdaptationProfileSummaryDto & { ok?: boolean }) | null) => {
        if (data?.ok) {
          setAdaptation({
            learningEnabled: data.learningEnabled,
            totalPatterns: data.totalPatterns,
            suppressedCount: data.suppressedCount,
            patterns: data.patterns,
            promptLines: data.promptLines,
          });
        }
      })
      .catch(() => {});
  }, [palEnabled]);

  async function toggleBackgroundLearning(enabled: boolean) {
    setAdaptationSaving(true);
    try {
      const res = await fetch("/api/assistant/adaptation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learningEnabled: enabled }),
      });
      if (res.ok) {
        const data = (await res.json()) as AdaptationProfileSummaryDto & {
          ok?: boolean;
        };
        if (data.ok) setAdaptation(data);
      }
    } finally {
      setAdaptationSaving(false);
    }
  }

  async function resetBackgroundLearning(patternId?: string) {
    setAdaptationSaving(true);
    try {
      const url = patternId
        ? `/api/assistant/adaptation?id=${encodeURIComponent(patternId)}`
        : "/api/assistant/adaptation?all=true";
      const res = await fetch(url, { method: "DELETE" });
      if (res.ok) {
        const data = (await res.json()) as AdaptationProfileSummaryDto & {
          ok?: boolean;
        };
        if (data.ok) setAdaptation(data);
      }
    } finally {
      setAdaptationSaving(false);
    }
  }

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
          window.dispatchEvent(
            new CustomEvent("indisoftpro:work-score-updated"),
          );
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

      {initial.data.diagnostics && (
        <section
          data-testid="ai-provider-diagnostics"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
        >
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Gemini Platform, AI Providers &amp; Google Maps Status
            </h3>
            <p className="text-xs text-muted-foreground">
              Live server configuration health (secret values are never
              displayed).
            </p>
          </div>
          {initial.data.diagnostics.warnings.length > 0 && (
            <div className="flex flex-col gap-1 rounded-control bg-warning/10 px-3 py-2 text-xs text-foreground">
              {initial.data.diagnostics.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {initial.data.diagnostics.providers.map((p) => (
              <div
                key={p.id}
                className="flex flex-col gap-1 rounded-lg border border-border bg-surface-secondary/40 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    {p.label}
                  </span>
                  <Badge
                    size="xs"
                    variant={
                      p.status === "active"
                        ? "success-light"
                        : p.status === "invalid"
                          ? "destructive-light"
                          : "secondary"
                    }
                  >
                    {p.status === "active"
                      ? "Active"
                      : p.status === "invalid"
                        ? "Config error"
                        : "Not set"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{p.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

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
                  variant={
                    palPref.assistLevel === lvl ? "primary" : "secondary"
                  }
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
          badges anytime, or opt into Team Pulse when enabled for your
          workspace.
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

      <div>
        <h3 className="font-semibold text-base">
          Copilot Background Learning &amp; Personalization
        </h3>
        <p className="text-muted-foreground text-sm">
          Adapts HSN codes, payment terms, and Sidekick suggestions quietly from
          your accepted choices within this company only. Dismissed patterns
          fade automatically.
        </p>
      </div>
      <section
        data-testid="ai-adaptation-settings"
        className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={adaptationSaving}
              data-testid="adaptation-toggle"
              variant={adaptation.learningEnabled ? "primary" : "secondary"}
              onClick={() =>
                void toggleBackgroundLearning(!adaptation.learningEnabled)
              }
            >
              {adaptation.learningEnabled
                ? "Background learning: On"
                : "Background learning: Paused"}
            </Button>
            <Badge variant="secondary">
              {adaptation.totalPatterns} learned pattern
              {adaptation.totalPatterns === 1 ? "" : "s"}
            </Badge>
            {adaptation.suppressedCount > 0 && (
              <Badge variant="outline">
                {adaptation.suppressedCount} down-weighted
              </Badge>
            )}
          </div>
          {(adaptation.patterns.length > 0 ||
            adaptation.suppressedCount > 0) && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={adaptationSaving}
              data-testid="adaptation-reset"
              onClick={() => void resetBackgroundLearning()}
            >
              Reset learned patterns
            </Button>
          )}
        </div>

        {!adaptation.learningEnabled ? (
          <p className="text-xs text-muted-foreground">
            Background learning is paused. Scout and Quick-Fix will not record
            or apply learned habits until you turn it back on.
          </p>
        ) : adaptation.patterns.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center text-xs text-muted-foreground">
            <Illustration name="ai-memory-empty" size="sm" />
            <p className="max-w-md">
              No learned habits yet. Accept suggestions or save your usual item
              HSN and party terms to build your company profile.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {adaptation.patterns.slice(0, 8).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary/50 px-3 py-2"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" size="xs">
                      {p.signalKind.replace(/_/g, " ")}
                    </Badge>
                    <Badge
                      variant={p.suppressed ? "warning-light" : "info-light"}
                      size="xs"
                    >
                      {p.suppressed
                        ? "Suppressed (dismissed)"
                        : `${Math.round(p.confidence * 100)}% confident`}
                    </Badge>
                    <span className="truncate text-xs font-medium text-foreground">
                      {p.candidateLabel}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Accepted {p.acceptCount + p.observeCount} · Dismissed{" "}
                    {p.dismissCount}
                  </span>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  disabled={adaptationSaving}
                  aria-label={`Remove learned pattern ${p.candidateLabel}`}
                  onClick={() => void resetBackgroundLearning(p.id)}
                >
                  <TrashIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
