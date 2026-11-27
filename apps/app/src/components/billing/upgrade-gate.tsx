"use client";

import Link from "next/link";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import {
  ArrowLeftIcon,
  LockIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";

export function UpgradeGate({
  title,
  description,
  featureLabel = "Pro & Scale plans",
  currentPlanLabel,
  ctaLabel,
  ctaHref = "/billing/plans",
  backHref = "/vouchers/new",
  backLabel = "Back to entries",
}: {
  title?: string;
  description?: string;
  featureLabel?: string;
  currentPlanLabel?: string;
  ctaLabel?: string;
  ctaHref?: string;
  backHref?: string;
  backLabel?: string;
}) {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubCustomDocs;

  return (
    <div
      data-testid="upgrade-gate"
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-6"
    >
      <FramePanel className="flex flex-col items-start gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface-secondary text-foreground">
            <LockIcon aria-hidden="true" className="size-4" />
          </span>
          <Badge variant="warning-light" size="sm">
            {featureLabel}
          </Badge>
          {currentPlanLabel && (
            <Badge variant="outline" size="sm">
              Current: {currentPlanLabel}
            </Badge>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-base font-semibold text-foreground">
            {title ?? m.upgradeTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {description ?? m.upgradeDescription}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            size="sm"
            variant="primary"
            render={<Link href={ctaHref} />}
          >
            <SparklesIcon aria-hidden="true" className="size-3.5" />
            <span className="truncate">{ctaLabel ?? m.upgradeCta}</span>
          </Button>
          {backHref && (
            <Button
              size="sm"
              variant="secondary"
              render={<Link href={backHref} />}
            >
              <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
              <span className="truncate">{backLabel}</span>
            </Button>
          )}
        </div>
      </FramePanel>
    </div>
  );
}
