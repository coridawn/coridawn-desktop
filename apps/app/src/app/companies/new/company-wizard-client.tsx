"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { UserCompanyQuota } from "@coridawn/auth";
import { GST_STATE_MAP } from "@coridawn/tax";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@coridawn/ui/components/ui/segmented-control";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BuildingIcon,
  CalculatorIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  PackageIcon,
  SparklesIcon,
  StoreIcon,
  TruckIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

const INDIAN_STATES = Array.from(GST_STATE_MAP.entries())
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

type GstMode = "regular" | "unregistered" | "composition";

const ACTIVITIES = [
  {
    id: "retail",
    title: "Retail / Trading",
    desc: "Shops, e-commerce, and direct consumer billing.",
    icon: StoreIcon,
  },
  {
    id: "services",
    title: "Services / Consulting",
    desc: "Agencies, clinics, IT services, and retainers.",
    icon: CalculatorIcon,
  },
  {
    id: "wholesale",
    title: "Wholesale / Distribution",
    desc: "B2B bulk supply, credit terms, and e-Way bills.",
    icon: TruckIcon,
  },
  {
    id: "manufacturing",
    title: "Manufacturing",
    desc: "Raw materials, finished goods, and stock valuation.",
    icon: PackageIcon,
  },
  {
    id: "freelancer",
    title: "Freelancer / Solopreneur",
    desc: "Simple invoices, expense tracking, and tax readiness.",
    icon: SparklesIcon,
  },
] as const;

const FY_OPTIONS = [
  { value: "2026-04-01", label: "FY 2026-27 (Apr 2026 – Mar 2027)" },
  { value: "2025-04-01", label: "FY 2025-26 (Apr 2025 – Mar 2026)" },
  { value: "2024-04-01", label: "FY 2024-25 (Apr 2024 – Mar 2025)" },
];

interface CompanyWizardClientProps {
  userEmail: string;
  quota: UserCompanyQuota;
}

export function CompanyWizardClient({
  userEmail,
  quota,
}: CompanyWizardClientProps) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [gstMode, setGstMode] = useState<GstMode>("regular");
  const [gstin, setGstin] = useState("");
  const [gstinAutoFilled, setGstinAutoFilled] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [stateCode, setStateCode] = useState("27");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [businessType, setBusinessType] = useState<string>("retail");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [invoicePrefix, setInvoicePrefix] = useState("INV/26-27/");
  const [enableGodowns, setEnableGodowns] = useState(false);
  const [numberFormat, setNumberFormat] = useState<"indian" | "international">(
    "indian",
  );
  const [fyStart, setFyStart] = useState("2026-04-01");
  const [openingCashBalance, setOpeningCashBalance] = useState("");
  const [openingBankBalance, setOpeningBankBalance] = useState("");
  const [bankName, setBankName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsUpgrade = !quota.canCreateCompany;
  const nextSlotNum = quota.ownedCount + 1;
  const stateName = GST_STATE_MAP.get(stateCode) ?? "Maharashtra";
  const selectedActivityTitle =
    ACTIVITIES.find((a) => a.id === businessType)?.title ?? "Retail / Trading";
  const selectedFyLabel =
    FY_OPTIONS.find((f) => f.value === fyStart)?.label ?? "FY 2026-27";

  async function handleGstinLookup() {
    const clean = gstin.trim().toUpperCase();
    if (clean.length !== 15) {
      setError("Enter a 15-character GSTIN to auto-fill details.");
      return;
    }
    setError(null);
    setLookingUp(true);
    try {
      const res = await fetch("/api/gstin/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gstin: clean }),
      });
      const json = (await res.json()) as {
        valid?: boolean;
        legalName?: string;
        tradeName?: string;
        stateCode?: string;
        address?: string;
        city?: string;
        pincode?: string;
        error?: string;
      };
      if (!res.ok || !json.valid) {
        setError(
          json.error ??
            "Could not auto-fill this GSTIN. You can enter business details manually.",
        );
        return;
      }
      if (json.legalName) setLegalName(json.legalName);
      if (json.tradeName) setTradeName(json.tradeName);
      if (json.stateCode) setStateCode(json.stateCode);
      if (json.address) setAddress(json.address);
      if (json.city) setCity(json.city);
      if (json.pincode) setPincode(json.pincode);
      setGstinAutoFilled(true);
      toastManager.add({
        title: "Business details auto-filled from GSTIN",
        type: "success",
      });
    } catch {
      setError(
        "GSTIN lookup is unavailable right now. Enter details manually.",
      );
    } finally {
      setLookingUp(false);
    }
  }

  function validateStep1(): boolean {
    if (legalName.trim().length < 2) {
      setError("Enter your business or legal name (at least 2 characters).");
      return false;
    }
    if (gstMode !== "unregistered" && gstin.trim().length !== 15) {
      setError(
        "Enter your 15-character GSTIN, or switch to 'Not registered yet'.",
      );
      return false;
    }
    setError(null);
    return true;
  }

  async function handleFinish() {
    setError(null);
    if (needsUpgrade) {
      setError(
        `Your ${quota.planLabel} plan allows ${quota.maxCompanies} company. Upgrade in Billing to add more.`,
      );
      return;
    }
    const cleanBank = openingBankBalance.trim();
    if (cleanBank && !bankName.trim()) {
      setError(
        "Enter your bank name if you add an opening bank balance (or leave balance empty).",
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        legalName: legalName.trim(),
        tradeName: tradeName.trim() || legalName.trim(),
        businessType,
        gstRegistrationType: gstMode,
        gstin:
          gstMode === "unregistered" ? undefined : gstin.trim().toUpperCase(),
        stateCode,
        address: address.trim() || undefined,
        city: city.trim() || undefined,
        pincode: pincode.trim() || undefined,
        email: userEmail,
        fyStart,
        booksBeginDate: fyStart,
        enableGodowns,
        defaultInvoicePrefix: invoicePrefix.trim() || "INV/26-27/",
        currency: "INR",
        numberFormat,
        importSource: "fresh" as const,
        openingCashBalance: openingCashBalance.trim() || undefined,
        openingBankBalance: cleanBank || undefined,
        bankName: bankName.trim() || undefined,
      };
      const res = await fetch("/api/onboarding/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        redirectUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.redirectUrl) {
        setError(json.error ?? "Could not create your company.");
        return;
      }
      toastManager.add({ title: "Company created", type: "success" });
      router.push(json.redirectUrl);
    } catch {
      setError("Network error while creating company. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          render={<Link href="/welcome" />}
          variant="tertiary"
          shape="pill"
          size="sm"
          className="gap-1.5"
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
          <span>Back to welcome</span>
        </Button>

        <Badge variant={needsUpgrade ? "warning-light" : "info-light"}>
          Uses slot {nextSlotNum} of {quota.maxCompanies}
        </Badge>
      </div>

      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          Create your business
        </h1>
        <p className="text-sm text-muted-foreground">
          About 60 seconds. You can update any detail later in Company Profile.
        </p>
      </div>

      {needsUpgrade && (
        <Alert variant="warning">
          <AlertTitle>Company limit reached</AlertTitle>
          <AlertDescription>
            Your {quota.planLabel} plan includes {quota.maxCompanies} active
            company slot{quota.maxCompanies === 1 ? "" : "s"}. Sample workspaces
            never count toward this limit.
          </AlertDescription>
          <AlertAction>
            <Button
              render={<Link href="/billing/plans" />}
              variant="primary"
              shape="pill"
              size="sm"
            >
              Upgrade plan
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* Horizontal 3-Step Progress Indicator */}
      <ol aria-label="Setup steps" className="grid grid-cols-3 gap-2">
        {[
          { num: 1 as const, label: "Business Identity" },
          { num: 2 as const, label: "Business Model" },
          { num: 3 as const, label: "Books & Launch" },
        ].map((item) => {
          const active = step === item.num;
          const done = step > item.num;
          return (
            <li
              key={item.num}
              className={cn(
                "flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium transition-colors",
                active
                  ? "bg-primary/10 text-foreground ring-1 ring-primary"
                  : done
                    ? "bg-surface-subdued text-foreground"
                    : "bg-surface-subdued/60 text-muted-foreground",
              )}
            >
              {done ? (
                <CheckCircle2Icon
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              ) : (
                <span className="tabular-nums">{item.num}.</span>
              )}
              <span className="truncate">{item.label}</span>
            </li>
          );
        })}
      </ol>

      <Card className="cd-plan-card rounded-3xl p-7">
        {step === 1 && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <BuildingIcon
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <h2 className="text-lg font-semibold tracking-tight text-foreground">
                  Business identity
                </h2>
              </div>
              <p className="text-sm text-muted-foreground">
                Tell us whether you are GST-registered so we configure tax rules
                automatically.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label>Do you have a GSTIN?</Label>
              <div className="overflow-x-auto pb-1">
                <SegmentedControl
                  size="lg"
                  aria-label="GST registration status"
                  className="bg-surface-subdued p-1"
                >
                  {(
                    [
                      { id: "regular", label: "Yes, I have a GSTIN" },
                      { id: "unregistered", label: "Not registered yet" },
                      { id: "composition", label: "Composition scheme" },
                    ] as const
                  ).map((opt) => (
                    <SegmentedControlItem
                      key={opt.id}
                      data-checked={gstMode === opt.id ? "" : undefined}
                      aria-pressed={gstMode === opt.id}
                      onClick={() => {
                        setGstMode(opt.id);
                        setError(null);
                      }}
                    >
                      {opt.label}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>
            </div>

            {gstMode !== "unregistered" && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="wiz-gstin">15-character GSTIN</Label>
                  {gstinAutoFilled && (
                    <Badge variant="success-light" className="gap-1">
                      <CheckCircle2Icon className="size-3" aria-hidden="true" />
                      <span>Details auto-filled</span>
                    </Badge>
                  )}
                </div>
                <div className="flex gap-2">
                  <Input
                    id="wiz-gstin"
                    value={gstin}
                    onChange={(e) => {
                      const v = e.target.value.toUpperCase().slice(0, 15);
                      setGstin(v);
                      setGstinAutoFilled(false);
                      if (v.length >= 2 && GST_STATE_MAP.has(v.slice(0, 2))) {
                        setStateCode(v.slice(0, 2));
                      }
                    }}
                    placeholder="27AAAAA0000A1Z5"
                    className="h-11 rounded-xl uppercase tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    shape="pill"
                    onClick={handleGstinLookup}
                    disabled={lookingUp || gstin.trim().length !== 15}
                    className="h-11 shrink-0 px-5"
                  >
                    {lookingUp ? "Looking up..." : "Auto-fill"}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wiz-legal-name">Business / Legal name</Label>
                <Input
                  id="wiz-legal-name"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="e.g. Sharma Trading Co."
                  required
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wiz-trade-name">
                  Display / Trade name (optional)
                </Label>
                <Input
                  id="wiz-trade-name"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="Shown on invoices"
                  className="h-11 rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wiz-state">State / UT</Label>
                <Select
                  value={stateCode}
                  onValueChange={(v) => {
                    if (typeof v === "string") setStateCode(v);
                  }}
                >
                  <SelectTrigger
                    id="wiz-state"
                    className="h-11 w-full rounded-xl"
                  >
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectPopup>
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <span className="text-xs text-muted-foreground">
                  Used automatically for CGST/SGST vs IGST.
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wiz-city">City (optional)</Label>
                <Input
                  id="wiz-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Pune"
                  className="h-11 rounded-xl"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            )}

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="primary"
                shape="pill"
                className="h-11 gap-1.5 px-6"
                onClick={() => {
                  if (validateStep1()) setStep(2);
                }}
              >
                <span>Continue</span>
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                What does your business do?
              </h2>
              <p className="text-sm text-muted-foreground">
                Pick the closest match so Coridawn sets up relevant ledgers and
                invoice labels.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ACTIVITIES.map((act) => {
                const Icon = act.icon;
                const selected = businessType === act.id;
                return (
                  <Button
                    key={act.id}
                    type="button"
                    variant={selected ? "secondary" : "tertiary"}
                    aria-pressed={selected}
                    onClick={() => setBusinessType(act.id)}
                    className={cn(
                      "h-auto w-full justify-start gap-3 rounded-2xl p-4 text-left",
                      selected
                        ? "bg-primary/10 text-foreground ring-1 ring-primary"
                        : "bg-surface-subdued text-foreground",
                    )}
                  >
                    <div className="flex w-full items-start gap-3 whitespace-normal">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
                        <Icon className="size-4" aria-hidden="true" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                        <span className="text-sm font-semibold text-foreground">
                          {act.title}
                        </span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {act.desc}
                        </span>
                      </div>
                      {selected && (
                        <CheckCircle2Icon
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </Button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-surface-subdued p-3.5">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full justify-between text-xs font-medium"
              >
                <span>Customize accounting defaults</span>
                <ChevronDownIcon
                  className={cn(
                    "size-4 text-muted-foreground transition-transform",
                    showAdvanced && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </Button>
              {showAdvanced && (
                <div className="mt-4 grid grid-cols-1 gap-4 px-1 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="wiz-prefix">Sales invoice prefix</Label>
                    <Input
                      id="wiz-prefix"
                      value={invoicePrefix}
                      onChange={(e) => setInvoicePrefix(e.target.value)}
                      className="h-10 rounded-xl"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="wiz-num-format">Number format</Label>
                    <Select
                      value={numberFormat}
                      onValueChange={(v) =>
                        setNumberFormat(
                          v === "international" ? "international" : "indian",
                        )
                      }
                    >
                      <SelectTrigger
                        id="wiz-num-format"
                        className="h-10 w-full rounded-xl"
                      >
                        <SelectValue placeholder="Choose format" />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="indian">
                          Indian (Lakhs / Crores)
                        </SelectItem>
                        <SelectItem value="international">
                          International (Millions)
                        </SelectItem>
                      </SelectPopup>
                    </Select>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-foreground sm:col-span-2">
                    <Checkbox
                      checked={enableGodowns}
                      onCheckedChange={(v) => setEnableGodowns(Boolean(v))}
                    />
                    <span>Enable multiple godowns / warehouses</span>
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="tertiary"
                shape="pill"
                onClick={() => setStep(1)}
              >
                Back
              </Button>
              <Button
                type="button"
                variant="primary"
                shape="pill"
                className="h-11 gap-1.5 px-6"
                onClick={() => setStep(3)}
              >
                <span>Continue</span>
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                Books &amp; launch
              </h2>
              <p className="text-sm text-muted-foreground">
                Review your setup and add optional opening balances.
              </p>
            </div>

            {/* Clean Summary Card */}
            <dl className="grid grid-cols-1 gap-3 rounded-2xl bg-surface-subdued p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Business</dt>
                <dd className="font-semibold text-foreground">
                  {tradeName.trim() || legalName.trim() || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">GST status</dt>
                <dd className="font-semibold capitalize text-foreground">
                  {gstMode}
                  {gstMode !== "unregistered" && gstin
                    ? ` · ${gstin.trim().toUpperCase()}`
                    : ""}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">State</dt>
                <dd className="font-semibold text-foreground">
                  {stateCode} — {stateName}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Business model</dt>
                <dd className="font-semibold text-foreground">
                  {selectedActivityTitle}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Financial year</dt>
                <dd className="font-semibold text-foreground">
                  {selectedFyLabel}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="wiz-fy-start">Financial year start</Label>
                <Select
                  value={fyStart}
                  onValueChange={(v) => {
                    if (typeof v === "string") setFyStart(v);
                  }}
                >
                  <SelectTrigger
                    id="wiz-fy-start"
                    className="h-11 w-full rounded-xl"
                  >
                    <SelectValue placeholder="Select financial year" />
                  </SelectTrigger>
                  <SelectPopup>
                    {FY_OPTIONS.map((fy) => (
                      <SelectItem key={fy.value} value={fy.value}>
                        {fy.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wiz-cash">
                  Opening cash balance (optional)
                </Label>
                <Input
                  id="wiz-cash"
                  inputMode="decimal"
                  value={openingCashBalance}
                  onChange={(e) => setOpeningCashBalance(e.target.value)}
                  placeholder="0.00"
                  className="h-11 rounded-xl tabular-nums"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wiz-bank-bal">
                  Opening bank balance (optional)
                </Label>
                <Input
                  id="wiz-bank-bal"
                  inputMode="decimal"
                  value={openingBankBalance}
                  onChange={(e) => setOpeningBankBalance(e.target.value)}
                  placeholder="0.00"
                  className="h-11 rounded-xl tabular-nums"
                />
              </div>

              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="wiz-bank-name">
                  Primary bank name
                  {openingBankBalance.trim() ? " *" : " (optional)"}
                </Label>
                <Input
                  id="wiz-bank-name"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank"
                  className="h-11 rounded-xl"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            )}

            <div className="flex flex-col gap-3 pt-2">
              <Button
                type="button"
                variant="primary"
                shape="pill"
                inlineSize="fill"
                loading={submitting}
                disabled={submitting || needsUpgrade}
                onClick={handleFinish}
                className="cd-btn-tactile-pill h-12 text-sm font-semibold"
              >
                {submitting ? "Creating workspace..." : "Create company"}
              </Button>
              <Button
                type="button"
                variant="tertiary"
                shape="pill"
                size="sm"
                onClick={() => setStep(2)}
                disabled={submitting}
                className="self-center"
              >
                Back to Business Model
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
