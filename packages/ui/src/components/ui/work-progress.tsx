"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { cn } from "@indisoftpro/ui/lib/utils";

export function ProgressRing({
  score,
  max = 1000,
  label,
  className,
}: {
  score: number | null;
  max?: number;
  label?: string;
  className?: string;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const ratio =
    score === null ? 0.12 : Math.max(0, Math.min(1, score / Math.max(1, max)));
  const dashOffset = circumference * (1 - ratio);

  return (
    <div
      className={cn(
        "relative inline-flex size-24 shrink-0 items-center justify-center",
        className,
      )}
    >
      <svg viewBox="0 0 80 80" className="size-24 -rotate-90" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          className="text-border"
        />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={cn(
            "transition-[stroke-dashoffset] duration-300 ease-standard motion-reduce:transition-none",
            score === null ? "text-muted-foreground" : "text-primary",
          )}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-bold tracking-tight text-foreground tabular-nums">
          {score === null ? "—" : score}
        </span>
        {label && (
          <span className="text-xs text-muted-foreground">{label}</span>
        )}
      </div>
    </div>
  );
}

export function XpBar({
  level,
  xpIntoLevel,
  xpForNextLevel,
  totalXp,
  className,
}: {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  totalXp: number;
  className?: string;
}) {
  const pct =
    xpForNextLevel > 0
      ? Math.max(4, Math.min(100, Math.round((xpIntoLevel / xpForNextLevel) * 100)))
      : 100;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-foreground tabular-nums">
          Level {level}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {totalXp} XP · {xpIntoLevel}/{xpForNextLevel}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={xpIntoLevel}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, xpForNextLevel)}
        className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 ease-standard motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function StreakFlame({
  days,
  className,
}: {
  days: number;
  className?: string;
}) {
  return (
    <Badge
      variant={days > 0 ? "warning-light" : "secondary"}
      className={cn("gap-1 tabular-nums", className)}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3.5"
        aria-hidden="true"
      >
        <path d="M12 3c2.5 3 5 5.6 5 9.5a5 5 0 1 1-10 0c0-1.9.8-3.8 2-5.4 0 1.4.8 2.4 1.8 2.9-.5-2.1-.1-4.8 1.2-7Z" />
      </svg>
      <span>{days}d streak</span>
    </Badge>
  );
}

export function WorkBadgeMedal({
  badgeKey,
  title,
  unlocked,
}: {
  badgeKey: string;
  title: string;
  unlocked: boolean;
}) {
  return (
    <div
      title={title}
      data-testid={`work-badge-${badgeKey}`}
      data-unlocked={unlocked ? "true" : "false"}
      className={cn(
        "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
        unlocked
          ? "border-primary/30 bg-surface-secondary text-foreground"
          : "border-border bg-card text-muted-foreground opacity-65",
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={cn("size-4 shrink-0", unlocked ? "text-primary" : "text-muted-foreground")}
      >
        {badgeKey === "streak_7d" || badgeKey === "streak_30d" ? (
          <path d="M12 3c2.5 3 5 5.6 5 9.5a5 5 0 1 1-10 0c0-2 .8-3.8 2-5.4 0 1.4.8 2.4 1.8 2.9-.5-2.1-.1-4.8 1.2-7Z" />
        ) : badgeKey === "score_steady" || badgeKey === "score_strong" ? (
          <>
            <circle cx="12" cy="10" r="6" />
            <path d="M9 15.5 8 21l4-2 4 2-1-5.5" />
          </>
        ) : (
          <>
            <path d="M12 2 15 8l6.5.9-4.7 4.6 1.1 6.5L12 17l-5.9 3 1.1-6.5L2.5 8.9 9 8Z" />
          </>
        )}
      </svg>
      <span className="truncate font-medium">{title}</span>
    </div>
  );
}

export function QuietAchievementToast({
  visible,
  label,
}: {
  visible: boolean;
  label: string;
}) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 right-5 z-30 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-sm transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
    >
      {label}
    </div>
  );
}
