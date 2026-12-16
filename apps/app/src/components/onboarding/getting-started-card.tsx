"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PhoneIcon,
  RocketIcon,
  SparklesIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useCompanyHref } from "@/lib/company-urls";
import { useOptionalCaptureContext } from "@/modules/capture/capture-provider";
import {
  buildGettingStartedSteps,
  createInitialGettingStartedState,
  getGettingStartedStorageKey,
  mergeCompletedStepIds,
  parseGettingStartedStorage,
  toggleStepCompleted,
  type GettingStartedStep,
  type GettingStartedStepId,
  type MigrationSource,
} from "@/lib/getting-started";

export interface GettingStartedCardProps {
  companyId: string;
  companyName: string;
  migrationSource?: MigrationSource;
  initialOnboardingComplete?: boolean;
  isFreePlan?: boolean;
  hasItems?: boolean;
  hasSalesInvoice?: boolean;
}

export function GettingStartedCard({
  companyId,
  companyName,
  migrationSource = "none",
  initialOnboardingComplete = false,
  isFreePlan = false,
  hasItems = false,
  hasSalesInvoice = false,
}: GettingStartedCardProps) {
  const hrefFor = useCompanyHref();
  const capture = useOptionalCaptureContext();
  const storageKey = React.useMemo(
    () => getGettingStartedStorageKey(companyId),
    [companyId],
  );

  const [visible, setVisible] = React.useState(initialOnboardingComplete);
  const [collapsed, setCollapsed] = React.useState(false);
  const [effectiveMigration, setEffectiveMigration] =
    React.useState<MigrationSource>(migrationSource);
  const [completedIds, setCompletedIds] = React.useState<
    GettingStartedStepId[]
  >(["gst_profile"]);

  React.useEffect(() => {
    try {
      const existing = parseGettingStartedStorage(
        window.localStorage.getItem(storageKey),
      );

      if (initialOnboardingComplete) {
        const nextState = existing
          ? {
              ...existing,
              active: true,
              dismissed: false,
              migration:
                migrationSource !== "none"
                  ? migrationSource
                  : existing.migration,
            }
          : createInitialGettingStartedState(migrationSource);
        window.localStorage.setItem(storageKey, JSON.stringify(nextState));
        setVisible(true);
        setCollapsed(nextState.collapsed);
        setEffectiveMigration(nextState.migration);
        setCompletedIds(nextState.completedIds);
        return;
      }

      if (existing && existing.active && !existing.dismissed) {
        setVisible(true);
        setCollapsed(existing.collapsed);
        setEffectiveMigration(existing.migration);
        setCompletedIds(existing.completedIds);
      }
    } catch {
      // ignore storage errors
    }
  }, [initialOnboardingComplete, migrationSource, storageKey]);

  const steps = React.useMemo(
    () =>
      buildGettingStartedSteps({
        migrationSource: effectiveMigration,
        isFreePlan,
        hasItems,
        hasSalesInvoice,
      }),
    [effectiveMigration, hasItems, hasSalesInvoice, isFreePlan],
  );

  const resolvedCompletedIds = React.useMemo(
    () => mergeCompletedStepIds(completedIds, steps),
    [completedIds, steps],
  );

  const completedCount = resolvedCompletedIds.length;
  const totalCount = steps.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);
  const allDone = completedCount >= totalCount;

  const persistPatch = React.useCallback(
    (patch: {
      collapsed?: boolean;
      dismissed?: boolean;
      completedIds?: GettingStartedStepId[];
    }) => {
      try {
        const current =
          parseGettingStartedStorage(window.localStorage.getItem(storageKey)) ??
          createInitialGettingStartedState(effectiveMigration);
        const next = {
          ...current,
          ...patch,
          active: true,
        };
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    },
    [effectiveMigration, storageKey],
  );

  const handleToggleStep = (stepId: GettingStartedStepId) => {
    const nextIds = toggleStepCompleted(resolvedCompletedIds, stepId);
    setCompletedIds(nextIds);
    persistPatch({ completedIds: nextIds });
  };

  const handleToggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      persistPatch({ collapsed: next });
      return next;
    });
  };

  const handleDismiss = () => {
    setVisible(false);
    persistPatch({ dismissed: true });
  };

  const handleStepAction = (step: GettingStartedStep) => {
    if (step.actionKind === "companion" && capture?.openCompanion) {
      capture.openCompanion("inbox");
      return;
    }
  };

  if (!visible) return null;

  return (
    <section
      aria-label={`Getting Started with ${companyName}`}
      data-testid="getting-started-card"
      className="w-full overflow-hidden rounded-frame bg-card shadow-container ring-1 ring-ai-field-border/60 cd-stagger"
    >
      {/* Orchid-to-Sky AI Accent Hairline */}
      <div
        aria-hidden="true"
        className="h-1 w-full bg-linear-to-r from-orchid-500 via-iris-500 to-brand"
      />

      <div className="flex flex-col gap-4 p-card-pad">
        {/* Header Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-ai-field-bg text-ai">
                <RocketIcon className="size-3.5" aria-hidden="true" />
              </span>
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Getting Started with {companyName}
              </h2>
              <Badge variant={allDone ? "success-light" : "ai-light"}>
                {completedCount} of {totalCount} completed
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Complete these quick steps to bring your books live and unlock
              daily GST automation.
            </p>

            {/* Animated Progress Bar */}
            <div className="mt-1 flex items-center gap-3">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent}
                aria-label="Onboarding checklist progress"
                className="h-1.5 w-full max-w-64 overflow-hidden rounded-full bg-surface-secondary"
              >
                <div
                  className={cn(
                    "h-full w-full origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                    allDone
                      ? "bg-success"
                      : "bg-linear-to-r from-orchid-500 to-brand",
                  )}
                  style={{ transform: `scaleX(${progressPercent / 100})` }}
                />
              </div>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {progressPercent}%
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={handleToggleCollapsed}
              aria-expanded={!collapsed}
              className="gap-1 text-muted-foreground"
            >
              <span>{collapsed ? "Expand" : "Collapse"}</span>
              {collapsed ? (
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronUpIcon className="size-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Dismiss getting started checklist"
              onClick={handleDismiss}
              className="text-muted-foreground"
            >
              <XIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Checklist Items */}
        {!collapsed && (
          <ul className="divide-y divide-border/70 border-t border-border/70 pt-1">
            {steps.map((step) => {
              const checked = resolvedCompletedIds.includes(step.id);
              const checkboxId = `getting-started-${step.id}`;
              return (
                <li
                  key={step.id}
                  data-testid={`getting-started-step-${step.id}`}
                  className="flex flex-col gap-2.5 py-3 first:pt-2.5 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="pt-0.5">
                      <Checkbox
                        id={checkboxId}
                        checked={checked}
                        onCheckedChange={() => handleToggleStep(step.id)}
                        aria-label={`Mark "${step.title}" complete`}
                      />
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={checkboxId}
                          className={cn(
                            "cursor-pointer text-sm font-medium transition-colors",
                            checked
                              ? "text-muted-foreground line-through"
                              : "text-foreground",
                          )}
                        >
                          {step.title}
                        </label>
                        {step.badgeText && (
                          <Badge
                            variant={
                              step.actionKind === "upgrade"
                                ? "ai-light"
                                : "info-light"
                            }
                          >
                            {step.badgeText}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {step.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
                    {step.actionKind === "companion" &&
                    capture?.openCompanion ? (
                      <Button
                        type="button"
                        variant={checked ? "tertiary" : "secondary"}
                        size="sm"
                        onClick={() => handleStepAction(step)}
                        className="gap-1.5"
                      >
                        <PhoneIcon className="size-3.5" aria-hidden="true" />
                        <span>{step.ctaLabel}</span>
                      </Button>
                    ) : step.actionKind === "upgrade" && step.upgradeHref ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="gap-1.5 text-ai"
                        render={<Link href={hrefFor(step.upgradeHref)} />}
                      >
                        <SparklesIcon className="size-3.5" aria-hidden="true" />
                        <span>{step.ctaLabel}</span>
                      </Button>
                    ) : step.href ? (
                      <Button
                        type="button"
                        variant={checked ? "tertiary" : "secondary"}
                        size="sm"
                        className="gap-1.5"
                        render={<Link href={hrefFor(step.href)} />}
                      >
                        <span>{step.ctaLabel}</span>
                        <ArrowRightIcon
                          className="size-3.5"
                          aria-hidden="true"
                        />
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
