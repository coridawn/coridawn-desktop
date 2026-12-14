"use client";

import * as React from "react";
import {
  resolveInheritedGroupDefaults,
  VALUATION_METHODS,
} from "@coridawn/contracts";
import type { StockGroupRow } from "@coridawn/services/stock";
import {
  defaultStockGroupValues,
  stockGroupFormSchema,
  type StockGroupFormParsed,
  type StockGroupFormValues,
} from "@coridawn/validation/masters";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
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
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useDuplicateCheck } from "@/components/duplicates/use-duplicate-check";

export interface StockGroupFormProps {
  initial?: StockGroupRow | null;
  groups: StockGroupRow[];
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (
    values: StockGroupFormParsed,
    dupAck?: { acknowledgeSimilar: boolean; acknowledgedMatchIds: string[] },
  ) => Promise<void> | void;
  onCancel?: () => void;
}

const INHERIT_VALUE = "__inherit__";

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
          shouldQuantitiesBeAdded: initial.shouldQuantitiesBeAdded,
          defaultHsnSac: initial.defaultHsnSac,
          defaultGstTaxability:
            (initial.defaultGstTaxability as StockGroupFormValues["defaultGstTaxability"]) ??
            null,
          defaultGstRate: initial.defaultGstRate,
          defaultValuationMethod:
            (initial.defaultValuationMethod as StockGroupFormValues["defaultValuationMethod"]) ??
            null,
          isActive: initial.isActive,
        })
      : defaultStockGroupValues(),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const duplicateCheck = useDuplicateCheck({
    entity: "stock_group",
    candidate: {
      name: values.name,
      alias: values.alias,
      parentId: values.parentId,
    },
    excludeId: initial?.id ?? null,
    enabled: !initial?.isPrimary,
  });

  React.useEffect(() => {
    setValues(
      initial
        ? defaultStockGroupValues({
            name: initial.name,
            parentId: initial.parentId,
            parentName: initial.parentName,
            alias: initial.alias,
            shouldQuantitiesBeAdded: initial.shouldQuantitiesBeAdded,
            defaultHsnSac: initial.defaultHsnSac,
            defaultGstTaxability:
              (initial.defaultGstTaxability as StockGroupFormValues["defaultGstTaxability"]) ??
              null,
            defaultGstRate: initial.defaultGstRate,
            defaultValuationMethod:
              (initial.defaultValuationMethod as StockGroupFormValues["defaultValuationMethod"]) ??
              null,
            isActive: initial.isActive,
          })
        : defaultStockGroupValues(),
    );
    setFieldErrors({});
  }, [initial]);

  // Exclude self & descendants to prevent cycles
  const parentCandidates = React.useMemo(
    () =>
      groups.filter((g) => {
        if (!initial) return true;
        if (g.id === initial.id) return false;
        const segments = (g.hierarchyPath || "").split("/");
        return !segments.includes(initial.id);
      }),
    [groups, initial],
  );
  const parentTreeOptions = React.useMemo(
    () => buildHierarchicalOptions(parentCandidates),
    [parentCandidates],
  );

  const inherited = React.useMemo(
    () => resolveInheritedGroupDefaults(groups, values.parentId ?? null),
    [groups, values.parentId],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockGroupFormSchema.safeParse({
      ...values,
      parentId: values.parentId || null,
      alias: values.alias?.trim() || null,
      defaultHsnSac: values.defaultHsnSac?.trim() || null,
      defaultGstRate: values.defaultGstRate?.trim() || null,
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

  const effectiveHsn = values.defaultHsnSac?.trim() || inherited.hsnSac;
  const effectiveTaxability =
    values.defaultGstTaxability || inherited.gstTaxability;
  const effectiveGstRate = values.defaultGstRate?.trim() || inherited.gstRate;
  const effectiveValuation =
    values.defaultValuationMethod || inherited.valuationMethod;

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
          title="Group identity & hierarchy"
          description="Place under Primary or any parent group with unlimited nesting."
        />
        <FormCardBody>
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
              <span className="text-xs text-destructive">
                {fieldErrors.name}
              </span>
            )}
            <DuplicateHint state={duplicateCheck} compact />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-parent">Under parent group</Label>
              <HierarchicalCombobox
                id="group-parent"
                disabled={saving || Boolean(initial?.isPrimary)}
                options={parentTreeOptions}
                value={values.parentId ?? null}
                onValueChange={(val) =>
                  setValues({
                    ...values,
                    parentId: val,
                  })
                }
                clearable
                showPathInTrigger
                pathSeparator=" > "
                placeholder="Primary (top-level)"
                searchPlaceholder="Search parent group..."
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-alias">Alias (optional)</Label>
              <Input
                id="group-alias"
                disabled={saving}
                value={values.alias ?? ""}
                onChange={(e) =>
                  setValues({ ...values, alias: e.target.value })
                }
                placeholder="e.g. RM"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="group-add-qty" className="cursor-pointer">
                Should quantities of items be added?
              </Label>
              <span className="text-xs text-muted-foreground">
                Turn on when items in this group share comparable units (e.g.,
                all in PCS or KGS) so Stock Summary shows a group total
                quantity.
              </span>
            </div>
            <Switch
              id="group-add-qty"
              disabled={saving}
              checked={values.shouldQuantitiesBeAdded ?? true}
              onCheckedChange={(checked) =>
                setValues({ ...values, shouldQuantitiesBeAdded: checked })
              }
            />
          </div>
        </FormCardBody>
      </FormCard>

      <FormCard>
        <FormCardHeader
          title="GST & valuation defaults"
          description="Inherited automatically by child stock items unless overridden."
          badge={
            inherited.sourceGroupName ? (
              <Badge variant="info-light">
                Inherits from {inherited.sourceGroupName}
              </Badge>
            ) : undefined
          }
        />
        <FormCardBody>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-hsn">Default HSN / SAC</Label>
              <Input
                id="group-hsn"
                disabled={saving}
                value={values.defaultHsnSac ?? ""}
                onChange={(e) =>
                  setValues({ ...values, defaultHsnSac: e.target.value })
                }
                placeholder={
                  inherited.hsnSac
                    ? `Inherited: ${inherited.hsnSac}`
                    : "e.g. 8517 or 9983"
                }
              />
              {fieldErrors.defaultHsnSac && (
                <span className="text-xs text-destructive">
                  {fieldErrors.defaultHsnSac}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-gst-rate">Default GST Rate (%)</Label>
              <Select
                disabled={saving}
                value={values.defaultGstRate ?? INHERIT_VALUE}
                onValueChange={(val) =>
                  setValues({
                    ...values,
                    defaultGstRate: !val || val === INHERIT_VALUE ? null : val,
                  })
                }
              >
                <SelectTrigger id="group-gst-rate">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value={INHERIT_VALUE}>
                    {inherited.gstRate
                      ? `Inherit (${inherited.gstRate}%)`
                      : "Not set"}
                  </SelectItem>
                  {["0", "0.25", "3", "5", "12", "18", "28"].map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}%
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-taxability">Default Taxability</Label>
              <Select
                disabled={saving}
                value={values.defaultGstTaxability ?? INHERIT_VALUE}
                onValueChange={(val) =>
                  setValues({
                    ...values,
                    defaultGstTaxability:
                      !val || val === INHERIT_VALUE
                        ? null
                        : (val as StockGroupFormValues["defaultGstTaxability"]),
                  })
                }
              >
                <SelectTrigger id="group-taxability">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value={INHERIT_VALUE}>
                    {inherited.gstTaxability
                      ? `Inherit (${inherited.gstTaxability})`
                      : "Not set"}
                  </SelectItem>
                  <SelectItem value="taxable">Taxable</SelectItem>
                  <SelectItem value="exempt">Exempt</SelectItem>
                  <SelectItem value="nil_rated">Nil-Rated</SelectItem>
                  <SelectItem value="non_gst">Non-GST</SelectItem>
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-valuation">Default Valuation Method</Label>
              <Select
                disabled={saving}
                value={values.defaultValuationMethod ?? INHERIT_VALUE}
                onValueChange={(val) =>
                  setValues({
                    ...values,
                    defaultValuationMethod:
                      !val || val === INHERIT_VALUE
                        ? null
                        : (val as StockGroupFormValues["defaultValuationMethod"]),
                  })
                }
              >
                <SelectTrigger id="group-valuation">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value={INHERIT_VALUE}>
                    {inherited.valuationMethod
                      ? `Inherit (${inherited.valuationMethod})`
                      : "Company default (Weighted Avg)"}
                  </SelectItem>
                  {VALUATION_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m === "weighted_average"
                        ? "Weighted Average"
                        : m === "fifo"
                          ? "FIFO"
                          : m === "lifo"
                            ? "LIFO"
                            : "Standard Cost"}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>

          {(effectiveHsn ||
            effectiveGstRate ||
            effectiveTaxability ||
            effectiveValuation) && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
              <span>Effective defaults for items in this group:</span>
              {effectiveHsn && (
                <Badge variant="outline">HSN {effectiveHsn}</Badge>
              )}
              {effectiveGstRate && (
                <Badge variant="info-light">{effectiveGstRate}% GST</Badge>
              )}
              {effectiveTaxability && (
                <Badge variant="secondary">{effectiveTaxability}</Badge>
              )}
              {effectiveValuation && (
                <Badge variant="outline">{effectiveValuation}</Badge>
              )}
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
          {submitLabel ?? (initial ? "Save changes" : "Create stock group")}
        </Button>
      </div>
    </form>
  );
}
