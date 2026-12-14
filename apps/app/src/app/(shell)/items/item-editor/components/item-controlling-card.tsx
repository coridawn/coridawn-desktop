"use client";

import * as React from "react";
import { TDS_TCS_RULES } from "@coridawn/tax";
import type { StockGroupRow } from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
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
}> = [
  { value: "eligible", label: "Eligible (Standard Input Tax Credit)" },
  {
    value: "ineligible_17_5",
    label: "Ineligible — Blocked Credit (Sec 17(5))",
  },
  { value: "capital_goods", label: "Capital Goods ITC" },
  { value: "input_services", label: "Input Services ITC" },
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

  const activeDirectGodowns = React.useMemo(
    () =>
      bundle.godowns.filter((g) => g.isActive && g.allowDirectStock !== false),
    [bundle.godowns],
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

  const incomeItems = React.useMemo(
    () => [
      { value: DEFAULT_LEDGER_VALUE, label: "(Default: Sales Accounts)" },
      ...bundle.ledgers.income.map((acc) => ({
        value: acc.id,
        label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
      })),
    ],
    [bundle.ledgers.income],
  );
  const expenseItems = React.useMemo(
    () => [
      { value: DEFAULT_LEDGER_VALUE, label: "(Default: Purchase / Expense)" },
      ...bundle.ledgers.expense.map((acc) => ({
        value: acc.id,
        label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
      })),
    ],
    [bundle.ledgers.expense],
  );
  const cogsItems = React.useMemo(
    () => [
      {
        value: DEFAULT_LEDGER_VALUE,
        label: "(Default: Cost of Goods Sold)",
      },
      ...bundle.ledgers.expense.map((acc) => ({
        value: acc.id,
        label: `${acc.name}${acc.code ? ` [${acc.code}]` : ""}`,
      })),
    ],
    [bundle.ledgers.expense],
  );

  return (
    <FormCard id="card-controlling">
      <FormCardHeader
        title="Accounting & Controlling (Cost & Profit Centres)"
        description="Configure product vertical reporting, cost allocation, default warehouse, nominal ledgers, and GST/TDS defaults."
        badge={
          !data.defaultProfitCentreId &&
          inheritedPcLabel &&
          inherited.profitCentreSourceGroup ? (
            <Badge variant="info-light">
              Inheriting: {inheritedPcLabel} (from{" "}
              {inherited.profitCentreSourceGroup})
            </Badge>
          ) : undefined
        }
      />
      <FormCardBody>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-foreground">
                Default Profit Centre (Product Vertical)
              </Label>
              {!data.defaultProfitCentreId &&
                inheritedPcLabel &&
                inherited.profitCentreSourceGroup && (
                  <Badge variant="info-light">
                    Inheriting: {inheritedPcLabel} (from{" "}
                    {inherited.profitCentreSourceGroup})
                  </Badge>
                )}
            </div>
            <ProfitCentrePicker
              allowClear
              ariaLabel="Default Profit Centre (Product Vertical)"
              onChange={(id) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "defaultProfitCentreId",
                  value: id,
                })
              }
              placeholder={
                inheritedPcLabel
                  ? `Inheriting: ${inheritedPcLabel}`
                  : "None (derive from Stock Group)"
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
              <div className="flex flex-wrap items-center gap-2">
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
                  Apply suggestion
                </Button>
              </div>
            )}
            <span className="text-xs text-muted-foreground">
              Drives Product Vertical revenue and COGS profitability reports.
              Automatically inherits from Stock Group when left blank.
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-foreground">
              Default Cost Centre (Optional — usually empty for Stock Items)
            </Label>
            <CostCentrePicker
              allowClear
              ariaLabel="Default Cost Centre"
              costCentres={costCentres}
              onChange={(id) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "defaultCostCentreId",
                  value: id,
                })
              }
              placeholder={
                isService
                  ? "Select delivery / department cost centre..."
                  : "Leave empty (derive per invoice team)"
              }
              value={data.defaultCostCentreId ?? null}
            />
            <span className="text-xs text-muted-foreground">
              Goods and resale items normally inherit Cost Centre dynamically
              per invoice (Sales Team / Department). Set this only for Service
              or Direct Expense items (e.g., Installation Service, AMC Support).
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {!isService && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="item-default-godown" className="text-foreground">
                  Default Warehouse / Godown
                </Label>
                {!data.defaultGodownId &&
                  inheritedGodownLabel &&
                  inherited.godownSourceGroup && (
                    <Badge variant="outline">
                      Inherits: {inheritedGodownLabel}
                    </Badge>
                  )}
              </div>
              <MasterPickerCombobox
                id="item-default-godown"
                label="Default Godown"
                options={activeDirectGodowns}
                placeholder={
                  inheritedGodownLabel
                    ? `Inheriting: ${inheritedGodownLabel}`
                    : "Select default storage godown..."
                }
                searchPlaceholder="Search godowns..."
                value={data.defaultGodownId ?? null}
                onSelect={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultGodownId",
                    value: id,
                  })
                }
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-controlling-itc" className="text-foreground">
              Default GST ITC Eligibility
            </Label>
            <Select
              items={ITEM_ITC_OPTIONS}
              value={extendedControlling.itcEligibility}
              onValueChange={(next) => {
                if (!next) return;
                dispatch({
                  type: "SET_EXTENDED_CONTROLLING",
                  patch: {
                    itcEligibility: next as ExtendedItemItcEligibility,
                  },
                });
              }}
            >
              <SelectTrigger id="item-controlling-itc">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {ITEM_ITC_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-foreground">
              Default TDS Section (optional)
            </Label>
            <EntityCombobox
              allowClear
              ariaLabel="Default TDS section"
              clearLabel="None (no default TDS)"
              entityNoun="TDS section"
              entityPlural="TDS sections"
              options={tdsOptions.map((r) => ({
                id: r.code,
                label: r.label,
                keywords: `${r.code} ${r.label}`,
              }))}
              placeholder="None (no default TDS)"
              searchPlaceholder="Search TDS section (e.g. 194C, 194J)..."
              value={extendedControlling.defaultTdsSection ?? ""}
              onValueChange={(val) =>
                dispatch({
                  type: "SET_EXTENDED_CONTROLLING",
                  patch: { defaultTdsSection: val || null },
                })
              }
            />
          </div>
        </div>

        {variant === "overview" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-controlling-income"
                className="text-foreground"
              >
                Default Sales Ledger
              </Label>
              <Select
                items={incomeItems}
                value={data.incomeAccountId || DEFAULT_LEDGER_VALUE}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "incomeAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-controlling-income">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {incomeItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-controlling-expense"
                className="text-foreground"
              >
                Default Purchase / Expense Ledger
              </Label>
              <Select
                items={expenseItems}
                value={data.expenseAccountId || DEFAULT_LEDGER_VALUE}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "expenseAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-controlling-expense">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {expenseItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-controlling-cogs"
                className="text-foreground"
              >
                Default COGS Ledger
              </Label>
              <Select
                items={cogsItems}
                value={data.cogsAccountId || DEFAULT_LEDGER_VALUE}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "cogsAccountId",
                    value:
                      !next || next === DEFAULT_LEDGER_VALUE
                        ? null
                        : String(next),
                  })
                }
              >
                <SelectTrigger id="item-controlling-cogs">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {cogsItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>
        )}
      </FormCardBody>
    </FormCard>
  );
}
