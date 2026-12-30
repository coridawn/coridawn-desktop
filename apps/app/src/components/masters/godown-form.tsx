"use client";

import * as React from "react";
import {
  GODOWN_TYPES,
  GODOWN_TYPE_PRESETS,
  type GodownType,
} from "@coridawn/contracts";
import type { GodownRow } from "@coridawn/services/stock";
import type { SelectableCentreItem } from "@/components/patterns/centre-picker";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import {
  getPartyDefaultOptionsAction,
  type BranchOption,
} from "@/app/(shell)/items/actions";
import {
  defaultGodownValues,
  godownFormSchema,
  type GodownFormParsed,
  type GodownFormValues,
} from "@coridawn/validation/masters";
import { IndianStateCombobox } from "@/components/patterns/indian-state-combobox";
import { IndianAddressAutocomplete } from "@/components/integrations/indian-address-autocomplete";
import { LocationCornerMap } from "@/components/integrations/location-mini-map-card";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  FormCard,
  FormCardBody,
  FormCardCollapsible,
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

export type GodownSubmitValues = GodownFormParsed & {
  branchGstinId?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
};

export interface GodownFormProps {
  initial?: GodownRow | null;
  godowns?: GodownRow[];
  branches?: BranchOption[];
  companyStateCode?: string | null;
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (
    values: GodownSubmitValues,
    dupAck?: { acknowledgeSimilar: boolean; acknowledgedMatchIds: string[] },
  ) => Promise<void> | void;
  onCancel?: () => void;
}

export function GodownForm({
  initial,
  godowns = [],
  branches: branchesProp,
  companyStateCode,
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: GodownFormProps) {
  const [branchGstinId, setBranchGstinId] = React.useState<string | null>(
    initial?.branchGstinId ?? null,
  );
  const [defaultCostCentreId, setDefaultCostCentreId] = React.useState<
    string | null
  >(initial?.defaultCostCentreId ?? null);
  const [defaultProfitCentreId, setDefaultProfitCentreId] = React.useState<
    string | null
  >(initial?.defaultProfitCentreId ?? null);
  const [costCentres, setCostCentres] = React.useState<SelectableCentreItem[]>(
    [],
  );
  const [profitCentres, setProfitCentres] = React.useState<
    SelectableCentreItem[]
  >([]);
  const [loadedBranches, setLoadedBranches] = React.useState<BranchOption[]>(
    [],
  );
  const [values, setValues] = React.useState<GodownFormValues>(() =>
    initial
      ? defaultGodownValues(
          { stateCode: companyStateCode },
          {
            name: initial.name,
            code: initial.code,
            parentId: initial.parentId,
            parentName: initial.parentName,
            alias: initial.alias,
            isDefault: initial.isDefault,
            isPrimary: initial.isPrimary,
            godownType: initial.godownType,
            allowDirectStock: initial.allowDirectStock,
            includeInStockReports: initial.includeInStockReports,
            includeInAvailableStock: initial.includeInAvailableStock,
            rollupToParentReports: initial.rollupToParentReports,
            branchGstin: initial.branchGstin ?? null,
            address: initial.address,
            city: initial.city,
            stateCode: initial.stateCode ?? companyStateCode ?? null,
            pincode: initial.pincode,
            placeId: initial.placeId ?? null,
            latitude: initial.latitude ?? null,
            longitude: initial.longitude ?? null,
            geoRefreshedAt: initial.geoRefreshedAt ?? null,
            geocodePrecision: initial.geocodePrecision ?? null,
            managerName: initial.managerName,
            contactPhone: initial.contactPhone,
            isActive: initial.isActive,
          },
        )
      : defaultGodownValues({ stateCode: companyStateCode }),
  );
  const [addressSearch, setAddressSearch] = React.useState("");
  const [placesFillActive, setPlacesFillActive] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const duplicateCheck = useDuplicateCheck({
    entity: "godown",
    candidate: {
      name: values.name,
      code: values.code,
      alias: values.alias,
    },
    excludeId: initial?.id ?? null,
  });

  React.useEffect(() => {
    setValues(
      initial
        ? defaultGodownValues(
            { stateCode: companyStateCode },
            {
              name: initial.name,
              code: initial.code,
              parentId: initial.parentId,
              parentName: initial.parentName,
              alias: initial.alias,
              isDefault: initial.isDefault,
              isPrimary: initial.isPrimary,
              godownType: initial.godownType,
              allowDirectStock: initial.allowDirectStock,
              includeInStockReports: initial.includeInStockReports,
              includeInAvailableStock: initial.includeInAvailableStock,
              rollupToParentReports: initial.rollupToParentReports,
              branchGstin: initial.branchGstin ?? null,
              address: initial.address,
              city: initial.city,
              stateCode: initial.stateCode ?? companyStateCode ?? null,
              pincode: initial.pincode,
              managerName: initial.managerName,
              contactPhone: initial.contactPhone,
              isActive: initial.isActive,
            },
          )
        : defaultGodownValues({ stateCode: companyStateCode }),
    );
    setFieldErrors({});
    setBranchGstinId(initial?.branchGstinId ?? null);
    setDefaultCostCentreId(initial?.defaultCostCentreId ?? null);
    setDefaultProfitCentreId(initial?.defaultProfitCentreId ?? null);
  }, [initial, companyStateCode]);

  React.useEffect(() => {
    let active = true;
    void getCpcBootstrapAction().then((res) => {
      if (!active || !res.ok) return;
      setCostCentres(res.data.costCentres);
      setProfitCentres(res.data.profitCentres.filter((p) => !p.isSystem));
    });
    if (!branchesProp || branchesProp.length === 0) {
      void getPartyDefaultOptionsAction().then((res) => {
        if (active && res.ok) {
          setLoadedBranches(res.data.branches);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [branchesProp]);

  const branchOptions = React.useMemo(
    () =>
      branchesProp && branchesProp.length > 0 ? branchesProp : loadedBranches,
    [branchesProp, loadedBranches],
  );

  // Cycle-safe parent options: exclude self & any descendant whose hierarchyPath contains initial.id
  const parentCandidates = React.useMemo(
    () =>
      godowns.filter((g) => {
        if (!initial) return true;
        if (g.id === initial.id) return false;
        const segments = (g.hierarchyPath || "").split("/");
        return !segments.includes(initial.id);
      }),
    [godowns, initial],
  );
  const parentTreeOptions = React.useMemo(
    () => buildHierarchicalOptions(parentCandidates),
    [parentCandidates],
  );

  const selectedType = (values.godownType ?? "standard") as GodownType;
  const activePreset = GODOWN_TYPE_PRESETS[selectedType];

  const handleTypeChange = (nextType: GodownType) => {
    const preset = GODOWN_TYPE_PRESETS[nextType];
    setValues((prev) => ({
      ...prev,
      godownType: nextType,
      allowDirectStock: preset.allowDirectStock,
      includeInStockReports: preset.includeInStockReports,
      includeInAvailableStock: preset.includeInAvailableStock,
      rollupToParentReports: preset.rollupToParentReports,
      isDefault: preset.allowDirectStock ? prev.isDefault : false,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = godownFormSchema.safeParse({
      ...values,
      code: values.code?.trim() || null,
      parentId: values.parentId || null,
      parentName: values.parentName?.trim() || null,
      alias: values.alias?.trim() || null,
      branchGstin: values.branchGstin?.trim().toUpperCase() || null,
      address: values.address?.trim() || null,
      city: values.city?.trim() || null,
      stateCode: values.stateCode?.trim() || null,
      pincode: values.pincode?.trim() || null,
      managerName: values.managerName?.trim() || null,
      contactPhone: values.contactPhone?.trim() || null,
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
        branchGstinId,
        defaultCostCentreId,
        defaultProfitCentreId,
      },
      {
        acknowledgeSimilar: duplicateCheck.acknowledged,
        acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
      },
    );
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

      {initial &&
        [values.address, values.city, values.pincode].some((p) =>
          Boolean(p && p.trim()),
        ) && (
          <LocationCornerMap
            entityType="godown"
            entityId={initial.id}
            title={initial.name}
            address={values.address}
            city={values.city}
            pincode={values.pincode}
            stateCode={values.stateCode}
            latitude={initial.latitude}
            longitude={initial.longitude}
            geoRefreshedAt={initial.geoRefreshedAt}
            geocodePrecision={initial.geocodePrecision}
            canRefreshLocation={!saving}
            className="pb-2"
          >
            <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {initial.name}
              </span>
              <span>
                {[values.address, values.city, values.pincode]
                  .filter((p) => Boolean(p && p.trim()))
                  .join(", ")}
              </span>
            </div>
          </LocationCornerMap>
        )}

      <FormCard>
        <FormCardHeader
          title="Godown identity & hierarchy"
          description="Warehouse, rack, job-worker site, or pure grouping container."
        />
        <FormCardBody>
          <div className="grid gap-3 sm:grid-cols-2">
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
                <span className="text-xs text-destructive">
                  {fieldErrors.name}
                </span>
              )}
              <DuplicateHint state={duplicateCheck} compact />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="godown-code">Short code</Label>
              <Input
                id="godown-code"
                disabled={saving}
                value={values.code ?? ""}
                onChange={(e) => setValues({ ...values, code: e.target.value })}
                placeholder="e.g. WH-PNQ-01"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="godown-parent">Parent godown</Label>
              <HierarchicalCombobox
                id="godown-parent"
                disabled={saving}
                options={parentTreeOptions}
                value={values.parentId ?? null}
                onValueChange={(nextId) => {
                  const parentObj = parentCandidates.find(
                    (g) => g.id === nextId,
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
                searchPlaceholder="Search parent godown..."
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="godown-type">Godown classification</Label>
              <Select
                disabled={saving}
                value={selectedType}
                onValueChange={(val) => {
                  if (val) handleTypeChange(val as GodownType);
                }}
              >
                <SelectTrigger id="godown-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {GODOWN_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {GODOWN_TYPE_PRESETS[t].label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>

          <Alert variant={selectedType === "standard" ? "info" : "warning"}>
            <AlertDescription>{activePreset.description}</AlertDescription>
          </Alert>
        </FormCardBody>
      </FormCard>

      <FormCard>
        <FormCardHeader
          title="Reporting & inventory rules"
          description="Control direct stock posting, sellable availability, and parent rollups."
        />
        <FormCardBody>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="gd-direct" className="cursor-pointer">
                  Allow direct stock
                </Label>
                <span className="text-xs text-muted-foreground">
                  Off for pure container/grouping folders
                </span>
              </div>
              <Switch
                id="gd-direct"
                disabled={saving || selectedType === "sub_godown_group"}
                checked={Boolean(values.allowDirectStock)}
                onCheckedChange={(checked) =>
                  setValues({
                    ...values,
                    allowDirectStock: checked,
                    isDefault: checked ? values.isDefault : false,
                  })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="gd-default" className="cursor-pointer">
                  Default godown
                </Label>
                <span className="text-xs text-muted-foreground">
                  Pre-selected on new invoices & GRNs
                </span>
              </div>
              <Switch
                id="gd-default"
                disabled={saving || !values.allowDirectStock}
                checked={Boolean(values.isDefault)}
                onCheckedChange={(checked) =>
                  setValues({ ...values, isDefault: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="gd-reports" className="cursor-pointer">
                  Include in Stock Reports
                </Label>
                <span className="text-xs text-muted-foreground">
                  Off for third-party stock held with us
                </span>
              </div>
              <Switch
                id="gd-reports"
                disabled={saving}
                checked={Boolean(values.includeInStockReports)}
                onCheckedChange={(checked) =>
                  setValues({ ...values, includeInStockReports: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="gd-available" className="cursor-pointer">
                  Include in Sellable Stock
                </Label>
                <span className="text-xs text-muted-foreground">
                  Off for damaged/quarantine & reorder checks
                </span>
              </div>
              <Switch
                id="gd-available"
                disabled={saving}
                checked={Boolean(values.includeInAvailableStock)}
                onCheckedChange={(checked) =>
                  setValues({ ...values, includeInAvailableStock: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="gd-rollup" className="cursor-pointer">
                  Roll up to parent godown
                </Label>
                <span className="text-xs text-muted-foreground">
                  Aggregate stock totals upward in hierarchy
                </span>
              </div>
              <Switch
                id="gd-rollup"
                disabled={saving}
                checked={Boolean(values.rollupToParentReports)}
                onCheckedChange={(checked) =>
                  setValues({ ...values, rollupToParentReports: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="gd-active" className="cursor-pointer">
                  Active
                </Label>
                <span className="text-xs text-muted-foreground">
                  Inactive godowns cannot post new movements
                </span>
              </div>
              <Switch
                id="gd-active"
                disabled={saving}
                checked={values.isActive ?? true}
                onCheckedChange={(checked) =>
                  setValues({ ...values, isActive: checked })
                }
              />
            </div>
          </div>
        </FormCardBody>
      </FormCard>

      <FormCard>
        <FormCardHeader
          title="Branch GSTIN & controlling defaults"
          description="Link this warehouse to a state/branch GSTIN and default Cost & Profit Centres."
        />
        <FormCardBody>
          <div className="flex flex-col gap-1.5">
            <Label>Linked Branch / GSTIN registration</Label>
            <EntityCombobox
              allowClear
              ariaLabel="Linked branch or GSTIN"
              clearLabel="Company primary GSTIN"
              disabled={saving}
              entityNoun="branch"
              entityPlural="branches"
              options={branchOptions.map((b) => ({
                id: b.id,
                label: b.branchGstin ? `${b.name} (${b.branchGstin})` : b.name,
                keywords: `${b.name} ${b.branchGstin ?? ""}`,
              }))}
              placeholder="Company primary GSTIN"
              searchPlaceholder="Search branch or GSTIN..."
              value={branchGstinId ?? ""}
              onValueChange={(val) => {
                const nextId = val || null;
                setBranchGstinId(nextId);
                const selected = branchOptions.find((b) => b.id === nextId);
                if (selected) {
                  setValues((prev) => ({
                    ...prev,
                    branchGstin: selected.branchGstin ?? prev.branchGstin,
                    stateCode: selected.stateCode ?? prev.stateCode,
                  }));
                }
              }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>Default Profit Centre</Label>
              <ProfitCentrePicker
                allowClear
                ariaLabel="Warehouse default profit centre"
                disabled={saving}
                onChange={(id) => setDefaultProfitCentreId(id)}
                placeholder="None (derive from item / company)"
                profitCentres={profitCentres}
                value={defaultProfitCentreId}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Default Cost Centre</Label>
              <CostCentrePicker
                allowClear
                ariaLabel="Warehouse default cost centre"
                costCentres={costCentres}
                disabled={saving}
                onChange={(id, item) => {
                  setDefaultCostCentreId(id);
                  if (
                    item?.defaultProfitCentreId &&
                    !defaultProfitCentreId &&
                    profitCentres.some(
                      (p) => p.id === item.defaultProfitCentreId,
                    )
                  ) {
                    setDefaultProfitCentreId(item.defaultProfitCentreId);
                  }
                }}
                placeholder="None (derive from team / dept)"
                value={defaultCostCentreId}
              />
            </div>
          </div>
        </FormCardBody>
      </FormCard>

      <FormCardCollapsible
        title="Dispatch address, GSTIN & manager (optional)"
        description="Branch GSTIN, PIN code for E-Way Bill dispatch, and contact details."
        defaultOpen={Boolean(
          values.branchGstin ||
          values.city ||
          values.pincode ||
          values.address ||
          values.managerName ||
          values.contactPhone,
        )}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-state">Dispatch State / UT</Label>
            <IndianStateCombobox
              id="godown-state"
              allowClear
              disabled={saving}
              value={values.stateCode ?? ""}
              onValueChange={(code) =>
                setValues({ ...values, stateCode: code || null })
              }
              placeholder="Same as company"
            />
            {fieldErrors.stateCode && (
              <span className="text-xs text-destructive">
                {fieldErrors.stateCode}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-gstin">Branch GSTIN (optional)</Label>
            <Input
              id="godown-gstin"
              disabled={saving}
              maxLength={15}
              value={values.branchGstin ?? ""}
              onChange={(e) =>
                setValues({
                  ...values,
                  branchGstin: e.target.value.toUpperCase(),
                })
              }
              placeholder="15-char GSTIN if separate branch"
            />
            {fieldErrors.branchGstin && (
              <span className="text-xs text-destructive">
                {fieldErrors.branchGstin}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-city">City</Label>
            <Input
              id="godown-city"
              disabled={saving}
              value={values.city ?? ""}
              onChange={(e) => setValues({ ...values, city: e.target.value })}
              placeholder="e.g. Bhiwandi"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-pincode">PIN code (for E-Way Bill)</Label>
            <Input
              id="godown-pincode"
              disabled={saving}
              maxLength={6}
              inputMode="numeric"
              className="tabular-nums"
              value={values.pincode ?? ""}
              onChange={(e) =>
                setValues({ ...values, pincode: e.target.value })
              }
              placeholder="e.g. 421302"
            />
            {fieldErrors.pincode && (
              <span className="text-xs text-destructive">
                {fieldErrors.pincode}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-manager">Manager / In-charge</Label>
            <Input
              id="godown-manager"
              disabled={saving}
              value={values.managerName ?? ""}
              onChange={(e) =>
                setValues({ ...values, managerName: e.target.value })
              }
              placeholder="Optional contact person"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-phone">Contact phone</Label>
            <Input
              id="godown-phone"
              disabled={saving}
              value={values.contactPhone ?? ""}
              onChange={(e) =>
                setValues({ ...values, contactPhone: e.target.value })
              }
              placeholder="Optional phone"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="godown-address-search">
                Address search (optional)
              </Label>
              {placesFillActive && (
                <div className="flex items-center gap-1.5">
                  <Badge variant="success-light" size="xs">
                    Filled from Google Maps
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      setAddressSearch("");
                      setPlacesFillActive(false);
                      setValues({
                        ...values,
                        placeId: null,
                        latitude: null,
                        longitude: null,
                        geoRefreshedAt: null,
                        geocodePrecision: null,
                      });
                    }}
                  >
                    Clear
                  </Button>
                </div>
              )}
            </div>
            <IndianAddressAutocomplete
              id="godown-address-search"
              value={addressSearch}
              stateCode={values.stateCode}
              pincode={values.pincode}
              clearOnSelect
              placeholder="Search building, street, or business on Google Maps..."
              onChange={setAddressSearch}
              onPlaceResolved={(place) => {
                setAddressSearch("");
                setPlacesFillActive(true);
                setValues({
                  ...values,
                  address: place.formattedAddress || place.addressLine1,
                  placeId: place.placeId,
                  latitude: place.latitude,
                  longitude: place.longitude,
                  geoRefreshedAt: place.geoRefreshedAt,
                  geocodePrecision: place.geocodePrecision ?? "PLACE_ID",
                  ...(place.city ? { city: place.city } : {}),
                  ...(place.pincode ? { pincode: place.pincode } : {}),
                  ...(place.gstStateCode
                    ? { stateCode: place.gstStateCode }
                    : {}),
                });
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="godown-address">Warehouse street address</Label>
            <Input
              id="godown-address"
              disabled={saving}
              value={values.address ?? ""}
              onChange={(e) => {
                setPlacesFillActive(false);
                setValues({
                  ...values,
                  address: e.target.value,
                  placeId: null,
                  latitude: null,
                  longitude: null,
                  geoRefreshedAt: null,
                  geocodePrecision: null,
                });
              }}
              placeholder="Plot, industrial estate, landmark"
            />
          </div>
        </div>
      </FormCardCollapsible>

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
          {submitLabel ?? (initial ? "Save changes" : "Create godown")}
        </Button>
      </div>
    </form>
  );
}
