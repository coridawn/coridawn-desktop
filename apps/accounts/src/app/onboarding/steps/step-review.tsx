"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { SectionLabel } from "@indisoftpro/ui/components/ui/section-label";
import {
  Field,
  FieldLabel,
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
} from "@indisoftpro/ui/components/ui/icons";
import { SparkleIcon } from "@indisoftpro/ui/components/ui/icons/fill";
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

/** Shared label row so every field keeps the same height and chip position. */
function FieldHeader({
  htmlFor,
  label,
  required,
  fromTally,
  trailing,
}: {
  htmlFor: string;
  label: string;
  required?: boolean;
  fromTally?: boolean;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-4 w-full items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <FieldLabel htmlFor={htmlFor} className="truncate text-xs font-medium">
          {label}
          {required && <span className="text-destructive">*</span>}
        </FieldLabel>
        {trailing}
      </div>
      {fromTally && (
        <Badge
          size="sm"
          variant="secondary"
          className="gap-1 font-medium bg-ai-surface text-ai"
        >
          <SparkleIcon className="size-2.5" />
          From Tally
        </Badge>
      )}
    </div>
  );
}

const FIELD_GAP = "gap-1.5";
const GRID_LEGAL = "grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-6";
const GRID_CONTACT = "grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2";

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

  const isFromTally = (field: string) => Boolean(data.fromTallyFields?.[field]);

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

  return (
    <form onSubmit={handleSubmit} className="flex flex-col h-full gap-6">
      <div>
        <h1 className="font-semibold text-xl text-foreground">
          Review Company Details
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Confirm the legal details printed on invoices, tax filings and
          statutory reports.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <SectionLabel>Legal &amp; tax details</SectionLabel>

        <div className={GRID_LEGAL}>
          <Field className={`${FIELD_GAP} sm:col-span-3`}>
            <FieldHeader
              htmlFor="legalName"
              label="Legal Company Name"
              required
              fromTally={isFromTally("legalName")}
            />
            <Input
              id="legalName"
              ref={legalNameInputRef}
              value={data.legalName}
              onChange={(e) => {
                onChange({ legalName: e.target.value });
                if (errors.legalName)
                  setErrors((prev) => ({ ...prev, legalName: "" }));
              }}
              placeholder="Acme Technologies Pvt Ltd"
              className="text-sm"
            />
            {errors.legalName && (
              <p role="alert" className="text-xs text-destructive-foreground">
                {errors.legalName}
              </p>
            )}
          </Field>

          <Field className={`${FIELD_GAP} sm:col-span-3`}>
            <FieldHeader
              htmlFor="tradeName"
              label="Trade Name"
              fromTally={isFromTally("tradeName")}
              trailing={
                <span className="whitespace-nowrap text-muted-foreground text-xs">
                  (Optional)
                </span>
              }
            />
            <Input
              id="tradeName"
              value={data.tradeName || ""}
              onChange={(e) => onChange({ tradeName: e.target.value })}
              placeholder="Name printed on customer invoices"
              className="text-sm"
            />
          </Field>

          <Field className={`${FIELD_GAP} sm:col-span-2`}>
            <FieldHeader htmlFor="businessType" label="Business Structure" />
            <Select
              items={BUSINESS_TYPES}
              value={data.businessType || "pvt_ltd"}
              onValueChange={(val) =>
                onChange({ businessType: val || undefined })
              }
            >
              <SelectTrigger id="businessType" className="sm:min-h-9">
                <SelectValue placeholder="Select business type" />
              </SelectTrigger>
              <SelectPopup>
                {BUSINESS_TYPES.map((bt) => (
                  <SelectItem
                    key={bt.value}
                    value={bt.value}
                    className="text-sm"
                  >
                    {bt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Field>

          <Field className={`${FIELD_GAP} sm:col-span-2`}>
            <FieldHeader
              htmlFor="gstin"
              label="GSTIN"
              fromTally={isFromTally("gstin")}
              trailing={
                gstinValidation?.valid ? (
                  <span
                    className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-success-foreground text-xs"
                    title="15-character GSTIN with a valid Luhn Mod-36 checksum"
                  >
                    <CheckCircle2Icon weight="fill" className="size-3.5" />
                    Valid
                  </span>
                ) : undefined
              }
            />
            <Input
              id="gstin"
              value={data.gstin || ""}
              onChange={(e) => handleGstinChange(e.target.value)}
              placeholder="27AAPFU0939F1ZV"
              maxLength={15}
              className="tabular-nums text-sm tracking-wider"
            />
            {errors.gstin && (
              <p role="alert" className="text-xs text-destructive-foreground">
                {errors.gstin}
              </p>
            )}
          </Field>

          <Field className={`${FIELD_GAP} sm:col-span-2`}>
            <FieldHeader
              htmlFor="pan"
              label="PAN"
              fromTally={isFromTally("pan")}
              trailing={
                <span className="truncate text-muted-foreground text-xs">
                  Auto-filled from GSTIN
                </span>
              }
            />
            <Input
              id="pan"
              value={data.pan || ""}
              onChange={(e) =>
                onChange({ pan: e.target.value.toUpperCase().trim() })
              }
              placeholder="AAPFU0939F"
              maxLength={10}
              className="tabular-nums text-sm tracking-wider"
            />
          </Field>

          <Field className={`${FIELD_GAP} sm:col-span-2`}>
            <FieldHeader
              htmlFor="stateCode"
              label="State / Union Territory"
              fromTally={isFromTally("stateCode")}
            />
            <StateSelect
              id="stateCode"
              value={data.stateCode}
              onChange={(val) => {
                onChange({ stateCode: val });
                if (errors.gstin) setErrors((prev) => ({ ...prev, gstin: "" }));
              }}
            />
          </Field>

          <Field className={`${FIELD_GAP} sm:col-span-4`}>
            <FieldHeader
              htmlFor="address"
              label="Registered Business Address"
              fromTally={isFromTally("address")}
            />
            <Input
              id="address"
              value={data.address || ""}
              onChange={(e) => onChange({ address: e.target.value })}
              placeholder="Door / Flat / Street / Area / City / Pincode"
              className="text-sm"
            />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-3 border-border border-t pt-4">
        <SectionLabel>Contact &amp; books</SectionLabel>

        <div className={GRID_CONTACT}>
          <Field className={FIELD_GAP}>
            <FieldHeader
              htmlFor="email"
              label="Billing Email"
              trailing={
                <span className="whitespace-nowrap text-muted-foreground text-xs">
                  (Optional)
                </span>
              }
            />
            <Input
              id="email"
              type="email"
              value={data.email || ""}
              onChange={(e) => onChange({ email: e.target.value })}
              placeholder="accounts@company.com"
              className="text-sm"
            />
            {errors.email && (
              <p role="alert" className="text-xs text-destructive-foreground">
                {errors.email}
              </p>
            )}
          </Field>

          <Field className={FIELD_GAP}>
            <FieldHeader
              htmlFor="phone"
              label="Contact Phone"
              trailing={
                <span className="whitespace-nowrap text-muted-foreground text-xs">
                  (Optional)
                </span>
              }
            />
            <Input
              id="phone"
              value={data.phone || ""}
              onChange={(e) => onChange({ phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="text-sm"
            />
          </Field>

          <Field className={FIELD_GAP}>
            <FieldHeader
              htmlFor="fyStart"
              label="Fiscal Year Start"
              fromTally={isFromTally("fyStart")}
            />
            <DatePicker
              id="fyStart"
              value={data.fyStart}
              onChange={(val) => onChange({ fyStart: val })}
            />
          </Field>

          <Field className={FIELD_GAP}>
            <FieldHeader
              htmlFor="booksBeginDate"
              label="Books Beginning Date"
              fromTally={isFromTally("booksBeginDate")}
            />
            <DatePicker
              id="booksBeginDate"
              value={data.booksBeginDate}
              onChange={(val) => onChange({ booksBeginDate: val })}
            />
          </Field>
        </div>
      </section>

      <div className="flex items-center justify-between mt-auto">
        <Button
          type="button"
          onClick={onBack}
          size="lg"
          variant="outline"
          className="gap-1.5"
        >
          <ChevronLeftIcon className="size-4" strokeWidth={2} />
          Back
        </Button>

        <Button type="submit" size="lg" variant="solid" className="gap-1.5">
          Next
          <ArrowRightIcon className="size-4" strokeWidth={2} />
        </Button>
      </div>
    </form>
  );
}
