"use client";

import * as React from "react";
import type { UnitRow } from "@coridawn/services/stock";
import {
  GST_UQC_CODES,
  defaultStockUnitValues,
  stockUnitFormSchema,
  type StockUnitFormValues,
  type StockUnitParsed,
} from "@coridawn/validation/masters";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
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

export interface StockUnitFormProps {
  initial?: UnitRow | null;
  units?: UnitRow[];
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (
    values: StockUnitParsed,
    dupAck?: { acknowledgeSimilar: boolean; acknowledgedMatchIds: string[] },
  ) => Promise<void> | void;
  onCancel?: () => void;
}

export function StockUnitForm({
  initial,
  units = [],
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: StockUnitFormProps) {
  const inUse = Boolean(initial && initial.usageCount > 0);
  const [values, setValues] = React.useState<StockUnitFormValues>(() =>
    initial
      ? defaultStockUnitValues({
          name: initial.name,
          symbol: initial.symbol ?? initial.name,
          uqc: initial.uqc ?? "OTH",
          isSimple: initial.isSimple,
          decimalPlaces: initial.decimalPlaces,
          baseUnitId: initial.baseUnitId,
          secondaryUnitId: initial.secondaryUnitId,
          baseUnit: initial.baseUnit,
          additionalUnit: initial.additionalUnit,
          conversion: initial.conversion,
          isActive: initial.isActive,
        })
      : defaultStockUnitValues(),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const duplicateCheck = useDuplicateCheck({
    entity: "unit",
    candidate: {
      name: values.name,
      symbol: values.symbol,
    },
    excludeId: initial?.id ?? null,
  });

  React.useEffect(() => {
    setValues(
      initial
        ? defaultStockUnitValues({
            name: initial.name,
            symbol: initial.symbol ?? initial.name,
            uqc: initial.uqc ?? "OTH",
            isSimple: initial.isSimple,
            decimalPlaces: initial.decimalPlaces,
            baseUnitId: initial.baseUnitId,
            secondaryUnitId: initial.secondaryUnitId,
            baseUnit: initial.baseUnit,
            additionalUnit: initial.additionalUnit,
            conversion: initial.conversion,
            isActive: initial.isActive,
          })
        : defaultStockUnitValues(),
    );
    setFieldErrors({});
  }, [initial]);

  const simpleUnits = React.useMemo(
    () =>
      units.filter(
        (u) => u.isSimple && u.isActive && (!initial || u.id !== initial.id),
      ),
    [units, initial],
  );

  const secondaryCandidates = React.useMemo(
    () =>
      units.filter(
        (u) =>
          u.isSimple &&
          u.isActive &&
          (!initial || u.id !== initial.id) &&
          (!values.baseUnitId || u.id !== values.baseUnitId),
      ),
    [units, initial, values.baseUnitId],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockUnitFormSchema.safeParse({
      ...values,
      symbol: values.symbol?.trim() || null,
      baseUnitId: values.isSimple ? null : values.baseUnitId || null,
      secondaryUnitId: values.isSimple ? null : values.secondaryUnitId || null,
      baseUnit: values.isSimple ? null : values.baseUnit?.trim() || null,
      additionalUnit: values.isSimple
        ? null
        : values.additionalUnit?.trim() || null,
      conversion: values.isSimple ? null : values.conversion?.trim() || null,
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

  const baseLabel = values.baseUnit || values.symbol || "Primary";
  const addlLabel = values.additionalUnit || "Secondary";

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
      {inUse && (
        <Alert variant="info">
          <AlertDescription>
            This unit is used by items or entries ({initial?.usageCount} links),
            so its name and decimal precision are protected. You can update its
            symbol, GST UQC, or active status.
          </AlertDescription>
        </Alert>
      )}

      <FormCard>
        <FormCardHeader
          title="Unit identity & GST UQC"
          description="Official GST UQC mapping and decimal precision (0–4 places)."
        />
        <FormCardBody>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-name">Unit name *</Label>
              <Input
                id="unit-name"
                disabled={saving || inUse}
                value={values.name}
                onChange={(e) => setValues({ ...values, name: e.target.value })}
                placeholder="e.g. Pieces or Box of 12 Pcs"
              />
              {fieldErrors.name && (
                <span className="text-xs text-destructive">
                  {fieldErrors.name}
                </span>
              )}
              <DuplicateHint state={duplicateCheck} compact />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-symbol">Short symbol</Label>
              <Input
                id="unit-symbol"
                disabled={saving}
                value={values.symbol ?? ""}
                onChange={(e) =>
                  setValues({ ...values, symbol: e.target.value })
                }
                placeholder="e.g. PCS or BOX"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-uqc">GST UQC code *</Label>
              <Select
                disabled={saving}
                value={values.uqc ?? "NOS"}
                onValueChange={(val) => {
                  if (val) {
                    const entry = GST_UQC_CODES.find((c) => c.code === val);
                    setValues((prev) => ({
                      ...prev,
                      uqc: val,
                      decimalPlaces:
                        !initial && entry
                          ? entry.defaultDecimals
                          : prev.decimalPlaces,
                    }));
                  }
                }}
              >
                <SelectTrigger id="unit-uqc">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {GST_UQC_CODES.map((entry) => (
                    <SelectItem key={entry.code} value={entry.code}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              {fieldErrors.uqc && (
                <span className="text-xs text-destructive">
                  {fieldErrors.uqc}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-dp">Decimal places (0–4)</Label>
              <Select
                disabled={saving || inUse}
                value={String(values.decimalPlaces ?? 2)}
                onValueChange={(val) => {
                  if (val !== null) {
                    setValues({ ...values, decimalPlaces: Number(val) });
                  }
                }}
              >
                <SelectTrigger id="unit-dp">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {["0", "1", "2", "3", "4"].map((dp) => (
                    <SelectItem key={dp} value={dp}>
                      {dp} decimal {dp === "1" ? "place" : "places"}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>

          {!initial && (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="unit-compound" className="cursor-pointer">
                  Compound unit
                </Label>
                <span className="text-xs text-muted-foreground">
                  Express one pack or box as a fixed ratio of another unit (e.g.
                  1 BOX = 12 PCS).
                </span>
              </div>
              <Switch
                id="unit-compound"
                disabled={saving}
                checked={!values.isSimple}
                onCheckedChange={(checked) =>
                  setValues({ ...values, isSimple: !checked })
                }
              />
            </div>
          )}

          {initial && (
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
              <Label htmlFor="unit-active" className="cursor-pointer">
                Active
              </Label>
              <Switch
                id="unit-active"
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

      {!values.isSimple && !initial && (
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-base">Primary unit *</Label>
              {simpleUnits.length > 0 ? (
                <Select
                  disabled={saving}
                  value={values.baseUnitId ?? ""}
                  onValueChange={(val) => {
                    const matched = simpleUnits.find((u) => u.id === val);
                    setValues({
                      ...values,
                      baseUnitId: val || null,
                      baseUnit: matched
                        ? (matched.symbol ?? matched.name)
                        : null,
                    });
                  }}
                >
                  <SelectTrigger id="unit-base">
                    <SelectValue placeholder="Select simple unit" />
                  </SelectTrigger>
                  <SelectPopup>
                    {simpleUnits.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.symbol ?? u.name} ({u.name})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              ) : (
                <Input
                  id="unit-base"
                  disabled={saving}
                  value={values.baseUnit ?? ""}
                  onChange={(e) =>
                    setValues({ ...values, baseUnit: e.target.value })
                  }
                  placeholder="e.g. BOX"
                />
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-conv">Conversion *</Label>
              <Input
                id="unit-conv"
                inputMode="decimal"
                disabled={saving}
                value={values.conversion ?? ""}
                onChange={(e) =>
                  setValues({ ...values, conversion: e.target.value })
                }
                placeholder="e.g. 12"
                className="tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="unit-addl">Secondary unit *</Label>
              {secondaryCandidates.length > 0 ? (
                <Select
                  disabled={saving}
                  value={values.secondaryUnitId ?? ""}
                  onValueChange={(val) => {
                    const matched = secondaryCandidates.find(
                      (u) => u.id === val,
                    );
                    setValues({
                      ...values,
                      secondaryUnitId: val || null,
                      additionalUnit: matched
                        ? (matched.symbol ?? matched.name)
                        : null,
                    });
                  }}
                >
                  <SelectTrigger id="unit-addl">
                    <SelectValue placeholder="Select unit" />
                  </SelectTrigger>
                  <SelectPopup>
                    {secondaryCandidates.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.symbol ?? u.name} ({u.name})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              ) : (
                <Input
                  id="unit-addl"
                  disabled={saving}
                  value={values.additionalUnit ?? ""}
                  onChange={(e) =>
                    setValues({ ...values, additionalUnit: e.target.value })
                  }
                  placeholder="e.g. PCS"
                />
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="info-light" className="tabular-nums">
              1 {baseLabel} = {values.conversion || "?"} {addlLabel}
            </Badge>
          </div>

          {(fieldErrors.conversion || fieldErrors.additionalUnit) && (
            <span className="text-xs text-destructive">
              {fieldErrors.conversion || fieldErrors.additionalUnit}
            </span>
          )}
        </div>
      )}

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
          {submitLabel ?? (initial ? "Save changes" : "Create unit")}
        </Button>
      </div>
    </form>
  );
}
