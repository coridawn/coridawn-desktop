"use client";

import * as React from "react";
import type { OnboardingMigrationChoice } from "@coridawn/services";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { FileUpload } from "@coridawn/ui/components/ui/file-upload";
import { BooksIcon as BooksDuotoneIcon } from "@coridawn/ui/components/ui/icons/duotone";
import {
  ArrowRightIcon,
  BooksIcon,
  CheckCircleIcon,
  FilePdfIcon,
  SparkleIcon,
  UploadSimpleIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { cn } from "@coridawn/ui/lib/utils";
import { StepBridge } from "./step-bridge";
import type { OnboardingWizardState } from "../types";

interface MigrationCard {
  id: OnboardingMigrationChoice;
  title: string;
  subtitle: string;
  badge?: string;
}

const MIGRATION_CARDS: MigrationCard[] = [
  {
    id: "none",
    title: "Start fresh for FY 2026–27",
    subtitle:
      "Clean Indian GST chart of accounts, vouchers, and opening balances ready to go.",
    badge: "Fastest",
  },
  {
    id: "tally",
    title: "Bring data from TallyPrime",
    subtitle:
      "Connect Coridawn Tally Bridge live or upload a Tally XML / backup export.",
  },
  {
    id: "busy",
    title: "Migrate from Busy",
    subtitle:
      "Import Busy XML / Excel party masters, stock items, and closing balances.",
  },
  {
    id: "vyapaar",
    title: "Migrate from Vyapar",
    subtitle:
      "Upload Vyapar Excel / CSV or JSON export to carry forward customers & items.",
  },
];

export function StepMigration({
  state,
  documentExtractionEnabled,
  onPatch,
  onContinue,
  onSkip,
}: {
  state: OnboardingWizardState;
  documentExtractionEnabled: boolean;
  onPatch: (patch: Partial<OnboardingWizardState>) => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const [tallySubMode, setTallySubMode] = React.useState<"upload" | "bridge">(
    "upload",
  );
  const [uploadBusy, setUploadBusy] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const cards = React.useMemo(() => {
    if (!documentExtractionEnabled) return MIGRATION_CARDS;
    return [
      ...MIGRATION_CARDS,
      {
        id: "invoice" as const,
        title: "Upload a sample invoice (AI Extract)",
        subtitle:
          "Drop a PDF/image bill so AI pre-aligns tax rates, HSN style, and invoice numbering.",
        badge: "AI Beta",
      },
    ];
  }, [documentExtractionEnabled]);

  const handleImportUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setUploadBusy(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append("file", file);

      if (state.migration === "invoice") {
        const res = await fetch("/api/onboarding/extract-document", {
          method: "POST",
          body: form,
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          invoiceNumber?: string | null;
          totalAmount?: string | null;
          gstin?: string | null;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error ?? "Could not extract invoice details.");
        }
        const summaryParts = [
          file.name,
          data.invoiceNumber ? `Inv #${data.invoiceNumber}` : null,
          data.totalAmount ? `₹${data.totalAmount}` : null,
        ].filter(Boolean);
        onPatch({
          importJobId: null,
          importSummary: `Sample bill indexed (${summaryParts.join(" · ")})`,
        });
      } else {
        const res = await fetch("/api/onboarding/import/file", {
          method: "POST",
          body: form,
        });
        const data = (await res.json().catch(() => null)) as {
          success?: boolean;
          jobId?: string;
          profile?: {
            legalName?: string;
            companyName?: string;
            gstin?: string;
            ledgerCount?: number;
            voucherCount?: number;
          };
          error?: string;
        } | null;
        if (!res.ok || !data?.success) {
          throw new Error(data?.error ?? "Migration file import failed.");
        }
        const label =
          data.profile?.companyName ??
          data.profile?.legalName ??
          file.name;
        onPatch({
          importJobId: data.jobId ?? null,
          importSummary: `Imported backup from ${label}`,
        });
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to process file.",
      );
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="inline-flex size-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300">
          <BooksDuotoneIcon className="size-8" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            How should we start your books?
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Start cleanly for FY 2026–27 or bring existing masters from Tally,
            Busy, or Vyapar. You can always import later too.
          </p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {cards.map((card) => {
          const selected = state.migration === card.id;
          return (
            <Button
              key={card.id}
              type="button"
              variant="secondary"
              onClick={() => {
                setUploadError(null);
                onPatch({
                  migration: card.id,
                  ...(card.id === "none"
                    ? { importJobId: null, importSummary: null }
                    : {}),
                });
              }}
              aria-pressed={selected}
              className={cn(
                "h-auto w-full flex-col items-start justify-start rounded-xl px-4 py-3.5 text-left whitespace-normal transition-colors",
                selected
                  ? "border-sky-500 bg-sky-50/70 text-foreground hover:bg-sky-50 dark:border-sky-400 dark:bg-sky-950/35"
                  : "border-border bg-card text-foreground hover:border-border-hover hover:bg-surface-secondary",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {card.id === "invoice" ? (
                    <FilePdfIcon className="size-4 shrink-0 text-orchid-600 dark:text-orchid-300" />
                  ) : card.id === "none" ? (
                    <SparkleIcon className="size-4 shrink-0 text-sky-600 dark:text-sky-300" />
                  ) : (
                    <BooksIcon className="size-4 shrink-0 text-sky-600 dark:text-sky-300" />
                  )}
                  <span className="text-sm font-semibold">{card.title}</span>
                </div>
                {card.badge ? (
                  <Badge
                    variant={card.id === "invoice" ? "info-light" : "success-light"}
                  >
                    {card.badge}
                  </Badge>
                ) : selected ? (
                  <CheckCircleIcon className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
                ) : null}
              </div>
              <p className="mt-1.5 text-xs font-normal leading-relaxed text-muted-foreground">
                {card.subtitle}
              </p>
            </Button>
          );
        })}
      </div>

      {state.migration !== "none" ? (
        <div className="space-y-4 rounded-xl border border-border bg-surface-secondary/60 p-4">
          {state.migration === "tally" ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <UploadSimpleIcon className="size-4 text-sky-600" />
                <span className="text-xs font-semibold text-foreground">
                  TallyPrime import method
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={tallySubMode === "upload" ? "primary" : "tertiary"}
                  onClick={() => setTallySubMode("upload")}
                >
                  Upload XML / Backup
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={tallySubMode === "bridge" ? "primary" : "tertiary"}
                  onClick={() => setTallySubMode("bridge")}
                >
                  Live Tally Bridge
                </Button>
              </div>
            </div>
          ) : null}

          {state.migration === "tally" && tallySubMode === "bridge" ? (
            <div className="rounded-lg border border-border bg-card p-4">
              <StepBridge
                onBack={() => setTallySubMode("upload")}
                onProfileReceived={(profile, jobId) => {
                  onPatch({
                    importJobId: jobId,
                    importSummary: `Tally Bridge synced ${profile.tradeName || profile.legalName || "company"}`,
                    ...(profile.legalName && !state.legalName
                      ? { legalName: profile.legalName }
                      : {}),
                  });
                }}
              />
            </div>
          ) : (
            <FileUpload
              accept={
                state.migration === "invoice"
                  ? "application/pdf,image/png,image/jpeg,image/webp"
                  : ".xml,.zip,.xlsx,.xls,.csv,.json,.tbk,.900"
              }
              maxSizeBytes={state.migration === "invoice" ? 5 * 1024 * 1024 : 25 * 1024 * 1024}
              disabled={uploadBusy}
              label={
                uploadBusy
                  ? "Processing your file…"
                  : state.migration === "invoice"
                    ? "Drop a sample PDF/image invoice (max 5 MB)"
                    : `Drop your ${state.migration.toUpperCase()} export file here`
              }
              helperText="You can skip uploading now and import inside your workspace later."
              onFilesChange={(files) => void handleImportUpload(files)}
            />
          )}

          {uploadError ? (
            <Alert variant="error">
              <AlertDescription>{uploadError}</AlertDescription>
            </Alert>
          ) : null}

          {state.importSummary ? (
            <Alert variant="success">
              <AlertDescription>{state.importSummary}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button type="button" variant="tertiary" onClick={onSkip}>
          Skip for now
        </Button>
        <Button
          type="button"
          size="md"
          variant="primary"
          onClick={onContinue}
          disabled={uploadBusy}
          className="gap-2"
        >
          <span>Continue</span>
          <ArrowRightIcon className="size-4" />
        </Button>
      </div>
    </div>
  );
}
