"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@indisoftpro/ui/components/ui/select";
import { GstinField } from "@indisoftpro/ui/components/patterns/gstin-field";
import {
  CheckIcon,
  ChevronLeftIcon,
  FileTextIcon,
  SparklesIcon,
  UploadIcon,
  WarehouseIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

// Official Indian State list for selector
const STATES = [
  { code: "27", name: "Maharashtra" },
  { code: "07", name: "Delhi" },
  { code: "29", name: "Karnataka" },
  { code: "24", name: "Gujarat" },
  { code: "33", name: "Tamil Nadu" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "19", name: "West Bengal" },
  { code: "36", name: "Telangana" },
  { code: "08", name: "Rajasthan" },
  { code: "06", name: "Haryana" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "32", name: "Kerala" },
  { code: "03", name: "Punjab" },
  { code: "21", name: "Odisha" },
  { code: "20", name: "Jharkhand" },
  { code: "22", name: "Chhattisgarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "01", name: "Jammu & Kashmir" },
  { code: "30", name: "Goa" },
  { code: "18", name: "Assam" },
  { code: "04", name: "Chandigarh" },
];

const INDUSTRIES = [
  {
    id: "retail",
    label: "Shop (retail)",
    desc: "Over-the-counter sales, barcode billing, quick cash & UPI",
  },
  {
    id: "wholesale",
    label: "Wholesale or distribution",
    desc: "Bulk orders, credit terms, godowns, multi-tier pricing",
  },
  {
    id: "manufacturing",
    label: "Manufacturing",
    desc: "Raw materials, production, bill of materials & finished goods",
  },
  {
    id: "services",
    label: "Services",
    desc: "Consulting, repairs, professional fees, no physical stock",
  },
  {
    id: "restaurant",
    label: "Restaurant or food",
    desc: "Daily menu items, kitchen inventory, counter billing",
  },
  {
    id: "online",
    label: "Online seller",
    desc: "E-commerce orders across Amazon, Flipkart, Meesho or own site",
  },
  {
    id: "other",
    label: "Other business",
    desc: "Trading or general commercial enterprise",
  },
];

const GOALS = [
  {
    id: "billing",
    label: "Billing & Invoicing",
    desc: "Fast GST invoices, delivery challans & estimates",
  },
  {
    id: "owes_me",
    label: "Track who owes me",
    desc: "Customer dues, payment reminders & party ageing",
  },
  {
    id: "gst",
    label: "GST & E-invoicing",
    desc: "GSTR-1/3B summaries, HSN validation & auto tax calculations",
  },
  {
    id: "stock",
    label: "Stock & Inventory",
    desc: "Low stock alerts, batch tracking & multi-godown stock",
  },
  {
    id: "expenses",
    label: "Expenses & Purchases",
    desc: "Vendor bills, purchase orders & expense tracking",
  },
  {
    id: "reports",
    label: "Reports & Profit/Loss",
    desc: "Daily sales summaries, balance sheet & cash flow",
  },
  {
    id: "banking",
    label: "Bank Matching",
    desc: "Reconcile bank statements & track ledger balances",
  },
];

const DATA_SOURCES = [
  {
    id: "fresh",
    label: "Start fresh",
    desc: "Start with standard Indian Chart of Accounts and blank ledger",
    icon: SparklesIcon,
  },
  {
    id: "tally_xml",
    label: "Import from Tally (XML)",
    desc: "Upload XML export from Tally Prime / ERP 9 (masters & ledgers)",
    icon: FileTextIcon,
  },
  {
    id: "csv",
    label: "Import from Excel / CSV",
    desc: "Import customers, suppliers and item catalogues from spreadsheet",
    icon: UploadIcon,
  },
  {
    id: "presets",
    label: "Import from Vyapar or Busy",
    desc: "Preset column mappers for Vyapar and Busy backup exports",
    icon: WarehouseIcon,
  },
];

/**
 * Shopify Admin Twin O1 Onboarding Wizard:
 * Full-screen dark canvas (--nav-bg) with single centered white card.
 * 5 steps: Industry -> Goals -> Business profile -> Data source -> Launch progress.
 */
export function OnboardingWizard() {
  const [step, setStep] = React.useState(0);
  const [selectedIndustry, setSelectedIndustry] = React.useState("retail");
  const [selectedGoals, setSelectedGoals] = React.useState<string[]>([
    "billing",
    "owes_me",
    "gst",
  ]);
  const [legalName, setLegalName] = React.useState("");
  const [tradeName, setTradeName] = React.useState("");
  const [gstin, setGstin] = React.useState("");
  const [stateCode, setStateCode] = React.useState("27");
  const [fyStart, setFyStart] = React.useState("2026-04-01");
  const [gstType, setGstType] = React.useState("both");
  const [dataSource, setDataSource] = React.useState("fresh");
  const [_submitting, setSubmitting] = React.useState(false);
  const [progressPercent, setProgressPercent] = React.useState(15);
  const [error, setError] = React.useState<string | null>(null);

  // Load draft from API
  React.useEffect(() => {
    async function loadDraft() {
      try {
        const res = await fetch("/api/onboarding/draft");
        if (res.ok) {
          const json = await res.json();
          if (json.draft?.data) {
            const d = json.draft.data;
            if (d.selectedIndustry) setSelectedIndustry(d.selectedIndustry);
            if (d.selectedGoals) setSelectedGoals(d.selectedGoals);
            if (d.legalName) setLegalName(d.legalName);
            if (d.tradeName) setTradeName(d.tradeName);
            if (d.gstin) setGstin(d.gstin);
            if (d.stateCode) setStateCode(d.stateCode);
            if (d.dataSource) setDataSource(d.dataSource);
            if (typeof d.step === "number") setStep(d.step);
          }
        }
      } catch {
        // Fallback fresh
      }
    }
    void loadDraft();
  }, []);

  // Autosave draft
  React.useEffect(() => {
    const timeout = setTimeout(async () => {
      try {
        await fetch("/api/onboarding/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentStep: `step_${step}`,
            sourcePath: dataSource,
            data: {
              step,
              selectedIndustry,
              selectedGoals,
              legalName,
              tradeName,
              gstin,
              stateCode,
              dataSource,
            },
          }),
        });
      } catch {
        // Retry next time
      }
    }, 600);
    return () => clearTimeout(timeout);
  }, [
    step,
    selectedIndustry,
    selectedGoals,
    legalName,
    tradeName,
    gstin,
    stateCode,
    dataSource,
  ]);

  const toggleGoal = (id: string) => {
    setSelectedGoals((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id],
    );
  };

  const handleNext = () => {
    setError(null);
    if (step === 2 && !legalName.trim()) {
      setError("Business legal name is required.");
      return;
    }
    if (step < 3) {
      setStep((s) => s + 1);
    } else if (step === 3) {
      // Advance to step 4 (Launch progress)
      setStep(4);
      executeFinish();
    }
  };

  const handleBack = () => {
    setError(null);
    if (step > 0) setStep((s) => s - 1);
  };

  const executeFinish = async () => {
    setSubmitting(true);
    setProgressPercent(30);

    const timer = setInterval(() => {
      setProgressPercent((p) => (p < 85 ? p + 15 : p));
    }, 400);

    try {
      const idempotencyKey = `onb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const res = await fetch("/api/onboarding/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          legalName: legalName.trim() || "My Business",
          tradeName: tradeName.trim() || undefined,
          businessType: selectedIndustry,
          stateCode: stateCode || "27",
          gstin: gstin.trim() || undefined,
          fyStart: fyStart || "2026-04-01",
          booksBeginDate: fyStart || "2026-04-01",
          currency: "INR",
          numberFormat: "indian",
          importSource:
            dataSource === "tally_xml"
              ? "tally_xml"
              : dataSource === "csv"
                ? "csv"
                : "fresh",
        }),
      });

      clearInterval(timer);
      setProgressPercent(100);

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to initialize company books.",
        );
      }

      const result = await res.json();
      setTimeout(() => {
        window.location.href = result.redirectUrl || "http://localhost:3000/";
      }, 600);
    } catch (err: unknown) {
      clearInterval(timer);
      setSubmitting(false);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong creating your company.",
      );
      setStep(3); // return to selection
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-nav px-4 py-12">
      {/* Brand logo at top */}
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex size-7 items-center justify-center rounded-lg bg-brand text-white font-bold text-sm">
          I
        </div>
        <span className="font-semibold text-lg text-white tracking-tight">
          Indisoftpro
        </span>
      </div>

      {/* Main Single Centered White Card (Twin O1) */}
      <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-card p-6 md:p-8 shadow-2xl text-card-foreground">
        {/* Card Header: Navigation & Step Counter */}
        <div className="flex items-center justify-between mb-6 pb-2 border-b border-border/50">
          <div className="flex items-center gap-2">
            {step > 0 && step < 4 && (
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={handleBack}
                aria-label="Go back"
                className="size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-secondary"
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
            )}
            <span className="text-xs font-medium text-muted-foreground">
              {step < 4 ? `Step ${step + 1} of 4` : "Setting up"}
            </span>
          </div>

          {step < 3 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleNext}
              className="text-xs text-muted-foreground hover:text-foreground h-7 px-2"
            >
              Skip
            </Button>
          )}
        </div>

        {/* STEP 1: What do you sell? */}
        {step === 0 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl font-semibold text-foreground tracking-tight">
                What do you sell?
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                We'll set up your items, units and tax rates to match your
                business.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-1">
              {INDUSTRIES.map((ind) => {
                const isSelected = selectedIndustry === ind.id;
                return (
                  <div
                    key={ind.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedIndustry(ind.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedIndustry(ind.id);
                      }
                    }}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-interactive",
                      isSelected
                        ? "border-interactive bg-surface-secondary/70 ring-1 ring-interactive shadow-xs"
                        : "border-border hover:border-border-strong hover:bg-surface-secondary/30",
                    )}
                  >
                    <div
                      className={cn(
                        "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                        isSelected
                          ? "border-interactive bg-interactive text-white"
                          : "border-muted-foreground/40",
                      )}
                    >
                      {isSelected && <CheckIcon className="size-3" />}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-medium text-foreground leading-tight">
                        {ind.label}
                      </span>
                      <span className="text-xs text-muted-foreground leading-normal mt-0.5">
                        {ind.desc}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              primaryCta
              size="lg"
              onClick={handleNext}
              className="w-full rounded-full mt-4 h-10 text-sm font-medium"
            >
              Continue
            </Button>
          </div>
        )}

        {/* STEP 2: What do you want help with? */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl font-semibold text-foreground tracking-tight">
                What do you want help with?
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Select all that apply. We'll tailor your dashboard and assistant
                shortcuts.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-1">
              {GOALS.map((goal) => {
                const isSelected = selectedGoals.includes(goal.id);
                return (
                  <div
                    key={goal.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleGoal(goal.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleGoal(goal.id);
                      }
                    }}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-interactive",
                      isSelected
                        ? "border-interactive bg-surface-secondary/70 ring-1 ring-interactive shadow-xs"
                        : "border-border hover:border-border-strong hover:bg-surface-secondary/30",
                    )}
                  >
                    <div
                      className={cn(
                        "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-md border transition-colors",
                        isSelected
                          ? "border-interactive bg-interactive text-white"
                          : "border-muted-foreground/40",
                      )}
                    >
                      {isSelected && <CheckIcon className="size-3" />}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-medium text-foreground leading-tight">
                        {goal.label}
                      </span>
                      <span className="text-xs text-muted-foreground leading-normal mt-0.5">
                        {goal.desc}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              primaryCta
              size="lg"
              onClick={handleNext}
              className="w-full rounded-full mt-4 h-10 text-sm font-medium"
            >
              Continue
            </Button>
          </div>
        )}

        {/* STEP 3: Your Business */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-semibold text-foreground tracking-tight">
                Tell us about your business
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                These details will appear on your GST tax invoices and reports.
              </p>
            </div>

            {error && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
                {error}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  Business Legal Name{" "}
                  <span className="text-destructive">*</span>
                </label>
                <Input
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="e.g. Acme Enterprises Pvt Ltd"
                  className="sm:h-9"
                  autoFocus
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  GSTIN (optional)
                </label>
                <GstinField
                  value={gstin}
                  onChange={(val) => {
                    setGstin(val);
                    if (val.length >= 2) {
                      setStateCode(val.slice(0, 2));
                    }
                  }}
                  placeholder="e.g. 27AAAAA0000A1Z5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">
                    State
                  </label>
                  <Select
                    value={stateCode}
                    onValueChange={(val) => {
                      if (val) setStateCode(val);
                    }}
                  >
                    <SelectTrigger className="w-full sm:h-9 text-xs">
                      <SelectValue placeholder="Select state">
                        {STATES.find((s) => s.code === stateCode)?.name ??
                          "Maharashtra"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {STATES.map((s) => (
                        <SelectItem key={s.code} value={s.code}>
                          {s.name} ({s.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">
                    FY Start Date
                  </label>
                  <Input
                    value={fyStart}
                    onChange={(e) => setFyStart(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="sm:h-9 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1 pt-1">
                <label className="text-xs font-medium text-foreground">
                  What do you sell GST-wise?
                </label>
                <Select
                  value={gstType}
                  onValueChange={(val) => {
                    if (val) setGstType(val);
                  }}
                >
                  <SelectTrigger className="w-full sm:h-9 text-xs">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="goods">Goods only</SelectItem>
                    <SelectItem value="services">Services only</SelectItem>
                    <SelectItem value="both">
                      Both goods and services
                    </SelectItem>
                    <SelectItem value="exempt">
                      Exempt / Non-GST supplies
                    </SelectItem>
                    <SelectItem value="not_sure">
                      Not sure yet (configure later)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Button
              primaryCta
              size="lg"
              onClick={handleNext}
              className="w-full rounded-full mt-4 h-10 text-sm font-medium"
            >
              Continue
            </Button>
          </div>
        )}

        {/* STEP 4: Bring your data */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl font-semibold text-foreground tracking-tight">
                Bring your data
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Start fresh with clean books or import records from your
                existing software.
              </p>
            </div>

            {error && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              {DATA_SOURCES.map((ds) => {
                const isSelected = dataSource === ds.id;
                const Icon = ds.icon;
                return (
                  <div
                    key={ds.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setDataSource(ds.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDataSource(ds.id);
                      }
                    }}
                    className={cn(
                      "flex items-start gap-3.5 rounded-xl border p-3.5 text-left transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-interactive",
                      isSelected
                        ? "border-interactive bg-surface-secondary/70 ring-1 ring-interactive shadow-xs"
                        : "border-border hover:border-border-strong hover:bg-surface-secondary/30",
                    )}
                  >
                    <div
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
                        isSelected
                          ? "border-interactive bg-interactive text-white"
                          : "border-border bg-surface text-muted-foreground",
                      )}
                    >
                      <Icon className="size-4" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground leading-tight">
                          {ds.label}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center rounded-full bg-interactive/10 px-1.5 py-0.2 text-[10px] font-semibold text-interactive">
                            Selected
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground leading-normal mt-1">
                        {ds.desc}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              primaryCta
              size="lg"
              onClick={handleNext}
              className="w-full rounded-full mt-4 h-10 text-sm font-medium"
            >
              Continue & Create Books
            </Button>
          </div>
        )}

        {/* STEP 5: Setting up your books progress animation */}
        {step === 4 && (
          <div className="flex flex-col items-center justify-center py-10 px-4 text-center space-y-4">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-600">
              <Spinner className="size-7" />
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-foreground tracking-tight">
                Setting up your books…
              </h2>
              <p className="text-xs text-muted-foreground max-w-sm">
                Creating your company profile, standard chart of accounts, and
                financial year ledgers.
              </p>
            </div>

            <div className="w-full max-w-xs space-y-1 pt-2">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className="h-full bg-interactive transition-all duration-300 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {progressPercent}% completed
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
