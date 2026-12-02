"use client";

import * as React from "react";
import { getClientAppUrl } from "@indisoftpro/config/urls";
import {
  isValidCompanyHandle,
  slugifyCompanyHandle,
} from "@indisoftpro/config/handles";
import { validateGstin } from "@indisoftpro/tax";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@indisoftpro/ui/components/ui/accordion";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@indisoftpro/ui/components/ui/select";
import { Separator } from "@indisoftpro/ui/components/ui/separator";
import {
  AlertTriangleIcon,
  BuildingIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronLeftIcon,
  FileTextIcon,
  LandmarkIcon,
  PlusIcon,
  ReceiptIcon,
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
import { OnboardingStateCombobox } from "./state-combobox";
import { StepBridge } from "./steps/step-bridge";

const BUSINESS_CONSTITUTIONS = [
  { value: "proprietorship", label: "Sole Proprietorship" },
  { value: "partnership", label: "Partnership Firm" },
  { value: "llp", label: "Limited Liability Partnership (LLP)" },
  { value: "pvt_ltd", label: "Private Limited Company (Pvt Ltd)" },
  { value: "public_ltd", label: "Public Limited Company" },
  { value: "opc", label: "One Person Company (OPC)" },
  { value: "huf", label: "Hindu Undivided Family (HUF)" },
  { value: "others", label: "Others (Trust, Society, AOP)" },
] as const;

type BusinessConstitution = (typeof BUSINESS_CONSTITUTIONS)[number]["value"];
const BUSINESS_CONSTITUTION_VALUES: readonly BusinessConstitution[] =
  BUSINESS_CONSTITUTIONS.map((c) => c.value);

const FINANCIAL_YEARS = [
  { value: "2026-04-01", label: "FY 2026–27 (Apr 2026 – Mar 2027)" },
  { value: "2025-04-01", label: "FY 2025–26 (Apr 2025 – Mar 2026)" },
  { value: "2024-04-01", label: "FY 2024–25 (Apr 2024 – Mar 2025)" },
] as const;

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
    desc: "Pre-load 8 Indian items, 5 parties, and sample invoices, purchases, receipts, payments & returns",
    icon: CheckIcon,
  },
  {
    id: "bridge",
    label: "Connect live via Desktop Bridge",
    desc: "Pair the outbound Windows Bridge v2 agent to sync directly from desktop accounting software",
    icon: RefreshCwIcon,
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
export function OnboardingWizard({ userEmail = "" }: { userEmail?: string }) {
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
    source?: string | null;
    providerNotice?: string | null;
    natureOfBusiness?: string[];
    einvoiceEnabled?: boolean;
    additionalPlacesCount?: number;
    isInactive?: boolean;
  } | null>(null);
  const [gstinLookupError, setGstinLookupError] = React.useState<string | null>(
    null,
  );
  const [stateCode, setStateCode] = React.useState("27");
  const [address, setAddress] = React.useState("");
  const [city, setCity] = React.useState("");
  const [pincode, setPincode] = React.useState("");
  const [pincodeBusy, setPincodeBusy] = React.useState(false);
  const [pincodeHint, setPincodeHint] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState(userEmail);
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
  const [ifscBusy, setIfscBusy] = React.useState(false);
  const [ifscHint, setIfscHint] = React.useState<string | null>(null);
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

  const [aiFields, setAiFields] = React.useState<Set<string>>(() =>
    userEmail.trim() ? new Set(["email"]) : new Set(),
  );
  const manuallyEditedRef = React.useRef<Set<string>>(new Set());
  const userInteractedRef = React.useRef(false);
  const lastGstinFetchedRef = React.useRef("");
  const lastPinFetchedRef = React.useRef("");
  const lastIfscFetchedRef = React.useRef("");
  const lastNameEnrichedRef = React.useRef("");

  const markManuallyEdited = React.useCallback((field: string) => {
    manuallyEditedRef.current.add(field);
    setAiFields((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  }, []);

  const markFieldsAi = React.useCallback((fields: string[]) => {
    if (fields.length === 0) return;
    setAiFields((prev) => {
      const next = new Set(prev);
      for (const f of fields) next.add(f);
      return next;
    });
  }, []);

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
        dataSource === "bridge"
          ? "bridge"
          : dataSource === "fresh" || dataSource === "sample"
            ? "fresh"
            : "file",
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
            dataSource === "bridge"
              ? "tally_bridge"
              : dataSource === "xml_import"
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

  const latestFormRef = React.useRef({
    legalName,
    tradeName,
    address,
    city,
    pincode,
    bankName,
    handleTouched,
    defaultInvoicePrefix,
    aiFields,
    gstinLookupMeta,
  });
  latestFormRef.current = {
    legalName,
    tradeName,
    address,
    city,
    pincode,
    bankName,
    handleTouched,
    defaultInvoicePrefix,
    aiFields,
    gstinLookupMeta,
  };

  const applyAutoFillField = React.useCallback(
    (
      field: string,
      current: string,
      next: string | null | undefined,
      setter: (v: string) => void,
    ): boolean => {
      const cleanNext = (next ?? "").trim();
      if (!cleanNext) return false;
      if (manuallyEditedRef.current.has(field)) return false;
      if (current.trim() && !latestFormRef.current.aiFields.has(field))
        return false;
      setter(cleanNext);
      markFieldsAi([field]);
      return true;
    },
    [markFieldsAi],
  );

  const runGstinAutofill = React.useCallback(
    async (cleanGstin: string, signal?: AbortSignal) => {
      const check = validateGstin(cleanGstin);
      if (!check.valid) return;

      setGstinLookupError(null);
      setGstinLookupBusy(true);
      try {
        const res = await fetch("/api/gstin/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({ gstin: cleanGstin }),
        });
        const json = await res.json();
        if (signal?.aborted) return;

        if (!res.ok) {
          setGstinLookupError(json.error || "GSTIN lookup failed.");
          return;
        }

        const snap = latestFormRef.current;
        const resolvedLegal = json.displayLegalName || json.legalName || null;
        const resolvedTrade = json.displayTradeName || json.tradeName || null;
        const nextAi: string[] = [];

        if (
          resolvedLegal &&
          !manuallyEditedRef.current.has("legalName") &&
          (!snap.legalName.trim() || snap.aiFields.has("legalName"))
        ) {
          setLegalName(resolvedLegal);
          nextAi.push("legalName");
        }
        if (
          resolvedTrade &&
          !manuallyEditedRef.current.has("tradeName") &&
          (!snap.tradeName.trim() || snap.aiFields.has("tradeName"))
        ) {
          setTradeName(resolvedTrade);
          nextAi.push("tradeName");
        }
        if (json.stateCode && !manuallyEditedRef.current.has("stateCode")) {
          setStateCode(json.stateCode);
          nextAi.push("stateCode");
        }
        if (
          json.address &&
          !manuallyEditedRef.current.has("address") &&
          (!snap.address.trim() || snap.aiFields.has("address"))
        ) {
          setAddress(json.address);
          nextAi.push("address");
        }
        if (
          json.city &&
          !manuallyEditedRef.current.has("city") &&
          (!snap.city.trim() || snap.aiFields.has("city"))
        ) {
          setCity(json.city);
          nextAi.push("city");
        }
        if (
          json.pincode &&
          !manuallyEditedRef.current.has("pincode") &&
          (!snap.pincode.trim() || snap.aiFields.has("pincode"))
        ) {
          setPincode(json.pincode);
          nextAi.push("pincode");
        }
        if (!snap.handleTouched && !manuallyEditedRef.current.has("handle")) {
          const derivedHandle =
            json.suggestedHandle ||
            (resolvedTrade || resolvedLegal
              ? slugifyCompanyHandle(resolvedTrade || resolvedLegal)
              : "");
          if (derivedHandle) {
            setHandle(derivedHandle);
            nextAi.push("handle");
          }
        }
        if (
          json.suggestedInvoicePrefix &&
          !manuallyEditedRef.current.has("defaultInvoicePrefix")
        ) {
          setDefaultInvoicePrefix(json.suggestedInvoicePrefix);
          nextAi.push("defaultInvoicePrefix");
        }
        if (
          (json.suggestedSupplyType === "goods" ||
            json.suggestedSupplyType === "services" ||
            json.suggestedSupplyType === "both") &&
          !manuallyEditedRef.current.has("gstType")
        ) {
          setGstType(json.suggestedSupplyType);
          nextAi.push("gstType");
        }
        if (
          json.suggestMultiGodown === true &&
          !manuallyEditedRef.current.has("enableGodowns")
        ) {
          setEnableGodowns(true);
          nextAi.push("enableGodowns");
        }
        if (
          typeof json.taxpayerType === "string" &&
          !manuallyEditedRef.current.has("gstRegistrationType")
        ) {
          setGstRegistrationType(
            json.taxpayerType.toLowerCase().includes("composition")
              ? "composition"
              : "regular",
          );
          nextAi.push("gstRegistrationType");
        }
        if (!manuallyEditedRef.current.has("businessConstitution")) {
          if (
            json.canonicalConstitution &&
            BUSINESS_CONSTITUTION_VALUES.includes(
              json.canonicalConstitution as BusinessConstitution,
            )
          ) {
            setBusinessConstitution(
              json.canonicalConstitution as BusinessConstitution,
            );
            if (json.constitutionOther) {
              setConstitutionOther(json.constitutionOther);
            }
            nextAi.push("businessConstitution");
          } else if (typeof json.constitution === "string") {
            const c = json.constitution.toLowerCase();
            if (c.includes("private")) setBusinessConstitution("pvt_ltd");
            else if (c.includes("llp") || c.includes("limited liability"))
              setBusinessConstitution("llp");
            else if (c.includes("partnership"))
              setBusinessConstitution("partnership");
            else if (c.includes("one person")) setBusinessConstitution("opc");
            else if (c.includes("hindu undivided"))
              setBusinessConstitution("huf");
            else if (c.includes("proprietorship"))
              setBusinessConstitution("proprietorship");
            nextAi.push("businessConstitution");
          }
        }
        markFieldsAi(nextAi);
        setGstinLookupMeta({
          status: json.status || "Format Verified",
          taxpayerType: json.taxpayerType || null,
          constitution: json.constitution || null,
          provider: json.provider || "manual",
          source: json.source || null,
          providerNotice: json.providerNotice || null,
          natureOfBusiness: Array.isArray(json.natureOfBusiness)
            ? json.natureOfBusiness
            : [],
          einvoiceEnabled: Boolean(json.einvoiceEnabled),
          additionalPlacesCount:
            typeof json.additionalPlacesCount === "number"
              ? json.additionalPlacesCount
              : 0,
          isInactive: Boolean(json.isInactive),
        });
      } catch (err) {
        if (signal?.aborted) return;
        setGstinLookupError(
          err instanceof Error
            ? err.message
            : "Network error while looking up GSTIN.",
        );
      } finally {
        if (!signal?.aborted) setGstinLookupBusy(false);
      }
    },
    [markFieldsAi],
  );

  // Zero-click GSTIN auto-lookup (250ms debounce) when 15 valid chars are entered
  const gstinCheck = React.useMemo(() => {
    const clean = gstin.trim().toUpperCase();
    if (!clean || clean.length < 15) return null;
    return validateGstin(clean);
  }, [gstin]);

  React.useEffect(() => {
    const clean = gstin.trim().toUpperCase();
    if (clean.length < 15) {
      lastGstinFetchedRef.current = "";
      setGstinLookupMeta(null);
      setGstinLookupError(null);
      return;
    }
    const check = validateGstin(clean);
    if (!check.valid) {
      lastGstinFetchedRef.current = "";
      setGstinLookupMeta(null);
      return;
    }
    if (clean === lastGstinFetchedRef.current) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void runGstinAutofill(clean, controller.signal).then(() => {
        if (!controller.signal.aborted) {
          lastGstinFetchedRef.current = clean;
        }
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [gstin, runGstinAutofill]);

  // Zero-click PIN Code auto-fill (220ms debounce via free India Post API)
  React.useEffect(() => {
    const clean = pincode.replace(/\D/g, "");
    if (!/^[1-9]\d{5}$/.test(clean)) {
      lastPinFetchedRef.current = "";
      setPincodeHint(null);
      return;
    }
    if (clean === lastPinFetchedRef.current) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPincodeBusy(true);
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
        if (controller.signal.aborted) return;
        lastPinFetchedRef.current = clean;
        const snap = latestFormRef.current;
        const nextAi: string[] = [];
        if (
          json.city &&
          !manuallyEditedRef.current.has("city") &&
          (!snap.city.trim() || snap.aiFields.has("city"))
        ) {
          setCity(json.city);
          nextAi.push("city");
        }
        if (json.stateCode && !manuallyEditedRef.current.has("stateCode")) {
          setStateCode(json.stateCode);
          nextAi.push("stateCode");
        }
        markFieldsAi(nextAi);
        if (json.city || json.state) {
          setPincodeHint([json.city, json.state].filter(Boolean).join(", "));
        }
      } catch {
        // Non-blocking PIN fallback
      } finally {
        if (!controller.signal.aborted) setPincodeBusy(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [markFieldsAi, pincode]);

  // Zero-click IFSC auto-fill (220ms debounce via free Razorpay IFSC API)
  React.useEffect(() => {
    const clean = bankIfsc.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) {
      lastIfscFetchedRef.current = "";
      setIfscHint(null);
      return;
    }
    if (clean === lastIfscFetchedRef.current) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIfscBusy(true);
      try {
        const res = await fetch(
          `/api/lookup/ifsc/${encodeURIComponent(clean)}`,
          { signal: controller.signal },
        );
        if (!res.ok || controller.signal.aborted) return;
        const json = (await res.json()) as {
          bank?: string;
          branch?: string;
          city?: string;
          state?: string;
        };
        if (controller.signal.aborted) return;
        lastIfscFetchedRef.current = clean;
        const snap = latestFormRef.current;
        const bankLabel = [json.bank, json.branch].filter(Boolean).join(" — ");
        if (
          bankLabel &&
          !manuallyEditedRef.current.has("bankName") &&
          (!snap.bankName.trim() || snap.aiFields.has("bankName"))
        ) {
          setBankName(bankLabel);
          markFieldsAi(["bankName"]);
        }
        setIfscHint(
          [json.branch, json.city, json.state].filter(Boolean).join(", ") ||
            null,
        );
      } catch {
        // Non-blocking IFSC lookup
      } finally {
        if (!controller.signal.aborted) setIfscBusy(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [bankIfsc, markFieldsAi]);

  // Optional fast name enrichment (Tier-0 + INDI_MODEL_FAST when typed manually without GSTIN)
  React.useEffect(() => {
    if (step !== 2) return;
    const primaryName = (tradeName || legalName).trim();
    if (primaryName.length < 3 || primaryName === lastNameEnrichedRef.current) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const snap = latestFormRef.current;
        const res = await fetch("/api/onboarding/autofill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            legalName: snap.legalName.trim() || undefined,
            tradeName: snap.tradeName.trim() || undefined,
            natureOfBusiness: snap.gstinLookupMeta?.natureOfBusiness,
          }),
        });
        if (!res.ok || controller.signal.aborted) return;
        const json = (await res.json()) as {
          businessConstitution?: BusinessConstitution;
          supplyType?: "goods" | "services" | "both";
          suggestedInvoicePrefix?: string;
        };
        if (controller.signal.aborted) return;
        lastNameEnrichedRef.current = primaryName;
        const postSnap = latestFormRef.current;
        const nextAi: string[] = [];
        if (
          json.businessConstitution &&
          !manuallyEditedRef.current.has("businessConstitution") &&
          !postSnap.aiFields.has("businessConstitution")
        ) {
          setBusinessConstitution(json.businessConstitution);
          nextAi.push("businessConstitution");
        }
        if (
          json.supplyType &&
          !manuallyEditedRef.current.has("gstType") &&
          !postSnap.aiFields.has("gstType")
        ) {
          setGstType(json.supplyType);
          nextAi.push("gstType");
        }
        if (
          json.suggestedInvoicePrefix &&
          !manuallyEditedRef.current.has("defaultInvoicePrefix") &&
          (!postSnap.defaultInvoicePrefix.trim() ||
            postSnap.defaultInvoicePrefix === "INV/26-27/" ||
            postSnap.aiFields.has("defaultInvoicePrefix"))
        ) {
          setDefaultInvoicePrefix(json.suggestedInvoicePrefix);
          nextAi.push("defaultInvoicePrefix");
        }
        markFieldsAi(nextAi);
      } catch {
        // Silent deterministic fallback
      }
    }, 360);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [legalName, markFieldsAi, step, tradeName]);
  void applyAutoFillField;

  const currentMeta = STEP_META[step] ?? STEP_META[0]!;

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16 text-invert-foreground sm:py-20">
      {/* Top Bar: Left brand logo */}
      <header className="absolute top-6 inset-x-6 flex items-center justify-between sm:top-8 sm:inset-x-8">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-(--p-shadow-100)">
            <WalletIcon
              aria-hidden="true"
              className="size-4 text-brand-foreground"
            />
          </div>
          <span className="font-semibold text-xl text-invert-foreground tracking-tight">
            Coridawn
          </span>
        </div>
      </header>

      {/* Centered white heading + subtitle ABOVE the card */}
      <div className="mb-8 max-w-2xl flex flex-col gap-2 text-center">
        <h1 className="font-semibold text-2xl text-invert-foreground tracking-tight sm:text-3xl">
          {currentMeta.title}
        </h1>
        <p className="text-sm text-invert-muted">{currentMeta.subtitle}</p>
      </div>

      {/* Main row: Circular dark back button to the left of the centered card */}
      <div
        className={cn(
          "relative flex w-full flex-col items-center justify-center gap-4 md:flex-row md:items-start",
          step === 2 ? "max-w-4xl" : "max-w-2xl",
        )}
      >
        {step < 4 && (
          <Button
            type="button"
            variant="tertiary"
            aria-label="Previous step"
            onClick={() => {
              if (step > 0) handleBack();
            }}
            className={cn(
              "size-12 shrink-0 rounded-full bg-auth-pill text-invert-foreground hover:bg-auth-pill/80 hover:text-invert-foreground border-transparent self-start md:mt-1",
              step === 0 && "opacity-75",
            )}
          >
            <ChevronLeftIcon className="size-5 text-invert-foreground" />
          </Button>
        )}

        {/* Single Centered Card */}
        <div
          data-slot="card"
          className={cn(
            "w-full rounded-2xl bg-card text-card-foreground shadow-(--p-shadow-container)",
            step === 2 ? "max-w-3xl p-6 sm:p-8 md:p-10" : "max-w-xl p-6 sm:p-7",
          )}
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
                            ? "bg-chip-selected text-invert-foreground hover:bg-chip-selected/90 hover:text-invert-foreground"
                            : "bg-chip-idle text-foreground hover:bg-muted",
                        )}
                      >
                        {isSelected ? (
                          <CheckIcon className="size-4 text-invert-foreground" />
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
                            ? "bg-chip-selected text-invert-foreground hover:bg-chip-selected/90 hover:text-invert-foreground"
                            : "bg-chip-idle text-foreground hover:bg-muted",
                        )}
                      >
                        {isSelected ? (
                          <CheckIcon className="size-4 text-invert-foreground" />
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

          {/* STEP 2: Business Details — Spacious GSTIN-First Layout (Q9.2) */}
          {step === 2 && (
            <div className="flex flex-col gap-7">
              {error && (
                <Alert variant="error">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {/* 0. GSTIN Auto-Setup Hero Band */}
              <Card>
                <CardPanel className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <SparklesIcon
                          aria-hidden="true"
                          className="size-4 text-ai-field-accent"
                        />
                        <span className="text-sm font-semibold tracking-tight text-foreground">
                          GSTIN Auto-Setup
                        </span>
                        {gstinLookupMeta && (
                          <Badge
                            variant={
                              gstinLookupMeta.isInactive
                                ? "destructive-light"
                                : "success-light"
                            }
                            size="xs"
                          >
                            {gstinLookupMeta.isInactive ? (
                              <AlertTriangleIcon
                                aria-hidden="true"
                                className="size-3"
                              />
                            ) : (
                              <CheckCircle2Icon
                                aria-hidden="true"
                                className="size-3"
                              />
                            )}
                            <span>
                              {gstinLookupMeta.status}
                              {gstinLookupMeta.taxpayerType
                                ? ` · ${gstinLookupMeta.taxpayerType}`
                                : ""}
                            </span>
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Have a GSTIN? Enter it below to auto-fill your business
                        details instantly.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        id="wiz-unregistered-toggle"
                        checked={gstRegistrationType === "unregistered"}
                        onCheckedChange={(checked) => {
                          markManuallyEdited("gstRegistrationType");
                          if (checked) {
                            setGstRegistrationType("unregistered");
                            setGstin("");
                            setGstinLookupMeta(null);
                            setGstinLookupError(null);
                          } else {
                            setGstRegistrationType("regular");
                          }
                        }}
                      />
                      <Label
                        htmlFor="wiz-unregistered-toggle"
                        className="cursor-pointer text-xs font-medium text-foreground"
                      >
                        Not GST registered yet
                      </Label>
                    </div>
                  </div>

                  {gstRegistrationType !== "unregistered" && (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <Input
                          id="wiz-gstin"
                          size="lg"
                          maxLength={15}
                          value={gstin}
                          loading={gstinLookupBusy}
                          invalid={Boolean(gstinCheck && !gstinCheck.valid)}
                          onChange={(e) => {
                            const nextVal = e.target.value
                              .toUpperCase()
                              .replace(/[^0-9A-Z]/g, "")
                              .slice(0, 15);
                            setGstin(nextVal);
                            setGstinLookupError(null);
                            if (
                              nextVal.length >= 2 &&
                              !manuallyEditedRef.current.has("stateCode")
                            ) {
                              setStateCode(nextVal.slice(0, 2));
                            }
                          }}
                          placeholder="e.g. 27AAACP2997H1Z3"
                          className="uppercase tracking-wider font-medium tabular-nums"
                        />
                        {gstinLookupError && (
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            aria-label="Retry GSTIN lookup"
                            disabled={gstinLookupBusy}
                            onClick={() => {
                              const clean = gstin.trim().toUpperCase();
                              if (clean.length === 15) {
                                void runGstinAutofill(clean);
                              }
                            }}
                          >
                            <RefreshCwIcon
                              aria-hidden="true"
                              className="size-4"
                            />
                          </Button>
                        )}
                      </div>

                      {gstinCheck && !gstinCheck.valid && (
                        <p className="text-xs text-destructive" role="status">
                          {gstinCheck.reason ??
                            "Enter a valid 15-character GSTIN."}
                        </p>
                      )}
                      {gstinLookupError && (
                        <p className="text-xs text-destructive" role="alert">
                          {gstinLookupError}
                        </p>
                      )}
                      {gstinLookupMeta?.providerNotice && (
                        <Alert variant="info">
                          <AlertDescription>
                            {gstinLookupMeta.providerNotice}
                          </AlertDescription>
                        </Alert>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {gstinLookupBusy
                          ? "Looking up GSTN public directory…"
                          : "Public GST records don't include phone or email — your account email has been pre-filled below."}
                      </p>
                    </div>
                  )}
                </CardPanel>
              </Card>

              {/* 1. Business Identity */}
              <section
                aria-label="Business Identity"
                className="flex flex-col gap-4"
              >
                <div className="flex items-center gap-2">
                  <BuildingIcon
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                  />
                  <h2 className="text-sm font-semibold tracking-tight text-foreground">
                    Business Identity
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-legal-name"
                        className="text-xs font-medium text-foreground"
                      >
                        Business Legal Name{" "}
                        <span className="text-destructive">*</span>
                      </Label>
                      {aiFields.has("legalName") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-legal-name"
                      ai={aiFields.has("legalName")}
                      value={legalName}
                      onChange={(e) => {
                        markManuallyEdited("legalName");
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

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-trade-name"
                        className="text-xs font-medium text-foreground"
                      >
                        Trade Name (optional)
                      </Label>
                      {aiFields.has("tradeName") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-trade-name"
                      ai={aiFields.has("tradeName")}
                      value={tradeName}
                      onChange={(e) => {
                        markManuallyEdited("tradeName");
                        const val = e.target.value;
                        setTradeName(val);
                        if (!handleTouched) {
                          const src = val.trim() || legalName.trim();
                          setHandle(src ? slugifyCompanyHandle(src) : "");
                        }
                      }}
                      placeholder="Display name on invoices"
                    />
                    <span className="text-xs text-muted-foreground">
                      Shown on invoices if different from legal name
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-handle"
                        className="text-xs font-medium text-foreground"
                      >
                        Workspace URL Handle
                      </Label>
                      {aiFields.has("handle") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground shrink-0">
                        {`${getClientAppUrl("/c/").replace(/^https?:\/\//, "")}`}
                      </span>
                      <Input
                        id="wiz-handle"
                        size="sm"
                        ai={aiFields.has("handle")}
                        value={handle}
                        onChange={(e) => {
                          markManuallyEdited("handle");
                          setHandleTouched(true);
                          setHandle(
                            e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9-]/g, "-")
                              .replace(/-{2,}/g, "-"),
                          );
                        }}
                        placeholder="sharma-enterprises"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-gst-reg"
                        className="text-xs font-medium text-foreground"
                      >
                        GST Registration Type
                      </Label>
                      {aiFields.has("gstRegistrationType") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Select
                      value={gstRegistrationType}
                      onValueChange={(val) => {
                        if (
                          val === "regular" ||
                          val === "composition" ||
                          val === "unregistered"
                        ) {
                          markManuallyEdited("gstRegistrationType");
                          setGstRegistrationType(val);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="wiz-gst-reg"
                        ai={aiFields.has("gstRegistrationType")}
                        className="w-full"
                      >
                        <SelectValue placeholder="GST registration" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="regular">
                          Regular Taxpayer (Full ITC)
                        </SelectItem>
                        <SelectItem value="composition">
                          Composition Scheme (Lower flat rate)
                        </SelectItem>
                        <SelectItem value="unregistered">
                          Unregistered (No GSTIN yet)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-constitution"
                        className="text-xs font-medium text-foreground"
                      >
                        Business Structure
                      </Label>
                      {aiFields.has("businessConstitution") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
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
                          markManuallyEdited("businessConstitution");
                          setBusinessConstitution(val as BusinessConstitution);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="wiz-constitution"
                        ai={aiFields.has("businessConstitution")}
                        className="w-full"
                      >
                        <SelectValue placeholder="Business structure" />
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
                        placeholder="Specify structure (e.g. Trust, Society, AOP)"
                      />
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-supply-type"
                        className="text-xs font-medium text-foreground"
                      >
                        What do you supply?
                      </Label>
                      {aiFields.has("gstType") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Select
                      items={[
                        { value: "goods", label: "Physical goods only" },
                        { value: "services", label: "Services & consulting" },
                        {
                          value: "both",
                          label: "Both goods and services",
                        },
                        { value: "exempt", label: "GST-exempt supplies" },
                        { value: "not_sure", label: "Configure later" },
                      ]}
                      value={gstType}
                      onValueChange={(val) => {
                        if (val) {
                          markManuallyEdited("gstType");
                          setGstType(val);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="wiz-supply-type"
                        ai={aiFields.has("gstType")}
                        className="w-full"
                      >
                        <SelectValue placeholder="Select what you supply" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="goods">
                          Physical goods only
                        </SelectItem>
                        <SelectItem value="services">
                          Services &amp; consulting
                        </SelectItem>
                        <SelectItem value="both">
                          Both goods and services
                        </SelectItem>
                        <SelectItem value="exempt">
                          GST-exempt supplies
                        </SelectItem>
                        <SelectItem value="not_sure">
                          Configure later
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </section>

              <Separator />

              {/* 2. Registered Address & Contact */}
              <section
                aria-label="Registered Address and Contact"
                className="flex flex-col gap-4"
              >
                <h2 className="text-sm font-semibold tracking-tight text-foreground">
                  Registered Address &amp; Contact
                </h2>

                <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-address"
                        className="text-xs font-medium text-foreground"
                      >
                        Registered Address (optional)
                      </Label>
                      {aiFields.has("address") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-address"
                      ai={aiFields.has("address")}
                      value={address}
                      onChange={(e) => {
                        markManuallyEdited("address");
                        setAddress(e.target.value);
                      }}
                      placeholder="Building / Plot, Street, Locality"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-pincode"
                        className="text-xs font-medium text-foreground"
                      >
                        PIN Code
                      </Label>
                      {aiFields.has("pincode") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-pincode"
                      ai={aiFields.has("pincode")}
                      loading={pincodeBusy}
                      value={pincode}
                      onChange={(e) => {
                        markManuallyEdited("pincode");
                        setPincode(
                          e.target.value.replace(/\D/g, "").slice(0, 6),
                        );
                      }}
                      placeholder="6-digit PIN (auto-fills City & State)"
                      className="tabular-nums"
                    />
                    {pincodeHint && (
                      <span className="text-xs text-muted-foreground">
                        {pincodeHint}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-city"
                        className="text-xs font-medium text-foreground"
                      >
                        City
                      </Label>
                      {aiFields.has("city") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-city"
                      ai={aiFields.has("city")}
                      value={city}
                      onChange={(e) => {
                        markManuallyEdited("city");
                        setCity(e.target.value);
                      }}
                      placeholder="e.g. Mumbai"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-state"
                        className="text-xs font-medium text-foreground"
                      >
                        Indian State / UT
                      </Label>
                      {aiFields.has("stateCode") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <OnboardingStateCombobox
                      id="wiz-state"
                      ai={aiFields.has("stateCode")}
                      value={stateCode}
                      onValueChange={(code) => {
                        markManuallyEdited("stateCode");
                        setStateCode(code);
                      }}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-email"
                        className="text-xs font-medium text-foreground"
                      >
                        Business Email
                      </Label>
                      {aiFields.has("email") && (
                        <Badge variant="info-light" size="xs">
                          Pre-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-email"
                      type="email"
                      ai={aiFields.has("email")}
                      value={email}
                      onChange={(e) => {
                        markManuallyEdited("email");
                        setEmail(e.target.value);
                      }}
                      placeholder="accounts@company.in"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="wiz-phone"
                      className="text-xs font-medium text-foreground"
                    >
                      Phone
                    </Label>
                    <Input
                      id="wiz-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="tabular-nums"
                    />
                  </div>
                </div>
              </section>

              <Separator />

              {/* 3. Invoice & Books Setup */}
              <section
                aria-label="Invoice and Books Setup"
                className="flex flex-col gap-4"
              >
                <div className="flex items-center gap-2">
                  <ReceiptIcon
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                  />
                  <h2 className="text-sm font-semibold tracking-tight text-foreground">
                    Invoice &amp; Books Setup
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="wiz-fy-select"
                      className="text-xs font-medium text-foreground"
                    >
                      Financial Year
                    </Label>
                    <Select
                      items={FINANCIAL_YEARS.map((fy) => ({
                        value: fy.value,
                        label: fy.label,
                      }))}
                      value={fyStart}
                      onValueChange={(val) => {
                        if (val) setFyStart(val);
                      }}
                    >
                      <SelectTrigger id="wiz-fy-select" className="w-full">
                        <SelectValue placeholder="Select financial year" />
                      </SelectTrigger>
                      <SelectContent>
                        {FINANCIAL_YEARS.map((fy) => (
                          <SelectItem key={fy.value} value={fy.value}>
                            {fy.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="wiz-prefix"
                        className="text-xs font-medium text-foreground"
                      >
                        Invoice Number Prefix
                      </Label>
                      {aiFields.has("defaultInvoicePrefix") && (
                        <Badge variant="info-light" size="xs">
                          Auto-filled
                        </Badge>
                      )}
                    </div>
                    <Input
                      id="wiz-prefix"
                      ai={aiFields.has("defaultInvoicePrefix")}
                      value={defaultInvoicePrefix}
                      onChange={(e) => {
                        markManuallyEdited("defaultInvoicePrefix");
                        setDefaultInvoicePrefix(e.target.value);
                      }}
                      placeholder="INV/26-27/"
                    />
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Preview:{" "}
                      {(defaultInvoicePrefix.trim() || "INV/26-27/") + "0001"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 md:col-span-2">
                    <div className="flex items-start gap-2.5">
                      <WarehouseIcon
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <Label
                            htmlFor="wiz-godowns"
                            className="cursor-pointer text-xs font-medium text-foreground"
                          >
                            Track stock across multiple warehouses / godowns
                          </Label>
                          {aiFields.has("enableGodowns") && (
                            <Badge variant="info-light" size="xs">
                              Suggested from GSTN
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Keep separate stock quantities per godown or branch
                        </span>
                      </div>
                    </div>
                    <Switch
                      id="wiz-godowns"
                      checked={enableGodowns}
                      onCheckedChange={(v) => {
                        markManuallyEdited("enableGodowns");
                        setEnableGodowns(Boolean(v));
                      }}
                    />
                  </div>
                </div>
              </section>

              <Separator />

              {/* 4. Bank & Opening Balances (Collapsed Accordion by Default) */}
              <Accordion>
                <AccordionItem value="bank-opening">
                  <AccordionTrigger className="py-2">
                    <div className="flex items-center gap-2">
                      <LandmarkIcon
                        aria-hidden="true"
                        className="size-4 text-muted-foreground"
                      />
                      <span className="text-sm font-medium text-foreground">
                        Add bank account &amp; opening balances (optional — you
                        can set this up anytime later)
                      </span>
                    </div>
                  </AccordionTrigger>
                  <AccordionPanel>
                    <div className="grid grid-cols-1 gap-x-6 gap-y-4 pt-3 md:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <Label
                          htmlFor="wiz-ifsc"
                          className="text-xs font-medium text-foreground"
                        >
                          IFSC Code
                        </Label>
                        <Input
                          id="wiz-ifsc"
                          loading={ifscBusy}
                          maxLength={11}
                          value={bankIfsc}
                          onChange={(e) =>
                            setBankIfsc(
                              e.target.value
                                .toUpperCase()
                                .replace(/[^0-9A-Z]/g, "")
                                .slice(0, 11),
                            )
                          }
                          placeholder="e.g. HDFC0000001"
                          className="uppercase tabular-nums"
                        />
                        {ifscHint && (
                          <span className="text-xs text-muted-foreground">
                            {ifscHint}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label
                            htmlFor="wiz-bank"
                            className="text-xs font-medium text-foreground"
                          >
                            Primary Bank
                          </Label>
                          {aiFields.has("bankName") && (
                            <Badge variant="info-light" size="xs">
                              Auto-filled
                            </Badge>
                          )}
                        </div>
                        <Input
                          id="wiz-bank"
                          ai={aiFields.has("bankName")}
                          value={bankName}
                          onChange={(e) => {
                            markManuallyEdited("bankName");
                            setBankName(e.target.value);
                          }}
                          placeholder="e.g. HDFC Bank — Worli"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label
                          htmlFor="wiz-acct"
                          className="text-xs font-medium text-foreground"
                        >
                          Account Number
                        </Label>
                        <Input
                          id="wiz-acct"
                          value={bankAccountNumber}
                          onChange={(e) => setBankAccountNumber(e.target.value)}
                          placeholder="Last 4 or full account no."
                          className="tabular-nums"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label
                          htmlFor="wiz-upi"
                          className="text-xs font-medium text-foreground"
                        >
                          UPI ID (for invoice QR)
                        </Label>
                        <Input
                          id="wiz-upi"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder="business@okhdfcbank"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label
                          htmlFor="wiz-open-bank"
                          className="text-xs font-medium text-foreground"
                        >
                          Opening Bank Balance (₹)
                        </Label>
                        <Input
                          id="wiz-open-bank"
                          inputMode="decimal"
                          value={openingBankBalance}
                          onChange={(e) =>
                            setOpeningBankBalance(e.target.value)
                          }
                          placeholder="0.00"
                          className="tabular-nums"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label
                          htmlFor="wiz-open-cash"
                          className="text-xs font-medium text-foreground"
                        >
                          Opening Cash Balance (₹)
                        </Label>
                        <Input
                          id="wiz-open-cash"
                          inputMode="decimal"
                          value={openingCashBalance}
                          onChange={(e) =>
                            setOpeningCashBalance(e.target.value)
                          }
                          placeholder="0.00"
                          className="tabular-nums"
                        />
                      </div>
                    </div>
                  </AccordionPanel>
                </AccordionItem>
              </Accordion>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-border pt-4">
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
                            ? "border-interactive bg-interactive text-primary-foreground"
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

              {dataSource === "bridge" ? (
                <div className="rounded-lg border border-border p-4">
                  <StepBridge
                    onBack={() => setDataSource("fresh")}
                    onProfileReceived={(profile, jobId) => {
                      setImportJobId(jobId);
                      if (profile.legalName && !legalName.trim()) {
                        setLegalName(profile.legalName);
                        setTradeName(profile.tradeName ?? profile.legalName);
                      }
                      if (profile.gstin && !gstin.trim()) {
                        setGstin(profile.gstin);
                      }
                      if (profile.stateCode) {
                        setStateCode(profile.stateCode);
                      }
                      setReconSummary({
                        sourceSystem: "tally_bridge",
                        totalMasters: 0,
                        vouchers: 0,
                        difference: "0.00",
                        differenceType: "Balanced",
                      });
                    }}
                  />
                </div>
              ) : null}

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
