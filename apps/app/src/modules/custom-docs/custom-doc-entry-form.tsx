"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { getMessages, isLocale } from "@coridawn/i18n";
import type { FlowAccount } from "@coridawn/services/transactions";
import {
  buildCustomFieldValuesValidator,
  type CustomColSpan,
  type CustomDocumentTypeRecord,
  type CustomFieldDef,
} from "@coridawn/services/custom-document-types/schema";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { SceneHeader } from "@/components/shell/scene-header";
import { CheckIcon } from "@coridawn/ui/components/ui/icons";
import { postCustomDocumentVoucherAction } from "@/app/(shell)/vouchers/custom/[code]/new/actions";
import { useCompanyHref } from "@/lib/company-urls";

const COL_SPAN_CLASS: Record<CustomColSpan, string> = {
  3: "col-span-12 md:col-span-3",
  4: "col-span-12 md:col-span-4",
  6: "col-span-12 md:col-span-6",
  8: "col-span-12 md:col-span-8",
  12: "col-span-12",
};

export function CustomDocEntryForm({
  docType,
  accounts,
  defaultDate,
}: {
  docType: CustomDocumentTypeRecord;
  accounts: FlowAccount[];
  defaultDate: string;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubCustomDocs;

  const rules = docType.postingRulesJson;
  const [date, setDate] = React.useState(defaultDate);
  const [referenceNo, setReferenceNo] = React.useState("");
  const [narration, setNarration] = React.useState("");
  const [debitAccountId, setDebitAccountId] = React.useState<string>(
    rules.defaultDebitAccountId ?? "",
  );
  const [creditAccountId, setCreditAccountId] = React.useState<string>(
    rules.defaultCreditAccountId ?? "",
  );
  const [values, setValues] = React.useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {};
    for (const f of docType.layoutJson.fields) {
      if (f.type === "checkbox") init[f.key] = false;
      else if (f.defaultValue) init[f.key] = f.defaultValue;
    }
    return init;
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const accountOptions = React.useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        label: a.name,
        subtitle: a.groupName ?? a.nature,
      })),
    [accounts],
  );

  const partyOptions = React.useMemo(
    () =>
      accounts
        .filter((a) => a.isParty)
        .map((a) => ({
          id: a.id,
          label: a.name,
          subtitle: a.groupName ?? a.nature,
        })),
    [accounts],
  );

  const setFieldValue = (key: string, val: unknown) => {
    setValues((prev) => ({ ...prev, [key]: val }));
  };

  const derivedAmount = React.useMemo(() => {
    const raw = values[rules.amountFieldKey];
    if (typeof raw === "string" || typeof raw === "number") {
      return String(raw).trim();
    }
    if (Array.isArray(raw)) {
      let total = new Decimal(0);
      for (const row of raw) {
        if (!row || typeof row !== "object") continue;
        const rec = row as Record<string, unknown>;
        const rowAmtRaw = rec.amount ?? rec.total;
        if (typeof rowAmtRaw === "string" || typeof rowAmtRaw === "number") {
          const s = String(rowAmtRaw).trim();
          if (s) {
            try {
              total = total.plus(new Decimal(s));
              continue;
            } catch {
              // Fall through to qty * rate
            }
          }
        }
        const qtyRaw = rec.qty ?? rec.quantity;
        const rateRaw = rec.rate ?? rec.price;
        if (
          (typeof qtyRaw === "string" || typeof qtyRaw === "number") &&
          (typeof rateRaw === "string" || typeof rateRaw === "number")
        ) {
          try {
            const q = new Decimal(String(qtyRaw).trim() || "0");
            const r = new Decimal(String(rateRaw).trim() || "0");
            total = total.plus(q.mul(r));
          } catch {
            // Skip invalid row
          }
        }
      }
      return total.gt(0) ? total.toFixed(2) : "";
    }
    return "";
  }, [rules.amountFieldKey, values]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const validator = buildCustomFieldValuesValidator(docType.layoutJson);
    const parsed = validator.safeParse(values);
    if (!parsed.success) {
      setErrorMsg(
        parsed.error.issues[0]?.message ?? "Please check the form fields.",
      );
      return;
    }

    let amt: Decimal;
    try {
      amt = new Decimal(derivedAmount || "0");
    } catch {
      setErrorMsg("Enter a valid posting amount.");
      return;
    }
    if (!amt.isFinite() || amt.lte(0)) {
      setErrorMsg("Posting amount must be greater than 0.00.");
      return;
    }
    if (!debitAccountId || !creditAccountId) {
      setErrorMsg("Select both Debit and Credit accounts.");
      return;
    }
    if (debitAccountId === creditAccountId) {
      setErrorMsg("Debit and Credit accounts must be different.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await postCustomDocumentVoucherAction({
        documentTypeId: docType.id,
        date,
        debitAccountId,
        creditAccountId,
        amount: amt.toFixed(2),
        narration: narration.trim() || null,
        referenceNo: referenceNo.trim() || null,
        customFields: parsed.data,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        toastManager.add({
          type: "error",
          title: "Could not post custom document",
          description: res.error,
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: `Posted ${res.voucherNumber}`,
      });
      router.push(hrefFor(`/vouchers/${res.id}`));
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const renderField = (field: CustomFieldDef) => {
    const val = values[field.key];

    if (field.type === "divider") {
      return (
        <div className="border-b border-border pb-1.5 text-xs font-semibold text-foreground">
          {field.label}
        </div>
      );
    }

    if (field.type === "computed") {
      return (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">{field.label}</Label>
          <div className="flex h-8 items-center rounded-md bg-surface-secondary px-3 text-xs font-medium text-foreground tabular-nums">
            Computed automatically on post
          </div>
        </div>
      );
    }

    if (field.type === "gst_block" || field.type === "tds_block") {
      return (
        <div className="flex items-center justify-between rounded-md bg-surface-secondary px-3 py-2 text-xs">
          <span className="font-medium text-foreground">{field.label}</span>
          <Badge
            variant={
              field.type === "gst_block" ? "info-light" : "warning-light"
            }
          >
            {field.type === "gst_block" ? "GST Auto-Split" : "TDS Auto-Calc"}
          </Badge>
        </div>
      );
    }

    if (field.type === "file_upload") {
      return (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`cf-${field.key}`}>{field.label}</Label>
          <Input
            id={`cf-${field.key}`}
            size="sm"
            type="file"
            onChange={(e) =>
              setFieldValue(field.key, e.target.files?.[0]?.name ?? "")
            }
          />
        </div>
      );
    }

    if (field.type === "item_table") {
      const rows = Array.isArray(val)
        ? (val as Array<Record<string, unknown>>)
        : [];
      const updateRow = (idx: number, key: string, nextVal: string) => {
        const nextRows = rows.map((r, i) => {
          if (i !== idx) return r;
          const updated = { ...r, [key]: nextVal };
          if (key === "qty" || key === "rate") {
            try {
              const q = new Decimal(String(updated.qty ?? "0") || "0");
              const rt = new Decimal(String(updated.rate ?? "0") || "0");
              updated.amount = q.times(rt).toFixed(2);
            } catch {
              updated.amount = "0.00";
            }
          }
          return updated;
        });
        setFieldValue(field.key, nextRows);
      };
      return (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold">{field.label}</Label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setFieldValue(field.key, [
                  ...rows,
                  { item_name: "", qty: "1", rate: "0.00", amount: "0.00" },
                ])
              }
            >
              Add row
            </Button>
          </div>
          {rows.map((row, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2">
              <Input
                size="sm"
                className="col-span-5"
                placeholder="Item / description"
                value={String(row.item_name ?? "")}
                onChange={(e) => updateRow(idx, "item_name", e.target.value)}
              />
              <Input
                size="sm"
                className="col-span-2"
                placeholder="Qty"
                value={String(row.qty ?? "")}
                onChange={(e) => updateRow(idx, "qty", e.target.value)}
              />
              <Input
                size="sm"
                className="col-span-2"
                placeholder="Rate"
                value={String(row.rate ?? "")}
                onChange={(e) => updateRow(idx, "rate", e.target.value)}
              />
              <Input
                size="sm"
                className="col-span-3 tabular-nums"
                readOnly
                value={String(row.amount ?? "0.00")}
              />
            </div>
          ))}
        </div>
      );
    }

    if (field.type === "checkbox") {
      return (
        <label className="flex cursor-pointer items-center gap-2 pt-2 text-xs font-medium text-foreground">
          <Checkbox
            checked={Boolean(val)}
            onCheckedChange={(v) => setFieldValue(field.key, Boolean(v))}
          />
          <span>{field.label}</span>
        </label>
      );
    }

    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`cf-${field.key}`}>
          {field.label}
          {field.required && <span className="ml-0.5 text-destructive">*</span>}
        </Label>
        {field.type === "textarea" ? (
          <Textarea
            id={`cf-${field.key}`}
            size="sm"
            rows={2}
            value={typeof val === "string" ? val : ""}
            onChange={(e) => setFieldValue(field.key, e.target.value)}
            placeholder={field.placeholder}
          />
        ) : field.type === "date" ? (
          <DateField
            id={`cf-${field.key}`}
            ariaLabel={field.label}
            size="sm"
            value={typeof val === "string" ? val : ""}
            onChange={(iso) => setFieldValue(field.key, iso)}
          />
        ) : field.type === "select" ? (
          <Select
            value={typeof val === "string" ? val : ""}
            onValueChange={(next) => {
              if (next) setFieldValue(field.key, next);
            }}
          >
            <SelectTrigger
              id={`cf-${field.key}`}
              size="sm"
              aria-label={field.label}
            >
              <SelectValue placeholder={field.placeholder || "Choose option"} />
            </SelectTrigger>
            <SelectPopup>
              {(field.options ?? []).map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : field.type === "account_picker" || field.type === "party_picker" ? (
          <EntityCombobox
            id={`cf-${field.key}`}
            ariaLabel={field.label}
            options={
              field.type === "party_picker" ? partyOptions : accountOptions
            }
            value={typeof val === "string" ? val : ""}
            onValueChange={(nextId) => setFieldValue(field.key, nextId || "")}
            placeholder={field.placeholder || `Select ${field.label}`}
            entityNoun="account"
            entityPlural="accounts"
          />
        ) : (
          <Input
            id={`cf-${field.key}`}
            size="sm"
            type={
              field.type === "number" || field.type === "currency"
                ? "number"
                : "text"
            }
            step={field.type === "currency" ? "0.01" : "any"}
            value={
              typeof val === "string" || typeof val === "number"
                ? String(val)
                : ""
            }
            onChange={(e) => setFieldValue(field.key, e.target.value)}
            placeholder={field.placeholder}
          />
        )}
      </div>
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      <SceneHeader
        variant="detail"
        title={docType.name}
        description={
          docType.description ??
          `Prefix ${docType.prefix} · Posts balanced ${docType.baseVoucherType} entry`
        }
        parentHref="/vouchers/new"
        parentLabel="New entry"
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-4"
      >
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-medium text-destructive"
          >
            {errorMsg}
          </div>
        )}

        {/* Metadata Header */}
        <FramePanel className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cdoc-entry-date">Voucher date</Label>
            <DateField
              id="cdoc-entry-date"
              ariaLabel="Voucher date"
              size="sm"
              value={date}
              onChange={setDate}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cdoc-entry-ref">Reference / Slip #</Label>
            <Input
              id="cdoc-entry-ref"
              size="sm"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Optional reference"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Numbering series</Label>
            <div className="flex h-8 items-center gap-2 rounded-md border border-border bg-surface-secondary px-3 text-xs text-muted-foreground">
              <Badge variant="outline" size="xs">
                {docType.prefix}
              </Badge>
              <span>Auto-assigned on post</span>
            </div>
          </div>
        </FramePanel>

        {/* Dynamic 12-Column Grid Fields */}
        <FramePanel className="flex flex-col gap-3 p-5">
          <h2 className="text-sm font-semibold text-foreground">
            {m.customFieldsHeading}
          </h2>
          <div className="grid grid-cols-12 gap-4">
            {docType.layoutJson.fields.map((field) => (
              <div key={field.id} className={COL_SPAN_CLASS[field.colSpan]}>
                {renderField(field)}
              </div>
            ))}
          </div>
        </FramePanel>

        {/* Double-Entry Account Mapping */}
        <FramePanel className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Ledger postings
            </h2>
            <Badge variant="info-light" size="xs">
              Double-entry balanced
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>{m.debitAccount}</Label>
              <EntityCombobox
                id="entry-debit-account"
                ariaLabel={m.debitAccount}
                options={accountOptions}
                value={debitAccountId}
                disabled={
                  !rules.allowAccountOverride &&
                  Boolean(rules.defaultDebitAccountId)
                }
                onValueChange={(nextId) => setDebitAccountId(nextId || "")}
                placeholder="Choose account to debit"
                entityNoun="account"
                entityPlural="accounts"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{m.creditAccount}</Label>
              <EntityCombobox
                id="entry-credit-account"
                ariaLabel={m.creditAccount}
                options={accountOptions}
                value={creditAccountId}
                disabled={
                  !rules.allowAccountOverride &&
                  Boolean(rules.defaultCreditAccountId)
                }
                onValueChange={(nextId) => setCreditAccountId(nextId || "")}
                placeholder="Choose account to credit"
                entityNoun="account"
                entityPlural="accounts"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cdoc-entry-narration">Narration</Label>
            <Input
              id="cdoc-entry-narration"
              size="sm"
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder="Optional accounting narration"
            />
          </div>
        </FramePanel>

        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={submitting}
          >
            <CheckIcon aria-hidden="true" className="size-3.5" />
            <span className="truncate">{m.postDocument}</span>
          </Button>
        </div>
      </form>
    </main>
  );
}
