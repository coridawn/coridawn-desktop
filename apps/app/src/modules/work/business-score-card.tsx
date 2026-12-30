"use client";

import * as React from "react";
import Link from "next/link";
import { getMessages, isLocale } from "@coridawn/i18n";
import type {
  HealthScoreBand,
  HealthScorePillarKey,
  HealthScorePillarResult,
  WorkBadgeDto,
  WorkScorePayloadDto,
} from "@coridawn/contracts";
import { useCompanyHref } from "@/lib/company-urls";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { WorkBadgeMedal } from "@coridawn/ui/components/ui/work-progress";
import {
  ArrowRightIcon,
  BookOpenIcon,
  ChevronDownIcon,
  FireIcon,
  ReceiptIcon,
  RefreshCwIcon,
  SalesIcon,
  ShieldCheckIcon,
  StarFilledIcon,
  StarIcon,
  TrendingUpIcon,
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

const PILLAR_ORDER: HealthScorePillarKey[] = [
  "collections",
  "books_cleanliness",
  "expense_discipline",
  "gst_record",
];

const SCORE_REASON_MAP: Record<string, string> = {
  building_credit_history:
    "Issue your first credit invoice to start tracking collection speed and credit health.",
  zero_credit_sales_with_open_ar:
    "Open receivables exist with no recent credit invoices — record receipts to calibrate.",
  no_outstanding_receivables:
    "Zero open receivables — all customer dues are currently settled.",
  dso_above_own_terms:
    "Average collection days are running above your configured credit terms.",
  overdue_receivables_gt_30d:
    "Some invoices are more than 30 days past due — send reminders to lift this score.",
  collections_within_terms:
    "Customer collections are landing cleanly within your credit terms.",
  building_bookkeeping_volume:
    "Post vouchers and match bank statement entries to activate your bookkeeping score.",
  unmatched_bank_rows:
    "Some bank statement rows older than 3 days still need voucher matches.",
  aged_drafts_pending:
    "Draft vouchers older than 3 days are lowering your bookkeeping score.",
  unallocated_cpc_or_receipts:
    "Assign cost or profit centres to recent entries for full allocation credit.",
  books_clean: "Bank rows are matched and recent vouchers are cleanly posted.",
  not_gst_registered:
    "Optional while unregistered — add your GSTIN anytime to track filing readiness.",
  record_filings_to_unlock:
    "Record your first GSTR-1 or GSTR-3B filing to activate GST compliance scoring.",
  includes_self_recorded_filings:
    "Scored from self-recorded returns — verify filings via GSP for full confidence.",
  late_recorded_periods:
    "One or more recorded return periods were filed past the statutory due date.",
  filing_without_clean_2b:
    "Reconcile GSTR-2B before filing GSTR-3B to keep ITC claims clean.",
  gst_filings_timely_and_reconciled:
    "Recorded GST returns are on time and reconciled with GSTR-2B.",
  building_expense_baseline:
    "Record operating expenses and supplier bills to establish your spending baseline.",
  insufficient_revenue_baseline:
    "Log revenue alongside expenses so spend discipline can compare against your baseline.",
  expense_ratio_above_own_baseline:
    "Recent 30-day spend is running above your historical expense-to-revenue baseline.",
  within_seasonal_tolerance:
    "Recent expenses are pacing steadily within your seasonal tolerance.",
  within_own_baseline:
    "Operating spend is well balanced against your historical revenue baseline.",
};

export function formatScoreReason(
  rawReason: string | null | undefined,
  fallback: string,
): string {
  if (!rawReason) return fallback;
  const trimmed = rawReason.trim();
  if (!trimmed) return fallback;
  const mapped = SCORE_REASON_MAP[trimmed];
  if (mapped) return mapped;
  if (trimmed.includes("_") && !trimmed.includes(" ")) {
    const words = trimmed.split("_").filter(Boolean).join(" ");
    return words.charAt(0).toUpperCase() + words.slice(1) + ".";
  }
  return trimmed;
}

interface PillarMeta {
  label: string;
  href: string;
  registeredHref?: string;
  colorToken: string;
  icon: React.ComponentType<React.SVGAttributes<SVGElement>>;
  ctaLabel: string;
  registeredCtaLabel?: string;
  rewardChip: string;
  unlockTip: string;
  excludedTip?: string;
}

const PILLAR_META: Record<HealthScorePillarKey, PillarMeta> = {
  collections: {
    label: "Collections",
    href: "/vouchers/new?type=sales",
    colorToken: "var(--score-pillar-collections)",
    icon: SalesIcon,
    ctaLabel: "Create invoice",
    rewardChip: "+25 XP · Unlocks pillar",
    unlockTip:
      "Issue your first credit invoice to start tracking collection speed and credit health.",
  },
  books_cleanliness: {
    label: "Bookkeeping",
    href: "/vouchers",
    colorToken: "var(--score-pillar-bookkeeping)",
    icon: BookOpenIcon,
    ctaLabel: "Record entry",
    rewardChip: "+25 XP · Unlocks pillar",
    unlockTip:
      "Post vouchers and match bank statement entries to activate your bookkeeping score.",
  },
  expense_discipline: {
    label: "Expenses",
    href: "/vouchers/new?type=purchase",
    colorToken: "var(--score-pillar-expenses)",
    icon: ReceiptIcon,
    ctaLabel: "Add expense",
    rewardChip: "+25 XP · Unlocks pillar",
    unlockTip:
      "Record operating expenses and supplier bills to establish your spending baseline.",
  },
  gst_record: {
    label: "GST Record",
    href: "/gst/settings",
    registeredHref: "/gst",
    colorToken: "var(--score-pillar-gst)",
    icon: ShieldCheckIcon,
    ctaLabel: "Enable GST",
    registeredCtaLabel: "Open GST",
    rewardChip: "+25 XP · Optional boost",
    unlockTip:
      "Record your first GSTR-1 or GSTR-3B filing to activate GST compliance scoring.",
    excludedTip:
      "Optional while unregistered — add your GSTIN anytime to track filing readiness.",
  },
};

const MILESTONE_HINTS: Record<string, string> = {
  first_task_done: "Finish 1 task",
  ten_tasks_done: "Finish 10 tasks",
  fifty_tasks_done: "Finish 50 tasks",
  inbox_zero: "Clear Work Hub",
  streak_7d: "7-day streak",
  streak_30d: "30-day streak",
  duplicate_slayer: "Merge duplicates",
  clean_importer: "Clean import",
  bank_matcher: "Match bank rows",
  gst_on_time: "File GST on time",
  score_steady: "Reach 600+",
  score_strong: "Reach 800+",
};

function shortMilestoneHint(badge: WorkBadgeDto): string {
  return MILESTONE_HINTS[badge.key] ?? badge.description;
}

function getPillarSignals(
  key: HealthScorePillarKey,
  pillar: HealthScorePillarResult | undefined,
  isGstRegistered: boolean,
): Array<{ label: string; done: boolean }> {
  const isOk = pillar?.status === "ok";
  const reasons = new Set(pillar?.reasons ?? []);

  switch (key) {
    case "collections":
      return [
        { label: "First credit invoice", done: isOk },
        {
          label: "Avg. days within terms",
          done: isOk && !reasons.has("dso_above_own_terms"),
        },
        {
          label: "Overdue >30d low",
          done: isOk && !reasons.has("overdue_receivables_gt_30d"),
        },
      ];
    case "books_cleanliness":
      return [
        {
          label: "Bank rows matched",
          done: isOk && !reasons.has("unmatched_bank_rows"),
        },
        {
          label: "Drafts posted <3d",
          done: isOk && !reasons.has("aged_drafts_pending"),
        },
        {
          label: "Entries allocated",
          done: isOk && !reasons.has("unallocated_cpc_or_receipts"),
        },
      ];
    case "expense_discipline":
      return [
        { label: "Spend baseline built", done: isOk },
        {
          label: "Within own baseline",
          done: isOk && !reasons.has("expense_ratio_above_own_baseline"),
        },
        {
          label: "Seasonal pacing steady",
          done:
            isOk &&
            (reasons.has("within_seasonal_tolerance") ||
              reasons.has("within_own_baseline")),
        },
      ];
    case "gst_record":
      return [
        { label: "GSTIN configured", done: isGstRegistered },
        {
          label: "Filed on time",
          done: isOk && !reasons.has("late_recorded_periods"),
        },
        {
          label: "GSTR-2B reconciled",
          done: isOk && !reasons.has("filing_without_clean_2b"),
        },
      ];
  }
}

function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const span = Math.abs(endDeg - startDeg);
  const largeArcFlag = span <= 180 ? "0" : "1";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const DIAL_SEGMENTS: Array<{
  key: HealthScorePillarKey;
  radius: number;
  startDeg: number;
  endDeg: number;
  dashed?: boolean;
}> = [
  { key: "collections", radius: 45.5, startDeg: 8, endDeg: 112 },
  { key: "books_cleanliness", radius: 45.5, startDeg: 128, endDeg: 232 },
  { key: "expense_discipline", radius: 45.5, startDeg: 248, endDeg: 352 },
  { key: "gst_record", radius: 54.5, startDeg: -40, endDeg: 40, dashed: true },
];

const TICK_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

function ScoreSegmentedDial({
  score,
  isBuilding,
  activeAreasCount,
  applicableAreasCount,
  pillars,
  selectedPillar,
  hoveredPillar,
  sweeping,
  onSelect,
  onHover,
}: {
  score: number | null;
  isBuilding: boolean;
  activeAreasCount: number;
  applicableAreasCount: number;
  pillars: Record<HealthScorePillarKey, HealthScorePillarResult>;
  selectedPillar: HealthScorePillarKey;
  hoveredPillar: HealthScorePillarKey | null;
  sweeping: boolean;
  onSelect: (key: HealthScorePillarKey) => void;
  onHover: (key: HealthScorePillarKey | null) => void;
}) {
  const safeApplicable = Math.max(1, applicableAreasCount);
  const previewKey = hoveredPillar;
  const previewPillar = previewKey ? pillars[previewKey] : null;
  const previewMeta = previewKey ? PILLAR_META[previewKey] : null;
  const previewIsLive = previewPillar?.status === "ok";

  return (
    <div className="relative inline-flex size-30 shrink-0 items-center justify-center self-center sm:self-auto">
      <svg
        viewBox="0 0 120 120"
        className="size-30 overflow-visible"
        aria-label="Business Score pillar dial"
      >
        {/* Subtle instrument-grade inner ticks */}
        <g
          className="pointer-events-none text-muted-foreground opacity-30"
          aria-hidden="true"
        >
          {TICK_ANGLES.map((deg) => {
            const p1 = polarToCartesian(60, 60, 36.5, deg);
            const p2 = polarToCartesian(60, 60, 38.5, deg);
            return (
              <line
                key={deg}
                x1={p1.x.toFixed(2)}
                y1={p1.y.toFixed(2)}
                x2={p2.x.toFixed(2)}
                y2={p2.y.toFixed(2)}
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            );
          })}
        </g>

        {/* Interactive segmented arcs */}
        {DIAL_SEGMENTS.map((seg) => {
          const pillar = pillars[seg.key];
          const meta = PILLAR_META[seg.key];
          const isOk = pillar?.status === "ok";
          const isSelected = selectedPillar === seg.key;
          const isHovered = hoveredPillar === seg.key;
          const isDimmed = hoveredPillar !== null && !isHovered;
          const span = seg.endDeg - seg.startDeg;
          const pct = isOk
            ? Math.max(0.08, Math.min(1, (pillar.score0to100 ?? 0) / 100))
            : isHovered || isSelected
              ? 0.28
              : 0;
          const fullD = describeArc(
            60,
            60,
            seg.radius,
            seg.startDeg,
            seg.endDeg,
          );
          const valueD =
            pct > 0
              ? describeArc(
                  60,
                  60,
                  seg.radius,
                  seg.startDeg,
                  seg.startDeg + span * pct,
                )
              : null;
          const baseWidth = seg.dashed ? 3.5 : 7.5;
          const activeWidth = seg.dashed ? 5 : 9;

          return (
            <g
              key={seg.key}
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${meta.label} pillar`}
              onMouseEnter={() => onHover(seg.key)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(seg.key)}
              onBlur={() => onHover(null)}
              onClick={() => onSelect(seg.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(seg.key);
                }
              }}
              className="cursor-pointer outline-none transition-opacity duration-200 motion-reduce:transition-none"
              style={{ opacity: isDimmed ? 0.4 : 1 }}
            >
              {/* Generous invisible pointer hit target */}
              <path
                d={fullD}
                fill="none"
                stroke="transparent"
                strokeWidth="14"
                strokeLinecap="round"
              />
              {/* Background track */}
              <path
                d={fullD}
                fill="none"
                stroke={
                  isHovered || isSelected ? meta.colorToken : "currentColor"
                }
                strokeOpacity={isHovered || isSelected ? 0.2 : 1}
                strokeWidth={isHovered || isSelected ? activeWidth : baseWidth}
                strokeLinecap="round"
                strokeDasharray={seg.dashed ? "3 4" : undefined}
                className={cn(
                  "transition-[stroke-width,stroke-opacity] duration-200 motion-reduce:transition-none",
                  !(isHovered || isSelected) && "text-surface-secondary",
                )}
              />
              {/* Filled / preview progress arc */}
              {valueD && (
                <path
                  d={valueD}
                  fill="none"
                  stroke={meta.colorToken}
                  strokeOpacity={isOk ? 1 : isHovered ? 0.72 : 0.45}
                  strokeWidth={
                    isHovered || isSelected ? activeWidth : baseWidth
                  }
                  strokeLinecap="round"
                  strokeDasharray={seg.dashed ? "3 4" : undefined}
                  className="transition-[stroke-width,stroke-opacity] duration-200 motion-reduce:transition-none"
                />
              )}
            </g>
          );
        })}

        {/* Refresh highlight sweep */}
        {sweeping && (
          <path
            d={describeArc(60, 60, 45.5, -20, 45)}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="4"
            strokeLinecap="round"
            aria-hidden="true"
            className="cd-score-refresh-sweep pointer-events-none"
          />
        )}
      </svg>

      {/* Center readout + live what-if preview */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
        {previewKey && previewMeta ? (
          <div
            key={previewKey}
            className="cd-motion-slide-swap flex flex-col items-center"
          >
            <span
              className="text-xs font-bold leading-tight tracking-tight tabular-nums"
              style={{ color: previewMeta.colorToken }}
            >
              {previewIsLive
                ? `${previewPillar?.score0to100 ?? 0}%`
                : previewKey === "gst_record"
                  ? "+25 XP"
                  : "+1 pillar"}
            </span>
            <span className="mt-0.5 text-xs font-medium text-muted-foreground">
              {previewIsLive ? previewMeta.label : "if unlocked"}
            </span>
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <span
              className={cn(
                "font-bold leading-none tracking-tight text-foreground tabular-nums",
                isBuilding || score === null ? "text-xl" : "text-2xl",
              )}
            >
              {isBuilding || score === null
                ? `${activeAreasCount}/${safeApplicable}`
                : score}
            </span>
            <span className="mt-1 text-xs font-medium leading-none text-muted-foreground">
              {isBuilding || score === null ? "live" : "/ 1000"}
            </span>
          </div>
        )}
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
  const [sweeping, setSweeping] = React.useState(false);
  const [selectedPillar, setSelectedPillar] =
    React.useState<HealthScorePillarKey | null>(null);
  const [hoveredPillar, setHoveredPillar] =
    React.useState<HealthScorePillarKey | null>(null);
  const [showHowScored, setShowHowScored] = React.useState(false);
  const [milestonesOpen, setMilestonesOpen] = React.useState(false);
  const [xpDelta, setXpDelta] = React.useState<number | null>(null);
  const prevTotalXpRef = React.useRef<number | null>(null);
  const tabRefs = React.useRef<
    Partial<Record<HealthScorePillarKey, HTMLButtonElement | null>>
  >({});

  const loadScore = React.useCallback(async (force = false) => {
    if (force) {
      setRefreshing(true);
      setSweeping(true);
    }
    try {
      const res = await fetch(
        force ? "/api/work/score?refresh=1" : "/api/work/score",
        { cache: "no-store" },
      );
      if (res.ok) {
        const json = (await res.json()) as WorkScorePayloadDto;
        if (
          prevTotalXpRef.current !== null &&
          json.xp.totalXp > prevTotalXpRef.current
        ) {
          setXpDelta(json.xp.totalXp - prevTotalXpRef.current);
        }
        prevTotalXpRef.current = json.xp.totalXp;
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

  React.useEffect(() => {
    if (!sweeping) return;
    const timer = window.setTimeout(() => setSweeping(false), 650);
    return () => window.clearTimeout(timer);
  }, [sweeping]);

  React.useEffect(() => {
    if (xpDelta === null) return;
    const timer = window.setTimeout(() => setXpDelta(null), 3500);
    return () => window.clearTimeout(timer);
  }, [xpDelta]);

  const defaultSelectedPillar = React.useMemo<HealthScorePillarKey>(() => {
    if (!payload) return "collections";
    for (const key of PILLAR_ORDER) {
      if (payload.score.pillars[key]?.status !== "not_applicable") {
        return key;
      }
    }
    return "collections";
  }, [payload]);

  const activePillarKey = selectedPillar ?? defaultSelectedPillar;

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % PILLAR_ORDER.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + PILLAR_ORDER.length) % PILLAR_ORDER.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = PILLAR_ORDER.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextKey = PILLAR_ORDER[nextIdx]!;
      setSelectedPillar(nextKey);
      tabRefs.current[nextKey]?.focus();
    }
  };

  if (loading || !payload) {
    return (
      <section
        data-testid="business-score-card"
        className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-container"
        aria-busy="true"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-5 rounded-md" />
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center">
          <Skeleton className="size-30 shrink-0 rounded-full" />
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
          </div>
        </div>
        <Skeleton className="h-16 rounded-xl" />
      </section>
    );
  }

  const { score, xp, pref } = payload;
  const bandMeta = BAND_BADGE[score.band];
  const unlockedCount = xp.badges.filter((b) => b.unlocked).length;
  const nextBadge = xp.badges.find((b) => !b.unlocked) ?? null;
  const previewBadges = xp.badges.slice(0, 3);
  const isBuilding = score.isBuildingHistory || score.score === null;
  const xpRatio =
    xp.xpForNextLevel > 0 ? xp.xpIntoLevel / xp.xpForNextLevel : 1;
  const xpPercent = Math.max(0, Math.min(100, Math.round(xpRatio * 100)));
  const filledXpSegments =
    xp.xpIntoLevel <= 0
      ? 0
      : Math.max(1, Math.min(10, Math.round(xpRatio * 10)));
  const xpRemaining = Math.max(0, xp.xpForNextLevel - xp.xpIntoLevel);

  const activePillar = score.pillars[activePillarKey];
  const activeMeta = PILLAR_META[activePillarKey];
  const ActiveIcon = activeMeta.icon;
  const activeOpp = score.opportunities.find(
    (o) => o.pillar === activePillarKey && o.estimatedDeltaPoints > 0,
  );
  const activeIsExcluded = activePillar?.status === "not_applicable";
  const activeTip = formatScoreReason(
    activePillar?.reasons?.[0],
    activeIsExcluded
      ? (activeMeta.excludedTip ?? activeMeta.unlockTip)
      : activeMeta.unlockTip,
  );
  const activeHref =
    activePillarKey === "gst_record" &&
    score.isGstRegistered &&
    activeMeta.registeredHref
      ? activeMeta.registeredHref
      : activeMeta.href;
  const activeCta =
    activePillarKey === "gst_record" &&
    score.isGstRegistered &&
    activeMeta.registeredCtaLabel
      ? activeMeta.registeredCtaLabel
      : activeMeta.ctaLabel;
  const activeSignals = getPillarSignals(
    activePillarKey,
    activePillar,
    score.isGstRegistered,
  );

  return (
    <section
      data-testid="business-score-card"
      className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-container"
    >
      {/* Clean single-row header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subdued px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <TrendingUpIcon
            className="size-4.5 shrink-0 text-primary"
            aria-hidden="true"
          />
          <h3 className="truncate text-heading-sm font-semibold text-foreground">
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
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant={bandMeta.variant} data-testid="business-score-band">
            {isBuilding && (
              <span
                aria-hidden="true"
                className="cd-score-pulse-dot size-1.5 rounded-full bg-current"
              />
            )}
            <span>{isBuilding ? bandMeta.label : `${score.score}/1000`}</span>
          </Badge>
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            loading={refreshing}
            onClick={() => void loadScore(true)}
            aria-label={m.workScore.refreshScore}
            className="size-7 shrink-0"
          >
            <RefreshCwIcon aria-hidden="true" className="size-4" />
          </Button>
          {compact && (
            <Link
              href={hrefFor("/work")}
              className="inline-flex items-center gap-1 text-caption font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground"
            >
              <span>Work Hub</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {/* Bidirectional Segmented Radial Dial + 2×2 M3 Tonal Pillar Selector */}
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center">
          <ScoreSegmentedDial
            score={score.score}
            isBuilding={isBuilding}
            activeAreasCount={score.activeAreasCount}
            applicableAreasCount={score.applicableAreasCount}
            pillars={score.pillars}
            selectedPillar={activePillarKey}
            hoveredPillar={hoveredPillar}
            sweeping={sweeping}
            onSelect={setSelectedPillar}
            onHover={setHoveredPillar}
          />

          <div
            role="tablist"
            aria-label="Business Score pillars"
            className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {PILLAR_ORDER.map((key, idx) => {
              const pillar = score.pillars[key];
              const meta = PILLAR_META[key];
              const PillarIcon = meta.icon;
              const isSelected = activePillarKey === key;
              const isHovered = hoveredPillar === key;
              const isExcluded = pillar?.status === "not_applicable";
              const isPending =
                pillar?.status === "building" ||
                pillar?.score0to100 === null ||
                pillar?.score0to100 === undefined;
              const filledTicks =
                isExcluded || isPending
                  ? 0
                  : Math.max(
                      1,
                      Math.min(4, Math.round((pillar.score0to100 ?? 0) / 25)),
                    );
              const statusText = isExcluded
                ? "Optional"
                : isPending
                  ? "Unlock"
                  : `${pillar.score0to100}%`;

              return (
                <Button
                  key={key}
                  ref={(el) => {
                    tabRefs.current[key] = el;
                  }}
                  type="button"
                  variant="tertiary"
                  role="tab"
                  id={`score-tab-${key}`}
                  aria-selected={isSelected}
                  aria-controls="business-score-spotlight"
                  tabIndex={isSelected ? 0 : -1}
                  data-testid={`score-pillar-${key}`}
                  onMouseEnter={() => setHoveredPillar(key)}
                  onMouseLeave={() => setHoveredPillar(null)}
                  onClick={() => setSelectedPillar(key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  style={
                    {
                      "--score-pillar-accent": meta.colorToken,
                    } as React.CSSProperties
                  }
                  className={cn(
                    "h-auto w-full rounded-xl p-3 text-left font-normal transition-[background-color,box-shadow,transform] duration-200 motion-reduce:transition-none [&>span]:flex [&>span]:w-full [&>span]:flex-col [&>span]:items-stretch [&>span]:gap-2",
                    isSelected
                      ? "cd-score-tile-selected hover:bg-card"
                      : "bg-surface-secondary/75 hover:bg-surface-secondary",
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <PillarIcon
                        className="size-4 shrink-0"
                        style={{ color: meta.colorToken }}
                        aria-hidden="true"
                      />
                      <span className="whitespace-nowrap text-xs font-semibold text-foreground">
                        {meta.label}
                      </span>
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.colorToken }}
                        />
                      )}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap text-xs font-medium tabular-nums",
                        isExcluded
                          ? "text-muted-foreground"
                          : isPending
                            ? "text-primary"
                            : "text-foreground",
                      )}
                    >
                      {statusText}
                    </span>
                  </span>

                  {/* 4-tick segmented micro-meter with hover preview */}
                  <span className="grid grid-cols-4 gap-1" aria-hidden="true">
                    {[0, 1, 2, 3].map((tick) => {
                      const isFilled = tick < filledTicks;
                      const isPreview =
                        !isFilled && (isHovered || isSelected) && tick === 0;
                      return (
                        <span
                          key={tick}
                          className="h-1.5 rounded-full bg-surface-hover/80 transition-colors duration-200 motion-reduce:transition-none"
                          style={
                            isFilled
                              ? { backgroundColor: meta.colorToken }
                              : isPreview
                                ? {
                                    backgroundColor: meta.colorToken,
                                    opacity: isHovered ? 0.42 : 0.24,
                                  }
                                : undefined
                          }
                        />
                      );
                    })}
                  </span>
                </Button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Action Spotlight Deck + Inline "How it's scored" Disclosure */}
        <div
          id="business-score-spotlight"
          role="tabpanel"
          aria-labelledby={`score-tab-${activePillarKey}`}
          style={
            {
              "--score-pillar-accent": activeMeta.colorToken,
            } as React.CSSProperties
          }
          className="cd-score-spotlight rounded-xl p-3.5"
        >
          <div
            key={activePillarKey}
            className="cd-motion-slide-swap flex flex-col gap-2"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card shadow-100">
                  <ActiveIcon
                    className="size-4.5"
                    style={{ color: activeMeta.colorToken }}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {activeMeta.label}
                    </span>
                    {activeOpp ? (
                      <Badge variant="info-light" className="tabular-nums">
                        +{activeOpp.estimatedDeltaPoints} pts
                      </Badge>
                    ) : activePillar?.status !== "ok" ? (
                      <Badge variant="secondary">{activeMeta.rewardChip}</Badge>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {activeTip}
                  </p>
                </div>
              </div>

              <Button
                variant="primary"
                size="sm"
                shape="pill"
                render={<Link href={hrefFor(activeHref)} />}
                className="group shrink-0 self-start sm:self-center"
              >
                <span>{activeCta}</span>
                <ArrowRightIcon
                  className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                aria-expanded={showHowScored}
                onClick={() => setShowHowScored((v) => !v)}
                className="h-7 self-start px-1.5 text-xs font-medium text-muted-foreground hover:bg-transparent hover:text-foreground"
              >
                <span>How it&apos;s scored</span>
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
                    showHowScored && "rotate-180",
                  )}
                />
              </Button>

              {showHowScored && (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {activeSignals.map((sig) => (
                    <div
                      key={sig.label}
                      className="flex items-center gap-2 rounded-lg bg-card/85 px-2.5 py-1.5 text-xs"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          sig.done ? "bg-success" : "bg-border-strong",
                        )}
                      />
                      <span
                        className={cn(
                          sig.done
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {sig.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Executive Growth Footer + Interactive Milestone Peek Tray */}
      {pref.showXpUi && (
        <div
          data-testid="work-xp-summary"
          className="flex flex-col gap-3 border-t border-border-subdued bg-surface-subdued/60 px-5 py-3.5 text-caption"
        >
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge variant="info-light" className="tabular-nums">
                  Level {xp.level}
                </Badge>
                <span className="inline-flex items-baseline gap-1 tabular-nums">
                  <span className="text-xs font-semibold text-foreground">
                    {xp.xpIntoLevel} XP
                  </span>
                  <span className="text-xs text-muted-foreground">
                    / {xp.xpForNextLevel}
                  </span>
                </span>
                {xpDelta !== null && (
                  <Badge
                    variant="success-light"
                    className="cd-motion-scale-fade tabular-nums"
                  >
                    +{xpDelta} XP
                  </Badge>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        tabIndex={0}
                        className={cn(
                          "inline-flex cursor-default items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          xp.streakDays > 0
                            ? "bg-warning-tint text-warning-tint-foreground"
                            : "bg-surface-secondary text-muted-foreground",
                        )}
                      >
                        <FireIcon className="size-3.5" aria-hidden="true" />
                        <span>{xp.streakDays}d</span>
                      </span>
                    }
                  />
                  <TooltipPopup side="top" sideOffset={6}>
                    {xp.streakDays > 0
                      ? `${xp.streakDays}-day streak · ${xp.todayXp}/${xp.dailyCap} XP today`
                      : `Complete 1 action today to start a streak · ${xp.todayXp}/${xp.dailyCap} XP today`}
                  </TooltipPopup>
                </Tooltip>

                <Link
                  href={hrefFor("/settings/assistant")}
                  className="shrink-0 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Preferences
                </Link>
              </div>
            </div>

            {/* 10-segment XP progress bar with hover tooltip */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    role="progressbar"
                    aria-label="Level XP progress"
                    aria-valuenow={xpPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    tabIndex={0}
                    className="grid w-full cursor-default grid-cols-10 gap-1 rounded-full py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {Array.from({ length: 10 }, (_, idx) => (
                      <span
                        key={idx}
                        aria-hidden="true"
                        className={cn(
                          "h-2 rounded-full transition-colors duration-300 motion-reduce:transition-none",
                          idx < filledXpSegments
                            ? "bg-primary"
                            : "bg-surface-secondary",
                        )}
                      />
                    ))}
                  </div>
                }
              />
              <TooltipPopup side="top" sideOffset={6}>
                {xp.todayXp} / {xp.dailyCap} XP today · {xpRemaining} XP to
                Level {xp.level + 1}
              </TooltipPopup>
            </Tooltip>
          </div>

          {compact ? (
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="tertiary"
                aria-expanded={milestonesOpen}
                onClick={() => setMilestonesOpen((v) => !v)}
                className="h-auto w-full justify-between gap-2 rounded-xl bg-card/85 px-3 py-2 text-left font-normal transition-colors hover:bg-surface-hover [&>span]:flex [&>span]:w-full [&>span]:items-center [&>span]:justify-between [&>span]:gap-2"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {nextBadge ? (
                    <StarIcon
                      className="size-4 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                  ) : (
                    <StarFilledIcon
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  )}
                  <span className="text-xs text-muted-foreground">
                    {nextBadge ? (
                      <>
                        <span className="font-semibold text-foreground">
                          Next: {nextBadge.title}
                        </span>
                        <span className="hidden sm:inline">
                          {" "}
                          — {shortMilestoneHint(nextBadge)}
                        </span>
                      </>
                    ) : (
                      <span className="font-semibold text-foreground">
                        All milestones unlocked
                      </span>
                    )}
                  </span>
                </span>

                <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                  <span>
                    {unlockedCount}/{xp.badges.length} badges
                  </span>
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
                      milestonesOpen && "rotate-180",
                    )}
                  />
                </span>
              </Button>

              {milestonesOpen && (
                <div className="cd-motion-fade-up flex flex-col gap-2">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {previewBadges.map((b) => (
                      <div
                        key={b.key}
                        className="flex items-start gap-2 rounded-xl bg-card px-3 py-2.5 shadow-100"
                      >
                        <div
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-full",
                            b.unlocked
                              ? "bg-primary-subtle text-primary"
                              : "bg-surface-secondary text-muted-foreground",
                          )}
                        >
                          {b.unlocked ? (
                            <StarFilledIcon
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <StarIcon className="size-3.5" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <span className="block text-xs font-semibold text-foreground">
                            {b.title}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {shortMilestoneHint(b)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end px-1">
                    <Link
                      href={hrefFor("/work")}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <span>View all {xp.badges.length} in Work Hub</span>
                      <ArrowRightIcon
                        className="size-3 shrink-0"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="text-xs text-muted-foreground">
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
