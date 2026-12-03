"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type {
  BridgeBatchItemView,
  QuickFixPatch,
  SuggestedFixOption,
} from "@indisoftpro/services/bridge";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Frame, FramePanel } from "@indisoftpro/ui/components/ui/frame";
import {
  SparklesIcon,
  UndoIcon,
  ViewIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Money } from "@indisoftpro/ui/components/ui/money";

const INLINE_FIX_PROMPTS: Record<string, string> = {
  MISSING_PARENT_GROUP: "Enter active account group (e.g. Sundry Debtors)",
  PARTY_GROUP_MISMATCH: "Enter Sundry Debtors or Sundry Creditors",
  INVALID_GSTIN: "Enter 15-character GSTIN",
  GSTIN_STATE_MISMATCH: "Enter 2-digit state code or 15-char GSTIN",
  INVALID_HSN_SAC: "Enter 4, 6, or 8-digit HSN/SAC",
  NEGATIVE_OPENING_STOCK: "Enter non-negative opening quantity",
  UNIT_CONCAT_SUSPECT: "Enter corrected primary opening quantity",
  MISSING_PLACE_OF_SUPPLY: "Enter 2-digit state code or state name",
  MISSING_REQUIRED_TAX_META: "Enter standard GST rate (0, 5, 12, 18, 28)",
};

function inlineFixHint(reasonCode: string | null): string {
  switch (reasonCode) {
    case "UNBALANCED_VOUCHER":
    case "EMPTY_VOUCHER_LINES":
      return "Structural voucher issue — add Round-Off (if <= ₹5), review entries in Tally, or skip this item.";
    case "MISSING_VOUCHER_LEDGER":
    case "MISSING_VOUCHER_STOCK_ITEM":
      return "Referenced master is excluded or missing — restore its master or skip this voucher.";
    case "DATE_OUTSIDE_BOOKS_OR_FY":
      return "Voucher date falls outside Books Beginning or FY window — update company dates or skip.";
    case "SIGN_CONVERSION_ANOMALY":
      return "Debit/Credit or stock movement sign conflicts with voucher direction — verify in Tally or skip.";
    case "VOUCHER_INVENTORY_LEDGER_MISMATCH":
      return "Inventory line subtotal diverges from ledger entries — inspect allocations in Tally or skip.";
    default:
      return "Use a suggested fix below, edit inline, or skip this item to post the rest of the batch.";
  }
}

function entityTypeLabel(entityType: string): string {
  switch (entityType) {
    case "stock_item":
      return "Stock Item";
    case "account":
      return "Ledger";
    case "account_group":
      return "Group";
    case "voucher":
      return "Voucher";
    default:
      return entityType;
  }
}

function computeAltUnitPreview(
  item: BridgeBatchItemView,
  numStr: string,
  denStr: string,
): { valid: boolean; summary: string } | null {
  try {
    const p = item.stagedPayload;
    const num = new Decimal(numStr || "0");
    const den = new Decimal(denStr || "1");
    if (num.lte(0) || den.lte(0)) return null;
    const pQty = new Decimal(
      String(p.openingQuantity ?? p.openingQty ?? "0").replace(/,/g, "") || "0",
    ).abs();
    const aQty = new Decimal(
      String(p.openingAlternateQty ?? "0").replace(/,/g, "") || "0",
    ).abs();
    const bu = String(p.baseUnit ?? "unit");
    const au = String(p.altUnit ?? "alt");
    const ratio = num.div(den);
    const expectedFromAlt = aQty.times(ratio);
    const tol = Decimal.max(new Decimal("0.05"), pQty.times("0.02"));
    const okForward = pQty.minus(expectedFromAlt).abs().lte(tol);
    const okReverse = aQty.minus(pQty.div(ratio)).abs().lte(tol);
    return {
      valid: okForward || okReverse || (pQty.isZero() && aQty.isZero()),
      summary: `${den.toDecimalPlaces(4).toString()} ${au} = ${num.toDecimalPlaces(4).toString()} ${bu} · ${aQty.toString()} ${au} -> ${expectedFromAlt.toFixed(2)} ${bu} (opening ${pQty.toFixed(2)} ${bu})`,
    };
  } catch {
    return null;
  }
}

export interface BridgeBatchItemCardProps {
  item: BridgeBatchItemView;
  canPost: boolean;
  busyAction: string | null;
  draftValue: string;
  onDraftChange: (value: string) => void;
  onApplyPatch: (
    item: BridgeBatchItemView,
    patch: QuickFixPatch,
  ) => Promise<void>;
  onSkipItem: (item: BridgeBatchItemView) => Promise<void>;
  onRestoreItem: (item: BridgeBatchItemView) => Promise<void>;
  onResolveConflict?: (
    itemId: string,
    resolution: "use_tally" | "keep_coridawn",
  ) => Promise<void>;
}

export function BridgeBatchItemCard({
  item,
  canPost,
  busyAction,
  draftValue,
  onDraftChange,
  onApplyPatch,
  onSkipItem,
  onRestoreItem,
  onResolveConflict,
}: BridgeBatchItemCardProps): React.ReactElement {
  const autoOpenRaw =
    item.reasonCode === "ALT_UNIT_RATIO_MISMATCH" ||
    item.reasonCode === "UNIT_CONCAT_SUSPECT" ||
    item.reasonCode === "VALUATION_MISMATCH";
  const [showRaw, setShowRaw] = React.useState(autoOpenRaw);

  const p = item.stagedPayload;
  const [altNum, setAltNum] = React.useState<string>(() => {
    const firstRatio = item.suggestedFixes.find(
      (s) => s.patch.altUnitNumerator !== undefined,
    );
    return (
      firstRatio?.patch.altUnitNumerator ??
      String(p.altUnitNumerator ?? p.altConversion ?? "")
    );
  });
  const [altDen, setAltDen] = React.useState<string>(() => {
    const firstRatio = item.suggestedFixes.find(
      (s) => s.patch.altUnitDenominator !== undefined,
    );
    return (
      firstRatio?.patch.altUnitDenominator ??
      String(p.altUnitDenominator ?? "1")
    );
  });
  const [hsnDraft, setHsnDraft] = React.useState<string>(() =>
    String(p.hsnSac ?? p.hsnCode ?? ""),
  );

  React.useEffect(() => {
    setHsnDraft(
      String(item.stagedPayload.hsnSac ?? item.stagedPayload.hsnCode ?? ""),
    );
  }, [item.id, item.stagedPayload.hsnSac, item.stagedPayload.hsnCode]);

  const isBusyFix = busyAction === `fix:${item.id}`;
  const isBusySkip = busyAction === `skip:${item.id}`;
  const isBusyRestore = busyAction === `restore:${item.id}`;
  const isBusyConflict = busyAction === `conflict:${item.id}`;
  const anyBusy = isBusyFix || isBusySkip || isBusyRestore || isBusyConflict;

  const effectiveCode = item.reasonCode ?? item.warning?.code ?? null;
  const canEditInline =
    !item.isSkipped &&
    canPost &&
    (item.validationStatus === "invalid" || item.warning !== null);

  const altPreview =
    effectiveCode === "ALT_UNIT_RATIO_MISMATCH"
      ? computeAltUnitPreview(item, altNum, altDen)
      : null;

  const submitGenericFix = (overrideVal?: string) => {
    const val = (overrideVal ?? draftValue).trim();
    if (!val) return;
    const patch: QuickFixPatch = {};
    if (
      effectiveCode === "MISSING_PARENT_GROUP" ||
      effectiveCode === "PARTY_GROUP_MISMATCH"
    ) {
      patch.parent = val;
    } else if (effectiveCode === "INVALID_GSTIN") {
      patch.gstin = val.toUpperCase();
    } else if (effectiveCode === "GSTIN_STATE_MISMATCH") {
      if (val.length === 2) patch.stateCode = val;
      else patch.gstin = val.toUpperCase();
    } else if (
      effectiveCode === "INVALID_HSN_SAC" ||
      effectiveCode === "MISSING_HSN_SAC"
    ) {
      patch.hsnCode = val;
    } else if (
      effectiveCode === "NEGATIVE_OPENING_STOCK" ||
      effectiveCode === "UNIT_CONCAT_SUSPECT"
    ) {
      patch.openingQty = val;
    } else if (effectiveCode === "MISSING_PLACE_OF_SUPPLY") {
      patch.placeOfSupplyCode = val;
    } else if (effectiveCode === "MISSING_REQUIRED_TAX_META") {
      patch.gstRate = val;
    }
    void onApplyPatch(item, patch);
  };

  const renderStatusBadge = () => {
    if (item.isSkipped) {
      return <Badge variant="secondary">Skipped</Badge>;
    }
    if (item.validationStatus === "valid" && item.warning) {
      return <Badge variant="warning-light">{item.warning.code}</Badge>;
    }
    if (item.validationStatus === "valid") {
      return <Badge variant="success-light">Valid</Badge>;
    }
    if (item.validationStatus === "noop") {
      return <Badge variant="secondary">Unchanged</Badge>;
    }
    return (
      <Badge variant="destructive-light">
        {item.reasonCode ?? item.validationStatus}
      </Badge>
    );
  };

  return (
    <Frame>
      <FramePanel className="flex flex-col gap-2.5 p-3">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant="secondary">
              {entityTypeLabel(item.entityType)}
            </Badge>
            <span className="truncate text-sm font-medium text-foreground">
              {item.sourceName}
            </span>
            {renderStatusBadge()}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              <Money value={item.amount} />
            </span>
            {item.rawDiagnostic.fields.length > 0 && (
              <Button
                size="sm"
                type="button"
                variant="secondary"
                aria-expanded={showRaw}
                onClick={() => setShowRaw((prev) => !prev)}
              >
                <ViewIcon className="size-3.5" aria-hidden="true" />
                {showRaw ? "Hide raw" : "Raw values"}
              </Button>
            )}
            {canPost &&
              (item.isSkipped ? (
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  loading={isBusyRestore}
                  disabled={anyBusy}
                  onClick={() => void onRestoreItem(item)}
                >
                  <UndoIcon className="size-3.5" aria-hidden="true" />
                  Restore
                </Button>
              ) : (
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  loading={isBusySkip}
                  disabled={anyBusy}
                  onClick={() => void onSkipItem(item)}
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                  Skip
                </Button>
              ))}
          </div>
        </div>

        {/* Reason / Warning message */}
        {(item.reasonDetail || item.warning?.message) && (
          <p className="text-xs text-muted-foreground">
            {item.reasonDetail ?? item.warning?.message}
          </p>
        )}

        {/* Raw vs Parsed Diagnostic Panel */}
        {showRaw && item.rawDiagnostic.fields.length > 0 && (
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 bg-muted/50 p-2.5 sm:grid-cols-2">
            {item.rawDiagnostic.fields.map((f) => (
              <div
                key={f.label}
                className="flex items-baseline justify-between gap-2 text-xs tabular-nums"
              >
                <span className="text-muted-foreground">{f.label}</span>
                <span className="font-medium text-foreground">{f.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Suggested 1-Click Fixes */}
        {!item.isSkipped && canPost && item.suggestedFixes.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              <span>Suggested fixes</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {item.suggestedFixes.map(
                (sug: SuggestedFixOption, idx: number) => (
                  <Button
                    key={sug.id}
                    size="sm"
                    type="button"
                    variant={
                      idx === 0 && sug.confidence >= 0.85
                        ? "primary"
                        : "secondary"
                    }
                    disabled={anyBusy}
                    loading={isBusyFix}
                    title={sug.rationale}
                    onClick={() => void onApplyPatch(item, sug.patch)}
                  >
                    <span>{sug.label}</span>
                    <span className="text-xs opacity-80 tabular-nums">
                      ({Math.round(sug.confidence * 100)}%)
                    </span>
                  </Button>
                ),
              )}
            </div>
          </div>
        )}

        {/* Conflict Resolution Controls */}
        {!item.isSkipped &&
          canPost &&
          item.validationStatus === "conflict" &&
          onResolveConflict && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                type="button"
                variant="primary"
                disabled={anyBusy}
                loading={isBusyConflict}
                onClick={() => void onResolveConflict(item.id, "use_tally")}
              >
                Use Tally version
              </Button>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                disabled={anyBusy}
                loading={isBusyConflict}
                onClick={() => void onResolveConflict(item.id, "keep_coridawn")}
              >
                Keep Coridawn version
              </Button>
            </div>
          )}

        {/* Code-Specific Inline Editors */}
        {canEditInline && effectiveCode === "ALT_UNIT_RATIO_MISMATCH" && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                size="sm"
                aria-label="Conversion numerator"
                placeholder="Conversion (e.g. 1.35)"
                value={altNum}
                onChange={(e) => setAltNum(e.target.value)}
              />
              <Input
                size="sm"
                aria-label="Conversion denominator"
                placeholder="Denominator (e.g. 1)"
                value={altDen}
                onChange={(e) => setAltDen(e.target.value)}
              />
              <Button
                size="sm"
                type="button"
                variant="secondary"
                disabled={anyBusy || !altNum.trim()}
                loading={isBusyFix}
                onClick={() =>
                  void onApplyPatch(item, {
                    altUnitNumerator: altNum.trim(),
                    altUnitDenominator: altDen.trim() || "1",
                  })
                }
              >
                Apply ratio
              </Button>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                disabled={anyBusy}
                loading={isBusyFix}
                onClick={() => void onApplyPatch(item, { dropAltUnit: true })}
              >
                Drop alt unit
              </Button>
            </div>
            {altPreview && (
              <p className="text-xs text-muted-foreground tabular-nums">
                {altPreview.summary} —{" "}
                <span className="font-medium text-foreground">
                  {altPreview.valid ? "Ratio reconciles" : "Ratio still off"}
                </span>
              </p>
            )}
          </div>
        )}

        {canEditInline &&
          (effectiveCode === "INVALID_HSN_SAC" ||
            effectiveCode === "MISSING_HSN_SAC") && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                size="sm"
                aria-label="HSN or SAC code"
                placeholder="Enter 4, 6, or 8-digit HSN/SAC"
                value={hsnDraft}
                onChange={(e) => setHsnDraft(e.target.value)}
              />
              <Button
                size="sm"
                type="button"
                variant="secondary"
                disabled={anyBusy || !hsnDraft.trim()}
                loading={isBusyFix}
                onClick={() =>
                  void onApplyPatch(item, { hsnCode: hsnDraft.trim() })
                }
              >
                Apply HSN
              </Button>
              {effectiveCode === "INVALID_HSN_SAC" && (
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  disabled={anyBusy}
                  loading={isBusyFix}
                  onClick={() => void onApplyPatch(item, { clearHsn: true })}
                >
                  Clear HSN
                </Button>
              )}
            </div>
          )}

        {canEditInline && effectiveCode === "VALUATION_MISMATCH" && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              type="button"
              variant="secondary"
              disabled={anyBusy}
              loading={isBusyFix}
              onClick={() =>
                void onApplyPatch(item, { recalcRateFromValue: true })
              }
            >
              Recalculate Rate = Value ÷ Qty
            </Button>
            <Button
              size="sm"
              type="button"
              variant="secondary"
              disabled={anyBusy}
              loading={isBusyFix}
              onClick={() =>
                void onApplyPatch(item, { recalcValueFromQtyRate: true })
              }
            >
              Recalculate Value = Qty × Rate
            </Button>
          </div>
        )}

        {canEditInline && effectiveCode === "ITEM_TYPE_CONFLICT" && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              type="button"
              variant="secondary"
              disabled={anyBusy}
              loading={isBusyFix}
              onClick={() => void onApplyPatch(item, { itemType: "stock" })}
            >
              Classify as Goods
            </Button>
            <Button
              size="sm"
              type="button"
              variant="secondary"
              disabled={anyBusy}
              loading={isBusyFix}
              onClick={() => void onApplyPatch(item, { itemType: "service" })}
            >
              Classify as Service
            </Button>
          </div>
        )}

        {canEditInline &&
          effectiveCode !== "ALT_UNIT_RATIO_MISMATCH" &&
          effectiveCode !== "INVALID_HSN_SAC" &&
          effectiveCode !== "MISSING_HSN_SAC" &&
          effectiveCode !== "VALUATION_MISMATCH" &&
          effectiveCode !== "ITEM_TYPE_CONFLICT" &&
          (() => {
            const prompt = effectiveCode
              ? INLINE_FIX_PROMPTS[effectiveCode]
              : undefined;
            if (!prompt) {
              return (
                <p className="text-xs text-muted-foreground">
                  {inlineFixHint(effectiveCode)}
                </p>
              );
            }
            return (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  size="sm"
                  placeholder={prompt}
                  value={draftValue}
                  onChange={(e) => onDraftChange(e.target.value)}
                />
                {effectiveCode === "NEGATIVE_OPENING_STOCK" && (
                  <Button
                    size="sm"
                    type="button"
                    variant="secondary"
                    disabled={anyBusy}
                    loading={isBusyFix}
                    onClick={() => submitGenericFix("0")}
                  >
                    Set to 0
                  </Button>
                )}
                {effectiveCode === "MISSING_PARENT_GROUP" &&
                  typeof p.parent === "string" &&
                  p.parent.trim() && (
                    <Button
                      size="sm"
                      type="button"
                      variant="secondary"
                      disabled={anyBusy}
                      loading={isBusyFix}
                      onClick={() =>
                        void onApplyPatch(item, {
                          parent: String(p.parent),
                          autoCreateMaster: true,
                        })
                      }
                    >
                      Auto-create &ldquo;{String(p.parent)}&rdquo;
                    </Button>
                  )}
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  disabled={anyBusy || !draftValue.trim()}
                  loading={isBusyFix}
                  onClick={() => submitGenericFix()}
                >
                  Apply fix
                </Button>
              </div>
            );
          })()}
      </FramePanel>
    </Frame>
  );
}
