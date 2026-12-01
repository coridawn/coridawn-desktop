"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useTransition } from "react";
import { validateSettingsCandidate } from "@indisoftpro/validation";
import { FormIssue } from "@/components/patterns/form-issue";
import { RecommendedFieldsNudge } from "@/components/patterns/recommended-fields-nudge";
import {
  normalizeGstinInput,
  useGstinAutofill,
} from "@/hooks/use-gstin-autofill";
import { usePincodeAutofill } from "@/hooks/use-pincode-autofill";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  CopyIcon,
  DownloadIcon,
  RefreshCwIcon,
  Tick02Icon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  cancelCompanyDeletionAction,
  getBooksHealthAction,
  lookupCompanyGstinAction,
  reconcileBooksAction,
  revokeSessionAction,
  saveCustomDomainAction,
  saveSecurityPolicyAction,
  scheduleCompanyDeletionAction,
  updateBusinessProfileAction,
  updateMemberRoleAction,
  updateNumberingRulesAction,
  updateTemplateSettingsAction,
  verifyCustomDomainDnsAction,
  enrollTotpAction,
  exportCompanyDataBundleAction,
  verifyAndEnableTotpAction,
  disableTotpAction,
  type ActiveSessionRow,
  type SecuritySettingsData,
  type SettingsBundleData,
  type SetupChecklistData,
} from "@/app/(shell)/settings/[[...section]]/actions";
import { updateProcurementSettingsAction } from "@/app/(shell)/purchases/actions";
import type { ProcurementSettings } from "@indisoftpro/services/procurement";
import { setNegativeStockAction } from "@/app/(shell)/stock/actions";
import type { BooksHealthReport } from "@indisoftpro/kernel";
import { ROLE_MATRIX } from "@indisoftpro/services/security";
import type { NegativeStockPolicy } from "@indisoftpro/services/stock";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

function CopyReadonlyField({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    void navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex gap-2">
        <Input
          aria-label={label}
          className="tabular-nums"
          readOnly
          value={value}
        />
        <Button
          aria-label={`Copy ${label}`}
          onClick={handleCopy}
          size="icon"
          type="button"
          variant="secondary"
        >
          {copied ? (
            <Tick02Icon
              aria-hidden
              className="size-4 text-success-foreground"
            />
          ) : (
            <CopyIcon aria-hidden className="size-4" />
          )}
        </Button>
      </div>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </div>
  );
}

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

const GST_REG_TYPES = [
  { value: "regular", label: "Regular Taxpayer" },
  { value: "composition", label: "Composition Scheme" },
  { value: "unregistered", label: "Unregistered" },
] as const;

export function ProfileSettingsPanel({
  bundle,
  role,
  checklist,
}: {
  bundle: SettingsBundleData;
  role: string;
  checklist?: SetupChecklistData | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [legalName, setLegalName] = React.useState(bundle.company.legalName);
  const [tradeName, setTradeName] = React.useState(
    bundle.company.tradeName ?? "",
  );
  const [gstin, setGstin] = React.useState(bundle.company.gstin ?? "");
  const [gstRegistrationType, setGstRegistrationType] = React.useState(
    bundle.company.gstRegistrationType ?? "regular",
  );
  const [businessType, setBusinessType] = React.useState(
    bundle.company.businessType ?? "proprietorship",
  );
  const [constitutionOther, setConstitutionOther] = React.useState(
    bundle.company.constitutionOther ?? "",
  );
  const [multiGodownEnabled, setMultiGodownEnabled] = React.useState(
    Boolean(bundle.company.multiGodownEnabled),
  );
  const [numberFormat, setNumberFormat] = React.useState<
    "indian" | "international"
  >(
    bundle.company.numberFormat === "international"
      ? "international"
      : "indian",
  );
  const [phone, setPhone] = React.useState(bundle.company.phone ?? "");
  const [email, setEmail] = React.useState(bundle.company.email ?? "");
  const [address, setAddress] = React.useState(bundle.company.address ?? "");
  const [city, setCity] = React.useState(bundle.company.city ?? "");
  const [pincode, setPincode] = React.useState(bundle.company.pincode ?? "");
  const [aiFields, setAiFields] = React.useState<Set<string>>(() => new Set());
  const manuallyEditedRef = React.useRef<Set<string>>(new Set());
  const markEdited = (field: string) => {
    manuallyEditedRef.current.add(field);
    setAiFields((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  };

  const [gstinMeta, setGstinMeta] = React.useState<{
    status: string;
    taxpayerType: string | null;
    constitution: string | null;
    isInactive?: boolean;
    fetchedAt: string;
    cached: boolean;
  } | null>(null);
  const [status, setStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const gstinAutofill = useGstinAutofill({
    value: gstin,
    disabled: !bundle.canManage,
    onResolved: (d) => {
      const nextAi = new Set(aiFields);
      const applyIfEmpty = (
        field: string,
        current: string,
        next: string | null | undefined,
        setter: (v: string) => void,
      ) => {
        if (
          next &&
          !manuallyEditedRef.current.has(field) &&
          (!current.trim() || nextAi.has(field))
        ) {
          setter(next);
          nextAi.add(field);
        }
      };
      applyIfEmpty(
        "legalName",
        legalName,
        d.displayLegalName || d.legalName,
        setLegalName,
      );
      applyIfEmpty(
        "tradeName",
        tradeName,
        d.displayTradeName || d.tradeName,
        setTradeName,
      );
      applyIfEmpty("address", address, d.address, setAddress);
      applyIfEmpty("city", city, d.city, setCity);
      applyIfEmpty("pincode", pincode, d.pincode, setPincode);
      setAiFields(nextAi);
      setGstinMeta({
        status: d.status,
        taxpayerType: d.taxpayerType,
        constitution: d.constitution ?? d.entityType,
        isInactive: d.isInactive,
        fetchedAt: d.fetchedAt,
        cached: d.cached,
      });
      setStatus({
        type: "ok",
        text: d.providerNotice
          ? d.providerNotice
          : `Verified GSTN details (${d.status}). Review and save changes.`,
      });
    },
  });

  const pinAutofill = usePincodeAutofill({
    value: pincode,
    disabled: !bundle.canManage,
    skipInitial: Boolean(bundle.company.pincode?.trim()),
    onResolved: (pinRes) => {
      if (
        pinRes.city &&
        !manuallyEditedRef.current.has("city") &&
        (!city.trim() || aiFields.has("city"))
      ) {
        setCity(pinRes.city);
        setAiFields((prev) => new Set(prev).add("city"));
      }
    },
  });

  // Preserve manual action symbol check if user clicks retry
  const handleLookupCompanyGstin = (forceRefresh = true) => {
    if (forceRefresh) {
      gstinAutofill.refresh(true);
    } else {
      void lookupCompanyGstinAction({ gstin: gstin.trim().toUpperCase() });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (businessType === "others" && !constitutionOther.trim()) {
      setStatus({
        type: "err",
        text: "Specify the business constitution when selecting Others.",
      });
      return;
    }
    startTransition(async () => {
      const res = await updateBusinessProfileAction({
        legalName,
        tradeName,
        gstin,
        gstRegistrationType,
        businessType,
        constitutionOther:
          businessType === "others" ? constitutionOther.trim() || null : null,
        multiGodownEnabled,
        numberFormat,
        phone,
        email,
        address,
        city,
        pincode,
      });
      if (!res.ok) {
        setStatus({ type: "err", text: res.error });
        return;
      }
      setStatus({ type: "ok", text: "Business profile updated." });
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {checklist && (
        <section
          aria-label="Live setup checklist"
          className="flex flex-col gap-3 rounded-xl bg-card p-5 shadow-(--p-shadow-container)"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-section text-foreground">
              Company setup checklist
            </h2>
            <Badge
              variant={
                checklist.completedCount === checklist.totalCount
                  ? "success-light"
                  : "outline"
              }
            >
              {checklist.completedCount} / {checklist.totalCount} complete
            </Badge>
          </div>
          <ul className="flex flex-col gap-2">
            {checklist.steps.map((step) => (
              <li
                key={step.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-foreground">
                    {step.label}
                  </span>
                  <span className="text-muted-foreground">{step.detail}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={step.done ? "success-light" : "warning"}>
                    {step.done ? "Done" : "Pending"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    render={<Link href={step.href} />}
                  >
                    Open
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-5 rounded-xl bg-card p-5 shadow-(--p-shadow-container)"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-section text-foreground">Company details</h2>
          {bundle.company.stateCode && (
            <Badge variant="outline">
              State Code: {bundle.company.stateCode}
            </Badge>
          )}
        </div>

        {status && (
          <Alert variant={status.type === "err" ? "error" : "default"}>
            <AlertDescription>{status.text}</AlertDescription>
          </Alert>
        )}

        <RecommendedFieldsNudge
          entityType="company"
          values={{
            legalName,
            gstin,
            gstRegistrationType,
            stateCode: bundle.company.stateCode,
            phone,
            email,
            address,
            pincode,
          }}
          onApplyPatch={(patch) => {
            if (typeof patch.gstin === "string") setGstin(patch.gstin);
            if (typeof patch.phone === "string") setPhone(patch.phone);
            if (typeof patch.email === "string") setEmail(patch.email);
            if (typeof patch.address === "string") setAddress(patch.address);
            if (typeof patch.pincode === "string") setPincode(patch.pincode);
          }}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-name">Legal name</Label>
            <Input
              id="company-name"
              value={legalName}
              ai={aiFields.has("legalName")}
              onChange={(e) => {
                markEdited("legalName");
                setLegalName(e.target.value);
              }}
              placeholder="Registered business legal name"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-trade-name">Trade name</Label>
            <Input
              id="company-trade-name"
              value={tradeName}
              ai={aiFields.has("tradeName")}
              onChange={(e) => {
                markEdited("tradeName");
                setTradeName(e.target.value);
              }}
              placeholder="Optional trading or brand name"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="company-gstin">GSTIN</Label>
              <div className="flex items-center gap-1.5">
                {gstinAutofill.status === "verified" && (
                  <Badge variant="success-light" size="xs">
                    Verified{gstinAutofill.lookupResult?.stateName ? ` · ${gstinAutofill.lookupResult.stateName}` : ""}
                  </Badge>
                )}
                {gstinAutofill.status === "invalid" && (
                  <Badge variant="destructive-light" size="xs">
                    Invalid
                  </Badge>
                )}
                {gstinAutofill.clean.length === 15 &&
                  gstinAutofill.validation?.valid && (
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      disabled={gstinAutofill.loading}
                      aria-label="Refresh GSTIN details"
                      title="Refresh Live GSTIN"
                      onClick={() => handleLookupCompanyGstin(true)}
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                  )}
              </div>
            </div>
            <Input
              id="company-gstin"
              value={gstin}
              maxLength={15}
              loading={gstinAutofill.loading}
              invalid={gstinAutofill.status === "invalid"}
              onChange={(e) => setGstin(normalizeGstinInput(e.target.value))}
              placeholder="22AAAAA0000A1Z5"
              className="uppercase tabular-nums"
            />
            {gstinAutofill.error && (
              <p className="text-xs text-destructive">{gstinAutofill.error}</p>
            )}
            {gstinMeta && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <Badge
                  variant={
                    gstinMeta.isInactive ? "destructive-light" : "success-light"
                  }
                >
                  {gstinMeta.status}
                </Badge>
                {gstinMeta.taxpayerType && (
                  <Badge variant="outline">{gstinMeta.taxpayerType}</Badge>
                )}
                {gstinMeta.constitution && (
                  <span>{gstinMeta.constitution}</span>
                )}
              </div>
            )}
            <FormIssue
              issues={
                validateSettingsCandidate({
                  gstin,
                  stateCode: bundle.company.stateCode,
                  pinCode: pincode,
                }).issues
              }
              field="gstin"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-role">Your role</Label>
            <Input
              id="company-role"
              value={role}
              readOnly
              className="bg-muted/30 capitalize"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-phone">Phone number</Label>
            <Input
              id="company-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98000 00000"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-email">Business email</Label>
            <Input
              id="company-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="accounts@yourbusiness.in"
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="company-address">Registered address</Label>
            <Textarea
              id="company-address"
              value={address}
              ai={aiFields.has("address")}
              onChange={(e) => {
                markEdited("address");
                setAddress(e.target.value);
              }}
              rows={2}
              placeholder="Building, street, industrial area"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-city">City</Label>
            <Input
              id="company-city"
              value={city}
              ai={aiFields.has("city")}
              onChange={(e) => {
                markEdited("city");
                setCity(e.target.value);
              }}
              placeholder="City"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-pincode">PIN code</Label>
            <Input
              id="company-pincode"
              value={pincode}
              maxLength={6}
              loading={pinAutofill.loading}
              ai={aiFields.has("pincode")}
              onChange={(e) => {
                markEdited("pincode");
                setPincode(e.target.value);
              }}
              placeholder="400001"
              className="tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-constitution">Business constitution</Label>
            <Select
              disabled={!bundle.canManage}
              value={businessType}
              onValueChange={(val) => {
                if (val) setBusinessType(val);
              }}
            >
              <SelectTrigger id="company-constitution">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {BUSINESS_CONSTITUTIONS.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            {businessType === "others" && (
              <Input
                id="company-constitution-other"
                disabled={!bundle.canManage}
                value={constitutionOther}
                onChange={(e) => setConstitutionOther(e.target.value)}
                placeholder="Specify constitution (e.g. Trust, Society)"
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-gst-reg">GST registration type</Label>
            <Select
              disabled={!bundle.canManage}
              value={gstRegistrationType}
              onValueChange={(val) => {
                if (val) setGstRegistrationType(val);
              }}
            >
              <SelectTrigger id="company-gst-reg">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {GST_REG_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="company-number-format">Number format</Label>
            <Select
              disabled={!bundle.canManage}
              value={numberFormat}
              onValueChange={(val) => {
                if (val === "indian" || val === "international") {
                  setNumberFormat(val);
                }
              }}
            >
              <SelectTrigger id="company-number-format">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="indian">
                  Indian Lakhs / Crores (12,34,567.00)
                </SelectItem>
                <SelectItem value="international">
                  International Millions (1,234,567.00)
                </SelectItem>
              </SelectPopup>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="company-multi-godown" className="cursor-pointer">
                Multi-godown inventory tracking
              </Label>
              <span className="text-xs text-muted-foreground">
                Require explicit warehouse selection across invoices and stock
                moves.
              </span>
            </div>
            <Switch
              id="company-multi-godown"
              disabled={!bundle.canManage}
              checked={multiGodownEnabled}
              onCheckedChange={setMultiGodownEnabled}
            />
          </div>
        </div>

        <CopyReadonlyField
          hint="Share this ID with support when requesting help."
          label="Company ID"
          value={bundle.company.id}
        />

        {bundle.canManage && (
          <div className="flex justify-end pt-2">
            <Button
              className="h-9"
              data-primary-cta
              disabled={isPending}
              size="sm"
              type="submit"
              loading={isPending}
            >
              Save business profile
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}

export function NumberingSettingsPanel({
  bundle,
}: {
  bundle: SettingsBundleData;
}) {
  const [isPending, startTransition] = useTransition();
  const [salesPrefix, setSalesPrefix] = React.useState(
    bundle.numbering.salesPrefix,
  );
  const [purchasePrefix, setPurchasePrefix] = React.useState(
    bundle.numbering.purchasePrefix,
  );
  const [paymentPrefix, setPaymentPrefix] = React.useState(
    bundle.numbering.paymentPrefix,
  );
  const [receiptPrefix, setReceiptPrefix] = React.useState(
    bundle.numbering.receiptPrefix,
  );
  const [status, setStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    startTransition(async () => {
      const res = await updateNumberingRulesAction({
        salesPrefix,
        purchasePrefix,
        paymentPrefix,
        receiptPrefix,
      });
      if (!res.ok) {
        setStatus({ type: "err", text: res.error });
        return;
      }
      setStatus({ type: "ok", text: "Numbering rules updated." });
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-(--p-shadow-container)"
    >
      <h2 className="text-section text-foreground">Invoice numbering series</h2>
      <p className="text-xs text-muted-foreground">
        Set prefixes and sequence formats for your sales, purchases, payments,
        and receipts.
      </p>
      {status && (
        <Alert variant={status.type === "err" ? "error" : "default"}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sales-prefix">Sales prefix</Label>
          <Input
            id="sales-prefix"
            value={salesPrefix}
            onChange={(e) => setSalesPrefix(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchases-prefix">Purchase prefix</Label>
          <Input
            id="purchases-prefix"
            value={purchasePrefix}
            onChange={(e) => setPurchasePrefix(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payments-prefix">Payment prefix</Label>
          <Input
            id="payments-prefix"
            value={paymentPrefix}
            onChange={(e) => setPaymentPrefix(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="receipts-prefix">Receipt prefix</Label>
          <Input
            id="receipts-prefix"
            value={receiptPrefix}
            onChange={(e) => setReceiptPrefix(e.target.value)}
          />
        </div>
      </div>
      {bundle.canManage && (
        <div className="flex justify-end pt-2">
          <Button
            className="h-9"
            data-primary-cta
            disabled={isPending}
            size="sm"
            type="submit"
            loading={isPending}
          >
            Save numbering rules
          </Button>
        </div>
      )}
    </form>
  );
}

const NEGATIVE_STOCK_LABELS: Record<NegativeStockPolicy, string> = {
  warn: "Warn & confirm before posting",
  block: "Block negative stock",
  allow: "Allow silently",
};

export function NegativeStockSettingsPanel({
  initialPolicy,
  canManage,
}: {
  initialPolicy: NegativeStockPolicy;
  canManage: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [policy, setPolicy] =
    React.useState<NegativeStockPolicy>(initialPolicy);
  const [status, setStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const handleSave = (next: NegativeStockPolicy) => {
    setPolicy(next);
    setStatus(null);
    startTransition(async () => {
      const res = await setNegativeStockAction(next);
      if (!res.ok) {
        setStatus({ type: "err", text: res.error });
        return;
      }
      setPolicy(res.data.negativeStock);
      setStatus({ type: "ok", text: "Negative stock policy updated." });
    });
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-(--p-shadow-container)">
      <div>
        <h2 className="text-section text-foreground">Negative stock policy</h2>
        <p className="text-xs text-muted-foreground">
          Control how sales and stock transfers behave when issued quantity
          exceeds available stock.
        </p>
      </div>
      {status && (
        <Alert variant={status.type === "err" ? "error" : "default"}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label htmlFor="settings-negative-stock" className="text-sm">
          When stock goes below zero
        </Label>
        <Select
          disabled={!canManage || isPending}
          value={policy}
          onValueChange={(value) => {
            if (value === "warn" || value === "block" || value === "allow") {
              handleSave(value);
            }
          }}
        >
          <SelectTrigger id="settings-negative-stock" size="sm">
            <SelectValue>{NEGATIVE_STOCK_LABELS[policy]}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value="warn">{NEGATIVE_STOCK_LABELS.warn}</SelectItem>
            <SelectItem value="block">{NEGATIVE_STOCK_LABELS.block}</SelectItem>
            <SelectItem value="allow">{NEGATIVE_STOCK_LABELS.allow}</SelectItem>
          </SelectPopup>
        </Select>
      </div>
    </section>
  );
}

export function BooksHealthPanel({
  initialReport,
  canManage,
}: {
  initialReport: BooksHealthReport;
  canManage: boolean;
}) {
  const [report, setReport] = React.useState<BooksHealthReport>(initialReport);
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const handleVerify = () => {
    setStatus(null);
    startTransition(async () => {
      const res = await getBooksHealthAction();
      if (!res.ok) {
        setStatus({ type: "err", text: res.error });
        return;
      }
      setReport(res.data);
      setStatus({
        type: res.data.healthy ? "ok" : "err",
        text: res.data.healthy
          ? "Ledger debits, credits, projections, and voucher numbers are 100% balanced."
          : "Discrepancy detected. Run Reconcile Projections to rebuild cached account balances.",
      });
    });
  };

  const handleReconcile = () => {
    setStatus(null);
    startTransition(async () => {
      const res = await reconcileBooksAction();
      if (!res.ok) {
        setStatus({ type: "err", text: res.error });
        return;
      }
      setReport(res.data.report);
      setStatus({
        type: "ok",
        text: `Rebuilt ${res.data.updatedAccounts} account projections from immutable voucher lines.`,
      });
    });
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-section text-foreground">
            Books health &amp; ledger integrity
          </h2>
          <p className="text-xs text-muted-foreground">
            Double-entry check comparing posted voucher lines against
            materialized account balances.
          </p>
        </div>
        <Badge variant={report.healthy ? "success-light" : "warning-light"}>
          {report.healthy ? "Books balanced" : "Mismatch detected"}
        </Badge>
      </div>

      {status && (
        <Alert variant={status.type === "err" ? "error" : "default"}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 rounded-lg border border-border p-3 text-xs sm:grid-cols-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">Posted vouchers</span>
          <span className="font-semibold tabular-nums text-foreground">
            {report.postedVoucherCount}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">Total Debits</span>
          <span className="font-semibold tabular-nums text-foreground">
            ₹{report.totalDebit}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">Total Credits</span>
          <span className="font-semibold tabular-nums text-foreground">
            ₹{report.totalCredit}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">
            Opening drift / Projection drifts
          </span>
          <span className="font-semibold tabular-nums text-foreground">
            ₹{report.openingImbalance} / {report.projectionDrifts.length}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isPending}
          onClick={handleVerify}
        >
          Verify now
        </Button>
        {canManage && !report.healthy && report.projectionDrifts.length > 0 && (
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={handleReconcile}
            loading={isPending}
          >
            Reconcile projections
          </Button>
        )}
      </div>
    </section>
  );
}

export function TemplateSettingsPanel({
  bundle,
}: {
  bundle: SettingsBundleData;
}) {
  const [isPending, startTransition] = useTransition();
  const style = bundle.company.defaultDocumentStyle;
  const [documentTitle, setDocumentTitle] = React.useState(
    style?.documentTitle || "Tax Invoice",
  );
  const [showBankDetails, setShowBankDetails] = React.useState(
    style?.showBankDetails ?? true,
  );
  const [showPaymentQr, setShowPaymentQr] = React.useState(
    style?.showPaymentQr ?? true,
  );
  const [defaultTerms, setDefaultTerms] = React.useState(
    bundle.company.defaultTerms ?? "",
  );
  const [status, setStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    startTransition(async () => {
      const res = await updateTemplateSettingsAction({
        documentTitle,
        showBankDetails,
        showPaymentQr,
        defaultTerms,
      });
      if (!res.ok) {
        setStatus({ type: "err", text: res.error });
        return;
      }
      setStatus({ type: "ok", text: "Template preferences saved." });
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 rounded-xl bg-card p-5 shadow-(--p-shadow-container)"
    >
      <h2 className="text-section text-foreground">Print &amp; PDF template</h2>
      {status && (
        <Alert variant={status.type === "err" ? "error" : "default"}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="doc-title">Document title</Label>
          <Input
            id="doc-title"
            value={documentTitle}
            onChange={(e) => setDocumentTitle(e.target.value)}
          />
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <div className="text-sm font-medium">Show bank details</div>
            <div className="text-xs text-muted-foreground">
              Print bank account number and IFSC code at the bottom of bills.
            </div>
          </div>
          <Switch
            checked={showBankDetails}
            onCheckedChange={setShowBankDetails}
          />
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <div className="text-sm font-medium">Show payment QR code</div>
            <div className="text-xs text-muted-foreground">
              Display dynamic UPI QR code on printed sales bills for quick scan.
            </div>
          </div>
          <Switch checked={showPaymentQr} onCheckedChange={setShowPaymentQr} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="terms-notes">Terms and conditions</Label>
          <Textarea
            id="terms-notes"
            value={defaultTerms}
            onChange={(e) => setDefaultTerms(e.target.value)}
            rows={3}
            placeholder="Enter standard payment terms printed on your invoices"
          />
        </div>
      </div>
      {bundle.canManage && (
        <div className="flex justify-end pt-2">
          <Button
            className="h-9"
            data-primary-cta
            disabled={isPending}
            size="sm"
            type="submit"
            loading={isPending}
          >
            Save template settings
          </Button>
        </div>
      )}
    </form>
  );
}

export function TeamSettingsPanel({
  bundle,
  initialSecurity,
  initialSessions = [],
}: {
  bundle: SettingsBundleData;
  initialSecurity?: SecuritySettingsData | null;
  initialSessions?: ActiveSessionRow[];
}) {
  const [isPending, startTransition] = useTransition();
  const [members, setMembers] = React.useState(bundle.members);
  const [sessions, setSessions] =
    React.useState<ActiveSessionRow[]>(initialSessions);
  const [teamStatus, setTeamStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<
    "admin" | "accountant" | "staff" | "viewer"
  >("accountant");
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [inviteList, setInviteList] = React.useState<
    Array<{
      id: string;
      email: string;
      role: string;
      isExternalAccountant: boolean;
      expiresAt: string;
      acceptedAt: string | null;
      revokedAt: string | null;
      devAcceptPath?: string;
    }>
  >([]);

  React.useEffect(() => {
    let active = true;
    fetch("/api/invitations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.ok && Array.isArray(json.invitations)) {
          setInviteList(json.invitations);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || inviteBusy) return;
    setTeamStatus(null);
    setInviteBusy(true);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
          isExternalAccountant: inviteRole === "accountant",
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        invitation?: (typeof inviteList)[number];
        devAcceptPath?: string;
      };
      if (!res.ok || !json.ok || !json.invitation) {
        setTeamStatus({
          type: "err",
          text: json.error ?? "Failed to send invitation.",
        });
        return;
      }
      const created = {
        ...json.invitation,
        devAcceptPath: json.devAcceptPath,
      };
      setInviteList((prev) => [
        created,
        ...prev.filter((i) => i.email !== created.email || i.acceptedAt),
      ]);
      setInviteEmail("");
      setTeamStatus({
        type: "ok",
        text: `Invitation sent to ${created.email}.`,
      });
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    setTeamStatus(null);
    const res = await fetch(`/api/invitations?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setInviteList((prev) =>
        prev.map((inv) =>
          inv.id === id ? { ...inv, revokedAt: new Date().toISOString() } : inv,
        ),
      );
      setTeamStatus({ type: "ok", text: "Invitation revoked." });
    }
  };
  const [sessionStatus, setSessionStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [makerCheckerEnabled, setMakerCheckerEnabled] = React.useState(
    initialSecurity?.makerCheckerEnabled ?? false,
  );
  const [approvalThreshold, setApprovalThreshold] = React.useState(
    initialSecurity?.approvalThreshold ?? "100000.00",
  );
  const [policyStatus, setPolicyStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [totpEnabled, setTotpEnabled] = React.useState(
    initialSecurity?.totpEnabled ?? false,
  );
  const [enrollData, setEnrollData] = React.useState<{
    secret: string;
    qrDataUrl: string;
  } | null>(null);
  const [totpCode, setTotpCode] = React.useState("");
  const [backupCodes, setBackupCodes] = React.useState<string[] | null>(null);
  const [totpStatus, setTotpStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const canManageTeam = initialSecurity?.canManageTeam ?? false;

  const handleRoleChange = (
    membershipId: string,
    role: "admin" | "staff" | "ca_auditor" | "viewer",
  ) => {
    setTeamStatus(null);
    startTransition(async () => {
      const res = await updateMemberRoleAction({ membershipId, role });
      if (!res.ok) {
        setTeamStatus({ type: "err", text: res.error });
        return;
      }
      setMembers((prev) =>
        prev.map((m) =>
          m.id === membershipId ? { ...m, role: res.data.role } : m,
        ),
      );
      setTeamStatus({
        type: "ok",
        text: "Member role updated and recorded in audit log.",
      });
    });
  };

  const handleRevokeSession = (sessionId: string) => {
    setSessionStatus(null);
    startTransition(async () => {
      const res = await revokeSessionAction(sessionId);
      if (!res.ok) {
        setSessionStatus({ type: "err", text: res.error });
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSessionStatus({
        type: "ok",
        text: "Device session signed out and logged.",
      });
    });
  };

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyStatus(null);
    startTransition(async () => {
      const res = await saveSecurityPolicyAction({
        makerCheckerEnabled,
        approvalThreshold,
      });
      if (!res.ok) {
        setPolicyStatus({ type: "err", text: res.error });
        return;
      }
      setMakerCheckerEnabled(res.data.makerCheckerEnabled);
      setApprovalThreshold(res.data.approvalThreshold);
      setPolicyStatus({
        type: "ok",
        text: "Maker-checker approval policy saved.",
      });
    });
  };

  const handleStartTotp = () => {
    setTotpStatus(null);
    setBackupCodes(null);
    startTransition(async () => {
      const res = await enrollTotpAction();
      if (!res.ok) {
        setTotpStatus({ type: "err", text: res.error });
        return;
      }
      setEnrollData({ secret: res.data.secret, qrDataUrl: res.data.qrDataUrl });
      setTotpCode("");
    });
  };

  const handleVerifyTotp = (e: React.FormEvent) => {
    e.preventDefault();
    setTotpStatus(null);
    startTransition(async () => {
      const res = await verifyAndEnableTotpAction(totpCode);
      if (!res.ok) {
        setTotpStatus({ type: "err", text: res.error });
        return;
      }
      setTotpEnabled(true);
      setEnrollData(null);
      setBackupCodes(res.data.backupCodes);
      setTotpStatus({
        type: "ok",
        text: "Two-factor authentication is enabled. Store your one-time backup codes safely.",
      });
    });
  };

  const handleDisableTotp = () => {
    setTotpStatus(null);
    startTransition(async () => {
      const res = await disableTotpAction();
      if (!res.ok) {
        setTotpStatus({ type: "err", text: res.error });
        return;
      }
      setTotpEnabled(false);
      setEnrollData(null);
      setBackupCodes(null);
      setTotpStatus({
        type: "ok",
        text: "Two-factor authentication turned off.",
      });
    });
  };

  const columns = useMemo<
    ColumnDef<
      DataGridFeatures,
      SettingsBundleData["members"][number],
      unknown
    >[]
  >(
    () => [
      {
        accessorFn: (member) => member.name || "Team Member",
        id: "name",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Name" />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.name || "Team Member"}
          </span>
        ),
      },
      {
        accessorKey: "email",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Email" />
        ),
      },
      {
        accessorKey: "role",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Role" />
        ),
        cell: ({ row }) => {
          const member = row.original;
          if (!canManageTeam || member.role === "owner") {
            return <span className="capitalize">{member.role}</span>;
          }
          return (
            <Select
              disabled={isPending}
              value={
                member.role === "admin" ||
                member.role === "staff" ||
                member.role === "ca_auditor" ||
                member.role === "viewer"
                  ? member.role
                  : "staff"
              }
              onValueChange={(val) => {
                if (
                  val === "admin" ||
                  val === "staff" ||
                  val === "ca_auditor" ||
                  val === "viewer"
                ) {
                  handleRoleChange(member.id, val);
                }
              }}
            >
              <SelectTrigger aria-label={`Role for ${member.email}`} size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="admin">Accountant / Admin</SelectItem>
                <SelectItem value="staff">Staff / Clerk</SelectItem>
                <SelectItem value="ca_auditor">
                  External CA (Read-Only)
                </SelectItem>
                <SelectItem value="viewer">Viewer (Read-only)</SelectItem>
              </SelectPopup>
            </Select>
          );
        },
      },
      {
        accessorKey: "isActive",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? "success-light" : "outline"}>
            {row.original.isActive ? "Active" : "Inactive"}
          </Badge>
        ),
      },
    ],
    [canManageTeam, isPending],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: members,
    columns,
    getRowId: (member) => member.id,
  });

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-5 rounded-xl bg-card p-5 shadow-container">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-section text-foreground">Team members</h2>
            <p className="text-xs text-muted-foreground">
              Manage members and access roles for{" "}
              {bundle.company.tradeName || bundle.company.legalName}.
            </p>
          </div>
          <Badge variant="outline">
            {members.length} {members.length === 1 ? "member" : "members"}
          </Badge>
        </div>
        {teamStatus && (
          <Alert variant={teamStatus.type === "err" ? "error" : "default"}>
            <AlertDescription>{teamStatus.text}</AlertDescription>
          </Alert>
        )}
        <div className="overflow-hidden rounded-md border">
          <DataGrid
            table={table}
            recordCount={members.length}
            emptyMessage="No team members are configured."
            tableLayout={{
              ...RECORD_TABLE_LAYOUT,
              columnsResizable: true,
              columnsVisibility: false,
            }}
          >
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGridContainer>
            <div className="border-t border-border px-3.5">
              <DataGridPagination />
            </div>
          </DataGrid>
        </div>
      </section>

      {canManageTeam && (
        <section className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container">
          <div>
            <h2 className="text-section text-foreground">
              Invite team members &amp; external CA
            </h2>
            <p className="text-xs text-muted-foreground">
              Send a 7-day invitation link. External CA / Accountant seats do
              not count against your employee seat limit.
            </p>
          </div>
          <form
            onSubmit={handleSendInvite}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="invite-email" className="text-xs">
                Work or CA email
              </Label>
              <Input
                id="invite-email"
                type="email"
                required
                placeholder="ca@firm.in"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="flex w-full flex-col gap-1.5 sm:w-56">
              <Label htmlFor="invite-role" className="text-xs">
                Access role
              </Label>
              <Select
                value={inviteRole}
                onValueChange={(val) => {
                  if (
                    val === "admin" ||
                    val === "accountant" ||
                    val === "staff" ||
                    val === "viewer"
                  ) {
                    setInviteRole(val);
                  }
                }}
              >
                <SelectTrigger id="invite-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="accountant">
                    External CA / Accountant (Free)
                  </SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="staff">Staff / Billing</SelectItem>
                  <SelectItem value="viewer">Viewer (Read-only)</SelectItem>
                </SelectPopup>
              </Select>
            </div>
            <Button
              type="submit"
              disabled={inviteBusy || !inviteEmail.trim()}
              loading={inviteBusy}
            >
              Send invite
            </Button>
          </form>

          {inviteList.length > 0 && (
            <div className="flex flex-col divide-y divide-border rounded-md border border-border">
              {inviteList.slice(0, 10).map((inv) => {
                const statusLabel = inv.acceptedAt
                  ? "Accepted"
                  : inv.revokedAt
                    ? "Revoked"
                    : "Pending";
                return (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-foreground">
                        {inv.email}
                      </span>
                      <span className="text-muted-foreground capitalize">
                        {inv.isExternalAccountant
                          ? "External CA (Free seat)"
                          : inv.role}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {inv.devAcceptPath &&
                        !inv.acceptedAt &&
                        !inv.revokedAt && (
                          <code className="rounded bg-muted px-1.5 py-0.5 text-2xs">
                            {inv.devAcceptPath}
                          </code>
                        )}
                      <Badge
                        variant={
                          inv.acceptedAt
                            ? "success-light"
                            : inv.revokedAt
                              ? "outline"
                              : "info-light"
                        }
                        size="xs"
                      >
                        {statusLabel}
                      </Badge>
                      {!inv.acceptedAt && !inv.revokedAt && (
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() => void handleRevokeInvite(inv.id)}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container">
        <div>
          <h2 className="text-section text-foreground">
            Role permission matrix
          </h2>
          <p className="text-xs text-muted-foreground">
            Server-side RBAC enforced on every voucher post, reversal, statutory
            filing export, and setting change.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {ROLE_MATRIX.map((r) => (
            <div
              key={r.role}
              className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">{r.label}</span>
                <Badge variant="secondary" size="xs">
                  {r.permissions.length} perms
                </Badge>
              </div>
              <p className="text-muted-foreground">{r.description}</p>
            </div>
          ))}
        </div>
      </section>

      <form
        onSubmit={handleSavePolicy}
        className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container"
      >
        <div>
          <h2 className="text-section text-foreground">
            Maker-checker high-value control
          </h2>
          <p className="text-xs text-muted-foreground">
            Require owner or senior sign-off when staff draft/post vouchers
            above a monetary limit.
          </p>
        </div>
        {policyStatus && (
          <Alert variant={policyStatus.type === "err" ? "error" : "default"}>
            <AlertDescription>{policyStatus.text}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <div className="text-sm font-medium">
              Require approval above threshold
            </div>
            <div className="text-xs text-muted-foreground">
              Entries exceeding this value route cleanly for maker-checker
              review.
            </div>
          </div>
          <Switch
            disabled={!canManageTeam || isPending}
            checked={makerCheckerEnabled}
            onCheckedChange={setMakerCheckerEnabled}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:max-w-xs">
          <Label htmlFor="maker-threshold">Approval threshold (INR)</Label>
          <Input
            id="maker-threshold"
            disabled={!canManageTeam || isPending}
            inputMode="decimal"
            value={approvalThreshold}
            onChange={(e) => setApprovalThreshold(e.target.value)}
          />
        </div>
        {canManageTeam && (
          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              disabled={isPending}
              loading={isPending}
            >
              Save control policy
            </Button>
          </div>
        )}
      </form>

      <section className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-section text-foreground">
              Two-factor authentication (TOTP)
            </h2>
            <p className="text-xs text-muted-foreground">
              Zero-cost RFC 6238 authenticator app protection (Google
              Authenticator, 1Password, Authy).
            </p>
          </div>
          <Badge variant={totpEnabled ? "success-light" : "outline"}>
            {totpEnabled ? "Enabled" : "Not configured"}
          </Badge>
        </div>

        {totpStatus && (
          <Alert variant={totpStatus.type === "err" ? "error" : "default"}>
            <AlertDescription>{totpStatus.text}</AlertDescription>
          </Alert>
        )}

        {!totpEnabled && !enrollData && (
          <div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isPending}
              onClick={handleStartTotp}
            >
              Set up authenticator app
            </Button>
          </div>
        )}

        {enrollData && (
          <form
            onSubmit={handleVerifyTotp}
            className="flex flex-col gap-3 rounded-lg border border-border p-4"
          >
            <div className="flex flex-wrap items-center gap-4">
              <Image
                src={enrollData.qrDataUrl}
                alt="Scan QR in authenticator app"
                width={144}
                height={144}
                unoptimized
                className="size-36 rounded-md border border-border bg-card p-1"
              />
              <div className="flex flex-col gap-2 text-xs">
                <p className="font-medium text-foreground">
                  Scan this QR code or enter manual key:
                </p>
                <p className="font-semibold tracking-wider text-foreground">
                  {enrollData.secret}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    aria-label="6-digit authenticator code"
                    placeholder="123456"
                    maxLength={6}
                    inputMode="numeric"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    className="w-32"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPending || totpCode.trim().length !== 6}
                  >
                    Verify &amp; enable
                  </Button>
                </div>
              </div>
            </div>
          </form>
        )}

        {backupCodes && backupCodes.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <span className="font-medium text-foreground">
              Save these single-use backup codes:
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {backupCodes.map((code) => (
                <span
                  key={code}
                  className="tabular-nums font-medium text-foreground"
                >
                  {code}
                </span>
              ))}
            </div>
          </div>
        )}

        {totpEnabled && (
          <div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isPending}
              onClick={handleDisableTotp}
            >
              Turn off 2FA
            </Button>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-section text-foreground">
              Active login sessions
            </h2>
            <p className="text-xs text-muted-foreground">
              Review signed-in devices for your account and revoke stale
              sessions.
            </p>
          </div>
          <Badge variant="outline">{sessions.length} active</Badge>
        </div>
        {sessionStatus && (
          <Alert variant={sessionStatus.type === "err" ? "error" : "default"}>
            <AlertDescription>{sessionStatus.text}</AlertDescription>
          </Alert>
        )}
        {sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No active database sessions recorded.
          </p>
        ) : (
          <ul className="flex flex-col gap-2 text-xs">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-foreground">
                    {s.userAgent || "Browser session"}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    IP: {s.ipAddress || "local"} · Expires{" "}
                    {s.expiresAt.slice(0, 10)}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => handleRevokeSession(s.id)}
                >
                  Revoke session
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function BackupSettingsPanel({
  bundle,
}: {
  bundle: SettingsBundleData;
}) {
  const [isPending, startTransition] = useTransition();
  const [customDomain, setCustomDomain] = React.useState(
    bundle.company.customDomain ?? "",
  );
  const [verifyToken, setVerifyToken] = React.useState(
    bundle.company.domainVerifyToken,
  );
  const [domainVerifiedAt, setDomainVerifiedAt] = React.useState(
    bundle.company.domainVerifiedAt,
  );
  const [domainStatus, setDomainStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [notice, setNotice] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [dpdpNotice, setDpdpNotice] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [deleteReason, setDeleteReason] = React.useState("");
  const [confirmName, setConfirmName] = React.useState("");
  const [purgeAfter, setPurgeAfter] = React.useState(bundle.company.purgeAfter);
  const displayCompanyName =
    bundle.company.tradeName || bundle.company.legalName;

  const handleDownloadBackup = () => {
    setNotice(null);
    startTransition(async () => {
      const res = await exportCompanyDataBundleAction();
      if (!res.ok) {
        setNotice({ type: "err", text: res.error });
        return;
      }
      const blob = new Blob([res.data.json], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = res.data.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice({
        type: "ok",
        text: `Downloaded ${res.data.filename} (${Math.max(1, Math.round(res.data.json.length / 1024))} KB). Export logged in Activity.`,
      });
    });
  };

  const handleSaveDomain = (e: React.FormEvent) => {
    e.preventDefault();
    setDomainStatus(null);
    startTransition(async () => {
      const res = await saveCustomDomainAction(customDomain);
      if (!res.ok) {
        setDomainStatus({ type: "err", text: res.error });
        return;
      }
      setCustomDomain(res.data.customDomain ?? "");
      setVerifyToken(res.data.token);
      setDomainVerifiedAt(null);
      setDomainStatus({
        type: "ok",
        text: res.data.customDomain
          ? `Saved ${res.data.customDomain}. Add the TXT record below and click Verify DNS.`
          : "Custom domain cleared.",
      });
    });
  };

  const handleVerifyDns = () => {
    setDomainStatus(null);
    startTransition(async () => {
      const res = await verifyCustomDomainDnsAction();
      if (!res.ok) {
        setDomainStatus({ type: "err", text: res.error });
        return;
      }
      if (res.data.verified) {
        setDomainVerifiedAt(new Date().toISOString());
        setDomainStatus({ type: "ok", text: res.data.message });
      } else {
        setDomainStatus({ type: "err", text: res.data.message });
      }
    });
  };

  const handleScheduleDeletion = () => {
    setDpdpNotice(null);
    startTransition(async () => {
      const res = await scheduleCompanyDeletionAction({
        confirmName,
        reason: deleteReason,
      });
      if (!res.ok) {
        setDpdpNotice({ type: "err", text: res.error });
        return;
      }
      setDeleteReason("");
      setConfirmName("");
      setPurgeAfter(res.data.purgeAfter);
      setDpdpNotice({
        type: "ok",
        text: `Deletion scheduled with a 30-day grace window until ${res.data.purgeAfter.slice(0, 10)}. You can restore anytime before then.`,
      });
    });
  };

  const handleCancelDeletion = () => {
    setDpdpNotice(null);
    startTransition(async () => {
      const res = await cancelCompanyDeletionAction();
      if (!res.ok) {
        setDpdpNotice({ type: "err", text: res.error });
        return;
      }
      setPurgeAfter(null);
      setDpdpNotice({
        type: "ok",
        text: "Scheduled company deletion cancelled. Your company remains active.",
      });
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-5 rounded-xl bg-card p-5 shadow-container">
        <h2 className="text-section text-foreground">
          Backup &amp; data export
        </h2>
        <p className="text-xs text-muted-foreground">
          Download a complete portable JSON archive of your company profile,
          accounts, parties, stock items, and vouchers at any time.
        </p>
        {notice && (
          <Alert variant={notice.type === "err" ? "error" : "default"}>
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <div className="text-sm font-medium">On-demand company archive</div>
            <div className="text-xs text-muted-foreground">
              Generates a fresh snapshot from PostgreSQL with an audit log
              entry.
            </div>
          </div>
          <Badge variant="success-light" size="xs">
            Ready
          </Badge>
        </div>
        <div className="flex justify-end pt-2">
          <Button
            type="button"
            className="h-9"
            data-primary-cta
            disabled={isPending}
            onClick={handleDownloadBackup}
            size="sm"
            loading={isPending}
          >
            <DownloadIcon aria-hidden className="mr-1.5 size-4" />
            Download backup archive
          </Button>
        </div>
      </section>

      <form
        onSubmit={handleSaveDomain}
        className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-container"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-section text-foreground">Custom domain</h2>
          <Badge variant={domainVerifiedAt ? "success-light" : "outline"}>
            {domainVerifiedAt
              ? "DNS Verified"
              : verifyToken
                ? "Pending TXT"
                : "Not configured"}
          </Badge>
        </div>
        {domainStatus && (
          <Alert variant={domainStatus.type === "err" ? "error" : "default"}>
            <AlertDescription>{domainStatus.text}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="custom-domain">
            Customer portal &amp; invoice link domain
          </Label>
          <Input
            id="custom-domain"
            value={customDomain}
            disabled={!bundle.canManage}
            onChange={(e) => setCustomDomain(e.target.value)}
            placeholder="books.yourcompany.in"
          />
        </div>
        {verifyToken && customDomain && (
          <CopyReadonlyField
            hint={`Create a TXT record on _indisoftpro.${customDomain} with this value.`}
            label="DNS TXT verification value"
            value={verifyToken}
          />
        )}
        {bundle.canManage && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {verifyToken && customDomain && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isPending}
                onClick={handleVerifyDns}
              >
                Verify DNS
              </Button>
            )}
            <Button disabled={isPending} size="sm" type="submit">
              Save domain
            </Button>
          </div>
        )}
      </form>

      <section className="flex flex-col gap-3 rounded-xl bg-destructive/5 p-5 shadow-container">
        <div className="flex items-center gap-2 text-destructive">
          <TriangleAlertIcon aria-hidden className="size-5" />
          <h2 className="text-sm font-semibold">
            DPDP Data Rights &amp; Danger Zone
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Download a portable JSON bundle of company accounts, stock items, and
          vouchers (DPDP Act right to portability) or schedule company deletion
          with a 30-day recovery grace period.
        </p>
        {dpdpNotice && (
          <Alert variant={dpdpNotice.type === "err" ? "error" : "default"}>
            <AlertDescription>{dpdpNotice.text}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={isPending}
            onClick={handleDownloadBackup}
          >
            Export company JSON bundle
          </Button>
        </div>
        {bundle.canManage &&
          (purgeAfter ? (
            <div className="flex flex-col gap-2 pt-2 border-t border-border/60">
              <Alert variant="warning">
                <AlertDescription>
                  Scheduled for permanent purge after{" "}
                  <strong>{purgeAfter.slice(0, 10)}</strong> (30-day grace
                  period).
                </AlertDescription>
              </Alert>
              <div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isPending}
                  onClick={handleCancelDeletion}
                >
                  Cancel scheduled deletion
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 pt-2 border-t border-border/60">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Type company name to confirm deletion"
                  placeholder={`Type "${displayCompanyName}" to confirm`}
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  className="max-w-xs"
                />
                <Input
                  aria-label="Erasure request reason"
                  placeholder="Reason (optional)"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  className="max-w-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="primary" tone="critical"
                  disabled={isPending || !confirmName.trim()}
                  onClick={handleScheduleDeletion}
                >
                  Schedule delete (30-day grace)
                </Button>
              </div>
            </div>
          ))}
      </section>
    </div>
  );
}

export function ProcurementSettingsPanel({
  initial,
  canManage,
}: {
  initial: ProcurementSettings;
  canManage: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [poApprovalEnabled, setPoApprovalEnabled] = React.useState(
    initial.poApprovalEnabled,
  );
  const [poApprovalThreshold, setPoApprovalThreshold] = React.useState(
    initial.poApprovalThreshold,
  );
  const [grnAccrualEnabled, setGrnAccrualEnabled] = React.useState(
    initial.grnAccrualEnabled,
  );
  const [qtyTol, setQtyTol] = React.useState(
    initial.threeWayMatchQtyTolerancePct,
  );
  const [rateTol, setRateTol] = React.useState(
    initial.threeWayMatchRateTolerancePct,
  );
  const [notice, setNotice] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const handleSave = () => {
    setNotice(null);
    startTransition(async () => {
      const res = await updateProcurementSettingsAction({
        poApprovalEnabled,
        poApprovalThreshold,
        grnAccrualEnabled,
        threeWayMatchQtyTolerancePct: qtyTol,
        threeWayMatchRateTolerancePct: rateTol,
      });
      if (!res.ok) {
        setNotice({ type: "err", text: res.error });
        return;
      }
      setNotice({
        type: "ok",
        text: "Saved PO approval, GRN accrual, and 3-way match rules.",
      });
    });
  };

  return (
    <section className="flex flex-col gap-5 rounded-xl bg-card p-5 shadow-container">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-section text-foreground">
            Procurement, GRN &amp; 3-way match rules
          </h2>
          <p className="text-xs text-muted-foreground">
            Control purchase order approval thresholds, Goods Received Not
            Invoiced (GRNI) accrual, and bill tolerance limits.
          </p>
        </div>
        <Badge variant="outline">PO / GRN</Badge>
      </div>

      {notice && (
        <Alert variant={notice.type === "err" ? "error" : "default"}>
          <AlertDescription>{notice.text}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
          <div>
            <div className="text-sm font-medium">Require PO approval</div>
            <div className="text-xs text-muted-foreground">
              Orders at or above the threshold below enter Pending approval
              before receiving goods.
            </div>
          </div>
          <Switch
            checked={poApprovalEnabled}
            onCheckedChange={setPoApprovalEnabled}
            disabled={!canManage}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="proc-po-threshold" className="text-xs font-medium">
            PO approval threshold (₹)
          </Label>
          <Input
            id="proc-po-threshold"
            value={poApprovalThreshold}
            onChange={(e) => setPoApprovalThreshold(e.target.value)}
            disabled={!canManage || !poApprovalEnabled}
          />
        </div>

        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <div className="text-sm font-medium">GRN accrual (GRNI)</div>
            <div className="text-xs text-muted-foreground">
              Credit GRN Accrual ledger on receipt and clear it when Purchase
              Bill posts.
            </div>
          </div>
          <Switch
            checked={grnAccrualEnabled}
            onCheckedChange={setGrnAccrualEnabled}
            disabled={!canManage}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="proc-qty-tol" className="text-xs font-medium">
            3-way qty tolerance (%)
          </Label>
          <Input
            id="proc-qty-tol"
            value={qtyTol}
            onChange={(e) => setQtyTol(e.target.value)}
            disabled={!canManage}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="proc-rate-tol" className="text-xs font-medium">
            3-way rate tolerance (%)
          </Label>
          <Input
            id="proc-rate-tol"
            value={rateTol}
            onChange={(e) => setRateTol(e.target.value)}
            disabled={!canManage}
          />
        </div>
      </div>

      {canManage && (
        <div className="flex justify-end">
          <Button size="sm" onClick={handleSave} disabled={isPending}>
            Save procurement rules
          </Button>
        </div>
      )}
    </section>
  );
}
