"use client";

import * as React from "react";
import Link from "next/link";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import type {
  HealthScoreBand,
  HealthScorePillarKey,
  WorkScorePayloadDto,
} from "@indisoftpro/contracts";
import { useCompanyHref } from "@/lib/company-urls";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ProgressRing,
  StreakFlame,
  WorkBadgeMedal,
  XpBar,
} from "@indisoftpro/ui/components/ui/work-progress";
import { RefreshCwIcon } from "@indisoftpro/ui/components/ui/icons";

const BAND_BADGE: Record<
  HealthScoreBand,
  { label: string; variant: "secondary" | "info-light" | "success-light" | "warning-light" }
> = {
  building: { label: "Building history", variant: "secondary" },
  getting_started: { label: "Getting started", variant: "warning-light" },
  steady: { label: "Steady", variant: "info-light" },
  strong: { label: "Strong", variant: "success-light" },
  excellent: { label: "Excellent", variant: "success-light" },
};

const PILLAR_LABELS: Record<HealthScorePillarKey, string> = {
  gst_record: "GST record",
  collections: "Collections",
  books_cleanliness: "Books cleanliness",
  expense_discipline: "Expense discipline",
};

export function BusinessScoreCard({
  compact = false,
}: {
  compact?: boolean;
}) {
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
      window.removeEventListener("indisoftpro:work-score-updated", onPrefChange);
    };
  }, [loadScore]);

  if (loading || !payload) {
    return (
      <section
        data-testid="business-score-card"
        className="rounded-xl border border-border bg-card p-4 shadow-container"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            {m.workScore.title}
          </span>
          <span className="text-xs text-muted-foreground">
            {m.workScore.loading}
          </span>
        </div>
      </section>
    );
  }

  const { score, xp, pref } = payload;
  const bandMeta = BAND_BADGE[score.band];
  const unlockedCount = xp.badges.filter((b) => b.unlocked).length;

  return (
    <section
      data-testid="business-score-card"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-container"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            {m.workScore.title}
          </h3>
          <Badge variant={bandMeta.variant} data-testid="business-score-band">
            {bandMeta.label}
          </Badge>
          {!score.isGstRegistered && (
            <Badge variant="outline">{m.workScore.gstExcluded}</Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            loading={refreshing}
            onClick={() => void loadScore(true)}
            aria-label={m.workScore.refreshScore}
          >
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            <span>Refresh</span>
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

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <ProgressRing
          score={score.score}
          label={score.isBuildingHistory ? "Building" : "/ 1000"}
        />

        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.keys(PILLAR_LABELS) as HealthScorePillarKey[]).map(
            (key) => {
              const pillar = score.pillars[key];
              const isExcluded = pillar?.status === "not_applicable";
              return (
                <div
                  key={key}
                  data-testid={`score-pillar-${key}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary/50 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-foreground">
                    {PILLAR_LABELS[key]}
                  </span>
                  <span className="shrink-0 font-semibold text-muted-foreground tabular-nums">
                    {isExcluded
                      ? m.workScore.notApplicable
                      : pillar?.status === "building" ||
                          pillar?.score0to100 === null
                        ? m.workScore.building
                        : `${pillar.score0to100}/100`}
                  </span>
                </div>
              );
            },
          )}
        </div>
      </div>

      <p
        data-testid="business-score-explainer"
        className="text-xs text-muted-foreground"
      >
        {score.explainer}
      </p>

      {pref.showXpUi && (
        <div
          data-testid="work-xp-summary"
          className="flex flex-col gap-3 border-t border-border pt-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <XpBar
                level={xp.level}
                xpIntoLevel={xp.xpIntoLevel}
                xpForNextLevel={xp.xpForNextLevel}
                totalXp={xp.totalXp}
              />
            </div>
            <div className="flex items-center gap-2">
              <StreakFlame days={xp.streakDays} />
              <Badge variant="secondary" className="tabular-nums">
                {xp.todayXp}/{xp.dailyCap} today
              </Badge>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {m.workScore.badgesLabel} ({unlockedCount}/{xp.badges.length})
              </span>
              <Link
                href={hrefFor("/settings/assistant")}
                className="underline hover:text-foreground"
              >
                {m.workScore.preferencesLink}
              </Link>
            </div>
            {!compact && (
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
            )}
          </div>
        </div>
      )}
    </section>
  );
}
