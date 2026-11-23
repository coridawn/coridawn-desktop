"use client";

import * as React from "react";
import type { StockGroupRow } from "@indisoftpro/services/stock";
import {
  defaultStockGroupValues,
  stockGroupFormSchema,
  type StockGroupFormValues,
} from "@indisoftpro/validation/masters";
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

export interface StockGroupFormProps {
  initial?: StockGroupRow | null;
  groups: StockGroupRow[];
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (values: StockGroupFormValues) => Promise<void> | void;
  onCancel?: () => void;
}

const NONE_VALUE = "__none__";

export function StockGroupForm({
  initial,
  groups,
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: StockGroupFormProps) {
  const [values, setValues] = React.useState<StockGroupFormValues>(() =>
    initial
      ? defaultStockGroupValues({
          name: initial.name,
          parentId: initial.parentId,
          parentName: initial.parentName,
          alias: initial.alias,
        })
      : defaultStockGroupValues(),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );

  React.useEffect(() => {
    setValues(
      initial
        ? defaultStockGroupValues({
            name: initial.name,
            parentId: initial.parentId,
            parentName: initial.parentName,
            alias: initial.alias,
          })
        : defaultStockGroupValues(),
    );
    setFieldErrors({});
  }, [initial]);

  const parentCandidates = React.useMemo(
    () => groups.filter((g) => !initial || g.id !== initial.id),
    [groups, initial],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockGroupFormSchema.safeParse({
      ...values,
      parentId: values.parentId || null,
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
        <Label htmlFor="group-name">Group name *</Label>
        <Input
          id="group-name"
          disabled={saving || Boolean(initial?.isPrimary)}
          value={values.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
          placeholder="e.g. Raw Materials"
        />
        {fieldErrors.name && (
          <span className="text-xs text-destructive">{fieldErrors.name}</span>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-parent">Under parent group</Label>
          <Select
            disabled={saving || Boolean(initial?.isPrimary)}
            value={values.parentId ?? NONE_VALUE}
            onValueChange={(val) =>
              setValues({
                ...values,
                parentId: !val || val === NONE_VALUE ? null : val,
              })
            }
          >
            <SelectTrigger id="group-parent">
              <SelectValue placeholder="Primary (top-level)" />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={NONE_VALUE}>Primary (top-level)</SelectItem>
              {parentCandidates.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-alias">Alias (optional)</Label>
          <Input
            id="group-alias"
            disabled={saving}
            value={values.alias ?? ""}
            onChange={(e) => setValues({ ...values, alias: e.target.value })}
            placeholder="e.g. RM"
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
          {submitLabel ?? (initial ? "Save changes" : "Create stock group")}
        </Button>
      </div>
    </form>
  );
}
