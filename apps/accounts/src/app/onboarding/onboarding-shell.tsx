"use client";

import * as React from "react";
import { appUrl } from "@coridawn/config/urls";
import type {
  OnboardingPlanChoice,
  OnboardingRoleIntent,
} from "@coridawn/services";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { CoridawnSquircleMark } from "@coridawn/ui/components/ui/icons/brand";
import {
  CaretLeftIcon,
  CaretRightIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { cn } from "@coridawn/ui/lib/utils";
import { WorkspaceSidebarPreview } from "./components/workspace-sidebar-preview";
import { StepAssembly } from "./steps/step-assembly";
import { StepIdentity } from "./steps/step-identity";
import { StepIndustry } from "./steps/step-industry";
import { StepMigration } from "./steps/step-migration";
import { StepPlan } from "./steps/step-plan";
import { StepRole } from "./steps/step-role";
import type { OnboardingShellProps, OnboardingWizardState } from "./types";

const STEP_LABELS = [
  "Role",
  "Business Identity",
  "Industry & AI",
  "Books & Migration",
  "Plan",
] as const;

export function OnboardingShell({
  userEmail,
  userName,
  initialState,
  plans,
  pendingInvitations,
  documentExtractionEnabled,
  initialCheckoutBanner,
}: OnboardingShellProps) {
  const [state, setState] = React.useState<OnboardingWizardState>(initialState);
  const [direction, setDirection] = React.useState<"forward" | "back">(
    "forward",
  );
  const [mobilePreviewOpen, setMobilePreviewOpen] = React.useState(false);
  const [savingStatus, setSavingStatus] = React.useState<
    "idle" | "saving" | "saved"
  >("idle");
  const [acceptingInviteId, setAcceptingInviteId] = React.useState<
    string | null
  >(null);
  const [inviteError, setInviteError] = React.useState<string | null>(null);
  const firstRenderRef = React.useRef(true);

  const patchState = React.useCallback(
    (patch: Partial<OnboardingWizardState>) => {
      setState((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  // 500ms debounced draft auto-save across steps 1..5
  React.useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    if (state.step >= 6) return;

    const timer = setTimeout(() => {
      setSavingStatus("saving");
      void fetch("/api/onboarding/draft", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: state.draftId,
          mode: state.mode,
          currentStep: state.step,
          roleIntent: state.roleIntent ?? undefined,
          data: {
            gstRegistered: state.gstRegistered,
            gstin: state.gstin,
            gstRegistrationType: state.gstRegistrationType,
            gstVerifiedStatus: state.gstVerifiedStatus ?? undefined,
            legalName: state.legalName,
            tradeName: state.tradeName,
            handle: state.handle,
            stateCode: state.stateCode,
            businessConstitution: state.businessConstitution,
            address: state.address,
            city: state.city,
            pincode: state.pincode,
            email: state.email,
            phone: state.phone,
            industryTags: state.industryTags,
            industryDescription: state.industryDescription,
            migration: state.migration,
            importJobId: state.importJobId ?? undefined,
          },
          aiTailorResult: state.aiTailorResult ?? undefined,
          selectedPlan: state.selectedPlan ?? undefined,
          billingInterval: state.billingInterval,
          checkoutSubscriptionId: state.checkoutSubscriptionId ?? undefined,
          checkoutStatus: state.checkoutStatus ?? undefined,
        }),
      })
        .then(() => {
          setSavingStatus("saved");
        })
        .catch(() => {
          setSavingStatus("idle");
        });
    }, 500);

    return () => clearTimeout(timer);
  }, [state]);

  const minStep = state.mode === "new-company" ? 2 : 1;
  const visibleStepCount = state.mode === "new-company" ? 4 : 5;
  const activeBarIndex =
    state.mode === "new-company"
      ? Math.max(0, Math.min(3, state.step - 2))
      : Math.max(0, Math.min(4, state.step - 1));

  const goToStep = React.useCallback(
    (nextStep: number) => {
      setState((prev) => {
        setDirection(nextStep >= prev.step ? "forward" : "back");
        return { ...prev, step: nextStep };
      });
    },
    [],
  );

  const handleBack = React.useCallback(() => {
    if (state.step <= minStep || state.step >= 6) return;
    goToStep(state.step - 1);
  }, [goToStep, minStep, state.step]);

  const handleAcceptInvitation = async (invitationId: string) => {
    setAcceptingInviteId(invitationId);
    setInviteError(null);
    try {
      const res = await fetch("/api/onboarding/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        handle?: string;
        redirectUrl?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        throw new Error(data?.error ?? "Unable to accept team invitation.");
      }

      const target =
        data.redirectUrl ??
        appUrl(
          `/c/${encodeURIComponent(data.handle ?? "")}?onboarding=complete&migration=none`,
        );
      window.location.assign(target);
    } catch (err) {
      setInviteError(
        err instanceof Error ? err.message : "Failed to join team workspace.",
      );
      setAcceptingInviteId(null);
    }
  };

  const handleRoleContinue = (roleOverride?: OnboardingRoleIntent) => {
    const nextRole = roleOverride ?? state.roleIntent;
    if (!nextRole) return;
    setDirection("forward");
    setState((prev) => ({
      ...prev,
      roleIntent: nextRole,
      step: 2,
    }));
  };

  const handleAdvanceWithPlan = (planChoice: OnboardingPlanChoice) => {
    setDirection("forward");
    setState((prev) => ({
      ...prev,
      selectedPlan: planChoice,
      step: 6,
    }));
  };

  return (
    <div className="min-h-dvh w-full bg-surface text-foreground lg:grid lg:grid-cols-[260px_1fr]">
      {/* Left Panel (260px on lg+) — Live Workspace Sidebar Preview */}
      <aside
        aria-label="Live workspace preview"
        className="hidden border-r border-border lg:block"
      >
        <div className="sticky top-0 h-dvh">
          <WorkspaceSidebarPreview state={state} className="h-full" />
        </div>
      </aside>

      {/* Right Stage */}
      <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-surface">
        {/* Atmospheric Sky-to-Orchid top wash (~120px) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-30 bg-linear-to-r from-sky-100/75 via-azure-100/45 to-orchid-100/70 dark:from-sky-950/45 dark:via-azure-950/25 dark:to-orchid-950/40"
        />

        {/* Top bar inside stage: back button, progress bar, draft save badge, mobile preview pill */}
        <header className="relative z-10 mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pt-5 sm:px-8 sm:pt-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {state.step > minStep && state.step < 6 ? (
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  onClick={handleBack}
                  aria-label="Go back to previous step"
                  className="rounded-full bg-card/90 backdrop-blur-xs"
                >
                  <CaretLeftIcon className="size-4" />
                </Button>
              ) : (
                <div className="flex items-center gap-2 lg:hidden">
                  <CoridawnSquircleMark className="size-7 rounded-lg" />
                  <span className="text-sm font-semibold text-foreground">
                    Coridawn
                  </span>
                </div>
              )}

              <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
                <span>
                  {state.mode === "new-company"
                    ? "Adding new company"
                    : userName
                      ? `Signed in as ${userName}`
                      : userEmail}
                </span>
                {savingStatus === "saved" ? (
                  <Badge variant="outline">Draft saved</Badge>
                ) : savingStatus === "saving" ? (
                  <Badge variant="outline">Saving…</Badge>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setMobilePreviewOpen((o) => !o)}
                aria-expanded={mobilePreviewOpen}
                className="gap-1.5 rounded-full bg-card/90 lg:hidden"
              >
                <span className="max-w-28 truncate">
                  {state.tradeName || state.legalName || "Preview"}
                </span>
                <CaretRightIcon
                  className={cn(
                    "size-3 transition-transform motion-reduce:transition-none",
                    mobilePreviewOpen ? "rotate-90" : "",
                  )}
                />
              </Button>

              {state.step < 6 ? (
                <span className="text-xs font-medium text-muted-foreground">
                  Step {activeBarIndex + 1} of {visibleStepCount}
                </span>
              ) : null}
            </div>
          </div>

          {mobilePreviewOpen ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-card lg:hidden">
              <WorkspaceSidebarPreview state={state} />
            </div>
          ) : null}

          {state.step < 6 ? (
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={visibleStepCount}
              aria-valuenow={activeBarIndex + 1}
              aria-label={STEP_LABELS[state.step - 1] ?? "Onboarding progress"}
              className={cn(
                "grid gap-1.5",
                visibleStepCount === 4 ? "grid-cols-4" : "grid-cols-5",
              )}
            >
              {Array.from({ length: visibleStepCount }).map((_, idx) => {
                const filled = idx <= activeBarIndex;
                return (
                  <div
                    key={idx}
                    className={cn(
                      "h-1.5 rounded-full transition-colors",
                      filled
                        ? "bg-sky-500 dark:bg-sky-400"
                        : "bg-border",
                    )}
                  />
                );
              })}
            </div>
          ) : null}
        </header>

        {/* Main step canvas */}
        <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:px-8 sm:py-10">
          <div
            key={state.step}
            className={cn(
              direction === "forward"
                ? "animate-cd-step-forward"
                : "animate-cd-step-back",
            )}
          >
            {state.step === 1 ? (
              <StepRole
                selectedRole={state.roleIntent}
                pendingInvitations={pendingInvitations}
                onSelectRole={(role) => patchState({ roleIntent: role })}
                onContinue={handleRoleContinue}
                onAcceptInvitation={handleAcceptInvitation}
                acceptingInviteId={acceptingInviteId}
                inviteError={inviteError}
              />
            ) : null}

            {state.step === 2 ? (
              <StepIdentity
                state={state}
                documentExtractionEnabled={documentExtractionEnabled}
                onPatch={patchState}
                onContinue={() => goToStep(3)}
              />
            ) : null}

            {state.step === 3 ? (
              <StepIndustry
                state={state}
                onPatch={patchState}
                onContinue={() => goToStep(4)}
              />
            ) : null}

            {state.step === 4 ? (
              <StepMigration
                state={state}
                documentExtractionEnabled={documentExtractionEnabled}
                onPatch={patchState}
                onContinue={() => goToStep(5)}
                onSkip={() => {
                  patchState({
                    migration: "none",
                    importJobId: null,
                    importSummary: null,
                  });
                  goToStep(5);
                }}
              />
            ) : null}

            {state.step === 5 ? (
              <StepPlan
                state={state}
                plans={plans}
                checkoutBanner={initialCheckoutBanner}
                onPatch={patchState}
                onAdvanceWithPlan={handleAdvanceWithPlan}
              />
            ) : null}

            {state.step === 6 ? (
              <StepAssembly
                state={state}
                onBackToPlan={() => goToStep(5)}
              />
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
