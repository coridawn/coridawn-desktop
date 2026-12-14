"use client";

import * as React from "react";
import {
  resolveInheritedGroupDefaults,
  VALUATION_METHODS,
} from "@coridawn/contracts";
import type { GodownRow, StockGroupRow } from "@coridawn/services/stock";
import type { SelectableCentreItem } from "@/components/patterns/centre-picker";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import { getPartyDefaultOptionsAction } from "@/app/(shell)/items/actions";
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

export type StockGroupSubmitValues = StockGroupFormParsed & {
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultGodownId?: string | null;
};

export interface StockGroupFormProps {
  initial?: StockGroupRow | null;
  groups: StockGroupRow[];
  godowns?: GodownRow[];
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (
    values: StockGroupSubmitValues,
    dupAck?: { acknowledgeSimilar: boolean; acknowledgedMatchIds: string[] },
  ) => Promise<void> | void;
  onCancel?: () => void;
}

const INHERIT_VALUE = "__inherit__";

export function StockGroupForm({
  initial,
  groups,
  godowns: godownsProp,
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: StockGroupFormProps) {
  const [defaultCostCentreId, setDefaultCostCentreId] = React.useState<
    string | null
  >(initial?.defaultCostCentreId ?? null);
  const [defaultProfitCentreId, setDefaultProfitCentreId] = React.useState<
    string | null
  >(initial?.defaultProfitCentreId ?? null);
  const [defaultGodownId, setDefaultGodownId] = React.useState<string | null>(
    initial?.defaultGodownId ?? null,
  );
  const [costCentres, setCostCentres] = React.useState<SelectableCentreItem[]>(
    [],
  );
  const [profitCentres, setProfitCentres] = React.useState<
    SelectableCentreItem[]
  >([]);
  const [loadedGodowns, setLoadedGodowns] = React.useState<
    Array<{ id: string; name: string }>
  >([]);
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
    setDefaultCostCentreId(initial?.defaultCostCentreId ?? null);
    setDefaultProfitCentreId(initial?.defaultProfitCentreId ?? null);
    setDefaultGodownId(initial?.defaultGodownId ?? null);
  }, [initial]);

  React.useEffect(() => {
    let active = true;
    void getCpcBootstrapAction().then((res) => {
      if (!active || !res.ok) return;
      setCostCentres(res.data.costCentres);
      setProfitCentres(res.data.profitCentres.filter((p) => !p.isSystem));
    });
    if (!godownsProp || godownsProp.length === 0) {
      void getPartyDefaultOptionsAction().then((res) => {
        if (active && res.ok) {
          setLoadedGodowns(res.data.godowns);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [godownsProp]);

  const godownOptions = React.useMemo(() => {
    if (godownsProp && godownsProp.length > 0) {
      return godownsProp
        .filter((g) => g.isActive && g.allowDirectStock !== false)
        .map((g) => ({ id: g.id, name: g.name }));
    }
    return loadedGodowns;
  }, [godownsProp, loadedGodowns]);

  const inheritedControlling = React.useMemo(() => {
    const byId = new Map(groups.map((g) => [g.id, g]));
    const visited = new Set<string>();
    let curId = values.parentId ?? null;
    let profitCentreId: string | null = null;
    let profitCentreSource: string | null = null;
    let costCentreId: string | null = null;
    let costCentreSource: string | null = null;
    let godownId: string | null = null;
    let godownSource: string | null = null;

    while (curId && !visited.has(curId) && visited.size < 16) {
      visited.add(curId);
      const grp = byId.get(curId);
      if (!grp) break;
      if (!profitCentreId && grp.defaultProfitCentreId) {
        profitCentreId = grp.defaultProfitCentreId;
        profitCentreSource = grp.name;
      }
      if (!costCentreId && grp.defaultCostCentreId) {
        costCentreId = grp.defaultCostCentreId;
        costCentreSource = grp.name;
      }
      if (!godownId && grp.defaultGodownId) {
        godownId = grp.defaultGodownId;
        godownSource = grp.name;
      }
      curId = grp.parentId ?? null;
    }

    return {
      profitCentreId,
      profitCentreSource,
      costCentreId,
      costCentreSource,
      godownId,
      godownSource,
    };
  }, [groups, values.parentId]);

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
    await onSubmit(
      {
        ...parsed.data,
        defaultCostCentreId,
        defaultProfitCentreId,
        defaultGodownId,
      },
      {
        acknowledgeSimilar: duplicateCheck.acknowledged,
        acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
      },
    );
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

      <FormCard>
        <FormCardHeader
          title="Controlling & warehouse defaults"
          description="Inherited automatically by child groups and items unless overridden."
          badge={
            inheritedControlling.profitCentreSource ||
            inheritedControlling.godownSource ? (
              <Badge variant="info-light">
                Inherits from{" "}
                {inheritedControlling.profitCentreSource ??
                  inheritedControlling.godownSource}
              </Badge>
            ) : undefined
          }
        />
        <FormCardBody>
          {(() => {
            const effectivePcId =
              defaultProfitCentreId ?? inheritedControlling.profitCentreId;
            const effectivePcName = effectivePcId
              ? (profitCentres.find((p) => p.id === effectivePcId)?.name ||
                (effectivePcId === initial?.defaultProfitCentreId
                  ? initial?.defaultProfitCentreName
                  : null) ||
                "Configured Profit Centre")
              : null;
            const inheritedPcName = inheritedControlling.profitCentreId
              ? (profitCentres.find(
                  (p) => p.id === inheritedControlling.profitCentreId,
                )?.name ?? "Parent Profit Centre")
              : null;
            const inheritedCcName = inheritedControlling.costCentreId
              ? (costCentres.find(
                  (c) => c.id === inheritedControlling.costCentreId,
                )?.name ?? "Parent Cost Centre")
              : null;
            const effectiveGodownId =
              defaultGodownId ?? inheritedControlling.godownId;
            const effectiveGodownName = effectiveGodownId
              ? (godownOptions.find((g) => g.id === effectiveGodownId)?.name ||
                (effectiveGodownId === initial?.defaultGodownId
                  ? initial?.defaultGodownName
                  : null) ||
                "Configured Warehouse")
              : null;
            const inheritedGodownName = inheritedControlling.godownId
              ? (godownOptions.find(
                  (g) => g.id === inheritedControlling.godownId,
                )?.name ?? "Parent Warehouse")
              : null;

            return (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label>Default Profit Centre (Product Vertical)</Label>
                    <ProfitCentrePicker
                      allowClear
                      ariaLabel="Group default profit centre"
                      disabled={saving}
                      fallbackLabel={
                        initial?.defaultProfitCentreName ??
                        "Selected Profit Centre"
                      }
                      onChange={(id) => setDefaultProfitCentreId(id)}
                      placeholder={
                        inheritedPcName
                          ? `Inherit (${inheritedPcName})`
                          : "None (derive on item/entry)"
                      }
                      profitCentres={profitCentres}
                      value={defaultProfitCentreId}
                    />
                    <span className="text-xs text-muted-foreground">
                      Child items in this group inherit this product vertical for
                      revenue and COGS reporting.
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label>Default Receiving Warehouse / Godown</Label>
                    <EntityCombobox
                      allowClear
                      ariaLabel="Group default receiving warehouse"
                      clearLabel={
                        inheritedGodownName
                          ? `Inherit (${inheritedGodownName})`
                          : "Company default"
                      }
                      disabled={saving}
                      entityNoun="warehouse"
                      entityPlural="warehouses"
                      options={godownOptions.map((g) => ({
                        id: g.id,
                        label: g.name,
                        keywords: g.name,
                      }))}
                      placeholder={
                        inheritedGodownName
                          ? `Inherit (${inheritedGodownName})`
                          : "Company default"
                      }
                      searchPlaceholder="Search warehouse / godown..."
                      value={defaultGodownId ?? ""}
                      onValueChange={(val) => setDefaultGodownId(val || null)}
                    />
                    <span className="text-xs text-muted-foreground">
                      Default storage location for incoming purchase and opening
                      stock of items in this group.
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label>
                    Default Cost Centre (optional — mainly for service groups)
                  </Label>
                  <CostCentrePicker
                    allowClear
                    ariaLabel="Group default cost centre"
                    costCentres={costCentres}
                    disabled={saving}
                    fallbackLabel={
                      initial?.defaultCostCentreName ?? "Selected Cost Centre"
                    }
                    onChange={(id) => setDefaultCostCentreId(id)}
                    placeholder={
                      inheritedCcName
                        ? `Inherit (${inheritedCcName})`
                        : "None (derive from team / invoice)"
                    }
                    value={defaultCostCentreId}
                  />
                  <span className="text-xs text-muted-foreground">
                    Leave empty for goods/resale groups (cost centre comes from
                    salesperson or department per invoice). Set only for service
                    or direct expense groups.
                  </span>
                </div>

                {(effectivePcName || effectiveGodownName) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                    <span>Child items inherit:</span>
                    {effectivePcName && (
                      <Badge variant="info-light">
                        Profit Centre: {effectivePcName}
                      </Badge>
                    )}
                    {effectiveGodownName && (
                      <Badge variant="outline">
                        Warehouse: {effectiveGodownName}
                      </Badge>
                    )}
                  </div>
                )}
              </>
            );
          })()}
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
