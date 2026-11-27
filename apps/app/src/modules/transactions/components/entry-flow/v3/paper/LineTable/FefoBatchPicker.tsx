"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import {
  listFefoBatchesForItemAction,
  type FefoBatchOption,
} from "@/app/(shell)/vouchers/actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { CalendarIcon, ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface FefoBatchPickerProps {
  stockItemId: string;
  godownId?: string | null;
  selectedBatchName?: string | null;
  disabled?: boolean;
  onSelectBatch: (batch: FefoBatchOption) => void;
  className?: string;
}

function badgeVariantForStatus(
  status: FefoBatchOption["status"],
): "destructive-light" | "warning-light" | "success-light" | "secondary" {
  switch (status) {
    case "expired":
      return "destructive-light";
    case "expiring_soon":
      return "warning-light";
    case "active":
      return "success-light";
    default:
      return "secondary";
  }
}

export function FefoBatchPicker({
  stockItemId,
  godownId,
  selectedBatchName,
  disabled = false,
  onSelectBatch,
  className,
}: FefoBatchPickerProps): React.ReactElement {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubBatchGodown;
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [batches, setBatches] = React.useState<FefoBatchOption[]>([]);

  const loadBatches = React.useCallback(async () => {
    if (!stockItemId) return;
    setLoading(true);
    setError(null);
    const res = await listFefoBatchesForItemAction(stockItemId, {
      godownId: godownId || undefined,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setBatches(res.data);
  }, [stockItemId, godownId]);

  React.useEffect(() => {
    if (open) {
      void loadBatches();
    }
  }, [open, loadBatches]);

  const statusLabel = (status: FefoBatchOption["status"]): string => {
    switch (status) {
      case "expired":
        return m.expired;
      case "expiring_soon":
        return m.expiringSoon;
      case "active":
        return m.active;
      default:
        return m.noExpiry;
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled || !stockItemId}
            className={cn(
              "h-7 justify-between gap-1.5 px-2 text-xs font-medium",
              className,
            )}
          />
        }
      >
        <span className="inline-flex items-center gap-1 truncate">
          <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">
            {selectedBatchName
              ? `${selectedBatchName}`
              : m.pickFefoBatch}
          </span>
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-foreground">
            {m.pickFefoBatch}
          </span>
          <span className="text-xs text-muted-foreground">
            {m.fefoManualHint}
          </span>
        </div>

        {loading && (
          <div className="flex flex-col gap-1.5 p-1">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}

        {!loading && error && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
            <span className="truncate">{error}</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void loadBatches()}
            >
              {m.fefoRetry}
            </Button>
          </div>
        )}

        {!loading && !error && batches.length === 0 && (
          <div className="px-2 py-4 text-center text-xs text-muted-foreground">
            {m.fefoNoBatches}
          </div>
        )}

        {!loading && !error && batches.length > 0 && (
          <div role="listbox" className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {batches.map((b, i) => {
              const qtyLabel = (() => {
                try {
                  return new Decimal(b.quantity || "0")
                    .toDecimalPlaces(2)
                    .toString();
                } catch {
                  return b.quantity;
                }
              })();
              const batchDisplay = b.batchName || "Default / Unbatched";
              const isSelected = Boolean(
                selectedBatchName && b.batchName === selectedBatchName,
              );
              const pick = () => {
                onSelectBatch(b);
                setOpen(false);
              };
              return (
                <div
                  key={`${b.batchName ?? "none"}-${b.godownId ?? "none"}-${b.expiryDate ?? "none"}-${i}`}
                  role="option"
                  tabIndex={0}
                  aria-selected={isSelected}
                  onClick={pick}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      pick();
                    }
                  }}
                  className={cn(
                    "flex w-full cursor-pointer flex-col gap-1 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected && "bg-accent",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-foreground tabular-nums">
                      {batchDisplay}
                    </span>
                    <Badge variant={badgeVariantForStatus(b.status)} size="xs">
                      {statusLabel(b.status)}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <span className="truncate">
                      {b.godownName || "Unassigned"} · {qtyLabel}{" "}
                      {b.unitSymbol || "Nos"}
                    </span>
                    <span>
                      {b.expiryDate ? `Exp: ${b.expiryDate}` : "No expiry"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
