"use client";

import * as React from "react";
import type { StockCategoryRow } from "@coridawn/services/stock";
import {
  defaultStockCategoryValues,
  stockCategoryFormSchema,
  type StockCategoryFormParsed,
  type StockCategoryFormValues,
} from "@coridawn/validation/masters";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import {
  HierarchicalCombobox,
  buildHierarchicalOptions,
} from "@coridawn/ui/components/ui/hierarchical-combobox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useDuplicateCheck } from "@/components/duplicates/use-duplicate-check";

export interface StockCategoryFormProps {
  initial?: StockCategoryRow | null;
  categories?: StockCategoryRow[];
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (
    values: StockCategoryFormParsed,
    dupAck?: { acknowledgeSimilar: boolean; acknowledgedMatchIds: string[] },
  ) => Promise<void> | void;
  onCancel?: () => void;
}

export function StockCategoryForm({
  initial,
  categories = [],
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
          parentId: initial.parentId,
          parentName: initial.parentName,
          alias: initial.alias,
          description: initial.description,
          isActive: initial.isActive,
        })
      : defaultStockCategoryValues(),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const duplicateCheck = useDuplicateCheck({
    entity: "stock_category",
    candidate: {
      name: values.name,
      alias: values.alias,
      parentId: values.parentId,
    },
    excludeId: initial?.id ?? null,
  });

  React.useEffect(() => {
    setValues(
      initial
        ? defaultStockCategoryValues({
            name: initial.name,
            parentId: initial.parentId,
            parentName: initial.parentName,
            alias: initial.alias,
            description: initial.description,
            isActive: initial.isActive,
          })
        : defaultStockCategoryValues(),
    );
    setFieldErrors({});
  }, [initial]);

  const parentCandidates = React.useMemo(
    () =>
      categories.filter((c) => {
        if (!initial) return true;
        if (c.id === initial.id) return false;
        const segments = (c.hierarchyPath || "").split("/");
        return !segments.includes(initial.id);
      }),
    [categories, initial],
  );
  const parentTreeOptions = React.useMemo(
    () => buildHierarchicalOptions(parentCandidates),
    [parentCandidates],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockCategoryFormSchema.safeParse({
      ...values,
      parentId: values.parentId || null,
      parentName: values.parentName?.trim() || null,
      alias: values.alias?.trim() || null,
      description: values.description?.trim() || null,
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
    if (!duplicateCheck.canSubmit) return;
    await onSubmit(parsed.data, {
      acknowledgeSimilar: duplicateCheck.acknowledged,
      acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
    });
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-4"
    >
      {serverError && (
        <Alert variant="error">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <FormCard>
        <FormCardHeader
          title="Category identity & hierarchy"
          description="Group items by brand, grade, or product line across any depth."
        />
        <FormCardBody>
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
              <span className="text-xs text-destructive">
                {fieldErrors.name}
              </span>
            )}
            <DuplicateHint state={duplicateCheck} compact />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="category-parent">
                Parent category (optional)
              </Label>
              <HierarchicalCombobox
                id="category-parent"
                disabled={saving}
                options={parentTreeOptions}
                value={values.parentId ?? null}
                onValueChange={(nextId) => {
                  const parentObj = parentCandidates.find(
                    (c) => c.id === nextId,
                  );
                  setValues({
                    ...values,
                    parentId: nextId,
                    parentName: parentObj?.name ?? null,
                  });
                }}
                clearable
                showPathInTrigger
                pathSeparator=" > "
                placeholder="Top-level (Primary)"
                searchPlaceholder="Search parent category..."
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="category-alias">Alias (optional)</Label>
              <Input
                id="category-alias"
                disabled={saving}
                value={values.alias ?? ""}
                onChange={(e) =>
                  setValues({ ...values, alias: e.target.value })
                }
                placeholder="Short code or brand tag"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="category-desc">Description (optional)</Label>
            <Textarea
              id="category-desc"
              disabled={saving}
              rows={2}
              value={values.description ?? ""}
              onChange={(e) =>
                setValues({ ...values, description: e.target.value })
              }
              placeholder="Brand, grade, size, or season notes"
            />
          </div>

          {initial && (
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="category-active" className="cursor-pointer">
                Active
              </Label>
              <Switch
                id="category-active"
                disabled={saving}
                checked={values.isActive ?? true}
                onCheckedChange={(checked) =>
                  setValues({ ...values, isActive: checked })
                }
              />
            </div>
          )}
        </FormCardBody>
      </FormCard>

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
        <Button
          type="submit"
          size="sm"
          disabled={saving || !duplicateCheck.canSubmit}
          loading={saving}
        >
          {submitLabel ?? (initial ? "Save changes" : "Create category")}
        </Button>
      </div>
    </form>
  );
}
