"use client";

import * as React from "react";
import Link from "next/link";
import { getMessages, isLocale } from "@coridawn/i18n";
import type {
  HealthScoreBand,
  HealthScorePillarKey,
  WorkScorePayloadDto,
} from "@coridawn/contracts";
import { useCompanyHref } from "@/lib/company-urls";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { WorkBadgeMedal } from "@coridawn/ui/components/ui/work-progress";
import {
  Meter,
  MeterIndicator,
  MeterTrack,
} from "@coridawn/ui/components/ui/meter";
import {
  ChevronRightIcon,
  FireIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

const BAND_BADGE: Record<
  HealthScoreBand,
  {
    label: string;
    variant: "secondary" | "info-light" | "success-light" | "warning-light";
  }
> = {
  building: { label: "Calibrating", variant: "secondary" },
  getting_started: { label: "Getting started", variant: "warning-light" },
  steady: { label: "Steady", variant: "info-light" },
  strong: { label: "Strong", variant: "success-light" },
  excellent: { label: "Excellent", variant: "success-light" },
};

const PILLAR_META: Record<
  HealthScorePillarKey,
  { label: string; href: string; colorToken: string }
> = {
  gst_record: {
    label: "GST record",
    href: "/gst",
    colorToken: "var(--color-iris-600)",
  },
  collections: {
    label: "Collections",
    href: "/reports/receivables",
    colorToken: "var(--color-azure-500)",
  },
  books_cleanliness: {
    label: "Books cleanliness",
    href: "/vouchers",
    colorToken: "var(--color-jade-500)",
  },
  expense_discipline: {
    label: "Expense discipline",
    href: "/reports/profit-loss",
    colorToken: "var(--color-royal-600)",
  },
};

function HealthRing({
  score,
  isBuilding,
}: {
  score: number | null;
  isBuilding: boolean;
}) {
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const ratio =
    score === null ? 0 : Math.max(0, Math.min(1, score / 1000));
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className="relative inline-flex size-20 shrink-0 items-center justify-center">
      <svg
        viewBox="0 0 80 80"
        className="size-20 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="5.5"
          strokeDasharray={isBuilding || score === null ? "4 4" : undefined}
          className="text-border"
        />
        {!isBuilding && score !== null && (
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="var(--color-iris-600)"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="cd-ring-arc motion-reduce:transition-none"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-sm font-bold tracking-tight text-foreground tabular-nums">
          {isBuilding || score === null ? "Setup" : score}
        </span>
        <span className="text-caption text-muted-foreground">
          {isBuilding || score === null ? "in progress" : "/ 1000"}
        </span>
      </div>
    </div>
  );
}

export function BusinessScoreCard({ compact = false }: { compact?: boolean }) {
  const hrefFor = useCompanyHref();
  const [localeCode, setLocaleCode] = React.useState<"en" | "hi">("en");
  React.useEffect(() => {
    const lang = document.documentElement.lang;
    if (isLocale(lang)) setLocaleCode(lang);
  }, []);
  const m = getMessages(localeCode);

  const [payload, setPayload] = React.useState<WorkScorePayloadDto | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const loadScore = React.useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    try {
      const res = await fetch(
        force ? "/api/work/score?refresh=1" : "/api/work/score",
        { cache: "no-store" },
      );
      if (res.ok) {
        const json = (await res.json()) as WorkScorePayloadDto;
        setPayload(json);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    void loadScore(false);
    const onPrefChange = () => {
      void loadScore(false);
    };
    window.addEventListener("indisoftpro:work-score-updated", onPrefChange);
    return () => {
      window.removeEventListener(
        "indisoftpro:work-score-updated",
        onPrefChange,
      );
    };
  }, [loadScore]);

  if (loading || !payload) {
    return (
      <section
        data-testid="business-score-card"
        className="rounded-2xl bg-card px-5 py-4 shadow-container"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            {m.workScore.title}
          </span>
          <span className="text-caption text-muted-foreground">
            {m.workScore.loading}
          </span>
        </div>
      </section>
    );
  }

  const { score, xp, pref } = payload;
  const bandMeta = BAND_BADGE[score.band];
  const unlockedCount = xp.badges.filter((b) => b.unlocked).length;
  const isBuilding = score.isBuildingHistory || score.score === null;
  const xpPercent =
    xp.xpForNextLevel > 0
      ? Math.max(
          4,
          Math.min(100, Math.round((xp.xpIntoLevel / xp.xpForNextLevel) * 100)),
        )
      : 100;

  return (
    <section
      data-testid="business-score-card"
      className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-container"
    >
      {/* Clean single-row header */}
      <div className="cd-insights-wash flex items-center justify-between gap-2 px-5 pt-4 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <SparklesIcon className="size-4.5 shrink-0 text-ai" aria-hidden="true" />
          <h3 className="truncate text-sm font-semibold text-foreground">
            {m.workScore.title}
          </h3>
          <InfoTooltip
            content={score.explainer}
            label={`About ${m.workScore.title}`}
          />
          <span data-testid="business-score-explainer" className="sr-only">
            {score.explainer}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge variant={bandMeta.variant} data-testid="business-score-band">
            {isBuilding ? bandMeta.label : `${score.score}/1000`}
          </Badge>
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            loading={refreshing}
            onClick={() => void loadScore(true)}
            aria-label={m.workScore.refreshScore}
            className="size-control-sm shrink-0"
          >
            <RefreshCwIcon aria-hidden="true" className="size-4" />
          </Button>
          {compact && (
            <Button
              size="sm"
              variant="secondary"
              render={<Link href={hrefFor("/work")} />}
            >
              {m.workHub.openBoard}
            </Button>
          )}
        </div>
      </div>

      {/* Radial Ring + 4 Clean Horizontal Capsule Bars */}
      <div className="flex flex-col gap-3 px-5 pb-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <HealthRing score={score.score} isBuilding={isBuilding} />

          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {(Object.keys(PILLAR_META) as HealthScorePillarKey[]).map((key) => {
              const pillar = score.pillars[key];
              const meta = PILLAR_META[key];
              const isExcluded = pillar?.status === "not_applicable";
              const isPending =
                pillar?.status === "building" ||
                pillar?.score0to100 === null ||
                pillar?.score0to100 === undefined;
              const percent =
                isExcluded || isPending
                  ? 0
                  : Math.max(4, Math.min(100, pillar.score0to100 ?? 0));
              const statusLabel = isExcluded
                ? "Excluded"
                : isPending
                  ? "Pending"
                  : `${pillar.score0to100}%`;

              return (
                <Link
                  key={key}
                  href={hrefFor(meta.href)}
                  data-testid={`score-pillar-${key}`}
                  className="group -mx-2 flex flex-col gap-1 rounded-control px-2 py-1 transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center justify-between gap-2 text-caption">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="font-medium text-foreground">
                        {meta.label}
                      </span>
                      {key === "gst_record" && !score.isGstRegistered && (
                        <span className="truncate text-caption text-muted-foreground">
                          · {m.workScore.gstExcluded}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-caption font-medium text-muted-foreground tabular-nums">
                      <span>{statusLabel}</span>
                      <ChevronRightIcon
                        className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
                    <div
                      className="cd-bar-fill h-full rounded-full"
                      style={{
                        width: `${percent}%`,
                        backgroundColor: meta.colorToken,
                      }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Calm Kumo-style Meter Strip */}
      {pref.showXpUi && (
        <div
          data-testid="work-xp-summary"
          className="flex flex-col gap-3 border-t border-border-subdued bg-surface-subdued/60 px-5 py-3.5 text-caption"
        >
          <Meter value={xpPercent} max={100} className="gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="shrink-0 text-caption font-semibold text-foreground tabular-nums">
                  Level {xp.level} · {xp.xpIntoLevel}/{xp.xpForNextLevel} XP
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium tabular-nums",
                    xp.streakDays > 0
                      ? "bg-warning-tint text-warning-tint-foreground"
                      : "bg-surface-secondary text-muted-foreground",
                  )}
                >
                  <FireIcon className="size-3.5" aria-hidden="true" />
                  {xp.streakDays}d streak
                </span>
                <Badge variant="secondary" className="tabular-nums">
                  {xp.todayXp}/{xp.dailyCap} today
                </Badge>
              </div>
              <Link
                href={hrefFor("/settings/assistant")}
                className="shrink-0 text-caption font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {m.workScore.preferencesLink}
              </Link>
            </div>
            <MeterTrack className="h-1.5 rounded-full bg-surface-secondary">
              <MeterIndicator className="rounded-full bg-primary" />
            </MeterTrack>
          </Meter>

          {!compact && (
            <div className="flex flex-col gap-2">
              <div className="text-caption text-muted-foreground">
                {m.workScore.badgesLabel} ({unlockedCount}/{xp.badges.length})
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {xp.badges.map((b) => (
                  <WorkBadgeMedal
                    key={b.key}
                    badgeKey={b.key}
                    title={b.title}
                    unlocked={b.unlocked}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
