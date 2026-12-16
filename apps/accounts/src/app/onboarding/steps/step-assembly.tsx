"use client";

import * as React from "react";
import { appUrl } from "@coridawn/config/urls";
import { GST_STATE_MAP } from "@coridawn/tax";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  SparkleIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { cn } from "@coridawn/ui/lib/utils";
import { ThinkingBlocksLoader } from "../components/thinking-blocks-loader";
import type { OnboardingWizardState } from "../types";

export function StepAssembly({
  state,
  onBackToPlan,
  onCompletedRedirect,
}: {
  state: OnboardingWizardState;
  onBackToPlan: () => void;
  onCompletedRedirect?: (redirectUrl: string) => void;
}) {
  const [phaseIdx, setPhaseIdx] = React.useState(0);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [completedUrl, setCompletedUrl] = React.useState<string | null>(null);
  const attemptRef = React.useRef(0);
  const [retryCounter, setRetryCounter] = React.useState(0);

  const stateName = state.stateCode
    ? GST_STATE_MAP.get(state.stateCode) ?? `State ${state.stateCode}`
    : "Maharashtra";

  const milestones = React.useMemo(
    () => [
      `Claiming workspace coridawn.com/c/${state.handle || "your-company"}`,
      `Configuring FY 2026–27 & ${stateName} CGST / SGST / IGST ledgers`,
      state.industryTags.length > 0
        ? `Applying AI presets for ${state.industryTags.slice(0, 2).join(" & ")}`
        : "Applying Indian GST chart of accounts",
      state.selectedPlan === "pro_trial"
        ? "Attaching your 14-day Pro Trial & unlocking AI features"
        : "Activating Free workspace & launching dashboard",
    ],
    [state.handle, state.industryTags, state.selectedPlan, stateName],
  );

  React.useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    for (let i = 1; i < milestones.length; i += 1) {
      timers.push(setTimeout(() => setPhaseIdx(i), i * 650));
    }
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [milestones.length, retryCounter]);

  React.useEffect(() => {
    const currentAttempt = ++attemptRef.current;
    setErrorMessage(null);

    const idempotencyKey = `onb-v2-${state.draftId}`;
    const payload = {
      draftId: state.draftId,
      idempotencyKey,
      roleIntent: state.roleIntent ?? "business_owner",
      legalName: (state.legalName || state.tradeName).trim(),
      tradeName: state.tradeName.trim() || undefined,
      handle: state.handle.trim().toLowerCase(),
      gstRegistered: state.gstRegistered,
      gstin: state.gstRegistered && state.gstin.trim() ? state.gstin.trim() : undefined,
      gstRegistrationType: state.gstRegistered ? state.gstRegistrationType : "unregistered",
      businessConstitution: state.businessConstitution,
      stateCode: state.stateCode || "27",
      address: state.address.trim() || undefined,
      city: state.city.trim() || undefined,
      pincode: state.pincode.trim() || undefined,
      email: state.email.trim() || undefined,
      phone: state.phone.trim() || undefined,
      industryTags: state.industryTags,
      industryDescription: state.industryDescription.trim() || undefined,
      aiPresets: state.aiTailorResult
        ? {
            suggestedCategories: state.aiTailorResult.suggestedCategories,
            defaultGstRates: state.aiTailorResult.defaultGstRates,
            unitsOfMeasure: state.aiTailorResult.unitsOfMeasure,
            enableBatches: state.aiTailorResult.enableBatches,
            enableSerialNumbers: state.aiTailorResult.enableSerialNumbers,
            enableCostCenters: state.aiTailorResult.enableCostCenters,
            sampleLedgers: state.aiTailorResult.sampleLedgers,
            friendlySummary: state.aiTailorResult.friendlySummary,
          }
        : undefined,
      migration: state.migration,
      importJobId: state.importJobId || undefined,
      planChoice: state.selectedPlan ?? "free",
      billingInterval: state.billingInterval,
      checkoutSubscriptionId: state.checkoutSubscriptionId || undefined,
    };

    const run = async () => {
      try {
        const res = await fetch("/api/onboarding/complete", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          handle?: string;
          redirectUrl?: string;
          error?: string;
        } | null;

        if (currentAttempt !== attemptRef.current) return;

        if (!res.ok || !data?.ok) {
          throw new Error(
            data?.error ?? "Could not finish workspace provisioning.",
          );
        }

        const fallbackTarget = appUrl(
          `/c/${encodeURIComponent(data.handle ?? state.handle)}?onboarding=complete&migration=${encodeURIComponent(state.migration)}`,
        );
        const target = data.redirectUrl ?? fallbackTarget;
        setPhaseIdx(milestones.length);
        setCompletedUrl(target);

        if (onCompletedRedirect) {
          onCompletedRedirect(target);
        } else {
          setTimeout(() => {
            window.location.assign(target);
          }, 500);
        }
      } catch (err) {
        if (currentAttempt !== attemptRef.current) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Something went wrong while creating your workspace.",
        );
      }
    };

    void run();
  }, [milestones.length, onCompletedRedirect, retryCounter, state]);

  return (
    <div className="mx-auto max-w-md space-y-6 py-6 text-center">
      <div className="flex justify-center">
        <ThinkingBlocksLoader />
      </div>

      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-orchid-600 dark:text-orchid-300">
          <SparkleIcon className="size-3.5" />
          <span>Coridawn AI Workspace Assembly</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {completedUrl
            ? "Your workspace is ready!"
            : "Building your accounting workspace"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Setting up GST books, UQC stock rules, and ledgers in one atomic
          transaction.
        </p>
      </div>

      <ul className="space-y-2.5 rounded-2xl border border-border bg-card p-4 text-left">
        {milestones.map((item, idx) => {
          const done = Boolean(completedUrl) || idx < phaseIdx;
          const active = !completedUrl && idx === phaseIdx && !errorMessage;
          return (
            <li
              key={item}
              className={cn(
                "flex items-center gap-2.5 text-xs transition-colors",
                done
                  ? "font-medium text-foreground"
                  : active
                    ? "font-medium text-sky-700 dark:text-sky-300"
                    : "text-muted-foreground",
              )}
            >
              <CheckCircleIcon
                className={cn(
                  "size-4 shrink-0",
                  done
                    ? "text-jade-600 dark:text-jade-400"
                    : active
                      ? "text-sky-500"
                      : "text-muted-foreground/40",
                )}
              />
              <span>{item}</span>
            </li>
          );
        })}
      </ul>

      {errorMessage ? (
        <div className="space-y-3 text-left">
          <Alert variant="error">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onBackToPlan}
            >
              Back to plan step
            </Button>
            <Button
              type="button"
              onClick={() => setRetryCounter((n) => n + 1)}
            >
              Retry setup
            </Button>
          </div>
        </div>
      ) : null}

      {completedUrl ? (
        <Button
          type="button"
          size="md"
          className="gap-2"
          onClick={() => window.location.assign(completedUrl)}
        >
          <span>Open Workspace</span>
          <ArrowRightIcon className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}
