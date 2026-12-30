"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount } from "@coridawn/services/transactions";
import type {
  FlowCostCentreAllocationInput,
  FlowLine,
  ItcEligibilityKind,
} from "@coridawn/services/transactions/flows";
import { TDS_TCS_RULES, resolveStatutoryRegimeForDate } from "@coridawn/tax";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxButton,
  ComboboxSearch,
} from "@coridawn/ui/components/ui/combobox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  PlusIcon,
  TrashIcon,
  CheckCircle2Icon,
  AlertTriangleIcon,
  CheckIcon,
  SlidersIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { formatInr } from "../../../indian-states";
import type { CompanyInvoiceProfile } from "../../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../../blueprints/types";
import { PageHeader } from "../PageHeader";
import {
  AllocationEditorPopover,
  EMPTY_COST_ALLOCATIONS,
  type CpcEntryContext,
} from "@/components/patterns/allocation-editor-popover";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import {
  GodownPicker,
  type GodownOption,
} from "@/components/patterns/godown-picker";
import type { InternalOrderOption } from "../LineTable/LineAccountingDrawer";
import {
  ITC_ELIGIBILITY_OPTIONS,
  buildCentrePickerSuggestions,
  buildInlineBundleSummary,
  decimalToPaise,
  formatAllocationBreakdownLines,
  formatItcEligibilityLabel,
  paiseToRupees,
  safeDecimal,
  type ExtendedSmartLineBundleResult,
} from "../LineTable/line-dimensions";

export interface JournalLineItem {
  accountId: string;
  debit: string;
  credit: string;
  profitCentreId?: string | null;
  profitCentreSource?: FlowLine["profitCentreSource"];
  costCentreAllocations?: FlowCostCentreAllocationInput[];
  templateId?: string | null;
  internalOrderId?: string | null;
  costCategoryValues?: Record<string, string> | null;
  godownId?: string | null;
  itcEligibility?: ItcEligibilityKind | null;
  tdsSection?: string | null;
  tdsRate?: string | null;
  discountAmount?: string | null;
  discountPercent?: string | null;
  narration?: string | null;
  postingType?: "REAL" | "STATISTICAL" | null;
}

export interface JournalPaperProps {
  blueprint: VoucherBlueprint;
  companyProfile: CompanyInvoiceProfile;
  voucherNumber: string;
  onVoucherNumberChange: (num: string) => void;
  date: string;
  onDateChange: (d: string) => void;
  accounts: FlowAccount[];
  journal: JournalLineItem[];
  onJournalChange: (lines: JournalLineItem[]) => void;
  narration: string;
  onNarrationChange: (n: string) => void;
  selectedCopyLabel: PrintCopyLabel;
  onCopyLabelChange: (label: PrintCopyLabel) => void;
  cpcContext?: CpcEntryContext | null;
  godowns?: GodownOption[];
  internalOrders?: InternalOrderOption[];
  smartLineBundlesByKey?: Record<string, ExtendedSmartLineBundleResult>;
  dismissedLineSuggestionKeys?: Record<string, boolean>;
  onSmartFillUnassigned?: () => void;
  smartFillLoading?: boolean;
  onAcceptLineSuggestion?: (
    lineKey: string,
    bundle: ExtendedSmartLineBundleResult,
  ) => void;
  onAcceptAndRememberLineRule?: (
    lineKey: string,
    bundle: ExtendedSmartLineBundleResult,
  ) => void;
  onDismissLineSuggestion?: (lineKey: string) => void;
  className?: string;
}

export function JournalPaper({
  blueprint,
  companyProfile,
  voucherNumber,
  onVoucherNumberChange,
  date,
  onDateChange: _onDateChange,
  accounts,
  journal,
  onJournalChange,
  narration,
  onNarrationChange,
  selectedCopyLabel,
  onCopyLabelChange,
  cpcContext,
  godowns = [],
  internalOrders = [],
  smartLineBundlesByKey = {},
  dismissedLineSuggestionKeys = {},
  onSmartFillUnassigned,
  smartFillLoading = false,
  onAcceptLineSuggestion,
  onAcceptAndRememberLineRule,
  onDismissLineSuggestion,
  className,
}: JournalPaperProps) {
  const [ccNaOverriddenKeys, setCcNaOverriddenKeys] = React.useState<
    Record<string, boolean>
  >({});

  const accountsById = React.useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const profitCentresById = React.useMemo(
    () => new Map((cpcContext?.profitCentres ?? []).map((p) => [p.id, p])),
    [cpcContext?.profitCentres],
  );
  const costCentresById = React.useMemo(
    () => new Map((cpcContext?.costCentres ?? []).map((c) => [c.id, c])),
    [cpcContext?.costCentres],
  );
  const godownsById = React.useMemo(
    () => new Map(godowns.map((g) => [g.id, g])),
    [godowns],
  );
  const tdsRules = React.useMemo(() => {
    const regime = resolveStatutoryRegimeForDate(date);
    return TDS_TCS_RULES.filter(
      (r) => r.kind === "tds" && !r.isRepealed && r.regime === regime,
    );
  }, [date]);

  const trackProfitCentres = cpcContext?.settings?.trackProfitCentres !== false;
  const trackCostCentres = cpcContext?.settings?.trackCostCentres !== false;
  const allowMultiSplits =
    cpcContext?.settings?.allowMultiCentreSplits !== false;

  // Add a new row
  const handleAddRow = (type: "dr" | "cr" = "dr") => {
    const defaultAcc = accounts[0]?.id ?? "";
    onJournalChange([
      ...journal,
      {
        accountId: defaultAcc,
        debit: type === "dr" ? "0.00" : "0.00",
        credit: type === "cr" ? "0.00" : "0.00",
      },
    ]);
  };

  const handleUpdateLine = (index: number, patch: Partial<JournalLineItem>) => {
    const updated = journal.map((l, i) =>
      i === index ? { ...l, ...patch } : l,
    );
    onJournalChange(updated);
  };

  const handleRemoveLine = (index: number) => {
    if (journal.length <= 2) {
      // Keep at least 2 rows for double entry
      return;
    }
    onJournalChange(journal.filter((_, i) => i !== index));
  };

  // Compute total Dr, total Cr and Difference strictly via Decimal.js
  const totalDebit = journal.reduce(
    (acc, l) => acc.plus(safeDecimal(l.debit)),
    new Decimal(0),
  );
  const totalCredit = journal.reduce(
    (acc, l) => acc.plus(safeDecimal(l.credit)),
    new Decimal(0),
  );
  const diff = totalDebit.minus(totalCredit).abs();
  const isBalanced = diff.isZero() && totalDebit.gt(0);

  const handleBalanceRemaining = () => {
    const netDiff = totalDebit.minus(totalCredit);
    if (netDiff.isZero()) return;
    const defaultAcc = accounts[0]?.id ?? "";
    const lastIdx = journal.length - 1;
    const lastLine = journal[lastIdx];

    if (netDiff.gt(0)) {
      if (!lastLine || safeDecimal(lastLine.debit).gt(0)) {
        onJournalChange([
          ...journal,
          { accountId: defaultAcc, debit: "0.00", credit: netDiff.toFixed(2) },
        ]);
      } else {
        handleUpdateLine(lastIdx, {
          debit: "0.00",
          credit: safeDecimal(lastLine.credit).plus(netDiff).toFixed(2),
        });
      }
      return;
    }

    const absDiff = netDiff.abs();
    if (!lastLine || safeDecimal(lastLine.credit).gt(0)) {
      onJournalChange([
        ...journal,
        { accountId: defaultAcc, debit: absDiff.toFixed(2), credit: "0.00" },
      ]);
    } else {
      handleUpdateLine(lastIdx, {
        debit: safeDecimal(lastLine.debit).plus(absDiff).toFixed(2),
        credit: "0.00",
      });
    }
  };

  // Format DD/MM/YYYY
  const formatDisplayDate = (isoStr: string) => {
    if (!isoStr) return "";
    const parts = isoStr.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoStr;
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-6 text-xs text-paper-foreground",
        className,
      )}
    >
      {/* 1. Header with Business details + Title + Series Number */}
      <PageHeader
        blueprint={blueprint}
        companyProfile={companyProfile}
        documentTitle={blueprint.defaultTitle}
        onDocumentTitleChange={() => {}}
        voucherNumber={voucherNumber}
        onVoucherNumberChange={onVoucherNumberChange}
        selectedCopyLabel={selectedCopyLabel}
        onCopyLabelChange={onCopyLabelChange}
      />

      {/* 2. Date & Balance Summary Ribbon */}
      <div className="flex items-center justify-between rounded-lg border border-paper-border/90 bg-paper-accent/60 p-3">
        <div className="flex items-center gap-3">
          <span className="text-caption font-semibold text-paper-muted">
            Voucher Date:
          </span>
          <span className="tabular-nums text-xs font-medium text-paper-foreground">
            {formatDisplayDate(date)}
          </span>
        </div>

        {/* Live Double-entry Status Badge + Smart Fill */}
        <div className="flex flex-wrap items-center gap-2">
          {cpcContext?.enabled && onSmartFillUnassigned && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={smartFillLoading}
              disabled={smartFillLoading}
              onClick={onSmartFillUnassigned}
              className="voucher-no-print"
              data-testid="journal-smart-fill-btn"
            >
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              <span>
                {smartFillLoading ? "Smart filling…" : "Smart Fill Unassigned"}
              </span>
            </Button>
          )}
          {isBalanced ? (
            <div className="flex items-center gap-1.5 rounded-full bg-success/10 border border-success/20 px-3 py-1 text-xs font-medium text-success-foreground">
              <CheckCircle2Icon className="size-3.5" />
              <span>Balanced (Total: {formatInr(totalDebit.toFixed(2))})</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full bg-warning/10 border border-warning/20 px-3 py-1 text-xs font-medium text-warning-foreground">
                <AlertTriangleIcon className="size-3.5" />
                <span>
                  Unbalanced: Difference of {formatInr(diff.toFixed(2))}
                </span>
              </div>
              {diff.gt(0) && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleBalanceRemaining}
                  className="voucher-no-print tabular-nums"
                  data-testid="journal-balance-btn"
                >
                  Balance {formatInr(diff.toFixed(2))}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. Zero-clip Double-Entry Grid */}
      <div className="w-full overflow-x-auto rounded-lg bg-paper p-3 shadow-xs">
        <div className="flex min-w-max flex-col gap-1 sm:min-w-full">
          {/* Header */}
          <div className="flex items-center gap-2 border-b border-paper-border/90 pb-2 text-caption font-medium text-paper-muted select-none">
            <div className="w-14 shrink-0 whitespace-nowrap text-center">
              Type
            </div>
            <div className="min-w-64 flex-1 whitespace-nowrap text-left">
              Ledger Account
            </div>
            <div className="w-32 shrink-0 whitespace-nowrap text-right">
              Debit (₹)
            </div>
            <div className="w-32 shrink-0 whitespace-nowrap text-right">
              Credit (₹)
            </div>
            <div className="w-10 shrink-0 text-center" />
          </div>

          {/* Rows */}
          <div className="flex flex-col gap-1">
            {journal.map((line, idx) => {
              const lineKey = `journal-${idx}`;
              const currentAcc = accounts.find((a) => a.id === line.accountId);
              const debitDec = safeDecimal(line.debit);
              const creditDec = safeDecimal(line.credit);
              const isDr = debitDec.gt(0) || creditDec.isZero();
              const lineAmtStr = debitDec.gt(0)
                ? debitDec.toFixed(2)
                : creditDec.toFixed(2);
              const lineAmountPaise = decimalToPaise(lineAmtStr);
              const lineBundle = smartLineBundlesByKey[lineKey];
              const allocs =
                line.costCentreAllocations ?? EMPTY_COST_ALLOCATIONS;
              const accNa =
                currentAcc?.ccApplicability === "not_applicable" ||
                currentAcc?.ccApplicability === "excluded";
              const effectiveCcNa =
                (accNa || Boolean(lineBundle?.recommendedCostCentreNa)) &&
                !ccNaOverriddenKeys[lineKey] &&
                allocs.length === 0;
              const isMultiSplit = allocs.length > 1 && !effectiveCcNa;
              const pcSuggestions = buildCentrePickerSuggestions(
                lineBundle,
                "profit_centre",
                {
                  id: cpcContext?.lineSuggestions?.[lineKey]
                    ?.suggestedProfitCentreId,
                  reason:
                    cpcContext?.lineSuggestions?.[lineKey]?.suggestionLabel,
                },
              );
              const ccSuggestions = buildCentrePickerSuggestions(
                lineBundle,
                "cost_centre",
                {
                  id: cpcContext?.lineSuggestions?.[lineKey]
                    ?.suggestedCostCentreId,
                  reason:
                    cpcContext?.lineSuggestions?.[lineKey]?.suggestionLabel,
                },
              );
              const splitBreakdownLines = isMultiSplit
                ? formatAllocationBreakdownLines(allocs, costCentresById)
                : [];
              const ccNaState = effectiveCcNa
                ? {
                    isNa: true,
                    label: "N/A (Not Applicable)",
                    reason:
                      lineBundle?.naReason ??
                      "Cost Centre is not applicable for this ledger.",
                    onAllowOverride: () =>
                      setCcNaOverriddenKeys((prev) => ({
                        ...prev,
                        [lineKey]: true,
                      })),
                  }
                : null;
              const isDismissedSuggestion = Boolean(
                dismissedLineSuggestionKeys[lineKey],
              );
              const inlineSummary =
                lineBundle && !isDismissedSuggestion
                  ? buildInlineBundleSummary({
                      bundle: lineBundle,
                      needsPc: trackProfitCentres && !line.profitCentreId,
                      needsCc:
                        trackCostCentres &&
                        !effectiveCcNa &&
                        allocs.length === 0,
                      needsLedger: !line.accountId,
                      needsGodown: false,
                      profitCentresById,
                      costCentresById,
                      accountsById,
                      godownsById,
                    })
                  : null;
              const hasRowExtras = Boolean(
                line.godownId ||
                line.internalOrderId ||
                (line.itcEligibility && line.itcEligibility !== "eligible") ||
                line.tdsSection ||
                line.postingType === "STATISTICAL" ||
                line.narration?.trim(),
              );

              return (
                <div
                  key={idx}
                  className="group flex items-start gap-2 rounded-md py-1.5 transition-colors hover:bg-paper-accent/70"
                >
                  {/* Dr / Cr Pill */}
                  <div className="flex w-14 shrink-0 justify-center pt-1.5">
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-caption font-bold uppercase",
                        isDr
                          ? "bg-info/10 text-foreground"
                          : "bg-success/10 text-foreground",
                      )}
                    >
                      {isDr ? "Dr" : "Cr"}
                    </span>
                  </div>

                  {/* Account Picker + Inline CPC & Row Dimensions */}
                  <div className="flex min-w-64 flex-1 flex-col gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <Combobox
                          items={accounts}
                          value={currentAcc ?? null}
                          onValueChange={(account) => {
                            if (account) {
                              handleUpdateLine(idx, { accountId: account.id });
                            }
                          }}
                          itemToStringValue={(account) => account.id}
                          itemToStringLabel={(account) => account.name}
                        >
                          <ComboboxButton
                            size="sm"
                            variant="ghost"
                            aria-label={`Ledger account for line ${idx + 1}`}
                            className="w-full font-medium"
                          >
                            <span className="truncate text-paper-foreground">
                              {currentAcc
                                ? currentAcc.name
                                : "Select account..."}
                            </span>
                          </ComboboxButton>
                          <ComboboxPopup className="w-72">
                            <ComboboxSearch
                              aria-label={`Search ledger accounts for line ${idx + 1}`}
                              placeholder="Search accounts…"
                            />
                            <ComboboxEmpty>No accounts found.</ComboboxEmpty>
                            <ComboboxList>
                              {(account) => (
                                <ComboboxItem
                                  key={account.id}
                                  value={account}
                                  description={`Balance: ${formatInr(account.balance)}`}
                                >
                                  {account.name}
                                </ComboboxItem>
                              )}
                            </ComboboxList>
                          </ComboboxPopup>
                        </Combobox>
                      </div>

                      {/* Compact Row Dimensions Popover (Godown, IO, ITC, TDS, PostingType, Narration) */}
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button
                              type="button"
                              variant={hasRowExtras ? "secondary" : "tertiary"}
                              size="sm"
                              aria-label={`Row ${idx + 1} accounting dimensions`}
                              className="shrink-0 voucher-no-print"
                              data-testid={`journal-${idx}-details-trigger`}
                            >
                              <SlidersIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span className="sr-only sm:not-sr-only">
                                Details
                              </span>
                            </Button>
                          }
                        />
                        <PopoverPopup align="end" className="w-80 p-3.5">
                          <div className="flex flex-col gap-3">
                            <span className="text-xs font-semibold text-foreground">
                              Row {idx + 1} Accounting &amp; Statutory Details
                            </span>

                            {godowns.length > 0 && (
                              <div className="flex flex-col gap-1">
                                <Label className="text-xs font-medium">
                                  Warehouse / Godown
                                </Label>
                                <GodownPicker
                                  godowns={godowns}
                                  value={line.godownId ?? ""}
                                  allowClear
                                  onValueChange={(nextWh) =>
                                    handleUpdateLine(idx, {
                                      godownId: nextWh || null,
                                    })
                                  }
                                  placeholder="Select warehouse..."
                                  size="sm"
                                />
                              </div>
                            )}

                            {internalOrders.length > 0 && (
                              <div className="flex flex-col gap-1">
                                <Label className="text-xs font-medium">
                                  Internal Order
                                </Label>
                                <Select
                                  value={line.internalOrderId ?? "__none__"}
                                  onValueChange={(val) =>
                                    handleUpdateLine(idx, {
                                      internalOrderId:
                                        !val || val === "__none__" ? null : val,
                                    })
                                  }
                                >
                                  <SelectTrigger size="sm" className="text-xs">
                                    <SelectValue placeholder="None" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__">
                                      None
                                    </SelectItem>
                                    {internalOrders.map((io) => (
                                      <SelectItem key={io.id} value={io.id}>
                                        {io.code} · {io.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            )}

                            <div className="flex flex-col gap-1">
                              <Label className="text-xs font-medium">
                                GST ITC Eligibility
                              </Label>
                              <Select
                                value={line.itcEligibility ?? "__none__"}
                                onValueChange={(val) =>
                                  handleUpdateLine(idx, {
                                    itcEligibility:
                                      !val || val === "__none__"
                                        ? null
                                        : (val as ItcEligibilityKind),
                                  })
                                }
                              >
                                <SelectTrigger size="sm" className="text-xs">
                                  <SelectValue placeholder="Default" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__none__">
                                    Default
                                  </SelectItem>
                                  {ITC_ELIGIBILITY_OPTIONS.map((opt) => (
                                    <SelectItem
                                      key={opt.value}
                                      value={opt.value}
                                    >
                                      {opt.shortLabel}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="flex flex-col gap-1">
                              <Label className="text-xs font-medium">
                                TDS Section
                              </Label>
                              <Select
                                value={line.tdsSection ?? "__none__"}
                                onValueChange={(val) => {
                                  if (!val || val === "__none__") {
                                    handleUpdateLine(idx, {
                                      tdsSection: null,
                                      tdsRate: null,
                                    });
                                    return;
                                  }
                                  const rule = tdsRules.find(
                                    (r) => r.code === val,
                                  );
                                  handleUpdateLine(idx, {
                                    tdsSection: val,
                                    tdsRate: rule?.ratePercent ?? null,
                                  });
                                }}
                              >
                                <SelectTrigger size="sm" className="text-xs">
                                  <SelectValue placeholder="No TDS" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__none__">
                                    No TDS
                                  </SelectItem>
                                  {tdsRules.map((rule) => (
                                    <SelectItem
                                      key={rule.code}
                                      value={rule.code}
                                    >
                                      {rule.legacySection} ({rule.ratePercent}%)
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="flex flex-col gap-1">
                              <Label className="text-xs font-medium">
                                Posting Type
                              </Label>
                              <Select
                                value={line.postingType ?? "REAL"}
                                onValueChange={(val) => {
                                  if (val === "REAL" || val === "STATISTICAL") {
                                    handleUpdateLine(idx, { postingType: val });
                                  }
                                }}
                              >
                                <SelectTrigger size="sm" className="text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="REAL">
                                    REAL — Financial &amp; Controlling
                                  </SelectItem>
                                  <SelectItem value="STATISTICAL">
                                    STATISTICAL — Memo / Analytics Only
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="flex flex-col gap-1">
                              <Label className="text-xs font-medium">
                                Row Narration
                              </Label>
                              <Input
                                size="sm"
                                aria-label={`Row ${idx + 1} narration`}
                                value={line.narration ?? ""}
                                onChange={(e) =>
                                  handleUpdateLine(idx, {
                                    narration: e.target.value || null,
                                  })
                                }
                                placeholder="Optional line narration..."
                              />
                            </div>
                          </div>
                        </PopoverPopup>
                      </Popover>
                    </div>

                    {/* Inline Searchable ProfitCentrePicker & CostCentrePicker + Split */}
                    {cpcContext?.enabled && (
                      <div className="flex flex-wrap items-center gap-1.5 voucher-no-print">
                        {trackProfitCentres && (
                          <div className="min-w-40 max-w-64 flex-1">
                            <ProfitCentrePicker
                              size="xs"
                              profitCentres={cpcContext.profitCentres}
                              value={line.profitCentreId ?? null}
                              suggestions={pcSuggestions}
                              suggested={pcSuggestions[0] ?? null}
                              aiSuggested={
                                line.profitCentreSource === "suggestion"
                              }
                              onChange={(pcId) =>
                                handleUpdateLine(idx, {
                                  profitCentreId: pcId,
                                  profitCentreSource: pcId ? "user" : null,
                                })
                              }
                              postingDate={cpcContext.postingDate}
                              allowClear
                              ariaLabel={`Journal line ${idx + 1} profit centre`}
                              placeholder="Profit centre…"
                              onCreated={cpcContext.onCreateProfitCentre}
                            />
                          </div>
                        )}

                        {trackCostCentres && (
                          <div className="flex min-w-44 max-w-72 flex-1 items-center gap-1">
                            {isMultiSplit ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <span className="inline-flex items-center">
                                      <AllocationEditorPopover
                                        lineAmountPaise={lineAmountPaise}
                                        postingDate={cpcContext.postingDate}
                                        costCategories={
                                          cpcContext.costCategories
                                        }
                                        costCentres={cpcContext.costCentres}
                                        profitCentres={cpcContext.profitCentres}
                                        allowMultiCentreSplits={
                                          allowMultiSplits
                                        }
                                        trackCostCentres={trackCostCentres}
                                        trackProfitCentres={false}
                                        profitCentreId={
                                          line.profitCentreId ?? null
                                        }
                                        allocations={allocs}
                                        onApply={({ allocations }) =>
                                          handleUpdateLine(idx, {
                                            costCentreAllocations: allocations,
                                          })
                                        }
                                        onCreateCostCentre={
                                          cpcContext.onCreateCostCentre
                                        }
                                      />
                                    </span>
                                  }
                                />
                                <TooltipPopup>
                                  <div className="flex flex-col gap-0.5">
                                    {splitBreakdownLines.map((tip, sIdx) => (
                                      <span key={sIdx}>{tip}</span>
                                    ))}
                                  </div>
                                </TooltipPopup>
                              </Tooltip>
                            ) : (
                              <>
                                <div className="min-w-0 flex-1">
                                  <CostCentrePicker
                                    size="xs"
                                    costCentres={cpcContext.costCentres}
                                    value={
                                      effectiveCcNa
                                        ? null
                                        : (allocs[0]?.costCentreId ?? null)
                                    }
                                    suggestions={ccSuggestions}
                                    suggested={ccSuggestions[0] ?? null}
                                    naState={ccNaState}
                                    aiSuggested={Boolean(
                                      allocs.length === 1 &&
                                      allocs[0]?.shareBasis === "derived" &&
                                      lineBundle?.costCentreCandidates?.some(
                                        (c) =>
                                          c.id === allocs[0]?.costCentreId &&
                                          c.tier >= 1,
                                      ),
                                    )}
                                    onChange={(ccId, picked) => {
                                      if (ccId) {
                                        setCcNaOverriddenKeys((prev) => ({
                                          ...prev,
                                          [lineKey]: true,
                                        }));
                                      }
                                      handleUpdateLine(idx, {
                                        costCentreAllocations: ccId
                                          ? [
                                              {
                                                costCentreId: ccId,
                                                costCentreName:
                                                  picked?.name ?? null,
                                                amountPaise: lineAmountPaise,
                                                amount:
                                                  paiseToRupees(
                                                    lineAmountPaise,
                                                  ),
                                                percent: "100.00",
                                                shareBasis: "derived",
                                                source: "user",
                                              },
                                            ]
                                          : undefined,
                                      });
                                    }}
                                    postingDate={cpcContext.postingDate}
                                    allowClear
                                    ariaLabel={`Journal line ${idx + 1} cost centre`}
                                    placeholder="Cost centre…"
                                    onCreated={cpcContext.onCreateCostCentre}
                                  />
                                </div>
                                {!effectiveCcNa && allowMultiSplits && (
                                  <AllocationEditorPopover
                                    lineAmountPaise={lineAmountPaise}
                                    postingDate={cpcContext.postingDate}
                                    costCategories={cpcContext.costCategories}
                                    costCentres={cpcContext.costCentres}
                                    profitCentres={cpcContext.profitCentres}
                                    allowMultiCentreSplits={allowMultiSplits}
                                    trackCostCentres={trackCostCentres}
                                    trackProfitCentres={false}
                                    profitCentreId={line.profitCentreId ?? null}
                                    allocations={allocs}
                                    suggestedCostCentreId={
                                      cpcContext.lineSuggestions?.[lineKey]
                                        ?.suggestedCostCentreId
                                    }
                                    suggestedCostCentreName={
                                      cpcContext.lineSuggestions?.[lineKey]
                                        ?.suggestedCostCentreName
                                    }
                                    suggestionLabel={
                                      cpcContext.lineSuggestions?.[lineKey]
                                        ?.suggestionLabel
                                    }
                                    onApply={({ allocations }) =>
                                      handleUpdateLine(idx, {
                                        costCentreAllocations: allocations,
                                      })
                                    }
                                    onCreateCostCentre={
                                      cpcContext.onCreateCostCentre
                                    }
                                  />
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Active Metadata Badges (WH, ITC, TDS, Statistical) */}
                    {hasRowExtras && (
                      <div className="flex flex-wrap items-center gap-1 voucher-no-print">
                        {line.godownId && (
                          <Badge variant="outline">
                            WH:{" "}
                            {godownsById.get(line.godownId)?.name ??
                              "Warehouse"}
                          </Badge>
                        )}
                        {line.itcEligibility &&
                          line.itcEligibility !== "eligible" && (
                            <Badge variant="outline">
                              ITC:{" "}
                              {formatItcEligibilityLabel(
                                line.itcEligibility,
                                true,
                              )}
                            </Badge>
                          )}
                        {line.tdsSection && (
                          <Badge variant="outline">
                            TDS {line.tdsSection}
                            {line.tdsRate ? ` (${line.tdsRate}%)` : ""}
                          </Badge>
                        )}
                        {line.postingType === "STATISTICAL" && (
                          <Badge variant="info-light">Statistical</Badge>
                        )}
                      </div>
                    )}

                    {/* Subtle Inline Suggestion Chips */}
                    {cpcContext?.enabled &&
                      lineBundle &&
                      !isDismissedSuggestion &&
                      (inlineSummary?.hasActionable ||
                        lineBundle.warnings.length > 0 ||
                        Boolean(lineBundle.sharedOverheadNote)) && (
                        <div className="flex flex-col gap-1 voucher-no-print">
                          {inlineSummary?.hasActionable && (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <Badge variant="ai-light">Suggest</Badge>
                              <span className="truncate font-medium text-foreground">
                                {inlineSummary.parts.join(" · ")}
                              </span>
                              {onAcceptLineSuggestion && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() =>
                                    onAcceptLineSuggestion(lineKey, lineBundle)
                                  }
                                >
                                  <CheckIcon
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                  <span>Accept</span>
                                </Button>
                              )}
                              {inlineSummary.canRemember &&
                                onAcceptAndRememberLineRule && (
                                  <Button
                                    type="button"
                                    variant="tertiary"
                                    size="sm"
                                    onClick={() =>
                                      onAcceptAndRememberLineRule(
                                        lineKey,
                                        lineBundle,
                                      )
                                    }
                                  >
                                    Remember
                                  </Button>
                                )}
                              {onDismissLineSuggestion && (
                                <Button
                                  type="button"
                                  variant="tertiary"
                                  size="sm"
                                  onClick={() =>
                                    onDismissLineSuggestion(lineKey)
                                  }
                                >
                                  Dismiss
                                </Button>
                              )}
                            </div>
                          )}
                          {lineBundle.warnings.map((w) => (
                            <div
                              key={`${w.dimension}:${w.code}:${w.suggestedId}`}
                              className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
                            >
                              <Badge variant="warning-light">Check</Badge>
                              <span>{w.message}</span>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  if (w.dimension === "profit_centre") {
                                    handleUpdateLine(idx, {
                                      profitCentreId: w.suggestedId,
                                      profitCentreSource: "user",
                                    });
                                  } else {
                                    setCcNaOverriddenKeys((prev) => ({
                                      ...prev,
                                      [lineKey]: true,
                                    }));
                                    handleUpdateLine(idx, {
                                      costCentreAllocations: [
                                        {
                                          costCentreId: w.suggestedId,
                                          costCentreName: w.suggestedName,
                                          amountPaise: lineAmountPaise,
                                          amount:
                                            paiseToRupees(lineAmountPaise),
                                          percent: "100.00",
                                          shareBasis: "derived",
                                          source: "user",
                                        },
                                      ],
                                    });
                                  }
                                }}
                              >
                                Switch to {w.suggestedName}
                              </Button>
                            </div>
                          ))}
                          {lineBundle.sharedOverheadNote && (
                            <span className="text-xs text-muted-foreground">
                              {lineBundle.sharedOverheadNote}
                            </span>
                          )}
                        </div>
                      )}
                  </div>

                  {/* Debit Input */}
                  <div className="w-32 shrink-0">
                    <Input
                      type="text"
                      aria-label={`Journal line ${idx + 1} debit amount`}
                      value={line.debit}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleUpdateLine(idx, {
                          debit: val,
                          credit: safeDecimal(val).gt(0) ? "0.00" : line.credit,
                        });
                      }}
                      placeholder="0.00"
                      size="sm"
                      variant="ghost"
                      className="w-full text-right tabular-nums text-paper-foreground hover:bg-paper-accent/60 focus-within:bg-paper"
                    />
                  </div>

                  {/* Credit Input */}
                  <div className="w-32 shrink-0">
                    <Input
                      type="text"
                      aria-label={`Journal line ${idx + 1} credit amount`}
                      value={line.credit}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleUpdateLine(idx, {
                          credit: val,
                          debit: safeDecimal(val).gt(0) ? "0.00" : line.debit,
                        });
                      }}
                      placeholder="0.00"
                      size="sm"
                      variant="ghost"
                      className="w-full text-right tabular-nums text-paper-foreground hover:bg-paper-accent/60 focus-within:bg-paper"
                    />
                  </div>

                  {/* Trash */}
                  <div className="flex w-10 shrink-0 justify-center pt-0.5">
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label={`Remove journal line ${idx + 1}`}
                      onClick={() => handleRemoveLine(idx)}
                      disabled={journal.length <= 2}
                      className="h-6 w-6 p-0 text-paper-muted opacity-0 group-hover:opacity-100 hover:text-destructive disabled:opacity-0 voucher-no-print"
                    >
                      <TrashIcon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Row Button */}
          <div className="mt-2 flex items-center gap-2 border-t border-paper-border pt-2 voucher-no-print">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => handleAddRow("dr")}
              className="h-7 gap-1 text-caption text-info-foreground hover:text-info"
            >
              <PlusIcon className="size-3" />
              <span>＋ Add Debit (Dr) line</span>
            </Button>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => handleAddRow("cr")}
              className="h-7 gap-1 text-caption text-success-foreground hover:text-success"
            >
              <PlusIcon className="size-3" />
              <span>＋ Add Credit (Cr) line</span>
            </Button>
          </div>

          {/* Totals Summary Row */}
          <div className="flex items-center gap-2 border-t border-paper-border/90 pt-2 tabular-nums text-xs font-semibold text-paper-foreground">
            <div className="w-14 shrink-0" />
            <div className="min-w-64 flex-1 text-right">Totals:</div>
            <div className="w-32 shrink-0 text-right text-info-foreground">
              {formatInr(totalDebit.toFixed(2))}
            </div>
            <div className="w-32 shrink-0 text-right text-success-foreground">
              {formatInr(totalCredit.toFixed(2))}
            </div>
            <div className="w-10 shrink-0" />
          </div>
        </div>
      </div>

      {/* 4. Narration & Auditor Signatory */}
      <div className="flex flex-col gap-4 border-t border-paper-border pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-caption font-semibold text-paper-muted">
            Narration / Being...
          </span>
          <Textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="Being rectification of entry / depreciation entry..."
            rows={2}
            size="sm"
            className="w-full border-paper-border bg-paper text-paper-foreground [&_textarea]:resize-none"
          />
        </div>

        <div className="flex flex-col items-end gap-6 text-right">
          <span className="text-xs font-semibold text-paper-foreground">
            For{" "}
            {companyProfile.tradeName ||
              companyProfile.legalName ||
              "Coridawn Enterprise"}
          </span>
          <div className="h-6" />
          <span className="border-t border-paper-border pt-1 text-caption font-medium text-paper-muted">
            Auditor / Authorised Signatory
          </span>
        </div>
      </div>
    </div>
  );
}
