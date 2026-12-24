"use client";

import * as React from "react";
import { TDS_TCS_RULES } from "@coridawn/tax";
import type { StockGroupRow } from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { UnifiedCombobox } from "@coridawn/ui/components/ui/combobox";
import { Divider } from "@coridawn/ui/components/ui/divider";
import { FormField } from "@coridawn/ui/components/ui/field";
import { FormWell } from "@coridawn/ui/components/ui/progressive-well";
import { saveGodownAction } from "../../actions";
import { Grid } from "@coridawn/ui/components/ui/grid";
import { SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { QueryContainer } from "@coridawn/ui/components/ui/query-container";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import {
  CostCentrePicker,
  ProfitCentrePicker,
  type SelectableCentreItem,
} from "@/components/patterns/centre-picker";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { useItemEditor } from "../context/item-context";
import type { ExtendedItemItcEligibility } from "../state/types";
import { MasterPickerCombobox } from "./master-picker-combobox";

const DEFAULT_LEDGER_VALUE = "__default__";

export const ITEM_ITC_OPTIONS: Array<{
  value: ExtendedItemItcEligibility;
  label: string;
  description: string;
}> = [
  {
    value: "eligible",
    label: "Eligible ITC",
    description: "Standard Input Tax Credit claimable on business purchases",
  },
  {
    value: "ineligible_17_5",
    label: "Ineligible (Sec 17(5))",
    description: "Blocked credit under Section 17(5) of the CGST Act",
  },
  {
    value: "capital_goods",
    label: "Capital Goods ITC",
    description: "Machinery, equipment, or asset purchases claimed over useful life",
  },
  {
    value: "input_services",
    label: "Input Services ITC",
    description: "Business services consumed in the course or furtherance of supply",
  },
];

export function resolveStockGroupControllingInheritance(
  groups: ReadonlyArray<StockGroupRow>,
  stockGroupId: string | null | undefined,
): {
  profitCentreId: string | null;
  profitCentreName: string | null;
  profitCentreSourceGroup: string | null;
  costCentreId: string | null;
  costCentreName: string | null;
  costCentreSourceGroup: string | null;
  godownId: string | null;
  godownName: string | null;
  godownSourceGroup: string | null;
} {
  if (!stockGroupId) {
    return {
      profitCentreId: null,
      profitCentreName: null,
      profitCentreSourceGroup: null,
      costCentreId: null,
      costCentreName: null,
      costCentreSourceGroup: null,
      godownId: null,
      godownName: null,
      godownSourceGroup: null,
    };
  }
  const byId = new Map(groups.map((g) => [g.id, g]));
  const visited = new Set<string>();
  let curId: string | null | undefined = stockGroupId;

  let profitCentreId: string | null = null;
  let profitCentreName: string | null = null;
  let profitCentreSourceGroup: string | null = null;
  let costCentreId: string | null = null;
  let costCentreName: string | null = null;
  let costCentreSourceGroup: string | null = null;
  let godownId: string | null = null;
  let godownName: string | null = null;
  let godownSourceGroup: string | null = null;

  while (curId && !visited.has(curId) && visited.size < 16) {
    visited.add(curId);
    const grp = byId.get(curId);
    if (!grp) break;
    if (!profitCentreId && grp.defaultProfitCentreId) {
      profitCentreId = grp.defaultProfitCentreId;
      profitCentreName = grp.defaultProfitCentreName ?? null;
      profitCentreSourceGroup = grp.name;
    }
    if (!costCentreId && grp.defaultCostCentreId) {
      costCentreId = grp.defaultCostCentreId;
      costCentreName = grp.defaultCostCentreName ?? null;
      costCentreSourceGroup = grp.name;
    }
    if (!godownId && grp.defaultGodownId) {
      godownId = grp.defaultGodownId;
      godownName = grp.defaultGodownName ?? null;
      godownSourceGroup = grp.name;
    }
    curId = grp.parentId;
  }

  return {
    profitCentreId,
    profitCentreName,
    profitCentreSourceGroup,
    costCentreId,
    costCentreName,
    costCentreSourceGroup,
    godownId,
    godownName,
    godownSourceGroup,
  };
}

export function ItemControllingCard({
  variant = "overview",
}: {
  variant?: "overview" | "accounting";
}) {
  const { state, dispatch, bundle, isNew, smartDefaultsSuggestion } =
    useItemEditor();
  const { data, extendedControlling } = state;
  const isService = data.itemType === "service";

  const [fallbackCpc, setFallbackCpc] = React.useState<{
    costCentres: SelectableCentreItem[];
    profitCentres: SelectableCentreItem[];
  } | null>(null);

  React.useEffect(() => {
    if (bundle.cpc) return;
    let active = true;
    void getCpcBootstrapAction().then((res) => {
      if (active && res.ok) {
        setFallbackCpc({
          costCentres: res.data.costCentres,
          profitCentres: res.data.profitCentres.filter((p) => !p.isSystem),
        });
      }
    });
    return () => {
      active = false;
    };
  }, [bundle.cpc]);

  const costCentres = React.useMemo<SelectableCentreItem[]>(
    () => bundle.cpc?.costCentres ?? fallbackCpc?.costCentres ?? [],
    [bundle.cpc, fallbackCpc],
  );
  const profitCentres = React.useMemo<SelectableCentreItem[]>(
    () =>
      (bundle.cpc?.profitCentres ?? fallbackCpc?.profitCentres ?? []).filter(
        (p) => !p.isSystem,
      ),
    [bundle.cpc, fallbackCpc],
  );

  const [createdGodowns, setCreatedGodowns] = React.useState<
    typeof bundle.godowns
  >([]);

  const allGodowns = React.useMemo(() => {
    const seen = new Set(bundle.godowns.map((g) => g.id));
    return [
      ...bundle.godowns,
      ...createdGodowns.filter((g) => !seen.has(g.id)),
    ];
  }, [bundle.godowns, createdGodowns]);

  const activeDirectGodowns = React.useMemo(
    () => allGodowns.filter((g) => g.isActive && g.allowDirectStock !== false),
    [allGodowns],
  );

  const handleCreateWarehouse = React.useCallback(
    async (name: string, extra?: Record<string, string | number>) => {
      const parentId =
        extra?.parentId && String(extra.parentId).trim()
          ? String(extra.parentId)
          : null;
      const res = await saveGodownAction({
        name,
        parentId,
        allowDirectStock: true,
        isActive: true,
      });
      if (res.ok && res.data) {
        setCreatedGodowns((prev) =>
          prev.some((g) => g.id === res.data.id) ? prev : [...prev, res.data],
        );
        dispatch({
          type: "SET_FIELD",
          field: "defaultGodownId",
          value: res.data.id,
        });
        return res.data.id;
      }
      throw new Error(
        !res.ok && "error" in res && typeof res.error === "string"
          ? res.error
          : "Failed to create warehouse",
      );
    },
    [dispatch],
  );

  const inherited = React.useMemo(
    () =>
      resolveStockGroupControllingInheritance(bundle.groups, data.stockGroupId),
    [bundle.groups, data.stockGroupId],
  );

  const inheritedPcLabel = inherited.profitCentreId
    ? (profitCentres.find((p) => p.id === inherited.profitCentreId)?.name ??
      inherited.profitCentreName ??
      "Group Profit Centre")
    : null;

  const inheritedGodownLabel = inherited.godownId
    ? (bundle.godowns.find((g) => g.id === inherited.godownId)?.name ??
      inherited.godownName ??
      "Group Warehouse")
    : null;

  const smartPc =
    isNew &&
    smartDefaultsSuggestion?.defaultProfitCentre &&
    smartDefaultsSuggestion.defaultProfitCentre.id !==
      data.defaultProfitCentreId
      ? smartDefaultsSuggestion.defaultProfitCentre
      : null;

  const tdsOptions = React.useMemo(
    () =>
      bundle.tdsSections ??
      TDS_TCS_RULES.filter((r) => r.kind === "tds" && !r.isRepealed).map(
        (r) => ({ code: r.code, label: r.label }),
      ),
    [bundle.tdsSections],
  );

  const incomeOptions = React.useMemo(
    () =>
      bundle.ledgers.income.map((acc) => ({
        value: acc.id,
        label: acc.name,
        badge: acc.code ?? undefined,
        keywords: [acc.name, acc.code ?? ""].filter(Boolean),
      })),
    [bundle.ledgers.income],
  );
  const expenseOptions = React.useMemo(
    () =>
      bundle.ledgers.expense.map((acc) => ({
        value: acc.id,
        label: acc.name,
        badge: acc.code ?? undefined,
        keywords: [acc.name, acc.code ?? ""].filter(Boolean),
      })),
    [bundle.ledgers.expense],
  );

  return (
    <FormWell
      id="card-controlling"
      title="Accounting & Controlling"
      description="Set default cost/profit centres, warehouse, nominal ledgers, and GST/TDS defaults for this item."
      cardClassName="gap-5"
    >
      <QueryContainer className="flex flex-col gap-5">
          <Grid
            gridTemplateColumns="@container (inline-size > 480px) 1fr 1fr, 1fr"
            gap="base"
          >
            <FormField
              label="Profit centre"
              optional
              info="Drives product-vertical revenue and COGS profitability reports. Leave blank to inherit from the Stock Group."
              hint={
                !data.defaultProfitCentreId &&
                inheritedPcLabel &&
                inherited.profitCentreSourceGroup
                  ? `Inherits ${inheritedPcLabel} from ${inherited.profitCentreSourceGroup}`
                  : undefined
              }
            >
              <ProfitCentrePicker
                allowClear
                ariaLabel="Profit centre"
                onChange={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultProfitCentreId",
                    value: id,
                  })
                }
                placeholder={
                  inheritedPcLabel
                    ? `Inherit: ${inheritedPcLabel}`
                    : "Inherit from Stock Group"
                }
                profitCentres={profitCentres}
                suggested={
                  smartPc
                    ? {
                        id: smartPc.id,
                        confidenceLabel: smartPc.confidenceLabel,
                        reason: smartPc.reason,
                      }
                    : null
                }
                value={data.defaultProfitCentreId ?? null}
              />
              {smartPc && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge variant="ai-light">
                    <SparklesIcon className="size-3" />
                    <span>Suggested: {smartPc.name}</span>
                  </Badge>
                  <Button
                    size="sm"
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      dispatch({
                        type: "SET_FIELD",
                        field: "defaultProfitCentreId",
                        value: smartPc.id,
                      });
                      if (
                        smartDefaultsSuggestion?.stockGroup &&
                        !data.stockGroupId
                      ) {
                        dispatch({
                          type: "SET_FIELD",
                          field: "stockGroupId",
                          value: smartDefaultsSuggestion.stockGroup.id,
                        });
                      }
                    }}
                  >
                    Apply
                  </Button>
                </div>
              )}
            </FormField>

            <FormField
              label="Cost centre"
              optional
              info="Resale goods usually inherit Cost Centre per invoice (sales team or department). Set a default only for services or direct expenses like installation or AMC."
            >
              <CostCentrePicker
                allowClear
                ariaLabel="Cost centre"
                costCentres={costCentres}
                onChange={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultCostCentreId",
                    value: id,
                  })
                }
                placeholder={
                  isService ? "Select cost centre" : "Inherit per invoice"
                }
                value={data.defaultCostCentreId ?? null}
              />
            </FormField>
          </Grid>

          <Divider />

          <Grid
            gridTemplateColumns={
              isService
                ? "@container (inline-size > 380px) 1fr 1fr, 1fr"
                : "@container (inline-size > 380px) 1fr 1fr, @container (inline-size > 600px) repeat(3, minmax(0, 1fr)), 1fr"
            }
            gap="base"
          >
            {!isService && (
              <FormField
                id="item-default-godown"
                label="Default warehouse"
                hint={
                  !data.defaultGodownId &&
                  inheritedGodownLabel &&
                  inherited.godownSourceGroup
                    ? `Inherits ${inheritedGodownLabel} from ${inherited.godownSourceGroup}`
                    : undefined
                }
              >
                <MasterPickerCombobox
                  id="item-default-godown"
                  label="Warehouse"
                  options={activeDirectGodowns}
                  placeholder={
                    inheritedGodownLabel
                      ? `Inherit: ${inheritedGodownLabel}`
                      : "Select warehouse"
                  }
                  searchPlaceholder="Search warehouses…"
                  value={data.defaultGodownId ?? null}
                  onSelect={(id) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "defaultGodownId",
                      value: id,
                    })
                  }
                  createTitle="Create warehouse"
                  onCreate={handleCreateWarehouse}
                  createExtraFields={
                    allGodowns.length > 0
                      ? [
                          {
                            key: "parentId",
                            label: "Parent godown (optional)",
                            type: "select",
                            options: allGodowns.map((g) => ({
                              value: g.id,
                              label: g.name,
                            })),
                          },
                        ]
                      : []
                  }
                />
              </FormField>
            )}

            <FormField
              id="item-controlling-itc"
              label="GST ITC eligibility"
              info="Controls whether Input Tax Credit can be claimed on purchases of this item under Section 17(5)."
            >
              <UnifiedCombobox
                id="item-controlling-itc"
                ariaLabel="GST ITC eligibility"
                searchable={false}
                value={extendedControlling.itcEligibility}
                options={ITEM_ITC_OPTIONS}
                onValueChange={(next) => {
                  if (typeof next !== "string" || !next) return;
                  dispatch({
                    type: "SET_EXTENDED_CONTROLLING",
                    patch: {
                      itcEligibility: next as ExtendedItemItcEligibility,
                    },
                  });
                }}
              />
            </FormField>

            <FormField
              label="TDS section"
              optional
              info="Auto-applies TDS deduction section on purchase bills for this service or item."
            >
              <EntityCombobox
                allowClear
                ariaLabel="TDS section"
                clearLabel="No default TDS"
                entityNoun="TDS section"
                entityPlural="TDS sections"
                options={tdsOptions.map((r) => ({
                  id: r.code,
                  label: r.label,
                  keywords: `${r.code} ${r.label}`,
                }))}
                placeholder="No default TDS"
                searchPlaceholder="Search TDS section (e.g. 194C, 194J)…"
                value={extendedControlling.defaultTdsSection ?? ""}
                onValueChange={(val) =>
                  dispatch({
                    type: "SET_EXTENDED_CONTROLLING",
                    patch: { defaultTdsSection: val || null },
                  })
                }
              />
            </FormField>
          </Grid>

          {variant === "overview" && (
            <>
              <Divider />

              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-label font-medium text-foreground">
                    Nominal ledgers
                  </span>
                  <InfoTooltip
                    label="About Nominal ledgers"
                    content="Override default Sales, Purchase, and COGS posting accounts for this item."
                  />
                </div>

                <Grid
                  gridTemplateColumns="@container (inline-size > 380px) 1fr 1fr, @container (inline-size > 600px) repeat(3, minmax(0, 1fr)), 1fr"
                  gap="base"
                >
                  <FormField
                    id="item-controlling-income"
                    label="Sales ledger"
                  >
                    <UnifiedCombobox
                      id="item-controlling-income"
                      ariaLabel="Sales ledger"
                      clearable
                      emptyOption={{
                        label: "Sales Accounts (default)",
                        value: DEFAULT_LEDGER_VALUE,
                      }}
                      options={incomeOptions}
                      value={data.incomeAccountId || DEFAULT_LEDGER_VALUE}
                      onValueChange={(next) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "incomeAccountId",
                          value:
                            typeof next !== "string" ||
                            !next ||
                            next === DEFAULT_LEDGER_VALUE
                              ? null
                              : next,
                        })
                      }
                    />
                  </FormField>

                  <FormField
                    id="item-controlling-expense"
                    label="Purchase ledger"
                  >
                    <UnifiedCombobox
                      id="item-controlling-expense"
                      ariaLabel="Purchase ledger"
                      clearable
                      emptyOption={{
                        label: "Purchase Accounts (default)",
                        value: DEFAULT_LEDGER_VALUE,
                      }}
                      options={expenseOptions}
                      value={data.expenseAccountId || DEFAULT_LEDGER_VALUE}
                      onValueChange={(next) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "expenseAccountId",
                          value:
                            typeof next !== "string" ||
                            !next ||
                            next === DEFAULT_LEDGER_VALUE
                              ? null
                              : next,
                        })
                      }
                    />
                  </FormField>

                  <FormField
                    id="item-controlling-cogs"
                    label="COGS ledger"
                  >
                    <UnifiedCombobox
                      id="item-controlling-cogs"
                      ariaLabel="COGS ledger"
                      clearable
                      emptyOption={{
                        label: "Cost of Goods Sold (default)",
                        value: DEFAULT_LEDGER_VALUE,
                      }}
                      options={expenseOptions}
                      value={data.cogsAccountId || DEFAULT_LEDGER_VALUE}
                      onValueChange={(next) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "cogsAccountId",
                          value:
                            typeof next !== "string" ||
                            !next ||
                            next === DEFAULT_LEDGER_VALUE
                              ? null
                              : next,
                        })
                      }
                    />
                  </FormField>
                </Grid>
              </div>
            </>
          )}
      </QueryContainer>
    </FormWell>
  );
}
