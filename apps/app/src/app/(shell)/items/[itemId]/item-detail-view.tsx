"use client";

import Link from "next/link";
import { useState } from "react";
import Decimal from "decimal.js";
import { computeReorderSuggestion, type StockLevel } from "@coridawn/contracts";
import type {
  BatchExpiryRow,
  ItemMovementRow,
  StockItemRow,
} from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  BuildingIcon,
  EditIcon,
  FileTextIcon,
  MoreHorizontalIcon,
  PackageIcon,
  PlusIcon,
  PrinterIcon,
  StoreIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Money } from "@coridawn/ui/components/ui/money";
import { formatQuantityValue } from "@coridawn/ui/components/ui/quantity";
import {
  InlineNoteCallout,
  SegmentHealthBar,
} from "@coridawn/ui/components/ui/inspector-rail";
import { Section } from "@coridawn/ui/components/patterns/section";
import {
  DetailPage,
  KeyValueList,
  RailSection,
} from "@coridawn/ui/components/patterns/surface";
import { SceneHeader } from "@/components/shell/scene-header";
import { useCompanyHref } from "@/lib/company-urls";
import {
  cleanItemDescription,
  formatMovementTimelineSentence,
} from "@/lib/stock/item-display";
import {
  resolveItemUnitHierarchy,
  resolveUnitRate,
} from "@coridawn/services/inventory/unit-conversion";
import { ItemUnitDisplay } from "@/components/stock/item-unit-display";
import {
  GodownStockGrid,
  ItemBatchGrid,
  ItemMovementGrid,
} from "../item-detail-grids";

export interface ItemDetailViewProps {
  item: StockItemRow;
  levels: StockLevel[];
  movements: ItemMovementRow[];
  batches: BatchExpiryRow[];
}

export function ItemDetailView({
  item,
  levels,
  movements,
  batches,
}: ItemDetailViewProps) {
  const hrefFor = useCompanyHref();
  const [stockDisplayMode, setStockDisplayMode] = useState<"base" | "pack">(
    "base",
  );
  const [commentText, setCommentText] = useState("");
  const [localComments, setLocalComments] = useState<
    Array<{ text: string; time: string }>
  >([]);

  const quantity = levels
    .reduce((sum, level) => sum.plus(level.quantity), new Decimal(0))
    .toFixed(4);
  const rawValue = levels.reduce(
    (sum, level) => sum.plus(level.value),
    new Decimal(0),
  );
  const isNegativeValue = rawValue.isNegative();
  const value = rawValue.abs().toFixed(2);
  const average = new Decimal(quantity).isZero()
    ? "0.00"
    : rawValue.abs().div(new Decimal(quantity).abs()).toFixed(2);

  const unitLabel = item.unitSymbol || item.unitName || undefined;
  const decimals = item.decimalPlaces;

  const reorderSuggestion = computeReorderSuggestion({
    currentAvailableStock: quantity,
    reorderLevel: item.reorderLevel,
    minOrderQty: item.reorderMinOrderQty ?? item.minimumOrderQty,
    maxOrderQty: item.reorderMaxOrderQty,
    baseUnitLabel: unitLabel ?? null,
  });

  const cleanDescription = cleanItemDescription(item.description);
  const showBatchesSection =
    item.isBatchWise || item.trackExpiry || batches.length > 0;

  const formattedReorderLevel = reorderSuggestion.reorderLevel
    ? formatQuantityValue(reorderSuggestion.reorderLevel, decimals, unitLabel)
    : "Not set";
  const formattedShortfall = formatQuantityValue(
    reorderSuggestion.shortfallQty,
    decimals,
    unitLabel,
  );
  const formattedSuggestedOrder = formatQuantityValue(
    reorderSuggestion.suggestedOrderQty,
    decimals,
    unitLabel,
  );

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    setLocalComments((prev) => [{ text: trimmed, time: "Just now" }, ...prev]);
    setCommentText("");
  };

  return (
    <DetailPage
      header={
        <SceneHeader
          variant="detail"
          parentHref="/items"
          parentLabel="Items"
          icon={
            <PackageIcon
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
          }
          title={item.name}
          chips={[
            <Badge
              key="status"
              variant={item.isActive ? "success-light" : "secondary"}
              className="capitalize"
            >
              {item.isActive ? "Active" : "Inactive"}
            </Badge>,
            <Badge key="group" variant="outline">
              {item.stockGroupName || "Stock Item"}
            </Badge>,
          ]}
          description={
            <>
              {item.hsnSac ? `HSN/SAC ${item.hsnSac} • ` : "Standard GST • "}
              Base unit: {item.unitSymbol || item.unitName || "Nos"}
              {item.unitConversions && item.unitConversions.length > 0
                ? ` (${item.unitConversions
                    .map(
                      (c) =>
                        `1 ${c.altUnitSymbol || c.altUnitName || "Alt"} = ${c.factor} ${item.unitSymbol || item.unitName || "Nos"}`,
                    )
                    .join(" · ")})`
                : item.altUnit && item.altConversion
                  ? ` (1 ${item.altUnit} = ${item.altConversion} ${item.unitSymbol || item.unitName || "Unit"})`
                  : ""}
            </>
          }
          actions={
            <>
              <Button
                render={<Link href={`/items/${item.id}?edit=true`} />}
                size="sm"
                variant="secondary"
              >
                <EditIcon className="size-3.5" aria-hidden="true" />
                <span>
                  Edit<span className="max-sm:hidden"> item</span>
                </span>
              </Button>
              <Button
                size="icon"
                variant="secondary"
                aria-label="Print stock summary"
                render={<Link href="/reports/stock-summary" />}
                className="size-control-sm max-sm:hidden"
              >
                <PrinterIcon className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                size="icon"
                variant="secondary"
                aria-label="More item options"
                render={<Link href={`/items/${item.id}?edit=true`} />}
              >
                <MoreHorizontalIcon className="size-3.5" aria-hidden="true" />
              </Button>
            </>
          }
          prevNext={{
            previousHref: "/items",
            nextHref: "/items",
            previousLabel: "Previous item",
            nextLabel: "Next item",
          }}
        />
      }
      main={
        <>
          {cleanDescription && (
            <InlineNoteCallout label="Item description">
              {cleanDescription}
            </InlineNoteCallout>
          )}

          <Section
            title="Stock by godown"
            surface
            surfacePadding="none"
            action={
              <div className="flex flex-wrap items-center gap-2">
                {((item.unitConversions?.length ?? 0) > 0 ||
                  Boolean(item.altUnit)) && (
                  <div
                    role="group"
                    aria-label="Stock display unit"
                    className="inline-flex items-center gap-1"
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        stockDisplayMode === "base" ? "primary" : "secondary"
                      }
                      onClick={() => setStockDisplayMode("base")}
                    >
                      Base unit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        stockDisplayMode === "pack" ? "primary" : "secondary"
                      }
                      onClick={() => setStockDisplayMode("pack")}
                    >
                      Pack breakdown
                    </Button>
                  </div>
                )}
                <Button
                  primaryCta
                  render={<Link href="/vouchers/new?type=sales" />}
                  size="sm"
                  className="rounded-full"
                >
                  Record sale
                </Button>
              </div>
            }
          >
            <GodownStockGrid
              levels={levels}
              decimalPlaces={decimals}
              unitSymbol={unitLabel}
              conversions={item.unitConversions ?? []}
              displayMode={stockDisplayMode}
            />
          </Section>

          <Section title="Valuation &amp; unit summary" surface>
            <KeyValueList
              rows={(() => {
                const hierarchy = resolveItemUnitHierarchy({
                  unitId: item.unitId,
                  unitSymbol: item.unitSymbol,
                  unitName: item.unitName,
                  defaultPurchaseUnitId: item.defaultPurchaseUnitId,
                  defaultSalesUnitId: item.defaultSalesUnitId,
                  buyingPrice: item.buyingPrice,
                  sellingPrice: item.sellingPrice,
                  unitConversions: item.unitConversions ?? [],
                });
                const buyDefault = resolveUnitRate({
                  targetUnitId: hierarchy.defaultPurchaseUnitId,
                  targetUnitSymbol: item.defaultPurchaseUnit,
                  transactionKind: "purchase",
                  item: {
                    unitId: item.unitId,
                    unitSymbol: item.unitSymbol,
                    unitName: item.unitName,
                    buyingPrice: item.buyingPrice,
                    sellingPrice: item.sellingPrice,
                    unitConversions: item.unitConversions ?? [],
                  },
                });
                const sellDefault = resolveUnitRate({
                  targetUnitId: hierarchy.defaultSalesUnitId,
                  targetUnitSymbol: item.defaultSalesUnit,
                  transactionKind: "sale",
                  item: {
                    unitId: item.unitId,
                    unitSymbol: item.unitSymbol,
                    buyingPrice: item.buyingPrice,
                    sellingPrice: item.sellingPrice,
                    unitConversions: item.unitConversions ?? [],
                  },
                });
                return [
                  {
                    key: "in-hand",
                    label: "In hand",
                    meta: `${levels.length || 1} godown${levels.length > 1 ? "s" : ""}`,
                    value: (
                      <div className="flex justify-end text-right">
                        <ItemUnitDisplay
                          baseQuantity={quantity}
                          baseUnitSymbol={unitLabel}
                          baseDecimalPlaces={decimals}
                          conversions={item.unitConversions ?? []}
                          displayMode={stockDisplayMode}
                        />
                      </div>
                    ),
                  },
                  {
                    key: "avg-rate",
                    label: "Average rate",
                    meta: `Weighted average / ${hierarchy.baseUnitSymbol}`,
                    value: <Money tabular value={average} />,
                  },
                  {
                    key: "buying-price",
                    label: `Buying price (${buyDefault.unitSymbol})`,
                    meta:
                      buyDefault.unitSymbol !== hierarchy.baseUnitSymbol
                        ? `Base cost ₹${item.buyingPrice ?? "0.00"} / ${hierarchy.baseUnitSymbol}`
                        : `Per ${hierarchy.baseUnitSymbol}`,
                    value: (
                      <Money
                        tabular
                        value={buyDefault.ratePerEnteredUnit || "0.00"}
                      />
                    ),
                  },
                  {
                    key: "selling-price",
                    label: `Selling price (${sellDefault.unitSymbol})`,
                    meta:
                      sellDefault.unitSymbol !== hierarchy.baseUnitSymbol
                        ? `Base rate ₹${item.sellingPrice ?? "0.00"} / ${hierarchy.baseUnitSymbol}`
                        : `Per ${hierarchy.baseUnitSymbol}`,
                    value: (
                      <Money
                        tabular
                        value={sellDefault.ratePerEnteredUnit || "0.00"}
                      />
                    ),
                  },
                  ...(hierarchy.units.length > 1
                    ? [
                        {
                          key: "unit-rules",
                          label: "Pack rules",
                          meta: "Defined conversions",
                          value: (
                            <div className="flex justify-end text-right">
                              <ItemUnitDisplay
                                baseUnitSymbol={item.unitSymbol}
                                baseUnitName={item.unitName}
                                conversions={item.unitConversions ?? []}
                                defaultPurchaseUnit={
                                  item.defaultPurchaseUnit ??
                                  buyDefault.unitSymbol
                                }
                                defaultSalesUnit={
                                  item.defaultSalesUnit ??
                                  sellDefault.unitSymbol
                                }
                              />
                            </div>
                          ),
                        },
                      ]
                    : []),
                ];
              })()}
              total={{
                label: "Total stock value",
                value: isNegativeValue ? (
                  <Badge variant="destructive">Negative valuation error</Badge>
                ) : (
                  <Money tabular value={value} />
                ),
              }}
            />
          </Section>

          {showBatchesSection && (
            <Section
              title="Batch & expiry breakdown (FEFO)"
              description={`Ordered by earliest expiry first; alert window ${item.expiryAlertDays} days.`}
              surface
              surfacePadding="none"
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  render={<Link href="/inventory/batches" />}
                >
                  View all batches
                </Button>
              }
            >
              <ItemBatchGrid batches={batches} decimalPlaces={decimals} />
            </Section>
          )}

          <Section title="Movement history" surface surfacePadding="none">
            <ItemMovementGrid
              movements={movements}
              decimalPlaces={decimals}
              unitSymbol={unitLabel}
            />
          </Section>
        </>
      }
      rail={
        <>
          <RailSection title={item.stockGroupName || "Primary Stock Group"}>
            <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <StoreIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="text-foreground">
                  Unit: {item.unitName || item.unitSymbol || "Unit"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <FileTextIcon
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-foreground">
                  HSN/SAC: {item.hsnSac || "Not set"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <BuildingIcon
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{movements.length} recorded stock movements</span>
              </div>
            </div>
          </RailSection>

          <RailSection
            title="Reorder & stock health"
            action={
              reorderSuggestion.capExceeded ? (
                <Badge variant="warning-light">Cap exceeded</Badge>
              ) : null
            }
          >
            <SegmentHealthBar
              level={
                new Decimal(quantity).lte(0) ||
                reorderSuggestion.status === "out_of_stock"
                  ? 2
                  : reorderSuggestion.status === "reorder_required"
                    ? 1
                    : 0
              }
              labels={["Healthy", "Reorder", "Out of Stock"]}
            />

            <div className="flex flex-col gap-1.5 pt-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Reorder level</span>
                <span className="font-medium tabular-nums text-foreground">
                  {formattedReorderLevel}
                  {reorderSuggestion.reorderLevel && unitLabel
                    ? ` ${unitLabel}`
                    : ""}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Shortfall</span>
                <span className="font-medium tabular-nums text-foreground">
                  {formattedShortfall}
                  {unitLabel ? ` ${unitLabel}` : ""}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Suggested order</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {formattedSuggestedOrder}
                  {unitLabel ? ` ${unitLabel}` : ""}
                </span>
              </div>
            </div>

            {reorderSuggestion.needsReorder && (
              <Button
                primaryCta
                size="sm"
                className="w-full"
                render={
                  <Link
                    href={hrefFor(
                      `/purchases/orders/new?itemId=${encodeURIComponent(item.id)}&qty=${new Decimal(reorderSuggestion.suggestedOrderQty).toDecimalPlaces(decimals ?? 4).toString()}`,
                    )}
                  />
                }
              >
                Create PO ({formattedSuggestedOrder}
                {unitLabel ? ` ${unitLabel}` : ""})
              </Button>
            )}
          </RailSection>

          <RailSection
            title="Tags"
            action={
              <PlusIcon
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            }
          >
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="secondary">
                {item.isActive ? "Active" : "Archived"}
              </Badge>
              <Badge variant="secondary">GST Ready</Badge>
            </div>
          </RailSection>

          <RailSection title="Timeline">
            <form onSubmit={handleAddComment}>
              <Input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Leave a comment"
                aria-label="Leave a comment"
                className="text-xs"
              />
            </form>

            <ol className="flex flex-col gap-3 pt-1">
              {localComments.map((c, idx) => (
                <li
                  key={`comment-${idx}`}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground" />
                    <span className="text-foreground">{c.text}</span>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {c.time}
                  </span>
                </li>
              ))}
              {movements.slice(0, 3).map((m) => (
                <li
                  key={`tl-${m.id}`}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50" />
                    <span className="text-foreground">
                      {formatMovementTimelineSentence(m, decimals, unitLabel)}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <DateText value={m.occurredOn} />
                  </span>
                </li>
              ))}
              {movements.length === 0 && localComments.length === 0 && (
                <li className="flex items-start justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50" />
                    <span className="text-foreground">
                      Item {item.name} created in stock register.
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    Active
                  </span>
                </li>
              )}
            </ol>
          </RailSection>
        </>
      }
    />
  );
}
