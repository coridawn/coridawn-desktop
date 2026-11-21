"use client";

import * as React from "react";
import Link from "next/link";
import { z } from "zod";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { FileUpload } from "@indisoftpro/ui/components/ui/file-upload";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Separator } from "@indisoftpro/ui/components/ui/separator";
import { Stepper } from "@indisoftpro/ui/components/ui/stepper";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import {
  Timeline,
  type TimelineEntry,
} from "@indisoftpro/ui/components/ui/timeline";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BuildingIcon,
  CheckCircle2Icon,
  CheckIcon,
  LandmarkIcon,
  LoaderIcon,
  RefreshCwIcon,
  UploadIcon,
  WarehouseIcon,
  ZapIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  derivePanFromGstin,
  GST_STATE_MAP,
  GST_STATES,
  validateGstin,
} from "@indisoftpro/tax";
import {
  BUSINESS_CONSTITUTIONS,
  checkPanConstitutionWarning,
  type BusinessConstitution,
} from "@indisoftpro/contracts";
import { GstinField } from "@/components/patterns/gstin-field";

type OnboardingMode = "choose" | "fresh" | "erp";
type Constitution = BusinessConstitution;
type GstStatus = "regular" | "composition" | "unregistered";

interface ExtractedProfile {
  legalName?: string;
  tradeName?: string;
  gstin?: string;
  pan?: string;
  gstRegistrationType?: GstStatus;
  stateCode?: string;
  address?: string;
  city?: string;
  pincode?: string;
  email?: string;
  phone?: string;
  fyStart?: string;
  booksBeginDate?: string;
  sourceAdapter?: string;
}

interface ReconciliationReport {
  sourceSystem: string;
  counts: {
    groups: number;
    ledgers: number;
    items: number;
    godowns: number;
    units: number;
    vouchers: number;
    quarantined: number;
    totalMasters: number;
  };
  openingBalances: {
    debitTotal: string;
    creditTotal: string;
    difference: string;
    differenceType: "Dr" | "Cr" | "Balanced";
    willAutoBalanceToSuspense: boolean;
  };
  voucherBalanceCheck: {
    checkedCount: number;
    unbalancedCount: number;
    passed: boolean;
  };
  sampleLedgers: Array<{ name: string; group: string; openingBalance: string }>;
  sampleItems: Array<{ name: string; hsnCode: string; unit: string }>;
  sampleVouchers: Array<{
    voucherNumber: string;
    voucherType: string;
    date: string;
    amount: string;
  }>;
  warnings: string[];
}

interface TallyHandshakeCompany {
  name: string;
  tradeName?: string;
  gstin?: string;
  pan?: string;
  gstRegistrationType?: GstStatus;
  stateName?: string;
  stateCode?: string;
  address?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  booksFrom?: string;
  startingFrom?: string;
  guid?: string;
}

interface PhaseLog {
  id: string;
  label: string;
  status: "done" | "warning" | "error";
  latencyMs: number;
  staged: number;
  error?: string;
}

const CONSTITUTION_OPTIONS: Array<{ value: Constitution; label: string }> =
  BUSINESS_CONSTITUTIONS.map((c) => ({ value: c.value, label: c.label }));

const GST_STATUS_OPTIONS: Array<{ value: GstStatus; label: string }> = [
  { value: "regular", label: "Regular Taxpayer" },
  { value: "composition", label: "Composition Scheme" },
  { value: "unregistered", label: "Unregistered / Exempt" },
];

const BUSINESS_TYPE_OPTIONS = [
  { value: "retail", label: "Retail / Trader" },
  { value: "wholesale", label: "Wholesale Distributor" },
  { value: "service", label: "Service Provider" },
  { value: "manufacturer", label: "Manufacturer" },
  { value: "mixed", label: "Mixed Goods & Services" },
];

const freshStepA1Schema = z.object({
  tradeName: z
    .string()
    .trim()
    .min(2, "Enter your Business / Trade Name (min 2 chars)"),
  legalName: z.string().trim().optional(),
  gstRegistrationType: z.enum(["regular", "composition", "unregistered"]),
  gstin: z.string().trim().optional(),
  stateCode: z
    .string()
    .regex(/^\d{2}$/, "Select your Indian State / Union Territory"),
  pan: z.string().trim().optional(),
  pincode: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{6}$/.test(v), "Pin code must be 6 digits"),
  email: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || z.string().email().safeParse(v).success,
      "Enter a valid email",
    ),
});

const freshStepA2Schema = z.object({
  fyStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
  booksBeginDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
  defaultInvoicePrefix: z
    .string()
    .trim()
    .min(1, "Enter an invoice prefix")
    .max(24),
});

const freshStepA3Schema = z.object({
  bankIfsc: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.toUpperCase()),
      "Enter a valid 11-character IFSC code (e.g. HDFC0001234)",
    ),
  openingBankBalance: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v),
      "Opening bank balance must be a valid positive number",
    ),
  openingCashBalance: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v),
      "Opening cash balance must be a valid positive number",
    ),
});

const moneyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function formatInr(amount: string | number | undefined): string {
  const num = Number(amount ?? 0);
  return Number.isFinite(num) ? moneyFormatter.format(num) : "₹0.00";
}

export interface DualPathOnboardingWizardProps {
  apiBase?: "app" | "accounts";
  userEmail?: string;
  existingCompanyCount?: number;
}

export function DualPathOnboardingWizard({
  apiBase = "app",
  userEmail = "",
  existingCompanyCount = 0,
}: DualPathOnboardingWizardProps) {
  const idempKeyRef = React.useRef<string>("");

  const [mode, setMode] = React.useState<OnboardingMode>("choose");
  const [freshStep, setFreshStep] = React.useState(0);
  const [erpStep, setErpStep] = React.useState(0);
  const [erpTab, setErpTab] = React.useState<"bridge" | "file">("bridge");

  // Path A form state
  const [tradeName, setTradeName] = React.useState("");
  const [legalName, setLegalName] = React.useState("");
  const [constitution, setConstitution] =
    React.useState<Constitution>("proprietorship");
  const [constitutionOther, setConstitutionOther] = React.useState("");
  const [gstStatus, setGstStatus] = React.useState<GstStatus>("regular");
  const [gstin, setGstin] = React.useState("");
  const [stateCode, setStateCode] = React.useState("");
  const [pan, setPan] = React.useState("");
  const [panTouched, setPanTouched] = React.useState(false);
  const [address, setAddress] = React.useState("");
  const [pincode, setPincode] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState(userEmail);

  // Step A2
  const [fyStart, setFyStart] = React.useState("2026-04-01");
  const [booksBeginDate, setBooksBeginDate] = React.useState("2026-04-01");
  const [businessType, setBusinessType] = React.useState("retail");
  const [enableGodowns, setEnableGodowns] = React.useState(false);
  const [defaultInvoicePrefix, setDefaultInvoicePrefix] =
    React.useState("INV/26-27/");

  // Step A3
  const [bankName, setBankName] = React.useState("");
  const [bankAccountNumber, setBankAccountNumber] = React.useState("");
  const [bankIfsc, setBankIfsc] = React.useState("");
  const [upiId, setUpiId] = React.useState("");
  const [openingBankBalance, setOpeningBankBalance] = React.useState("");
  const [openingCashBalance, setOpeningCashBalance] = React.useState("");

  // Path B: Live Bridge + File state
  const [bridgeSystem, setBridgeSystem] = React.useState<"tally" | "busy">(
    "tally",
  );
  const [bridgeHost, setBridgeHost] = React.useState("127.0.0.1");
  const [bridgePort, setBridgePort] = React.useState("9000");
  const [fromDate, setFromDate] = React.useState("2026-04-01");
  const [toDate, setToDate] = React.useState("2027-03-31");
  const [testingBridge, setTestingBridge] = React.useState(false);
  const [bridgeConnected, setBridgeConnected] = React.useState<boolean | null>(
    null,
  );
  const [bridgeLatency, setBridgeLatency] = React.useState<number | null>(null);
  const [bridgeVersion, setBridgeVersion] = React.useState<string | null>(null);
  const [bridgeCompanies, setBridgeCompanies] = React.useState<
    TallyHandshakeCompany[]
  >([]);
  const [selectedBridgeCompany, setSelectedBridgeCompany] =
    React.useState<string>("");
  const [syncingBridge, setSyncingBridge] = React.useState(false);
  const [phaseLogs, setPhaseLogs] = React.useState<PhaseLog[]>([]);

  const [uploadingFile, setUploadingFile] = React.useState(false);
  const [importJobId, setImportJobId] = React.useState<string | null>(null);
  const [importSource, setImportSource] = React.useState<
    "tally_bridge" | "tally_xml" | "busy_xml"
  >("tally_xml");
  const [reconciliation, setReconciliation] =
    React.useState<ReconciliationReport | null>(null);

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const liveGstinCheck = React.useMemo(() => {
    const clean = gstin.trim().toUpperCase();
    if (!clean) return null;
    return validateGstin(clean);
  }, [gstin]);

  const handleGstinChange = (raw: string) => {
    const upper = raw
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, "")
      .slice(0, 15);
    setGstin(upper);
    if (upper.length >= 2) {
      const code = upper.slice(0, 2);
      if (GST_STATE_MAP.has(code)) {
        setStateCode(code);
      }
    }
    if (upper.length >= 12 && !panTouched) {
      const derived = derivePanFromGstin(upper);
      if (derived) setPan(derived);
    }
  };

  const applyExtractedProfile = (profile?: ExtractedProfile | null) => {
    if (!profile) return;
    if (profile.legalName) {
      setLegalName(profile.legalName);
    }
    if (profile.tradeName) {
      setTradeName(profile.tradeName);
    } else if (profile.legalName && !tradeName) {
      setTradeName(profile.legalName);
    }
    if (profile.gstRegistrationType) {
      setGstStatus(profile.gstRegistrationType);
    }
    if (profile.gstin) {
      handleGstinChange(profile.gstin);
    }
    if (profile.stateCode && GST_STATE_MAP.has(profile.stateCode)) {
      setStateCode(profile.stateCode);
    }
    if (profile.pan) {
      setPan(profile.pan.toUpperCase());
    }
    if (profile.address) setAddress(profile.address);
    if (profile.pincode) setPincode(profile.pincode);
    if (profile.email) setEmail(profile.email);
    if (profile.phone) setPhone(profile.phone);
    if (profile.fyStart) setFyStart(profile.fyStart);
    if (profile.booksBeginDate) setBooksBeginDate(profile.booksBeginDate);
  };

  const handleNextFresh = () => {
    setErrorMsg(null);
    if (freshStep === 0) {
      const check = freshStepA1Schema.safeParse({
        tradeName,
        legalName,
        gstRegistrationType: gstStatus,
        gstin,
        stateCode,
        pan,
        pincode,
        email,
      });
      if (!check.success) {
        setErrorMsg(check.error.issues[0]?.message ?? "Check required fields.");
        return;
      }
      if (gstStatus !== "unregistered" && gstin.trim().length > 0) {
        const gCheck = validateGstin(gstin.trim());
        if (!gCheck.valid) {
          setErrorMsg(gCheck.reason ?? "Enter a valid 15-character GSTIN.");
          return;
        }
      }
      if (!stateCode) {
        setErrorMsg("Select your Indian State / Union Territory.");
        return;
      }
      setFreshStep(1);
      return;
    }

    if (freshStep === 1) {
      const check = freshStepA2Schema.safeParse({
        fyStart,
        booksBeginDate,
        defaultInvoicePrefix,
      });
      if (!check.success) {
        setErrorMsg(check.error.issues[0]?.message ?? "Check FY preferences.");
        return;
      }
      setFreshStep(2);
      return;
    }

    if (freshStep === 2) {
      const check = freshStepA3Schema.safeParse({
        bankIfsc,
        openingBankBalance,
        openingCashBalance,
      });
      if (!check.success) {
        setErrorMsg(check.error.issues[0]?.message ?? "Check banking inputs.");
        return;
      }
      if (
        Number(openingBankBalance || 0) > 0 &&
        !bankName.trim() &&
        !bankAccountNumber.trim()
      ) {
        setErrorMsg(
          "Enter a Primary Bank Name when specifying an Opening Bank Balance.",
        );
        return;
      }
      setFreshStep(3);
    }
  };

  const handleTestBridge = async () => {
    setErrorMsg(null);
    setTestingBridge(true);
    try {
      const endpoint =
        bridgeSystem === "busy"
          ? "/api/erp-bridge/busy"
          : "/api/erp-bridge/tally";
      const payload =
        bridgeSystem === "busy"
          ? { action: "status", host: bridgeHost, port: Number(bridgePort) }
          : {
              action: "handshake",
              host: bridgeHost,
              port: Number(bridgePort),
              companyName: selectedBridgeCompany || undefined,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        connected?: boolean;
        latencyMs?: number | null;
        version?: string | null;
        companies?: TallyHandshakeCompany[];
        activeCompany?: TallyHandshakeCompany | null;
        error?: string;
      };

      setBridgeConnected(Boolean(json.connected));
      setBridgeLatency(json.latencyMs ?? null);
      setBridgeVersion(
        json.version ?? (bridgeSystem === "busy" ? "BUSY ODBC Relay" : null),
      );
      if (Array.isArray(json.companies)) {
        setBridgeCompanies(json.companies);
        const preferred = json.activeCompany ?? json.companies[0];
        if (preferred?.name) {
          setSelectedBridgeCompany(preferred.name);
          applyExtractedProfile({
            legalName: preferred.name,
            tradeName: preferred.tradeName ?? preferred.name,
            gstin: preferred.gstin,
            pan: preferred.pan,
            gstRegistrationType: preferred.gstRegistrationType,
            stateCode: preferred.stateCode,
            address: preferred.address,
            pincode: preferred.pincode,
            phone: preferred.phone,
            email: preferred.email,
            booksBeginDate: preferred.booksFrom,
            fyStart: preferred.startingFrom,
          });
        }
      }
      if (!json.connected && json.error) {
        setErrorMsg(json.error);
      }
    } catch (err) {
      setBridgeConnected(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not connect to local ERP bridge.",
      );
    } finally {
      setTestingBridge(false);
    }
  };

  const handleRunLiveSync = async () => {
    setErrorMsg(null);
    setSyncingBridge(true);
    setPhaseLogs([]);
    try {
      const res = await fetch("/api/erp-bridge/tally", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync",
          host: bridgeHost,
          port: Number(bridgePort),
          companyName: selectedBridgeCompany || undefined,
          fromDate,
          toDate,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        jobId?: string;
        profile?: ExtractedProfile;
        phases?: PhaseLog[];
        reconciliation?: ReconciliationReport;
        error?: string;
      };
      if (!res.ok || !json.success || !json.jobId || !json.reconciliation) {
        throw new Error(json.error ?? "Tally sync failed.");
      }
      setPhaseLogs(json.phases ?? []);
      setImportJobId(json.jobId);
      setImportSource("tally_bridge");
      setReconciliation(json.reconciliation);
      const selectedMeta = bridgeCompanies.find(
        (c) => c.name === selectedBridgeCompany,
      );
      if (selectedMeta) {
        applyExtractedProfile({
          legalName: selectedMeta.name,
          tradeName: selectedMeta.tradeName ?? selectedMeta.name,
          gstin: selectedMeta.gstin,
          pan: selectedMeta.pan,
          gstRegistrationType: selectedMeta.gstRegistrationType,
          stateCode: selectedMeta.stateCode,
          address: selectedMeta.address,
          pincode: selectedMeta.pincode,
          phone: selectedMeta.phone,
          email: selectedMeta.email,
          fyStart: selectedMeta.startingFrom ?? fyStart,
          booksBeginDate: selectedMeta.booksFrom ?? booksBeginDate,
        });
      }
      if (json.profile) {
        applyExtractedProfile(json.profile);
      }
      setErpStep(1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to extract Tally masters & vouchers.",
      );
    } finally {
      setSyncingBridge(false);
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", "onboarding");
      const uploadUrl =
        apiBase === "accounts"
          ? "/api/onboarding/import/file"
          : "/api/erp-bridge/upload";
      const res = await fetch(uploadUrl, {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        success?: boolean;
        jobId?: string;
        profile?: ExtractedProfile;
        reconciliation?: ReconciliationReport;
        error?: string;
      };
      if (!res.ok || !json.success || !json.jobId) {
        throw new Error(json.error ?? "Could not parse uploaded ERP export.");
      }
      setImportJobId(json.jobId);
      const isBusy =
        json.reconciliation?.sourceSystem === "busy" ||
        json.profile?.sourceAdapter === "busy_xml";
      setImportSource(isBusy ? "busy_xml" : "tally_xml");
      if (json.profile) {
        applyExtractedProfile(json.profile);
      }
      if (json.reconciliation) {
        setReconciliation(json.reconciliation);
      }
      setErpStep(1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to process ERP file upload.",
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleProvision = async (isErpImport: boolean) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (!idempKeyRef.current) {
        idempKeyRef.current = `onb_${crypto.randomUUID()}`;
      }
      const resolvedLegal = legalName.trim() || tradeName.trim();
      if (!resolvedLegal) {
        throw new Error(
          "Business / Legal name is required before provisioning.",
        );
      }

      const payload = {
        idempotencyKey: idempKeyRef.current,
        legalName: resolvedLegal,
        tradeName: tradeName.trim() || resolvedLegal,
        businessConstitution: constitution,
        constitutionOther:
          constitution === "others"
            ? constitutionOther.trim() || undefined
            : undefined,
        businessType,
        gstRegistrationType: gstStatus,
        gstin: gstin.trim() || undefined,
        pan: pan.trim() || undefined,
        stateCode: stateCode || "27",
        address: address.trim() || undefined,
        pincode: pincode.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        fyStart,
        booksBeginDate,
        enableGodowns,
        defaultInvoicePrefix: defaultInvoicePrefix.trim() || "INV/26-27/",
        currency: "INR",
        numberFormat: "indian" as const,
        importSource: isErpImport ? importSource : ("fresh" as const),
        importJobId: isErpImport ? (importJobId ?? undefined) : undefined,
        autoCommitImport: isErpImport,
        bankName: bankName.trim() || undefined,
        bankAccountNumber: bankAccountNumber.trim() || undefined,
        bankIfsc: bankIfsc.trim() || undefined,
        upiId: upiId.trim() || undefined,
        openingBankBalance: openingBankBalance.trim() || undefined,
        openingCashBalance: openingCashBalance.trim() || undefined,
      };

      const res = await fetch("/api/onboarding/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        redirectUrl?: string;
        code?: string;
        error?: string;
      };
      if (!res.ok) {
        if (json.code === "ENTITLEMENT_LIMIT_EXCEEDED" && json.redirectUrl) {
          window.location.href = json.redirectUrl;
          return;
        }
        throw new Error(json.error ?? "Company setup failed.");
      }
      window.location.href = json.redirectUrl || "/";
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not complete company setup.",
      );
      setSubmitting(false);
    }
  };

  const timelineItems: TimelineEntry[] = phaseLogs.map((phase) => ({
    id: phase.id,
    title: phase.label,
    description:
      phase.status === "done"
        ? `${phase.staged} records staged cleanly`
        : (phase.error ?? "Skipped optional collection"),
    timestamp: `${phase.latencyMs} ms`,
    icon:
      phase.status === "done" ? (
        <CheckIcon className="size-3.5 text-success" />
      ) : (
        <AlertTriangleIcon
          className={
            phase.status === "warning"
              ? "size-3.5 text-warning"
              : "size-3.5 text-destructive"
          }
        />
      ),
  }));

  const freshSteps = [
    { id: "identity", title: "Identity & GST" },
    { id: "preferences", title: "FY & Books" },
    { id: "banking", title: "Banking & UPI" },
    { id: "launch", title: "Launch" },
  ];

  const erpSteps = [
    { id: "connect", title: "Connect / Upload" },
    { id: "verify", title: "Verify Trial Balance" },
    { id: "commit", title: "Commit Books" },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      {/* Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <BuildingIcon aria-hidden="true" className="size-4" />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold tracking-tight text-foreground">
              Indisoftpro Workspace Setup
            </span>
            {userEmail ? (
              <span className="text-xs text-muted-foreground">
                Signed in as {userEmail}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode !== "choose" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setErrorMsg(null);
                setMode("choose");
              }}
            >
              <ArrowLeftIcon className="size-3.5" />
              Change setup mode
            </Button>
          ) : null}
          {existingCompanyCount > 0 ? (
            <Button variant="ghost" size="sm" render={<Link href="/" />}>
              Back to workspace
            </Button>
          ) : null}
        </div>
      </header>

      {errorMsg ? (
        <Alert
          variant="error"
          role="status"
          aria-live="polite"
          className="duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          <AlertTriangleIcon className="size-4" />
          <AlertTitle>Attention needed</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      ) : null}

      {/* MODE 0: CHOOSE ONBOARDING PATH */}
      {mode === "choose" ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Set up your Indian accounting books
            </h1>
            <p className="text-sm text-muted-foreground">
              Start fresh in under 60 seconds or bring all masters, ledgers, and
              vouchers from Tally / BUSY without data loss.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="flex flex-col justify-between transition-colors hover:bg-muted/20">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="info-light">Recommended · 60 sec</Badge>
                </div>
                <CardTitle className="mt-2">
                  Start Fresh with IndisoftPro
                </CardTitle>
                <CardDescription>
                  Guided setup for Indian businesses with GSTIN validation,
                  statutory Chart of Accounts, bank setup, and FY 2026-27
                  sequences.
                </CardDescription>
              </CardHeader>
              <CardPanel className="flex flex-col gap-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  <span>
                    Auto State &amp; PAN extraction from 15-char GSTIN
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  <span>
                    Complete Schedule III Indian CoA &amp; GST ledgers
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  <span>Optional UPI QR &amp; Opening Cash / Bank JE</span>
                </div>
              </CardPanel>
              <CardFooter>
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    setErrorMsg(null);
                    setFreshStep(0);
                    setMode("fresh");
                  }}
                >
                  Start Fresh Setup
                  <ArrowRightIcon className="size-4" />
                </Button>
              </CardFooter>
            </Card>

            <Card className="flex flex-col justify-between transition-colors hover:bg-muted/20">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="ai-light">Tally · TallyPrime · BUSY</Badge>
                </div>
                <CardTitle className="mt-2">
                  Import from Tally, TallyPrime, or BUSY
                </CardTitle>
                <CardDescription>
                  Connect live over local port 9000 or upload XML / JSON / CSV
                  exports with Trial Balance reconciliation before commit.
                </CardDescription>
              </CardHeader>
              <CardPanel className="flex flex-col gap-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  <span>Sequential 4-phase TallyPrime / ERP 9 bridge sync</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  <span>BUSY Dr/Cr normalization &amp; HSN/GST extraction</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  <span>Pre-commit double-entry verification gate</span>
                </div>
              </CardPanel>
              <CardFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setErrorMsg(null);
                    setErpStep(0);
                    setMode("erp");
                  }}
                >
                  Import Legacy ERP Data
                  <ArrowRightIcon className="size-4" />
                </Button>
              </CardFooter>
            </Card>
          </div>
        </div>
      ) : null}

      {/* PATH A: START FRESH GUIDED WIZARD */}
      {mode === "fresh" ? (
        <Card
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
              return;
            const target = e.target as HTMLElement | null;
            if (!target) return;
            const tag = target.tagName.toLowerCase();
            if (tag === "textarea" || tag === "button") return;
            if (tag !== "input") return;
            e.preventDefault();
            if (freshStep < 3) {
              handleNextFresh();
            } else if (!submitting) {
              void handleProvision(false);
            }
          }}
        >
          <CardHeader className="gap-4 border-b border-border pb-5">
            <Stepper
              steps={freshSteps}
              currentStep={freshStep}
              onStepClick={(idx) => {
                if (idx < freshStep) {
                  setErrorMsg(null);
                  setFreshStep(idx);
                }
              }}
            />
            <div className="flex flex-col gap-0.5">
              <CardTitle>{freshSteps[freshStep]?.title}</CardTitle>
              <CardDescription>
                {freshStep === 0 &&
                  "Business identity, constitution, and GST registration details."}
                {freshStep === 1 &&
                  "Financial year calendar, industry classification, and inventory godowns."}
                {freshStep === 2 &&
                  "Optional primary bank, UPI QR billing handle, and opening cash/bank balances."}
                {freshStep === 3 &&
                  "Confirm configuration to atomically provision your books and statutory ledgers."}
              </CardDescription>
            </div>
          </CardHeader>

          <CardPanel className="flex flex-col gap-5 pt-6">
            {/* STEP A1 */}
            {freshStep === 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="onb-trade-name">
                      Business / Trade Name *
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      Shown on invoices
                    </span>
                  </div>
                  <Input
                    id="onb-trade-name"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    placeholder="e.g. Shree Ganesh Traders"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="onb-legal-name">Legal Name</Label>
                    <span className="text-xs text-muted-foreground">
                      As per PAN / MCA
                    </span>
                  </div>
                  <Input
                    id="onb-legal-name"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder={tradeName || "Optional if same as Trade Name"}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="onb-constitution">
                    Business Constitution
                  </Label>
                  <Select
                    items={CONSTITUTION_OPTIONS}
                    value={constitution}
                    onValueChange={(v) => {
                      if (v) setConstitution(v as Constitution);
                    }}
                  >
                    <SelectTrigger id="onb-constitution" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONSTITUTION_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {constitution === "others" && (
                    <Input
                      id="onb-constitution-other"
                      size="sm"
                      required
                      value={constitutionOther}
                      onChange={(e) => setConstitutionOther(e.target.value)}
                      placeholder="Specify constitution (e.g. Trust, Society, AOP)"
                    />
                  )}
                  {(() => {
                    const panWarn = checkPanConstitutionWarning(
                      pan,
                      constitution,
                    );
                    if (!panWarn) return null;
                    return (
                      <Alert variant="warning">
                        <AlertDescription>{panWarn}</AlertDescription>
                      </Alert>
                    );
                  })()}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="onb-gst-status">
                    GST Registration Status
                  </Label>
                  <Select
                    items={GST_STATUS_OPTIONS}
                    value={gstStatus}
                    onValueChange={(v) => {
                      if (v) setGstStatus(v as GstStatus);
                    }}
                  >
                    <SelectTrigger id="onb-gst-status" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {GST_STATUS_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <GstinField
                    id="onb-gstin"
                    label="GSTIN (15-character)"
                    value={gstin}
                    disabled={gstStatus === "unregistered"}
                    onChange={(nextVal) => handleGstinChange(nextVal)}
                    onLookupSuccess={(res) => {
                      if (res.legalName && !legalName.trim()) {
                        setLegalName(res.legalName);
                      }
                      if (res.tradeName && !tradeName.trim()) {
                        setTradeName(res.tradeName);
                      }
                      if (res.stateCode && !stateCode) {
                        setStateCode(res.stateCode);
                      }
                      if (res.pan && !panTouched) {
                        setPan(res.pan);
                      }
                      if (res.address && !address.trim()) {
                        setAddress(res.address);
                      }
                      if (res.pincode && !pincode.trim()) {
                        setPincode(res.pincode);
                      }
                      if (res.canonicalConstitution) {
                        setConstitution(res.canonicalConstitution);
                        if (res.constitutionOther) {
                          setConstitutionOther(res.constitutionOther);
                        }
                      }
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="onb-state">Indian State / UT *</Label>
                  <Select
                    items={GST_STATES.map((st) => ({
                      value: st.code,
                      label: `${st.name} (${st.code})`,
                    }))}
                    value={stateCode}
                    onValueChange={(v) => {
                      if (v) setStateCode(v);
                    }}
                  >
                    <SelectTrigger id="onb-state" className="w-full">
                      <SelectValue placeholder="Select state / UT" />
                    </SelectTrigger>
                    <SelectContent>
                      {GST_STATES.map((st) => (
                        <SelectItem key={st.code} value={st.code}>
                          {st.name} ({st.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="onb-pan">PAN (10-character)</Label>
                    <span className="text-xs text-muted-foreground">
                      AAAAA0000A
                    </span>
                  </div>
                  <Input
                    id="onb-pan"
                    value={pan}
                    onChange={(e) => {
                      setPanTouched(true);
                      setPan(e.target.value.toUpperCase().slice(0, 10));
                    }}
                    placeholder="Auto-filled from GSTIN"
                    maxLength={10}
                    className="uppercase tabular-nums"
                  />
                </div>

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="onb-address">Registered Address</Label>
                  <Input
                    id="onb-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, building, area, city"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="onb-pincode">Pin Code</Label>
                  <Input
                    id="onb-pincode"
                    value={pincode}
                    onChange={(e) =>
                      setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="400001"
                    maxLength={6}
                    className="tabular-nums"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="onb-phone">Business Phone</Label>
                  <Input
                    id="onb-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                  />
                </div>

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="onb-email">Billing / Statutory Email</Label>
                  <Input
                    id="onb-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="accounts@company.in"
                  />
                </div>
              </div>
            ) : null}

            {/* STEP A2 */}
            {freshStep === 1 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="onb-fy-start">
                      Financial Year Beginning *
                    </Label>
                    <Badge variant="info-light">FY 2026-27</Badge>
                  </div>
                  <DateField
                    id="onb-fy-start"
                    value={fyStart}
                    onChange={setFyStart}
                    className="tabular-nums"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="onb-books-begin">
                      Books Beginning From *
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      DD/MM/YYYY
                    </span>
                  </div>
                  <DateField
                    id="onb-books-begin"
                    value={booksBeginDate}
                    onChange={setBooksBeginDate}
                    className="tabular-nums"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="onb-biz-type">Primary Business Type</Label>
                  <Select
                    items={BUSINESS_TYPE_OPTIONS}
                    value={businessType}
                    onValueChange={(v) => {
                      if (v) setBusinessType(v);
                    }}
                  >
                    <SelectTrigger id="onb-biz-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BUSINESS_TYPE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="onb-prefix">Default Invoice Prefix *</Label>
                    <span className="text-xs text-muted-foreground">
                      e.g. INV/26-27/
                    </span>
                  </div>
                  <Input
                    id="onb-prefix"
                    value={defaultInvoicePrefix}
                    onChange={(e) => setDefaultInvoicePrefix(e.target.value)}
                    placeholder="INV/26-27/"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center justify-between gap-4 rounded-md border border-border p-4">
                  <div className="flex items-start gap-3">
                    <WarehouseIcon
                      aria-hidden="true"
                      className="mt-0.5 size-4 text-muted-foreground"
                    />
                    <div className="flex flex-col gap-0.5">
                      <Label htmlFor="onb-godowns">
                        Enable Godown / Multi-Location Tracking
                      </Label>
                      <span className="text-xs text-muted-foreground">
                        Track weighted-average stock across warehouses, depots,
                        and retail counters.
                      </span>
                    </div>
                  </div>
                  <Switch
                    id="onb-godowns"
                    checked={enableGodowns}
                    onCheckedChange={(checked) =>
                      setEnableGodowns(Boolean(checked))
                    }
                  />
                </div>
              </div>
            ) : null}

            {/* STEP A3 */}
            {freshStep === 2 ? (
              <div className="flex flex-col gap-4">
                <Alert variant="info">
                  <LandmarkIcon className="size-4" />
                  <AlertTitle>
                    Optional Banking &amp; Opening Balances
                  </AlertTitle>
                  <AlertDescription>
                    Enter your primary business bank and UPI handle to display
                    dynamic payment QR codes on GST invoices. Non-zero opening
                    cash or bank balances automatically post a balanced Journal
                    Entry.
                  </AlertDescription>
                </Alert>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="onb-bank-name">Primary Bank Name</Label>
                    <Input
                      id="onb-bank-name"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank Current A/c"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="onb-bank-num">Account Number</Label>
                    <Input
                      id="onb-bank-num"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="Last 4 digits shown on invoices"
                      className="tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <Label htmlFor="onb-bank-ifsc">IFSC Code</Label>
                      <span className="text-xs text-muted-foreground">
                        11 characters
                      </span>
                    </div>
                    <Input
                      id="onb-bank-ifsc"
                      value={bankIfsc}
                      onChange={(e) =>
                        setBankIfsc(e.target.value.toUpperCase().slice(0, 11))
                      }
                      placeholder="HDFC0001234"
                      maxLength={11}
                      className="uppercase tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <Label htmlFor="onb-upi">UPI ID (VPA)</Label>
                      <span className="text-xs text-muted-foreground">
                        Dynamic invoice QR
                      </span>
                    </div>
                    <Input
                      id="onb-upi"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="business@hdfcbank"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="onb-open-bank">
                      Opening Bank Balance (₹)
                    </Label>
                    <Input
                      id="onb-open-bank"
                      inputMode="decimal"
                      value={openingBankBalance}
                      onChange={(e) => setOpeningBankBalance(e.target.value)}
                      placeholder="0.00"
                      className="tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="onb-open-cash">
                      Opening Cash-in-Hand Balance (₹)
                    </Label>
                    <Input
                      id="onb-open-cash"
                      inputMode="decimal"
                      value={openingCashBalance}
                      onChange={(e) => setOpeningCashBalance(e.target.value)}
                      placeholder="0.00"
                      className="tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {/* STEP A4 */}
            {freshStep === 3 ? (
              <div className="flex flex-col gap-4">
                <Alert variant="success">
                  <CheckCircle2Icon className="size-4" />
                  <AlertTitle>Atomic Books Provisioning Ready</AlertTitle>
                  <AlertDescription>
                    In a single transactional write, we will create your
                    company, assign you as Owner, seed Schedule III &amp; GST
                    Chart of Accounts, configure{" "}
                    {defaultInvoicePrefix || "INV/26-27/"} series, and
                    initialize opening balances.
                  </AlertDescription>
                </Alert>

                <div className="grid grid-cols-1 gap-3 rounded-md border border-border p-4 text-sm sm:grid-cols-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Business Name
                    </span>
                    <span className="font-medium text-foreground">
                      {tradeName}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      GST &amp; State
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {gstin ||
                        GST_STATUS_OPTIONS.find((s) => s.value === gstStatus)
                          ?.label}{" "}
                      · {GST_STATE_MAP.get(stateCode) ?? stateCode}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Financial Year &amp; Prefix
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {fyStart} · {defaultInvoicePrefix}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Opening Cash + Bank
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {formatInr(
                        Number(openingBankBalance || 0) +
                          Number(openingCashBalance || 0),
                      )}
                    </span>
                  </div>
                </div>
              </div>
            ) : null}
          </CardPanel>

          <CardFooter className="justify-between border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setErrorMsg(null);
                if (freshStep > 0) setFreshStep((s) => s - 1);
                else setMode("choose");
              }}
            >
              <ArrowLeftIcon className="size-4" />
              Back
            </Button>

            {freshStep < 3 ? (
              <Button type="button" onClick={handleNextFresh}>
                Continue
                <ArrowRightIcon className="size-4" />
              </Button>
            ) : (
              <Button
                type="button"
                disabled={submitting}
                onClick={() => handleProvision(false)}
              >
                {submitting ? (
                  <>
                    <LoaderIcon className="size-4 animate-spin" />
                    Provisioning Company…
                  </>
                ) : (
                  <>
                    Launch Indisoftpro Books
                    <ArrowRightIcon className="size-4" />
                  </>
                )}
              </Button>
            )}
          </CardFooter>
        </Card>
      ) : null}

      {/* PATH B: IMPORT FROM TALLY, TALLYPRIME, OR BUSY */}
      {mode === "erp" ? (
        <Card>
          <CardHeader className="gap-4 border-b border-border pb-5">
            <Stepper steps={erpSteps} currentStep={erpStep} />
            <div className="flex flex-col gap-0.5">
              <CardTitle>{erpSteps[erpStep]?.title}</CardTitle>
              <CardDescription>
                {erpStep === 0 &&
                  "Connect directly to Tally / TallyPrime (Port 9000) or upload Tally XML & BUSY XML/JSON/CSV files."}
                {erpStep === 1 &&
                  "Review extracted groups, ledgers, HSN items, vouchers, and Opening Trial Balance before commit."}
                {erpStep === 2 &&
                  "Confirm company details and commit double-entry books atomically."}
              </CardDescription>
            </div>
          </CardHeader>

          <CardPanel className="flex flex-col gap-5 pt-6">
            {erpStep === 0 ? (
              <Tabs
                value={erpTab}
                onValueChange={(v) => {
                  if (v === "bridge" || v === "file") setErpTab(v);
                }}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="bridge">
                    <ZapIcon className="size-3.5" />
                    Live Bridge Connector (Local ERP)
                  </TabsTrigger>
                  <TabsTrigger value="file">
                    <UploadIcon className="size-3.5" />
                    Zero-Install File Ingestion
                  </TabsTrigger>
                </TabsList>

                <TabsContent
                  value="bridge"
                  className="mt-4 flex flex-col gap-4"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="bridge-erp">Desktop ERP Engine</Label>
                      <Select
                        items={[
                          {
                            value: "tally",
                            label: "Tally.ERP 9 / TallyPrime (Port 9000)",
                          },
                          {
                            value: "busy",
                            label: "BUSY Accounting Relay (Port 9100)",
                          },
                        ]}
                        value={bridgeSystem}
                        onValueChange={(v) => {
                          if (v === "tally" || v === "busy") {
                            setBridgeSystem(v);
                            setBridgePort(v === "busy" ? "9100" : "9000");
                            setBridgeConnected(null);
                          }
                        }}
                      >
                        <SelectTrigger id="bridge-erp" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="tally">
                            Tally.ERP 9 / TallyPrime (Port 9000)
                          </SelectItem>
                          <SelectItem value="busy">
                            BUSY Accounting Relay (Port 9100)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="bridge-host">Loopback Host</Label>
                      <Input
                        id="bridge-host"
                        value={bridgeHost}
                        onChange={(e) => setBridgeHost(e.target.value)}
                        placeholder="127.0.0.1"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="bridge-port">Listener Port</Label>
                      <Input
                        id="bridge-port"
                        value={bridgePort}
                        onChange={(e) => setBridgePort(e.target.value)}
                        placeholder="9000"
                        className="tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="bridge-from">Sync Period From</Label>
                      <DateField
                        id="bridge-from"
                        value={fromDate}
                        onChange={setFromDate}
                        className="tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="bridge-to">Sync Period To</Label>
                      <DateField
                        id="bridge-to"
                        value={toDate}
                        onChange={setToDate}
                        className="tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Connection Status Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          Connection Status
                        </span>
                        {bridgeConnected === true ? (
                          <Badge variant="success-light">
                            Connected{" "}
                            {bridgeVersion ? `· ${bridgeVersion}` : ""}
                          </Badge>
                        ) : bridgeConnected === false ? (
                          <Badge variant="destructive-light">Offline</Badge>
                        ) : (
                          <Badge variant="outline">Not tested</Badge>
                        )}
                        {bridgeLatency !== null ? (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {bridgeLatency} ms ping
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        Ensure F12 &gt; Client/Server XML Server is enabled on
                        port {bridgePort}, or switch to Zero-Install File
                        Ingestion.
                      </span>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={testingBridge}
                      onClick={handleTestBridge}
                    >
                      {testingBridge ? (
                        <LoaderIcon className="size-4 animate-spin" />
                      ) : (
                        <RefreshCwIcon className="size-4" />
                      )}
                      Test Connection
                    </Button>
                  </div>

                  {bridgeCompanies.length > 0 ? (
                    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
                      <Label htmlFor="bridge-company">
                        Select Open Company
                      </Label>
                      <Select
                        items={bridgeCompanies.map((comp) => ({
                          value: comp.name,
                          label: `${comp.name}${comp.gstin ? ` (${comp.gstin})` : ""}`,
                        }))}
                        value={selectedBridgeCompany}
                        onValueChange={(v) => {
                          if (v) setSelectedBridgeCompany(v);
                        }}
                      >
                        <SelectTrigger id="bridge-company" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {bridgeCompanies.map((comp) => (
                            <SelectItem key={comp.name} value={comp.name}>
                              {comp.name} {comp.gstin ? `(${comp.gstin})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        type="button"
                        disabled={syncingBridge || bridgeSystem === "busy"}
                        onClick={handleRunLiveSync}
                      >
                        {syncingBridge ? (
                          <>
                            <LoaderIcon className="size-4 animate-spin" />
                            Extracting Masters &amp; Vouchers…
                          </>
                        ) : (
                          <>
                            Extract All Masters &amp; Vouchers
                            <ArrowRightIcon className="size-4" />
                          </>
                        )}
                      </Button>
                    </div>
                  ) : null}

                  {timelineItems.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Sequential Extraction Pipeline
                      </span>
                      <Timeline items={timelineItems} />
                    </div>
                  ) : null}
                </TabsContent>

                <TabsContent value="file" className="mt-4 flex flex-col gap-4">
                  <FileUpload
                    accept=".xml,.json,.csv"
                    maxSizeBytes={50 * 1024 * 1024}
                    multiple={false}
                    disabled={uploadingFile}
                    label={
                      uploadingFile
                        ? "Parsing & verifying double-entry balances…"
                        : "Drop Tally XML or BUSY XML / JSON / CSV export"
                    }
                    helperText="Export from Tally Gateway (Alt+E > XML) or BUSY Administration > Data Export (XML/CSV/JSON). Max 50 MB."
                    onFilesChange={handleUploadFiles}
                  />
                </TabsContent>
              </Tabs>
            ) : null}

            {/* STEP B2: PRE-COMMIT RECONCILIATION GATE */}
            {erpStep === 1 && reconciliation ? (
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="info-light">
                      Source:{" "}
                      {(
                        reconciliation.sourceSystem ||
                        importSource ||
                        "tally"
                      ).toUpperCase()}
                    </Badge>
                    {(reconciliation.voucherBalanceCheck?.passed ?? true) ? (
                      <Badge variant="success-light">
                        Double-Entry Verified (
                        {reconciliation.voucherBalanceCheck?.checkedCount ??
                          reconciliation.counts?.vouchers ??
                          0}{" "}
                        vouchers)
                      </Badge>
                    ) : (
                      <Badge variant="warning-light">
                        {reconciliation.voucherBalanceCheck?.unbalancedCount ??
                          0}{" "}
                        unbalanced quarantined
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Job {importJobId?.slice(0, 8)}
                  </span>
                </div>

                {/* Staged Counts KPI Strip */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-md border border-border p-3">
                    <span className="text-xs text-muted-foreground">
                      Groups
                    </span>
                    <div className="text-lg font-semibold text-foreground tabular-nums">
                      {reconciliation.counts.groups}
                    </div>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <span className="text-xs text-muted-foreground">
                      Ledgers
                    </span>
                    <div className="text-lg font-semibold text-foreground tabular-nums">
                      {reconciliation.counts.ledgers}
                    </div>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <span className="text-xs text-muted-foreground">
                      Items &amp; HSN
                    </span>
                    <div className="text-lg font-semibold text-foreground tabular-nums">
                      {reconciliation.counts.items}
                    </div>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <span className="text-xs text-muted-foreground">
                      Vouchers
                    </span>
                    <div className="text-lg font-semibold text-foreground tabular-nums">
                      {reconciliation.counts.vouchers}
                    </div>
                  </div>
                </div>

                {/* Trial Balance Verification Box */}
                <div className="flex flex-col gap-2 rounded-md border border-border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">
                      Opening Trial Balance Check
                    </span>
                    {reconciliation.openingBalances.differenceType ===
                    "Balanced" ? (
                      <Badge variant="success-light">Balanced ₹0.00</Badge>
                    ) : (
                      <Badge variant="warning-light">
                        Diff{" "}
                        {formatInr(reconciliation.openingBalances.difference)} (
                        {reconciliation.openingBalances.differenceType})
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-xs text-muted-foreground tabular-nums sm:grid-cols-3">
                    <div>
                      Opening Dr:{" "}
                      <span className="font-medium text-foreground">
                        {formatInr(reconciliation.openingBalances.debitTotal)}
                      </span>
                    </div>
                    <div>
                      Opening Cr:{" "}
                      <span className="font-medium text-foreground">
                        {formatInr(reconciliation.openingBalances.creditTotal)}
                      </span>
                    </div>
                    <div>
                      Quarantined:{" "}
                      <span className="font-medium text-foreground">
                        {reconciliation.counts.quarantined}
                      </span>
                    </div>
                  </div>
                  {reconciliation.openingBalances.willAutoBalanceToSuspense ? (
                    <span className="text-xs text-muted-foreground">
                      Any opening imbalance is automatically offset to the
                      statutory{" "}
                      <strong className="text-foreground">
                        Opening Balance Difference
                      </strong>{" "}
                      account so Trial Balance totals match ₹0.00 variance.
                    </span>
                  ) : null}
                </div>

                <Separator />

                {/* Confirm extracted company metadata */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">
                      Confirm Target Company Details
                    </span>
                    {liveGstinCheck ? (
                      <Badge
                        variant={
                          liveGstinCheck.valid
                            ? "success-light"
                            : "warning-light"
                        }
                      >
                        {liveGstinCheck.valid
                          ? `GSTIN Valid · ${liveGstinCheck.stateName}`
                          : (liveGstinCheck.reason ?? "Check GSTIN")}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-legal-name">Company Name *</Label>
                      <Input
                        id="erp-legal-name"
                        value={legalName || tradeName}
                        onChange={(e) => {
                          setLegalName(e.target.value);
                          if (!tradeName) setTradeName(e.target.value);
                        }}
                        placeholder="Extracted Company Name"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-trade-name">
                        Mailing / Trade Name
                      </Label>
                      <Input
                        id="erp-trade-name"
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                        placeholder="Trade or Mailing Name"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-gstin">
                        GSTIN (extracted / edit)
                      </Label>
                      <Input
                        id="erp-gstin"
                        value={gstin}
                        onChange={(e) => handleGstinChange(e.target.value)}
                        placeholder="15-character GSTIN"
                        maxLength={15}
                        className="uppercase tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-gst-status">
                        GST Registration Type
                      </Label>
                      <Select
                        items={GST_STATUS_OPTIONS.map((opt) => ({
                          value: opt.value,
                          label: opt.label,
                        }))}
                        value={gstStatus}
                        onValueChange={(v) => {
                          if (v) setGstStatus(v as GstStatus);
                        }}
                      >
                        <SelectTrigger id="erp-gst-status" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {GST_STATUS_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-pan">PAN</Label>
                      <Input
                        id="erp-pan"
                        value={pan}
                        onChange={(e) => {
                          setPanTouched(true);
                          setPan(e.target.value.toUpperCase().slice(0, 10));
                        }}
                        placeholder="10-character PAN"
                        maxLength={10}
                        className="uppercase tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-state">State / UT *</Label>
                      <Select
                        items={GST_STATES.map((st) => ({
                          value: st.code,
                          label: `${st.name} (${st.code})`,
                        }))}
                        value={stateCode || ""}
                        onValueChange={(v) => {
                          if (v) setStateCode(v);
                        }}
                      >
                        <SelectTrigger id="erp-state" className="w-full">
                          <SelectValue placeholder="Select State / UT" />
                        </SelectTrigger>
                        <SelectContent>
                          {GST_STATES.map((st) => (
                            <SelectItem key={st.code} value={st.code}>
                              {st.name} ({st.code})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-fy">Financial Year Start</Label>
                      <DateField
                        id="erp-fy"
                        value={fyStart}
                        onChange={setFyStart}
                        className="tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-books-from">
                        Books Beginning From
                      </Label>
                      <DateField
                        id="erp-books-from"
                        value={booksBeginDate}
                        onChange={setBooksBeginDate}
                        className="tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-phone">Phone / Mobile</Label>
                      <Input
                        id="erp-phone"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-email">Business Email</Label>
                      <Input
                        id="erp-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="accounts@company.in"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="erp-pincode">Pincode</Label>
                      <Input
                        id="erp-pincode"
                        value={pincode}
                        onChange={(e) =>
                          setPincode(
                            e.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                        placeholder="6-digit PIN"
                        maxLength={6}
                        className="tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                      <Label htmlFor="erp-address">Registered Address</Label>
                      <Input
                        id="erp-address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Building, street, locality, city"
                      />
                    </div>
                  </div>
                </div>

                {/* Sample Previews */}
                {(reconciliation.sampleLedgers?.length ?? 0) > 0 ? (
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Sample Mapped Ledgers
                    </span>
                    <div className="flex flex-col gap-1.5 rounded-md border border-border p-3 text-xs">
                      {(reconciliation.sampleLedgers ?? [])
                        .slice(0, 5)
                        .map((l, i) => (
                          <div
                            key={`${l.name}-${i}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate font-medium text-foreground">
                              {l.name}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge variant="outline">{l.group}</Badge>
                              <span className="tabular-nums text-muted-foreground">
                                {l.openingBalance}
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardPanel>

          <CardFooter className="justify-between border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setErrorMsg(null);
                if (erpStep > 0) setErpStep(0);
                else setMode("choose");
              }}
            >
              <ArrowLeftIcon className="size-4" />
              Back
            </Button>

            {erpStep === 1 && importJobId ? (
              <Button
                type="button"
                disabled={submitting}
                onClick={() => handleProvision(true)}
              >
                {submitting ? (
                  <>
                    <LoaderIcon className="size-4 animate-spin" />
                    Committing ERP Migration…
                  </>
                ) : (
                  <>
                    Confirm &amp; Commit Migration
                    <ArrowRightIcon className="size-4" />
                  </>
                )}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                Upload an XML/JSON/CSV dump or sync from Tally to continue
              </span>
            )}
          </CardFooter>
        </Card>
      ) : null}
    </div>
  );
}
