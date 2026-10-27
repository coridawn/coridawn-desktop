"use client";

import * as React from "react";
import Image from "next/image";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import {
  RocketIcon,
  Loader2Icon,
  ChevronLeftIcon,
  RefreshCwIcon,
  AlertTriangleIcon,
  BuildingIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { GST_STATE_MAP } from "@indisoftpro/tax";
import type { CompanyDetailsData } from "./step-review";

export interface StepFinishProps {
  data: CompanyDetailsData;
  sourceType: "fresh" | "bridge" | "file";
  importJobId?: string;
  logoDataUri?: string;
  logoSeed?: string;
  onBack: () => void;
}

export function StepFinish({
  data,
  sourceType,
  importJobId,
  logoDataUri,
  logoSeed,
  onBack,
}: StepFinishProps) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorDetails, setErrorDetails] = React.useState<{
    message: string;
    code?: string;
    requestId?: string;
  } | null>(null);

  // Generate a stable idempotency key for this onboarding finish attempt
  const idempotencyKeyRef = React.useRef<string>("");

  React.useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `idemp_finish_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
    }
  }, []);

  const stateName = data.stateCode ? GST_STATE_MAP.get(data.stateCode) : undefined;

  const handleFinish = async () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `idemp_finish_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
    }
    setSubmitting(true);
    setErrorDetails(null);

    const payload = {
      idempotencyKey: idempotencyKeyRef.current,
      legalName: data.legalName,
      tradeName: data.tradeName,
      businessType: data.businessType,
      address: data.address,
      stateCode: data.stateCode,
      gstin: data.gstin,
      pan: data.pan,
      email: data.email,
      phone: data.phone,
      fyStart: data.fyStart,
      booksBeginDate: data.booksBeginDate,
      currency: data.currency,
      numberFormat: data.numberFormat,
      logoUrl: logoDataUri,
      logoSeed: logoSeed,
      importSource:
        sourceType === "bridge"
          ? "tally_bridge"
          : sourceType === "file"
            ? "tally_xml"
            : "fresh",
      importJobId: importJobId,
    };

    try {
      const res = await fetch("/api/onboarding/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json();

      if (!res.ok) {
        setErrorDetails({
          message: result.error || "Failed to create company.",
          code: result.code || "UNKNOWN_ERROR",
          requestId: result.requestId || "req_" + Date.now().toString(36),
        });
        setSubmitting(false);
        return;
      }

      if (result.redirectUrl) {
        window.location.href = result.redirectUrl;
      }
    } catch (err: unknown) {
      setErrorDetails({
        message: err instanceof Error ? err.message : "Network error during company creation",
        code: "NETWORK_ERROR",
        requestId: "req_" + Date.now().toString(36),
      });
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-semibold text-2xl text-foreground">Ready to Launch</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Review your final setup details below. You can change any of these settings later in Company Settings.
        </p>
      </div>

      {errorDetails && (
        <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-destructive">
            <AlertTriangleIcon className="size-4 shrink-0" />
            <span>Company Creation Failed [{errorDetails.code}]</span>
          </div>
          <p className="text-destructive/90">{errorDetails.message}</p>
          <div className="flex items-center justify-between border-t border-destructive/20 pt-2 text-[11px] text-muted-foreground">
            <span>Request ID: <code className="font-mono">{errorDetails.requestId}</code></span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleFinish}
              disabled={submitting}
              className="h-7 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10"
            >
              <RefreshCwIcon className={`size-3 ${submitting ? "animate-spin" : ""}`} />
              Retry
            </Button>
          </div>
        </div>
      )}

      {/* Summary Box */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-4 border-b border-border pb-4">
          <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface">
            {logoDataUri ? (
              <Image
                src={logoDataUri}
                alt="Logo"
                width={56}
                height={56}
                unoptimized
                className="size-full object-contain p-1"
              />
            ) : (
              <BuildingIcon className="size-6 text-muted-foreground" />
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <h3 className="truncate font-bold text-lg text-foreground">{data.legalName}</h3>
            {data.tradeName && (
              <p className="text-xs text-muted-foreground">Trade name: {data.tradeName}</p>
            )}
            <div className="mt-1 flex items-center gap-2">
              <Badge variant="secondary" className="text-[11px]">
                {sourceType === "fresh"
                  ? "Fresh Accounting Ledger"
                  : sourceType === "bridge"
                    ? "TallyPrime Bridge Import"
                    : "File Import"}
              </Badge>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground text-[11px]">GSTIN</span>
            <p className="font-mono font-medium text-foreground">
              {data.gstin || "Unregistered / None"}
            </p>
          </div>

          <div>
            <span className="text-muted-foreground text-[11px]">PAN</span>
            <p className="font-mono font-medium text-foreground">
              {data.pan || "None"}
            </p>
          </div>

          <div>
            <span className="text-muted-foreground text-[11px]">State</span>
            <p className="font-medium text-foreground">
              {stateName ? `${data.stateCode} - ${stateName}` : "Not selected"}
            </p>
          </div>

          <div>
            <span className="text-muted-foreground text-[11px]">Fiscal Year Starts</span>
            <p className="font-mono font-medium text-foreground">
              {data.fyStart.split("-").reverse().join("/")}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface/50 p-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <CheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              {sourceType === "fresh"
                ? "Standard Indian Chart of Accounts (COA) will be seeded"
                : "Initial company profile ready; voucher/master migration handoff queued"}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <Button onClick={onBack} variant="outline" disabled={submitting} className="gap-2">
          <ChevronLeftIcon className="size-4" />
          Back
        </Button>

        <Button
          onClick={handleFinish}
          variant="solid"
          disabled={submitting}
          className="gap-2 px-6"
        >
          {submitting ? (
            <>
              <Loader2Icon className="size-4 animate-spin" />
              Launching Company...
            </>
          ) : (
            <>
              Launch Company
              <RocketIcon className="size-4" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
