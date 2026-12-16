"use client";

import * as React from "react";
import {
  isValidCompanyHandle,
  slugifyCompanyHandle,
} from "@coridawn/config/handles";
import { validateGstin } from "@coridawn/tax";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@coridawn/ui/components/ui/accordion";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { BuildingApartmentIcon } from "@coridawn/ui/components/ui/icons/duotone";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  FilePdfIcon,
  SparkleIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { cn } from "@coridawn/ui/lib/utils";
import { OnboardingStateCombobox } from "../state-combobox";
import type { BusinessConstitution, OnboardingWizardState } from "../types";

const CONSTITUTION_OPTIONS: Array<{
  value: BusinessConstitution;
  label: string;
}> = [
  { value: "proprietorship", label: "Sole Proprietorship" },
  { value: "partnership", label: "Partnership Firm" },
  { value: "llp", label: "LLP" },
  { value: "pvt_ltd", label: "Private Limited (Pvt Ltd)" },
  { value: "public_ltd", label: "Public Limited" },
  { value: "opc", label: "One Person Company (OPC)" },
  { value: "huf", label: "HUF" },
  { value: "others", label: "Others" },
];

interface GstinApiDto {
  valid: boolean;
  gstin: string;
  legalName: string | null;
  tradeName: string | null;
  status: string;
  registrationType?: "regular" | "composition" | "unregistered";
  canonicalConstitution?: BusinessConstitution | null;
  stateCode: string | null;
  stateName: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  suggestedHandle: string | null;
  degradedCode: string | null;
  message?: string | null;
  error?: string;
}

interface HandleCheckDto {
  valid: boolean;
  available: boolean;
  normalizedHandle: string;
  reason: string | null;
  suggestions: string[];
}

export function StepIdentity({
  state,
  documentExtractionEnabled,
  onPatch,
  onContinue,
}: {
  state: OnboardingWizardState;
  documentExtractionEnabled: boolean;
  onPatch: (patch: Partial<OnboardingWizardState>) => void;
  onContinue: () => void;
}) {
  const [gstinBusy, setGstinBusy] = React.useState(false);
  const [gstinNotice, setGstinNotice] = React.useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [handleStatus, setHandleStatus] = React.useState<HandleCheckDto | null>(
    null,
  );
  const [handleBusy, setHandleBusy] = React.useState(false);
  const [docBusy, setDocBusy] = React.useState(false);
  const [docExtractedBadges, setDocExtractedBadges] = React.useState<string[]>(
    [],
  );
  const [localError, setLocalError] = React.useState<string | null>(null);
  const [pincodeHint, setPincodeHint] = React.useState<string | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const lastFetchedGstinRef = React.useRef<string>("");
  const lastPinRef = React.useRef<string>("");

  const stateRef = React.useRef(state);
  stateRef.current = state;

  const lookupGstinNow = React.useCallback(
    async (cleanGstin: string, signal?: AbortSignal) => {
      setGstinBusy(true);
      setGstinNotice(null);
      try {
        const res = await fetch(
          `/api/onboarding/gstin-lookup?gstin=${encodeURIComponent(cleanGstin)}`,
          { signal },
        );
        const dto = (await res.json()) as GstinApiDto;
        if (signal?.aborted) return;

        if (!dto.valid) {
          setGstinNotice({
            tone: "error",
            text: dto.error ?? "Invalid GSTIN format or checksum.",
          });
          onPatch({ gstVerifiedStatus: null });
          return;
        }

        const current = stateRef.current;
        const nextLegal = dto.legalName?.trim() || current.legalName;
        const nextTrade =
          dto.tradeName?.trim() || dto.legalName?.trim() || current.tradeName;
        const nextHandle = !current.handleTouched
          ? dto.suggestedHandle ||
            (nextTrade || nextLegal
              ? slugifyCompanyHandle(nextTrade || nextLegal)
              : current.handle)
          : current.handle;

        onPatch({
          gstVerifiedStatus: dto.status || "Verified",
          legalName: nextLegal,
          tradeName: nextTrade,
          handle: nextHandle,
          stateCode: dto.stateCode || current.stateCode,
          gstRegistrationType:
            dto.registrationType === "composition" ? "composition" : "regular",
          businessConstitution:
            dto.canonicalConstitution ?? current.businessConstitution,
          address: dto.address || current.address,
          city: dto.city || current.city,
          pincode: dto.pincode || current.pincode,
        });

        if (dto.degradedCode === "CANCELLED_GSTIN") {
          setGstinNotice({
            tone: "warning",
            text:
              dto.message ??
              `GSTIN status is ${dto.status}. Verify details below before continuing.`,
          });
        } else if (dto.degradedCode) {
          setGstinNotice({
            tone: "warning",
            text:
              dto.message ??
              "GSTIN checksum verified — enter your business name manually.",
          });
        } else {
          setGstinNotice({
            tone: "success",
            text: `GSTIN verified (${dto.stateName ?? dto.stateCode ?? "India"}) — business details auto-filled.`,
          });
        }
      } catch {
        if (!signal?.aborted) {
          setGstinNotice({
            tone: "warning",
            text: "Live GST lookup unavailable right now — enter your business name below.",
          });
        }
      } finally {
        if (!signal?.aborted) setGstinBusy(false);
      }
    },
    [onPatch],
  );

  // Auto-fetch on 15th valid character
  React.useEffect(() => {
    if (!state.gstRegistered) {
      lastFetchedGstinRef.current = "";
      setGstinNotice(null);
      return;
    }
    const clean = state.gstin.trim().toUpperCase().replace(/\s+/g, "");
    if (clean.length < 15) {
      lastFetchedGstinRef.current = "";
      setGstinNotice(null);
      if (state.gstVerifiedStatus) {
        onPatch({ gstVerifiedStatus: null });
      }
      return;
    }
    const clientCheck = validateGstin(clean);
    if (!clientCheck.valid) {
      lastFetchedGstinRef.current = "";
      setGstinNotice({
        tone: "error",
        text: clientCheck.reason ?? "Invalid GSTIN checksum.",
      });
      return;
    }
    if (clean === lastFetchedGstinRef.current) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      lastFetchedGstinRef.current = clean;
      void lookupGstinNow(clean, controller.signal);
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    lookupGstinNow,
    onPatch,
    state.gstRegistered,
    state.gstVerifiedStatus,
    state.gstin,
  ]);

  // Debounced handle uniqueness check
  React.useEffect(() => {
    const clean = state.handle.trim().toLowerCase();
    if (!clean) {
      setHandleStatus(null);
      return;
    }
    const controller = new AbortController();
    setHandleBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/onboarding/check-handle?handle=${encodeURIComponent(clean)}`,
          { signal: controller.signal },
        );
        if (!res.ok || controller.signal.aborted) return;
        const json = (await res.json()) as HandleCheckDto;
        if (!controller.signal.aborted) {
          setHandleStatus(json);
        }
      } catch {
        // ignore network errors during typing
      } finally {
        if (!controller.signal.aborted) setHandleBusy(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [state.handle]);

  // PIN code auto-fill inside optional drawer
  React.useEffect(() => {
    const clean = state.pincode.replace(/\D/g, "");
    if (!/^[1-9]\d{5}$/.test(clean) || clean === lastPinRef.current) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/lookup/pincode/${encodeURIComponent(clean)}`,
          { signal: controller.signal },
        );
        if (!res.ok || controller.signal.aborted) return;
        const json = (await res.json()) as {
          city?: string;
          state?: string;
          stateCode?: string | null;
        };
        lastPinRef.current = clean;
        const cur = stateRef.current;
        onPatch({
          city: cur.city || json.city || "",
          stateCode: json.stateCode || cur.stateCode,
        });
        if (json.city || json.state) {
          setPincodeHint([json.city, json.state].filter(Boolean).join(", "));
        }
      } catch {
        // non-blocking
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [onPatch, state.pincode]);

  const handleDocumentUpload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setLocalError("Document must be 5 MB or smaller.");
      return;
    }
    setLocalError(null);
    setDocBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/onboarding/extract-document", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        gstin?: string | null;
        legalName?: string | null;
        tradeName?: string | null;
        stateCode?: string | null;
        address?: string | null;
        city?: string | null;
        pincode?: string | null;
        extractedFields?: string[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setLocalError(
          json.error ?? "Could not extract details from that document.",
        );
        return;
      }

      const nameForSlug = json.tradeName || json.legalName;
      onPatch({
        gstRegistered: json.gstin ? true : state.gstRegistered,
        gstin: json.gstin ?? state.gstin,
        legalName: json.legalName ?? state.legalName,
        tradeName: json.tradeName ?? json.legalName ?? state.tradeName,
        stateCode: json.stateCode ?? state.stateCode,
        address: json.address ?? state.address,
        city: json.city ?? state.city,
        pincode: json.pincode ?? state.pincode,
        handle:
          !state.handleTouched && nameForSlug
            ? slugifyCompanyHandle(nameForSlug)
            : state.handle,
      });
      setDocExtractedBadges(json.extractedFields ?? []);
    } catch {
      setLocalError("Network error while scanning document.");
    } finally {
      setDocBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!state.legalName.trim() || state.legalName.trim().length < 2) {
      setLocalError("Enter your business or legal name.");
      return;
    }
    if (state.gstRegistered && state.gstin.trim()) {
      const check = validateGstin(state.gstin.trim().toUpperCase());
      if (!check.valid) {
        setLocalError(check.reason ?? "Enter a valid 15-character GSTIN.");
        return;
      }
    }
    const candidateHandle =
      state.handle.trim().toLowerCase() ||
      slugifyCompanyHandle(state.tradeName || state.legalName);
    if (!isValidCompanyHandle(candidateHandle)) {
      setLocalError(
        "Workspace URL handle must be 3–60 lowercase letters, numbers, or hyphens and cannot use a reserved word.",
      );
      return;
    }
    if (handleStatus && !handleStatus.available) {
      setLocalError(
        handleStatus.reason ?? "That workspace handle is already taken.",
      );
      return;
    }
    if (!state.handle.trim()) {
      onPatch({ handle: candidateHandle });
    }
    onContinue();
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-sky-50 text-primary">
          <BuildingApartmentIcon className="size-9" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Tell us about your business
        </h1>
        <p className="text-sm text-muted-foreground">
          Enter your GSTIN to auto-fill everything in seconds, or continue
          without GST.
        </p>
      </div>

      {localError && (
        <Alert variant="error">
          <AlertDescription>{localError}</AlertDescription>
        </Alert>
      )}

      {/* Hero Orchid-bordered GSTIN Auto-Setup Card */}
      <div className="flex flex-col gap-3 rounded-2xl border border-ai-field-border bg-ai-field-bg/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SparkleIcon className="size-4 text-ai" aria-hidden="true" />
            <span className="font-semibold text-sm text-foreground">
              GSTIN Auto-Setup
            </span>
            {state.gstVerifiedStatus && state.gstRegistered && (
              <Badge variant="success-light" size="xs">
                {state.gstVerifiedStatus}
              </Badge>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
            <Switch
              checked={!state.gstRegistered}
              onCheckedChange={(notRegistered) => {
                onPatch({
                  gstRegistered: !notRegistered,
                  gstRegistrationType: notRegistered ? "unregistered" : "regular",
                  gstVerifiedStatus: notRegistered
                    ? null
                    : state.gstVerifiedStatus,
                });
              }}
            />
            <span>I&apos;m not GST registered yet</span>
          </label>
        </div>

        {state.gstRegistered && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="onb-gstin" className="text-xs font-medium">
                15-character GSTIN
              </Label>
              {documentExtractionEnabled && (
                <>
                  <Input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleDocumentUpload(f);
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={docBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="gap-1.5"
                  >
                    <UploadSimpleIcon className="size-3.5" aria-hidden="true" />
                    <span>Scan GST cert / bill</span>
                  </Button>
                </>
              )}
            </div>

            <Input
              id="onb-gstin"
              size="lg"
              maxLength={15}
              placeholder="27SYNTH0000A1Z5"
              value={state.gstin}
              onChange={(e) => {
                const next = e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, "")
                  .slice(0, 15);
                onPatch({ gstin: next });
              }}
              className="tabular-nums uppercase tracking-wider"
            />

            {gstinBusy && (
              <div className="flex flex-col gap-1.5 pt-1">
                <Skeleton className="h-3.5 w-48" />
                <Skeleton className="h-3 w-36" />
              </div>
            )}

            {!gstinBusy && gstinNotice && (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-xl px-3 py-2 text-xs",
                  gstinNotice.tone === "success" &&
                    "bg-badge-success text-badge-success-foreground",
                  gstinNotice.tone === "warning" &&
                    "bg-badge-warning text-badge-warning-foreground",
                  gstinNotice.tone === "error" &&
                    "bg-badge-critical text-badge-critical-foreground",
                )}
              >
                {gstinNotice.tone === "success" ? (
                  <CheckCircleIcon
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <WarningCircleIcon
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>{gstinNotice.text}</span>
              </div>
            )}
          </div>
        )}

        {docExtractedBadges.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
            <Badge variant="ai-light" size="xs" className="gap-1">
              <FilePdfIcon className="size-3" aria-hidden="true" />
              <span>AI extracted: {docExtractedBadges.join(", ")}</span>
            </Badge>
          </div>
        )}
      </div>

      {/* Core 3 Required Fields */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="onb-legal-name" className="text-xs font-medium">
            Business / Legal Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="onb-legal-name"
            size="lg"
            placeholder="e.g. Aranya Crafts & Gifting Pvt Ltd"
            value={state.legalName}
            onChange={(e) => {
              const val = e.target.value;
              onPatch({
                legalName: val,
                tradeName:
                  !state.tradeName || state.tradeName === state.legalName
                    ? val
                    : state.tradeName,
                handle:
                  !state.handleTouched && val.trim().length >= 2
                    ? slugifyCompanyHandle(val)
                    : state.handle,
              });
            }}
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onb-state" className="text-xs font-medium">
            State / UT <span className="text-destructive">*</span>
          </Label>
          <OnboardingStateCombobox
            id="onb-state"
            value={state.stateCode}
            onValueChange={(code: string) => onPatch({ stateCode: code })}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="onb-handle" className="text-xs font-medium">
              Workspace URL <span className="text-destructive">*</span>
            </Label>
            {handleBusy ? (
              <span className="text-2xs text-muted-foreground">Checking…</span>
            ) : handleStatus?.valid && handleStatus.available ? (
              <span className="flex items-center gap-1 text-2xs font-medium text-success">
                <CheckCircleIcon className="size-3" aria-hidden="true" />
                Available
              </span>
            ) : null}
          </div>
          <div className="flex items-center rounded-lg border border-border bg-surface px-2.5">
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              app.coridawn.com/c/
            </span>
            <Input
              id="onb-handle"
              size="default"
              placeholder="aranya-crafts"
              value={state.handle}
              onChange={(e) => {
                const clean = e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9-]/g, "");
                onPatch({ handle: clean, handleTouched: true });
              }}
              className="border-0 bg-transparent px-1 text-xs shadow-none tabular-nums focus-visible:ring-0"
              required
            />
          </div>
          {handleStatus && !handleStatus.available && (
            <div className="flex flex-col gap-1.5 pt-0.5">
              <p className="text-xs text-destructive">{handleStatus.reason}</p>
              {handleStatus.suggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-2xs text-muted-foreground">Try:</span>
                  {handleStatus.suggestions.map((sug) => (
                    <Button
                      key={sug}
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        onPatch({ handle: sug, handleTouched: true })
                      }
                      className="h-6 text-2xs tabular-nums"
                    >
                      {sug}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Address & Contact Drawer */}
      <Accordion className="rounded-xl border border-border bg-surface-subdued/50 px-3.5">
        <AccordionItem value="optional-details" className="border-b-0">
          <AccordionTrigger className="py-3 text-xs font-medium text-foreground">
            Add address, constitution &amp; contact (optional)
          </AccordionTrigger>
          <AccordionPanel className="pb-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onb-trade-name" className="text-xs">
                  Trade / Brand Name
                </Label>
                <Input
                  id="onb-trade-name"
                  placeholder="Optional display name"
                  value={state.tradeName}
                  onChange={(e) => onPatch({ tradeName: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onb-constitution" className="text-xs">
                  Business Constitution
                </Label>
                <Select
                  value={state.businessConstitution}
                  items={CONSTITUTION_OPTIONS}
                  onValueChange={(v) => {
                    if (v)
                      onPatch({
                        businessConstitution: v as BusinessConstitution,
                      });
                  }}
                >
                  <SelectTrigger id="onb-constitution">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {CONSTITUTION_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="onb-address" className="text-xs">
                  Registered Address
                </Label>
                <Input
                  id="onb-address"
                  placeholder="Street, building, locality"
                  value={state.address}
                  onChange={(e) => onPatch({ address: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onb-pincode" className="text-xs">
                  PIN Code
                </Label>
                <Input
                  id="onb-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="400001"
                  value={state.pincode}
                  onChange={(e) =>
                    onPatch({
                      pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                    })
                  }
                />
                {pincodeHint && (
                  <span className="text-2xs text-muted-foreground">
                    {pincodeHint}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onb-city" className="text-xs">
                  City
                </Label>
                <Input
                  id="onb-city"
                  placeholder="Mumbai"
                  value={state.city}
                  onChange={(e) => onPatch({ city: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onb-phone" className="text-xs">
                  Business Phone
                </Label>
                <Input
                  id="onb-phone"
                  type="tel"
                  placeholder="+91 98XXXXXXXX"
                  value={state.phone}
                  onChange={(e) => onPatch({ phone: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onb-email" className="text-xs">
                  Billing Email
                </Label>
                <Input
                  id="onb-email"
                  type="email"
                  placeholder="accounts@company.in"
                  value={state.email}
                  onChange={(e) => onPatch({ email: e.target.value })}
                />
              </div>
            </div>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>

      <div className="flex items-center justify-end pt-2">
        <Button
          type="submit"
          size="md"
          variant="primary"
          disabled={!state.legalName.trim() || gstinBusy}
          className="gap-2 rounded-xl px-6"
        >
          <span>Continue</span>
          <ArrowRightIcon className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}
