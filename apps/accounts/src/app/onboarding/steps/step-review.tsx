"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
} from "@indisoftpro/ui/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectItem,
} from "@indisoftpro/ui/components/ui/select";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  CheckCircle2Icon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { DatePicker } from "@/components/ui/date-picker";
import { StateSelect } from "@/components/ui/state-select";
import { validateGstin, derivePanFromGstin } from "@indisoftpro/tax";

export interface CompanyDetailsData {
  legalName: string;
  tradeName?: string;
  businessType?: string;
  address?: string;
  stateCode?: string;
  gstin?: string;
  pan?: string;
  email?: string;
  phone?: string;
  fyStart: string;
  booksBeginDate: string;
  currency: string;
  numberFormat: "indian" | "international";
  fromTallyFields?: Record<string, boolean>;
}

export interface StepReviewProps {
  data: CompanyDetailsData;
  onChange: (data: Partial<CompanyDetailsData>) => void;
  onBack: () => void;
  onContinue: () => void;
}

const BUSINESS_TYPES = [
  { value: "pvt_ltd", label: "Private Limited Company (Pvt Ltd)" },
  { value: "sole_proprietorship", label: "Sole Proprietorship" },
  { value: "partnership", label: "Partnership Firm" },
  { value: "llp", label: "Limited Liability Partnership (LLP)" },
  { value: "public_ltd", label: "Public Limited Company" },
  { value: "huf", label: "Hindu Undivided Family (HUF)" },
  { value: "trust", label: "Trust / Society / NGO" },
  { value: "other", label: "Other" },
];

export function StepReview({
  data,
  onChange,
  onBack,
  onContinue,
}: StepReviewProps) {
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const legalNameInputRef = React.useRef<HTMLInputElement>(null);

  // Autofocus first field
  React.useEffect(() => {
    legalNameInputRef.current?.focus();
  }, []);

  const gstinValidation = React.useMemo(() => {
    if (!data.gstin || !data.gstin.trim()) return null;
    return validateGstin(data.gstin.trim());
  }, [data.gstin]);

  const handleGstinChange = (val: string) => {
    const clean = val.toUpperCase().trim();
    const update: Partial<CompanyDetailsData> = { gstin: clean };

    // Auto-derive PAN if clean GSTIN has at least 12 chars
    if (clean.length >= 12) {
      const derived = derivePanFromGstin(clean);
      if (derived && (!data.pan || data.fromTallyFields?.pan)) {
        update.pan = derived;
      }
    }

    // Auto-set state if stateCode matches official GST state code
    if (clean.length >= 2) {
      const code = clean.slice(0, 2);
      if (/^\d{2}$/.test(code) && !data.stateCode) {
        update.stateCode = code;
      }
    }

    onChange(update);
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!data.legalName?.trim()) {
      newErrors.legalName = "Legal company name is required.";
    }

    if (data.gstin && data.gstin.trim()) {
      const res = validateGstin(data.gstin.trim());
      if (!res.valid) {
        newErrors.gstin = res.reason || "Invalid GSTIN format or checksum.";
      } else if (data.stateCode && res.stateCode !== data.stateCode) {
        newErrors.gstin = `GSTIN state (${res.stateCode}) does not match selected state (${data.stateCode}).`;
      }
    }

    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      newErrors.email = "Please enter a valid email address.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (validate()) {
      onContinue();
    }
  };

  const renderFromTallyChip = (fieldName: string) => {
    if (!data.fromTallyFields?.[fieldName]) return null;
    return (
      <Badge variant="secondary" className="h-4 gap-1 px-1.5 text-[10px] text-muted-foreground font-normal">
        <SparklesIcon className="size-2.5 text-primary" />
        From Tally
      </Badge>
    );
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div>
        <h1 className="font-semibold text-2xl text-foreground">Review Company Details</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Confirm or customize your legal details. These appear on invoices, tax filings, and statutory reports.
        </p>
      </div>

      <div className="grid gap-4.5 rounded-xl border border-border bg-card p-6">
        {/* Row 1: Legal Name & Trade Name */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="legalName" className="text-xs font-medium">
                Legal Company Name <span className="text-destructive">*</span>
              </FieldLabel>
              {renderFromTallyChip("legalName")}
            </div>
            <Input
              id="legalName"
              ref={legalNameInputRef}
              value={data.legalName}
              onChange={(e) => {
                onChange({ legalName: e.target.value });
                if (errors.legalName) setErrors((prev) => ({ ...prev, legalName: "" }));
              }}
              placeholder="e.g. Acme Technologies Pvt Ltd"
              className="text-sm"
            />
            {errors.legalName && <FieldError className="text-xs">{errors.legalName}</FieldError>}
          </Field>

          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="tradeName" className="text-xs font-medium">
                Trade Name (Doing Business As)
              </FieldLabel>
              {renderFromTallyChip("tradeName")}
            </div>
            <Input
              id="tradeName"
              value={data.tradeName || ""}
              onChange={(e) => onChange({ tradeName: e.target.value })}
              placeholder="e.g. Acme Cloud"
              className="text-sm"
            />
            <FieldDescription className="text-[11px]">
              Optional name printed on customer-facing invoices.
            </FieldDescription>
          </Field>
        </div>

        {/* Row 2: Business Type & State */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field className="gap-1.5">
            <FieldLabel className="text-xs font-medium">Business Structure</FieldLabel>
            <Select
              value={data.businessType || "pvt_ltd"}
              onValueChange={(val) => onChange({ businessType: val || undefined })}
            >
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="Select business type" />
              </SelectTrigger>
              <SelectPopup>
                {BUSINESS_TYPES.map((bt) => (
                  <SelectItem key={bt.value} value={bt.value} className="text-xs">
                    {bt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Field>

          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="stateCode" className="text-xs font-medium">
                State / Union Territory
              </FieldLabel>
              {renderFromTallyChip("stateCode")}
            </div>
            <StateSelect
              id="stateCode"
              value={data.stateCode}
              onChange={(val) => {
                onChange({ stateCode: val });
                if (errors.gstin) setErrors((prev) => ({ ...prev, gstin: "" }));
              }}
            />
          </Field>
        </div>

        {/* Row 3: GSTIN & PAN */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FieldLabel htmlFor="gstin" className="text-xs font-medium">
                  GSTIN
                </FieldLabel>
                {gstinValidation?.valid && (
                  <span className="flex items-center gap-1 font-medium text-[10px] text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2Icon className="size-3" />
                    Luhn Mod-36 Valid
                  </span>
                )}
              </div>
              {renderFromTallyChip("gstin")}
            </div>
            <Input
              id="gstin"
              value={data.gstin || ""}
              onChange={(e) => handleGstinChange(e.target.value)}
              placeholder="e.g. 27AAPFU0939F1ZV"
              maxLength={15}
              className="font-mono text-sm uppercase tracking-wider"
            />
            {errors.gstin ? (
              <FieldError className="text-xs">{errors.gstin}</FieldError>
            ) : (
              <FieldDescription className="text-[11px]">
                15-character statutory GST identification number.
              </FieldDescription>
            )}
          </Field>

          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="pan" className="text-xs font-medium">
                PAN (Permanent Account Number)
              </FieldLabel>
              {renderFromTallyChip("pan")}
            </div>
            <Input
              id="pan"
              value={data.pan || ""}
              onChange={(e) => onChange({ pan: e.target.value.toUpperCase().trim() })}
              placeholder="e.g. AAPFU0939F"
              maxLength={10}
              className="font-mono text-sm uppercase tracking-wider"
            />
            <FieldDescription className="text-[11px]">
              Derived automatically from GSTIN or entered separately.
            </FieldDescription>
          </Field>
        </div>

        {/* Row 4: Address */}
        <Field className="gap-1.5">
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="address" className="text-xs font-medium">
              Registered Business Address
            </FieldLabel>
            {renderFromTallyChip("address")}
          </div>
          <Input
            id="address"
            value={data.address || ""}
            onChange={(e) => onChange({ address: e.target.value })}
            placeholder="Door / Flat / Street / Area / City / Pincode"
            className="text-sm"
          />
        </Field>

        {/* Row 5: Email & Phone */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field className="gap-1.5">
            <FieldLabel htmlFor="email" className="text-xs font-medium">
              Billing Email
            </FieldLabel>
            <Input
              id="email"
              type="email"
              value={data.email || ""}
              onChange={(e) => onChange({ email: e.target.value })}
              placeholder="accounts@company.com"
              className="text-sm"
            />
            {errors.email && <FieldError className="text-xs">{errors.email}</FieldError>}
          </Field>

          <Field className="gap-1.5">
            <FieldLabel htmlFor="phone" className="text-xs font-medium">
              Contact Phone
            </FieldLabel>
            <Input
              id="phone"
              value={data.phone || ""}
              onChange={(e) => onChange({ phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="text-sm"
            />
          </Field>
        </div>

        {/* Row 6: Fiscal Year & Books Begin Dates (dd/mm/yyyy pickers) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-border pt-4">
          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="fyStart" className="text-xs font-medium">
                Fiscal Year Start Date (DD/MM/YYYY)
              </FieldLabel>
              {renderFromTallyChip("fyStart")}
            </div>
            <DatePicker
              id="fyStart"
              value={data.fyStart}
              onChange={(val) => onChange({ fyStart: val })}
            />
            <FieldDescription className="text-[11px]">
              Indian fiscal years typically commence April 1.
            </FieldDescription>
          </Field>

          <Field className="gap-1.5">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="booksBeginDate" className="text-xs font-medium">
                Books Beginning Date (DD/MM/YYYY)
              </FieldLabel>
              {renderFromTallyChip("booksBeginDate")}
            </div>
            <DatePicker
              id="booksBeginDate"
              value={data.booksBeginDate}
              onChange={(val) => onChange({ booksBeginDate: val })}
            />
            <FieldDescription className="text-[11px]">
              Date from which accounting records begin in this system.
            </FieldDescription>
          </Field>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <Button type="button" onClick={onBack} variant="outline" className="gap-2">
          <ChevronLeftIcon className="size-4" />
          Back
        </Button>

        <Button type="submit" variant="solid" className="gap-2">
          Next: Company Logo
          <ArrowRightIcon className="size-4" />
        </Button>
      </div>
    </form>
  );
}
