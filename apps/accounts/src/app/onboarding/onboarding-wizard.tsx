"use client";

import * as React from "react";
import {
  isValidCompanyHandle,
  slugifyCompanyHandle,
} from "@indisoftpro/config/handles";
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
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  UploadIcon,
  WalletIcon,
  WarehouseIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { FileUpload } from "@indisoftpro/ui/components/ui/file-upload";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Progress } from "@indisoftpro/ui/components/ui/progress";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { cn } from "@indisoftpro/ui/lib/utils";

const BUSINESS_CONSTITUTIONS = [
  { value: "proprietorship", label: "Proprietorship" },
  { value: "partnership", label: "Partnership Firm" },
  { value: "llp", label: "Limited Liability Partnership (LLP)" },
  { value: "pvt_ltd", label: "Private Limited Company" },
  { value: "public_ltd", label: "Public Limited Company" },
  { value: "opc", label: "One Person Company (OPC)" },
  { value: "huf", label: "Hindu Undivided Family (HUF)" },
  { value: "others", label: "Others" },
] as const;

type BusinessConstitution = (typeof BUSINESS_CONSTITUTIONS)[number]["value"];
const BUSINESS_CONSTITUTION_VALUES: readonly BusinessConstitution[] =
  BUSINESS_CONSTITUTIONS.map((c) => c.value);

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

const INDUSTRY_GROUPS = [
  {
    heading: "Retail & Distribution",
    options: [
      { id: "retail", label: "Shop & counter retail" },
      { id: "wholesale", label: "Wholesale & distribution" },
      { id: "supermarket", label: "Kirana & supermarket" },
      { id: "pharmacy", label: "Medical & pharmacy" },
      { id: "electronics", label: "Electronics & mobile" },
      { id: "hardware", label: "Hardware & building material" },
    ],
  },
  {
    heading: "Manufacturing & Services",
    options: [
      { id: "manufacturing", label: "Manufacturing & production" },
      { id: "textiles", label: "Garments & textiles" },
      { id: "services", label: "Professional services" },
      { id: "agency", label: "IT, consulting & agency" },
    ],
  },
  {
    heading: "Food & Online Commerce",
    options: [
      { id: "restaurant", label: "Restaurant, cafe & bakery" },
      { id: "online", label: "Online marketplace seller" },
      { id: "other", label: "General trading business" },
    ],
  },
];

const GOAL_GROUPS = [
  {
    heading: "Daily Billing & Collections",
    options: [
      { id: "billing", label: "Fast GST invoices & bills" },
      { id: "owes_me", label: "Track customer dues & reminders" },
      { id: "quotations", label: "Estimates & delivery challans" },
      { id: "upi", label: "QR & UPI payment links" },
    ],
  },
  {
    heading: "Inventory & Purchases",
    options: [
      { id: "stock", label: "Stock levels & low-stock alerts" },
      { id: "expenses", label: "Supplier bills & expenses" },
      { id: "batches", label: "Godowns, batches & units" },
    ],
  },
  {
    heading: "Compliance & Insights",
    options: [
      { id: "gst", label: "GSTR-1, GSTR-3B & e-invoicing" },
      { id: "reports", label: "Profit, cash flow & balance sheet" },
      { id: "banking", label: "Bank statement reconciliation" },
    ],
  },
];

const DATA_SOURCES = [
  {
    id: "fresh",
    label: "Start fresh",
    desc: "Start with standard Indian Chart of Accounts and clean books",
    icon: SparklesIcon,
  },
  {
    id: "sample",
    label: "Explore with sample data",
    desc: "Pre-load 5 Indian items, 2 parties, and 1 sample GST invoice",
    icon: CheckIcon,
  },
  {
    id: "xml_import",
    label: "Import XML backup",
    desc: "Upload standard accounting XML export (masters, items & parties)",
    icon: FileTextIcon,
  },
  {
    id: "csv",
    label: "Import from Excel / CSV",
    desc: "Import customers, suppliers and item catalogues from a spreadsheet",
    icon: UploadIcon,
  },
  {
    id: "presets",
    label: "Import desktop backup",
    desc: "Preset column mappers for earlier billing software exports",
    icon: WarehouseIcon,
  },
];

const STEP_META = [
  {
    title: "What do you sell?",
    subtitle:
      "We'll tailor your items, units and GST rates to match your business.",
  },
  {
    title: "What would you like help with?",
    subtitle:
      "Pick as many as you like. You can change these anytime in Settings.",
  },
  {
    title: "Tell us about your business",
    subtitle:
      "These details appear on your tax invoices and statutory reports.",
  },
  {
    title: "Bring your existing records",
    subtitle:
      "Start fresh with clean books or import your customer and item list.",
  },
  {
    title: "Setting up your books",
    subtitle: "Preparing your chart of accounts and financial year.",
  },
];

/**
 * Onboarding Wizard (FS-2 Contract — Twin 01):
 * - Full-screen dark radial gradient canvas (from-onboarding-from to-onboarding-to)
 * - Top-left white brand mark + wordmark
 * - Top-right dark capsule "Skip" button (bg-auth-pill text-white rounded-full)
 * - Centered white heading + muted subtitle ABOVE the card
 * - Circular dark back button (size-12 rounded-full bg-auth-pill text-white) to the left of the centered white card
 * - Centered white card (max-w-[620px] rounded-2xl bg-card p-6 md:p-8)
 * - Pill choice chips: selected = black pill (bg-chip-selected text-white) with check icon; unselected = light pill (bg-chip-idle text-foreground) with leading plus icon
 * - Bottom-right 46px black capsule "Continue" primaryCta button
 */
export function OnboardingWizard() {
  const [step, setStep] = React.useState(0);
  const [selectedIndustries, setSelectedIndustries] = React.useState<string[]>([
    "retail",
    "wholesale",
  ]);
  const [selectedGoals, setSelectedGoals] = React.useState<string[]>([
    "billing",
    "owes_me",
    "gst",
  ]);
  const [legalName, setLegalName] = React.useState("");
  const [tradeName, setTradeName] = React.useState("");
  const [handle, setHandle] = React.useState("");
  const [handleTouched, setHandleTouched] = React.useState(false);
  const [businessConstitution, setBusinessConstitution] =
    React.useState<BusinessConstitution>("proprietorship");
  const [constitutionOther, setConstitutionOther] = React.useState("");
  const [gstRegistrationType, setGstRegistrationType] = React.useState<
    "regular" | "composition" | "unregistered"
  >("regular");
  const [gstin, setGstin] = React.useState("");
  const [gstinLookupBusy, setGstinLookupBusy] = React.useState(false);
  const [gstinLookupMeta, setGstinLookupMeta] = React.useState<{
    status: string;
    taxpayerType: string | null;
    constitution: string | null;
    provider: string;
    isInactive?: boolean;
  } | null>(null);
  const [gstinLookupError, setGstinLookupError] = React.useState<string | null>(
    null,
  );
  const [stateCode, setStateCode] = React.useState("27");
  const [address, setAddress] = React.useState("");
  const [city, setCity] = React.useState("");
  const [pincode, setPincode] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [fyStart, setFyStart] = React.useState("2026-04-01");
  const [gstType, setGstType] = React.useState("both");
  const [dataSource, setDataSource] = React.useState("fresh");
  const [submitting, setSubmitting] = React.useState(false);
  const [progressPercent, setProgressPercent] = React.useState(15);
  const [error, setError] = React.useState<string | null>(null);
  const [enableGodowns, setEnableGodowns] = React.useState(false);
  const [defaultInvoicePrefix, setDefaultInvoicePrefix] =
    React.useState("INV/26-27/");
  const [bankName, setBankName] = React.useState("");
  const [bankAccountNumber, setBankAccountNumber] = React.useState("");
  const [bankIfsc, setBankIfsc] = React.useState("");
  const [upiId, setUpiId] = React.useState("");
  const [openingBankBalance, setOpeningBankBalance] = React.useState("");
  const [openingCashBalance, setOpeningCashBalance] = React.useState("");
  const [importJobId, setImportJobId] = React.useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = React.useState(false);
  const [reconSummary, setReconSummary] = React.useState<{
    sourceSystem: string;
    totalMasters: number;
    vouchers: number;
    difference: string;
    differenceType: string;
  } | null>(null);
  const userInteractedRef = React.useRef(false);

  React.useEffect(() => {
    const controller = new AbortController();
    async function loadDraft() {
      try {
        const res = await fetch("/api/onboarding/draft", {
          signal: controller.signal,
        });
        if (res.ok && !userInteractedRef.current) {
          const json = await res.json();
          if (userInteractedRef.current) return;
          const d = json.onboardingState?.data ?? json.draft?.data;
          if (d) {
            if (
              Array.isArray(d.selectedIndustries) &&
              d.selectedIndustries.length > 0
            ) {
              setSelectedIndustries(d.selectedIndustries);
            } else if (typeof d.selectedIndustry === "string") {
              setSelectedIndustries([d.selectedIndustry]);
            }
            if (Array.isArray(d.selectedGoals))
              setSelectedGoals(d.selectedGoals);
            if (typeof d.legalName === "string") setLegalName(d.legalName);
            if (typeof d.tradeName === "string") setTradeName(d.tradeName);
            if (typeof d.handle === "string") {
              setHandle(d.handle);
              if (d.handleTouched === true) setHandleTouched(true);
            }
            if (typeof d.businessConstitution === "string") {
              setBusinessConstitution(d.businessConstitution);
            }
            if (typeof d.constitutionOther === "string") {
              setConstitutionOther(d.constitutionOther);
            }
            if (typeof d.gstRegistrationType === "string") {
              setGstRegistrationType(d.gstRegistrationType);
            }
            if (typeof d.gstin === "string") setGstin(d.gstin);
            if (typeof d.stateCode === "string") setStateCode(d.stateCode);
            if (typeof d.address === "string") setAddress(d.address);
            if (typeof d.city === "string") setCity(d.city);
            if (typeof d.pincode === "string") setPincode(d.pincode);
            if (typeof d.email === "string") setEmail(d.email);
            if (typeof d.phone === "string") setPhone(d.phone);
            if (typeof d.fyStart === "string") setFyStart(d.fyStart);
            if (typeof d.defaultInvoicePrefix === "string") {
              setDefaultInvoicePrefix(d.defaultInvoicePrefix);
            }
            if (typeof d.enableGodowns === "boolean") {
              setEnableGodowns(d.enableGodowns);
            }
            if (typeof d.dataSource === "string") setDataSource(d.dataSource);
            if (typeof d.step === "number" && d.step >= 0 && d.step <= 3)
              setStep(d.step);
          }
        }
      } catch {
        // Fallback fresh
      }
    }
    void loadDraft();
    return () => {
      controller.abort();
    };
  }, []);

  const buildDraftPayload = React.useCallback(
    (targetStep: number) => ({
      currentStep: `step_${targetStep}`,
      stepNumber: Math.min(4, Math.max(1, targetStep + 1)),
      sourcePath:
        dataSource === "fresh" || dataSource === "sample" ? "fresh" : "file",
      data: {
        step: targetStep,
        selectedIndustries,
        selectedIndustry: selectedIndustries[0] ?? "retail",
        selectedGoals,
        legalName,
        tradeName,
        handle,
        handleTouched,
        businessConstitution,
        constitutionOther,
        gstRegistrationType,
        gstin,
        stateCode,
        address,
        city,
        pincode,
        email,
        phone,
        fyStart,
        defaultInvoicePrefix,
        enableGodowns,
        dataSource,
      },
    }),
    [
      address,
      businessConstitution,
      city,
      constitutionOther,
      dataSource,
      defaultInvoicePrefix,
      email,
      enableGodowns,
      fyStart,
      gstRegistrationType,
      gstin,
      handle,
      handleTouched,
      legalName,
      phone,
      pincode,
      selectedGoals,
      selectedIndustries,
      stateCode,
      tradeName,
    ],
  );

  React.useEffect(() => {
    if (step >= 4) return;
    const timeout = setTimeout(async () => {
      try {
        await fetch("/api/onboarding/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildDraftPayload(step)),
        });
      } catch {
        // ignore
      }
    }, 350);
    return () => clearTimeout(timeout);
  }, [step, buildDraftPayload]);

  const toggleIndustry = (id: string) => {
    userInteractedRef.current = true;
    setSelectedIndustries((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((item) => item !== id)
          : prev
        : [...prev, id],
    );
  };

  const toggleGoal = (id: string) => {
    userInteractedRef.current = true;
    setSelectedGoals((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id],
    );
  };

  const persistStepNow = async (nextStep: number) => {
    try {
      await fetch("/api/onboarding/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildDraftPayload(nextStep)),
      });
    } catch {
      // ignore
    }
  };

  const handleNext = () => {
    userInteractedRef.current = true;
    setError(null);
    if (step === 2) {
      if (!legalName.trim()) {
        setError("Business legal name is required.");
        return;
      }
      if (businessConstitution === "others" && !constitutionOther.trim()) {
        setError("Specify the business constitution when selecting Others.");
        return;
      }
      const resolvedHandle =
        handle.trim() || slugifyCompanyHandle(tradeName || legalName);
      if (!isValidCompanyHandle(resolvedHandle)) {
        setError(
          "Workspace URL handle must be 3–60 lowercase letters, numbers, or hyphens and cannot use a reserved word.",
        );
        return;
      }
      if (!handle.trim()) {
        setHandle(resolvedHandle);
      }
    }
    if (step < 3) {
      const nextStep = step + 1;
      setStep(nextStep);
      void persistStepNow(nextStep);
    } else if (step === 3) {
      setStep(4);
      void executeFinish();
    }
  };

  const handleBack = () => {
    userInteractedRef.current = true;
    setError(null);
    if (step > 0 && !submitting) {
      const prevStep = step - 1;
      setStep(prevStep);
      void persistStepNow(prevStep);
    }
  };

  const handleErpFileUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/onboarding/import/file", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.jobId) {
        throw new Error(json?.error || "Failed to parse ERP export file.");
      }
      setImportJobId(json.jobId);
      if (json.profile?.legalName && !legalName.trim()) {
        setLegalName(json.profile.legalName);
        setTradeName(json.profile.tradeName ?? json.profile.legalName);
      }
      if (json.profile?.gstin && !gstin.trim()) setGstin(json.profile.gstin);
      if (json.profile?.stateCode) setStateCode(json.profile.stateCode);
      if (json.reconciliation) {
        setReconSummary({
          sourceSystem: json.reconciliation.sourceSystem,
          totalMasters: json.reconciliation.counts?.totalMasters ?? 0,
          vouchers: json.reconciliation.counts?.vouchers ?? 0,
          difference: json.reconciliation.openingBalances?.difference ?? "0.00",
          differenceType:
            json.reconciliation.openingBalances?.differenceType ?? "Balanced",
        });
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not parse ERP export.",
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const executeFinish = async () => {
    setSubmitting(true);
    setProgressPercent(30);

    const timer = setInterval(() => {
      setProgressPercent((p) => (p < 85 ? p + 15 : p));
    }, 400);

    try {
      const idempotencyKey = `onb_${crypto.randomUUID()}`;
      const isBusy = reconSummary?.sourceSystem === "busy";
      const res = await fetch("/api/onboarding/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          legalName: legalName.trim() || "My Business",
          tradeName: tradeName.trim() || undefined,
          handle: handle.trim() || undefined,
          selectedIndustries,
          selectedGoals,
          seedSampleData: dataSource === "sample",
          businessConstitution,
          constitutionOther:
            businessConstitution === "others"
              ? constitutionOther.trim() || undefined
              : undefined,
          gstRegistrationType,
          businessType: selectedIndustries[0] ?? "retail",
          stateCode: stateCode || "27",
          gstin: gstin.trim() || undefined,
          address: address.trim() || undefined,
          city: city.trim() || undefined,
          pincode: pincode.trim() || undefined,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          fyStart: fyStart || "2026-04-01",
          booksBeginDate: fyStart || "2026-04-01",
          enableGodowns,
          defaultInvoicePrefix: defaultInvoicePrefix.trim() || "INV/26-27/",
          bankName: bankName.trim() || undefined,
          bankAccountNumber: bankAccountNumber.trim() || undefined,
          bankIfsc: bankIfsc.trim() || undefined,
          upiId: upiId.trim() || undefined,
          openingBankBalance: openingBankBalance.trim() || undefined,
          openingCashBalance: openingCashBalance.trim() || undefined,
          currency: "INR",
          numberFormat: "indian",
          importSource:
            dataSource === "xml_import"
              ? isBusy
                ? "busy_xml"
                : "tally_xml"
              : dataSource === "csv"
                ? "csv"
                : "fresh",
          importJobId: importJobId ?? undefined,
          autoCommitImport: Boolean(importJobId),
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
        const appFallback = process.env.NEXT_PUBLIC_APP_URL || "/dashboard";
        window.location.href = result.redirectUrl || appFallback;
      }, 600);
    } catch (err: unknown) {
      clearInterval(timer);
      setSubmitting(false);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong creating your company.",
      );
      setStep(3);
    }
  };

  const handleFetchFromGstin = async () => {
    const clean = gstin.trim().toUpperCase();
    if (clean.length !== 15) {
      setGstinLookupError("Enter a 15-character GSTIN first.");
      return;
    }
    setGstinLookupError(null);
    setGstinLookupBusy(true);
    try {
      const res = await fetch("/api/gstin/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gstin: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        setGstinLookupError(json.error || "GSTIN lookup failed.");
        return;
      }
      if (json.legalName) setLegalName(json.legalName);
      if (json.tradeName) setTradeName(json.tradeName);
      if (json.stateCode) setStateCode(json.stateCode);
      if (json.address) setAddress(json.address);
      if (json.city) setCity(json.city);
      if (json.pincode) setPincode(json.pincode);
      if (typeof json.taxpayerType === "string") {
        setGstRegistrationType(
          json.taxpayerType.toLowerCase().includes("composition")
            ? "composition"
            : "regular",
        );
      }
      if (typeof json.constitution === "string") {
        const c = json.constitution.toLowerCase();
        if (c.includes("private")) setBusinessConstitution("pvt_ltd");
        else if (c.includes("llp") || c.includes("limited liability"))
          setBusinessConstitution("llp");
        else if (c.includes("partnership"))
          setBusinessConstitution("partnership");
        else if (c.includes("one person")) setBusinessConstitution("opc");
        else if (c.includes("proprietorship"))
          setBusinessConstitution("proprietorship");
      }
      setGstinLookupMeta({
        status: json.status || "Verified",
        taxpayerType: json.taxpayerType || null,
        constitution: json.constitution || null,
        provider: json.provider || "manual",
        isInactive: Boolean(json.isInactive),
      });
    } catch {
      setGstinLookupError("Network error while looking up GSTIN.");
    } finally {
      setGstinLookupBusy(false);
    }
  };

  const currentMeta = STEP_META[step] ?? STEP_META[0]!;

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-20 text-white">
      {/* Top Bar: Left brand logo + Right dark Skip pill (Twin 01) */}
      <header className="absolute top-6 inset-x-6 flex items-center justify-between sm:top-8 sm:inset-x-8">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-white shadow-(--p-shadow-100)">
            <WalletIcon aria-hidden="true" className="size-4 text-white" />
          </div>
          <span className="font-semibold text-xl text-white tracking-tight">
            Indisoftpro
          </span>
        </div>
      </header>

      {/* Centered white heading + subtitle ABOVE the card (Twin 01) */}
      <div className="mb-8 max-w-xl text-center space-y-2">
        <h1 className="font-semibold text-2xl text-white tracking-tight sm:text-3xl">
          {currentMeta.title}
        </h1>
        <p className="text-sm text-shell-text-muted">{currentMeta.subtitle}</p>
      </div>

      {/* Main row: Circular dark back button to the left of the centered white card */}
      <div className="relative flex w-full max-w-[660px] flex-col items-center justify-center gap-4 md:flex-row md:items-start">
        {step < 4 && (
          <Button
            type="button"
            variant="tertiary"
            aria-label="Previous step"
            onClick={() => {
              if (step > 0) handleBack();
            }}
            className={cn(
              "size-12 shrink-0 rounded-full bg-auth-pill text-white hover:bg-auth-pill/80 hover:text-white border-transparent self-start md:mt-1",
              step === 0 && "opacity-75",
            )}
          >
            <ChevronLeftIcon className="size-5 text-white" />
          </Button>
        )}

        {/* Single Centered White Card */}
        <div
          data-slot="card"
          className="w-full max-w-[540px] rounded-2xl bg-card p-6 text-card-foreground shadow-(--p-shadow-container) sm:p-7"
        >
          {/* STEP 0: What do you sell? (Pill choice chips matching Twin 01) */}
          {step === 0 && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2.5">
                {INDUSTRY_GROUPS.flatMap((g) => g.options)
                  .slice(0, 7)
                  .map((opt) => {
                    const isSelected = selectedIndustries.includes(opt.id);
                    return (
                      <Button
                        key={opt.id}
                        type="button"
                        variant="tertiary"
                        aria-pressed={isSelected}
                        onClick={() => toggleIndustry(opt.id)}
                        className={cn(
                          "h-[42px] rounded-full px-4 text-sm font-medium transition-colors border-transparent",
                          isSelected
                            ? "bg-chip-selected text-white hover:bg-chip-selected/90 hover:text-white"
                            : "bg-chip-idle text-foreground hover:bg-muted",
                        )}
                      >
                        {isSelected ? (
                          <CheckIcon className="size-4 text-white" />
                        ) : (
                          <PlusIcon className="size-4 text-muted-foreground" />
                        )}
                        <span>{opt.label}</span>
                      </Button>
                    );
                  })}
              </div>

              <div className="pt-1">
                <Button primaryCta onClick={handleNext} className="w-full">
                  Continue
                </Button>
              </div>
            </div>
          )}

          {/* STEP 1: What would you like help with? (Pill choice chips matching Twin 01) */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2.5">
                {GOAL_GROUPS.flatMap((g) => g.options)
                  .slice(0, 7)
                  .map((opt) => {
                    const isSelected = selectedGoals.includes(opt.id);
                    return (
                      <Button
                        key={opt.id}
                        type="button"
                        variant="tertiary"
                        aria-pressed={isSelected}
                        onClick={() => toggleGoal(opt.id)}
                        className={cn(
                          "h-[42px] rounded-full px-4 text-sm font-medium transition-colors border-transparent",
                          isSelected
                            ? "bg-chip-selected text-white hover:bg-chip-selected/90 hover:text-white"
                            : "bg-chip-idle text-foreground hover:bg-muted",
                        )}
                      >
                        {isSelected ? (
                          <CheckIcon className="size-4 text-white" />
                        ) : (
                          <PlusIcon className="size-4 text-muted-foreground" />
                        )}
                        <span>{opt.label}</span>
                      </Button>
                    );
                  })}
              </div>

              <div className="pt-1">
                <Button primaryCta onClick={handleNext} className="w-full">
                  Continue
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: Business Details */}
          {step === 2 && (
            <div className="space-y-5">
              {error && (
                <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                  {error}
                </div>
              )}

              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="wiz-legal-name"
                      className="text-xs font-medium text-foreground"
                    >
                      Business Legal Name{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="wiz-legal-name"
                      value={legalName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLegalName(val);
                        if (!handleTouched && !tradeName.trim()) {
                          setHandle(
                            val.trim() ? slugifyCompanyHandle(val) : "",
                          );
                        }
                      }}
                      placeholder="e.g. Sharma Enterprises Pvt Ltd"
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="wiz-trade-name"
                      className="text-xs font-medium text-foreground"
                    >
                      Trade Name (optional)
                    </Label>
                    <Input
                      id="wiz-trade-name"
                      value={tradeName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTradeName(val);
                        if (!handleTouched) {
                          const src = val.trim() || legalName.trim();
                          setHandle(src ? slugifyCompanyHandle(src) : "");
                        }
                      }}
                      placeholder="Display name on invoices"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="wiz-handle"
                    className="text-xs font-medium text-foreground"
                  >
                    Workspace URL Handle
                  </Label>
                  <div className="flex items-center gap-2 rounded-md border border-border bg-surface-secondary px-3 py-1.5">
                    <span className="text-xs text-muted-foreground shrink-0">
                      /c/
                    </span>
                    <Input
                      id="wiz-handle"
                      value={handle}
                      onChange={(e) => {
                        setHandleTouched(true);
                        setHandle(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9-]/g, "-")
                            .replace(/-{2,}/g, "-"),
                        );
                      }}
                      placeholder="sharma-enterprises"
                      className="h-7 border-0 bg-transparent px-0 text-xs shadow-none focus-visible:ring-0"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your isolated workspace address:{" "}
                    <code>/c/{handle || "your-company"}</code>
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      GST Registration Type
                    </label>
                    <Select
                      value={gstRegistrationType}
                      onValueChange={(val) => {
                        if (
                          val === "regular" ||
                          val === "composition" ||
                          val === "unregistered"
                        ) {
                          setGstRegistrationType(val);
                        }
                      }}
                    >
                      <SelectTrigger className="w-full text-xs">
                        <SelectValue placeholder="GST registration" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="regular">
                          Regular Taxpayer
                        </SelectItem>
                        <SelectItem value="composition">
                          Composition Scheme
                        </SelectItem>
                        <SelectItem value="unregistered">
                          Unregistered
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Constitution
                    </label>
                    <Select
                      items={BUSINESS_CONSTITUTIONS.map((c) => ({
                        value: c.value,
                        label: c.label,
                      }))}
                      value={businessConstitution}
                      onValueChange={(val) => {
                        if (
                          val &&
                          BUSINESS_CONSTITUTION_VALUES.includes(
                            val as BusinessConstitution,
                          )
                        ) {
                          setBusinessConstitution(val as BusinessConstitution);
                        }
                      }}
                    >
                      <SelectTrigger className="w-full text-xs">
                        <SelectValue placeholder="Business constitution" />
                      </SelectTrigger>
                      <SelectContent>
                        {BUSINESS_CONSTITUTIONS.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {businessConstitution === "others" && (
                      <Input
                        size="sm"
                        required
                        value={constitutionOther}
                        onChange={(e) => setConstitutionOther(e.target.value)}
                        placeholder="Specify constitution (e.g. Trust, Society, AOP)"
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-foreground">
                      GSTIN (optional)
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={gstinLookupBusy}
                      disabled={gstinLookupBusy || gstin.trim().length !== 15}
                      onClick={handleFetchFromGstin}
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3" />
                      Fetch from GSTIN
                    </Button>
                  </div>
                  <GstinField
                    value={gstin}
                    onChange={(val) => {
                      setGstin(val);
                      setGstinLookupError(null);
                      if (val.length >= 2) {
                        setStateCode(val.slice(0, 2));
                      }
                    }}
                    placeholder="e.g. 27AAAAA0000A1Z5"
                  />
                  {gstinLookupError && (
                    <p className="text-xs text-destructive" role="alert">
                      {gstinLookupError}
                    </p>
                  )}
                  {gstinLookupMeta && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                      <Badge
                        variant={
                          gstinLookupMeta.isInactive
                            ? "destructive-light"
                            : "success-light"
                        }
                      >
                        {gstinLookupMeta.status}
                      </Badge>
                      {gstinLookupMeta.taxpayerType && (
                        <Badge variant="outline">
                          {gstinLookupMeta.taxpayerType}
                        </Badge>
                      )}
                      {gstinLookupMeta.constitution && (
                        <span>{gstinLookupMeta.constitution}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Registered Address (optional)
                  </label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Plot / Building, Street, Locality"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      City
                    </label>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Gurugram"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      PIN Code
                    </label>
                    <Input
                      value={pincode}
                      onChange={(e) =>
                        setPincode(
                          e.target.value.replace(/\D/g, "").slice(0, 6),
                        )
                      }
                      placeholder="6-digit PIN"
                      className="tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Business Email
                    </label>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="accounts@company.in"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Phone
                    </label>
                    <Input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      State
                    </label>
                    <Select
                      value={stateCode}
                      onValueChange={(val) => {
                        if (val) setStateCode(val);
                      }}
                    >
                      <SelectTrigger className="w-full text-xs">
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

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Financial Year Start
                    </label>
                    <Input
                      value={fyStart}
                      onChange={(e) => setFyStart(e.target.value)}
                      placeholder="YYYY-MM-DD"
                      className="text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Supply Type
                  </label>
                  <Select
                    items={[
                      { value: "goods", label: "Goods only" },
                      { value: "services", label: "Services only" },
                      { value: "both", label: "Both goods and services" },
                      { value: "exempt", label: "Exempt supplies" },
                      { value: "not_sure", label: "Configure later" },
                    ]}
                    value={gstType}
                    onValueChange={(val) => {
                      if (val) setGstType(val);
                    }}
                  >
                    <SelectTrigger className="w-full text-xs">
                      <SelectValue placeholder="Select supply type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="goods">Goods only</SelectItem>
                      <SelectItem value="services">Services only</SelectItem>
                      <SelectItem value="both">
                        Both goods and services
                      </SelectItem>
                      <SelectItem value="exempt">Exempt supplies</SelectItem>
                      <SelectItem value="not_sure">Configure later</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="wiz-prefix" className="text-xs">
                      Invoice Prefix
                    </Label>
                    <Input
                      id="wiz-prefix"
                      value={defaultInvoicePrefix}
                      onChange={(e) => setDefaultInvoicePrefix(e.target.value)}
                      placeholder="INV/26-27/"
                      className="text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                    <Label htmlFor="wiz-godowns" className="text-xs">
                      Multi-Godown Stock
                    </Label>
                    <Switch
                      id="wiz-godowns"
                      checked={enableGodowns}
                      onCheckedChange={(v) => setEnableGodowns(Boolean(v))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="wiz-bank" className="text-xs">
                      Primary Bank (Optional)
                    </Label>
                    <Input
                      id="wiz-bank"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank"
                      className="text-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="wiz-acct" className="text-xs">
                      Account No. (Optional)
                    </Label>
                    <Input
                      id="wiz-acct"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="Account number"
                      className="text-xs tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="wiz-ifsc" className="text-xs">
                      IFSC Code
                    </Label>
                    <Input
                      id="wiz-ifsc"
                      value={bankIfsc}
                      onChange={(e) =>
                        setBankIfsc(e.target.value.toUpperCase().slice(0, 11))
                      }
                      placeholder="HDFC0001234"
                      className="text-xs uppercase tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="wiz-upi" className="text-xs">
                      UPI VPA (for QR)
                    </Label>
                    <Input
                      id="wiz-upi"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="name@bank"
                      className="text-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="wiz-open-bank" className="text-xs">
                      Opening Bank Balance (₹)
                    </Label>
                    <Input
                      id="wiz-open-bank"
                      inputMode="decimal"
                      value={openingBankBalance}
                      onChange={(e) => setOpeningBankBalance(e.target.value)}
                      placeholder="0.00"
                      className="text-xs tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="wiz-open-cash" className="text-xs">
                      Opening Cash Balance (₹)
                    </Label>
                    <Input
                      id="wiz-open-cash"
                      inputMode="decimal"
                      value={openingCashBalance}
                      onChange={(e) => setOpeningCashBalance(e.target.value)}
                      placeholder="0.00"
                      className="text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Step 3 of 4
                </span>
                <Button primaryCta onClick={handleNext}>
                  Continue
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: Bring your existing records */}
          {step === 3 && (
            <div className="space-y-5">
              {error && (
                <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5">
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
                        "flex items-start gap-3.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-interactive",
                        isSelected
                          ? "border-interactive bg-surface-secondary ring-1 ring-interactive"
                          : "border-border hover:border-border-strong hover:bg-surface-secondary/50",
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
                            <Badge variant="info-light">Selected</Badge>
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

              {dataSource === "xml_import" ? (
                <div className="flex flex-col gap-3">
                  <FileUpload
                    accept=".xml,.json,.csv"
                    maxSizeBytes={50 * 1024 * 1024}
                    multiple={false}
                    disabled={uploadingFile}
                    label={
                      uploadingFile
                        ? "Parsing ERP export & verifying Trial Balance…"
                        : "Upload Tally XML or BUSY XML / JSON / CSV dump"
                    }
                    helperText="Optional here — uploads & reconciles opening Trial Balance before committing."
                    onFilesChange={handleErpFileUpload}
                  />
                  {reconSummary ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-xs">
                      <span className="font-medium text-foreground">
                        {reconSummary.sourceSystem.toUpperCase()} staged ·{" "}
                        {reconSummary.totalMasters} masters ·{" "}
                        {reconSummary.vouchers} vouchers
                      </span>
                      <Badge
                        variant={
                          reconSummary.differenceType === "Balanced"
                            ? "success-light"
                            : "warning-light"
                        }
                      >
                        {reconSummary.differenceType === "Balanced"
                          ? "Opening TB Balanced"
                          : `Auto-balance diff ₹${reconSummary.difference}`}
                      </Badge>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Step 4 of 4
                </span>
                <Button primaryCta onClick={handleNext}>
                  Continue
                </Button>
              </div>
            </div>
          )}

          {/* STEP 4: Launch progress */}
          {step === 4 && (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center space-y-4">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <Spinner className="size-7" />
              </div>

              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-foreground tracking-tight">
                  Setting up your books…
                </h2>
                <p className="text-xs text-muted-foreground max-w-sm">
                  Creating your company profile, standard chart of accounts, and
                  financial year records.
                </p>
              </div>

              <div className="flex w-full max-w-xs flex-col gap-1.5 pt-2">
                <Progress value={progressPercent} />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {progressPercent}% completed
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
