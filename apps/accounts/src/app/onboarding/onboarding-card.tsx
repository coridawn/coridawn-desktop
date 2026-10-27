"use client";

import * as React from "react";
import { Stepper, type StepItem } from "./components/stepper";
import { CompanyCardPreview } from "./components/company-card-preview";
import { StepHowToStart, type OnboardingSource } from "./steps/step-how-to-start";
import { StepBridge } from "./steps/step-bridge";
import { StepFileUpload } from "./steps/step-file-upload";
import { StepReview, type CompanyDetailsData } from "./steps/step-review";
import { StepLogo } from "./steps/step-logo";
import { StepFinish } from "./steps/step-finish";
import type { ImportCompanyProfile } from "@/lib/import/adapter";

const WIZARD_STEPS: StepItem[] = [
  { id: "start", title: "Start Mode", description: "Fresh or import" },
  { id: "source", title: "Source Setup", description: "Connect or file" },
  { id: "review", title: "Company Details", description: "Verify legal profile" },
  { id: "logo", title: "Branding", description: "Logo & identicon" },
  { id: "finish", title: "Launch", description: "Confirm & create" },
];

export function OnboardingCard() {
  const [currentStepIndex, setCurrentStepIndex] = React.useState(0);
  const [source, setSource] = React.useState<OnboardingSource>("fresh");
  const [importJobId, setImportJobId] = React.useState<string | undefined>();
  const [logoDataUri, setLogoDataUri] = React.useState<string | undefined>();
  const [logoSeed, setLogoSeed] = React.useState<string | undefined>("seed_default");

  const [companyData, setCompanyData] = React.useState<CompanyDetailsData>({
    legalName: "",
    tradeName: "",
    businessType: "pvt_ltd",
    address: "",
    stateCode: "27", // Maharashtra default
    gstin: "",
    pan: "",
    email: "",
    phone: "",
    fyStart: "2026-04-01",
    booksBeginDate: "2026-04-01",
    currency: "INR",
    numberFormat: "indian",
    fromTallyFields: {},
  });

  const [draftLoaded, setDraftLoaded] = React.useState(false);

  // 1. Load draft on initial mount
  React.useEffect(() => {
    async function loadDraft() {
      try {
        const res = await fetch("/api/onboarding/draft");
        if (res.ok) {
          const json = await res.json();
          if (json.draft && json.draft.data) {
            const d = json.draft.data;
            if (d.companyData) setCompanyData(d.companyData);
            if (d.source) setSource(d.source);
            if (d.importJobId) setImportJobId(d.importJobId);
            if (d.logoDataUri) setLogoDataUri(d.logoDataUri);
            if (d.logoSeed) setLogoSeed(d.logoSeed);
            if (typeof d.stepIndex === "number") setCurrentStepIndex(d.stepIndex);
          }
        }
      } catch {
        // Fallback to fresh start
      } finally {
        setDraftLoaded(true);
      }
    }
    loadDraft();
  }, []);

  // 2. Autosave draft on meaningful state changes
  React.useEffect(() => {
    if (!draftLoaded) return;
    const timeout = setTimeout(async () => {
      try {
        await fetch("/api/onboarding/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentStep: WIZARD_STEPS[currentStepIndex]?.id || "start",
            sourcePath: source,
            data: {
              stepIndex: currentStepIndex,
              source,
              importJobId,
              logoDataUri,
              logoSeed,
              companyData,
            },
          }),
        });
      } catch {
        // Draft autosave retry on next change
      }
    }, 600);

    return () => clearTimeout(timeout);
  }, [currentStepIndex, source, importJobId, logoDataUri, logoSeed, companyData, draftLoaded]);

  const handleSourceContinue = () => {
    if (source === "fresh") {
      // Skip source setup and jump directly to Review step
      setCurrentStepIndex(2);
    } else {
      // Move to bridge or file setup step
      setCurrentStepIndex(1);
    }
  };

  const handleProfileImported = (profile: ImportCompanyProfile, jobId: string) => {
    setImportJobId(jobId);
    setCompanyData((prev) => ({
      ...prev,
      legalName: profile.legalName || prev.legalName,
      tradeName: profile.tradeName || prev.tradeName,
      businessType: profile.businessType || prev.businessType,
      address: profile.address || prev.address,
      stateCode: profile.stateCode || prev.stateCode,
      gstin: profile.gstin || prev.gstin,
      pan: profile.pan || prev.pan,
      email: profile.email || prev.email,
      phone: profile.phone || prev.phone,
      fyStart: profile.fyStart || prev.fyStart,
      booksBeginDate: profile.booksBeginDate || prev.booksBeginDate,
      currency: profile.currency || prev.currency,
      fromTallyFields: {
        legalName: !!profile.legalName,
        tradeName: !!profile.tradeName,
        address: !!profile.address,
        stateCode: !!profile.stateCode,
        gstin: !!profile.gstin,
        pan: !!profile.pan,
        fyStart: !!profile.fyStart,
        booksBeginDate: !!profile.booksBeginDate,
      },
    }));

    // Advance to Review step
    setCurrentStepIndex(2);
  };

  const getSourceBadge = () => {
    if (source === "bridge") return "Import from Tally (Bridge)";
    if (source === "file") return "Import from File";
    return undefined;
  };

  return (
    <div className="flex w-full max-w-6xl flex-col rounded-2xl border border-border bg-card shadow-xl/5 overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
        {/* Left Column: Vertical Stepper */}
        <aside className="border-b lg:border-b-0 lg:border-e border-border bg-surface/50 p-6 lg:p-8 lg:col-span-3">
          <Stepper
            steps={WIZARD_STEPS}
            currentStepIndex={currentStepIndex}
            onStepClick={(idx) => {
              // Only allow navigating backward to completed steps
              if (idx < currentStepIndex) {
                setCurrentStepIndex(idx);
              }
            }}
          />
        </aside>

        {/* Center Column: Active Step Interactive Form */}
        <section className="p-6 lg:p-8 lg:col-span-5 flex flex-col justify-between">
          <div>
            {currentStepIndex === 0 && (
              <StepHowToStart
                selectedSource={source}
                onSelectSource={(s) => setSource(s)}
                onContinue={handleSourceContinue}
              />
            )}

            {currentStepIndex === 1 && source === "bridge" && (
              <StepBridge
                onBack={() => setCurrentStepIndex(0)}
                onProfileReceived={handleProfileImported}
              />
            )}

            {currentStepIndex === 1 && source === "file" && (
              <StepFileUpload
                onBack={() => setCurrentStepIndex(0)}
                onProfileExtracted={handleProfileImported}
              />
            )}

            {currentStepIndex === 2 && (
              <StepReview
                data={companyData}
                onChange={(update) => setCompanyData((prev) => ({ ...prev, ...update }))}
                onBack={() => {
                  if (source === "fresh") setCurrentStepIndex(0);
                  else setCurrentStepIndex(1);
                }}
                onContinue={() => setCurrentStepIndex(3)}
              />
            )}

            {currentStepIndex === 3 && (
              <StepLogo
                companyName={companyData.legalName}
                logoDataUri={logoDataUri}
                logoSeed={logoSeed}
                onChange={({ logoDataUri: uri, logoSeed: seed }) => {
                  setLogoDataUri(uri);
                  setLogoSeed(seed);
                }}
                onBack={() => setCurrentStepIndex(2)}
                onContinue={() => setCurrentStepIndex(4)}
              />
            )}

            {currentStepIndex === 4 && (
              <StepFinish
                data={companyData}
                sourceType={source}
                importJobId={importJobId}
                logoDataUri={logoDataUri}
                logoSeed={logoSeed}
                onBack={() => setCurrentStepIndex(3)}
              />
            )}
          </div>
        </section>

        {/* Right Column: Live Company Card Preview */}
        <aside className="border-t lg:border-t-0 lg:border-s border-border bg-surface/30 p-6 lg:p-8 lg:col-span-4 flex flex-col justify-center">
          <CompanyCardPreview
            legalName={companyData.legalName}
            tradeName={companyData.tradeName}
            gstin={companyData.gstin}
            stateCode={companyData.stateCode}
            fyStart={companyData.fyStart}
            booksBeginDate={companyData.booksBeginDate}
            logoDataUri={logoDataUri}
            sourceBadge={getSourceBadge()}
          />
        </aside>
      </div>
    </div>
  );
}
