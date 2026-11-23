"use client";

import * as React from "react";
import type { StockCategoryRow } from "@indisoftpro/services/stock";
import {
  defaultStockCategoryValues,
  stockCategoryFormSchema,
  type StockCategoryFormValues,
} from "@indisoftpro/validation/masters";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";

export interface StockCategoryFormProps {
  initial?: StockCategoryRow | null;
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (values: StockCategoryFormValues) => Promise<void> | void;
  onCancel?: () => void;
}

export function StockCategoryForm({
  initial,
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: StockCategoryFormProps) {
  const [values, setValues] = React.useState<StockCategoryFormValues>(() =>
    initial
      ? defaultStockCategoryValues({
          name: initial.name,
          parentName: initial.parentName,
          alias: initial.alias,
        })
      : defaultStockCategoryValues(),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );

  React.useEffect(() => {
    setValues(
      initial
        ? defaultStockCategoryValues({
            name: initial.name,
            parentName: initial.parentName,
            alias: initial.alias,
          })
        : defaultStockCategoryValues(),
    );
    setFieldErrors({});
  }, [initial]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockCategoryFormSchema.safeParse({
      ...values,
      parentName: values.parentName?.trim() || null,
      alias: values.alias?.trim() || null,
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

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="category-name">Category name *</Label>
        <Input
          id="category-name"
          disabled={saving}
          value={values.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
          placeholder="e.g. Fast-Moving / Brand A"
        />
        {fieldErrors.name && (
          <span className="text-xs text-destructive">{fieldErrors.name}</span>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="category-parent">Parent category (optional)</Label>
          <Input
            id="category-parent"
            disabled={saving}
            value={values.parentName ?? ""}
            onChange={(e) =>
              setValues({ ...values, parentName: e.target.value })
            }
            placeholder="e.g. Electronics"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="category-alias">Alias (optional)</Label>
          <Input
            id="category-alias"
            disabled={saving}
            value={values.alias ?? ""}
            onChange={(e) => setValues({ ...values, alias: e.target.value })}
            placeholder="Short code or brand tag"
          />
        </div>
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
          {submitLabel ?? (initial ? "Save changes" : "Create category")}
        </Button>
      </div>
    </form>
  );
}
