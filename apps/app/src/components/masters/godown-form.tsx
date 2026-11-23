"use client";

import * as React from "react";
import type { GodownRow } from "@indisoftpro/services/stock";
import {
  defaultGodownValues,
  godownFormSchema,
  type GodownFormValues,
} from "@indisoftpro/validation/masters";
import { INDIAN_STATES } from "@/modules/transactions/components/entry-flow/indian-states";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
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
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";

export interface GodownFormProps {
  initial?: GodownRow | null;
  companyStateCode?: string | null;
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (values: GodownFormValues) => Promise<void> | void;
  onCancel?: () => void;
}

const NONE_STATE = "__none__";

export function GodownForm({
  initial,
  companyStateCode,
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: GodownFormProps) {
  const [values, setValues] = React.useState<GodownFormValues>(() =>
    initial
      ? defaultGodownValues(
          { stateCode: companyStateCode },
          {
            name: initial.name,
            code: initial.code,
            parentName: initial.parentName,
            address: initial.address,
            stateCode: initial.stateCode ?? companyStateCode ?? null,
          },
        )
      : defaultGodownValues({ stateCode: companyStateCode }),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );

  React.useEffect(() => {
    setValues(
      initial
        ? defaultGodownValues(
            { stateCode: companyStateCode },
            {
              name: initial.name,
              code: initial.code,
              parentName: initial.parentName,
              address: initial.address,
              stateCode: initial.stateCode ?? companyStateCode ?? null,
            },
          )
        : defaultGodownValues({ stateCode: companyStateCode }),
    );
    setFieldErrors({});
  }, [initial, companyStateCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = godownFormSchema.safeParse({
      ...values,
      code: values.code?.trim() || null,
      parentName: values.parentName?.trim() || null,
      address: values.address?.trim() || null,
      stateCode: values.stateCode?.trim() || null,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    await onSubmit(parsed.data);
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      {serverError && (
        <Alert variant="error">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="godown-name">Godown name *</Label>
          <Input
            id="godown-name"
            disabled={saving}
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
            placeholder="e.g. Pune Main Warehouse"
          />
          {fieldErrors.name && (
            <span className="text-xs text-destructive">{fieldErrors.name}</span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="godown-code">Short code (optional)</Label>
          <Input
            id="godown-code"
            disabled={saving}
            value={values.code ?? ""}
            onChange={(e) => setValues({ ...values, code: e.target.value })}
            placeholder="e.g. WH-PNQ-01"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="godown-state">State / UT</Label>
          <Select
            disabled={saving}
            value={values.stateCode ?? NONE_STATE}
            onValueChange={(val) =>
              setValues({
                ...values,
                stateCode: !val || val === NONE_STATE ? null : val,
              })
            }
          >
            <SelectTrigger id="godown-state">
              <SelectValue placeholder="Same as company" />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={NONE_STATE}>Not specified</SelectItem>
              {INDIAN_STATES.map((st) => (
                <SelectItem key={st.code} value={st.code}>
                  {st.code} — {st.name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {fieldErrors.stateCode && (
            <span className="text-xs text-destructive">
              {fieldErrors.stateCode}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="godown-parent">Parent godown (optional)</Label>
          <Input
            id="godown-parent"
            disabled={saving}
            value={values.parentName ?? ""}
            onChange={(e) =>
              setValues({ ...values, parentName: e.target.value })
            }
            placeholder="e.g. Primary"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="godown-address">Warehouse address</Label>
        <Textarea
          id="godown-address"
          disabled={saving}
          rows={2}
          value={values.address ?? ""}
          onChange={(e) => setValues({ ...values, address: e.target.value })}
          placeholder="Plot, industrial area, city, PIN"
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" disabled={saving} loading={saving}>
          {submitLabel ?? (initial ? "Save changes" : "Create godown")}
        </Button>
      </div>
    </form>
  );
}
