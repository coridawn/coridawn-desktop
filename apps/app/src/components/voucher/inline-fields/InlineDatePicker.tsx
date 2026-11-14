"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { CalendarIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface InlineDatePickerProps {
  id?: string;
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  ariaLabel?: string;
  className?: string;
  textClassName?: string;
  valueClassName?: string;
  align?: "start" | "end";
  showQuickPresets?: boolean;
  anchorDateForPresets?: string;
  baseDateIso?: string;
  aiFilled?: boolean;
  onPresetDaysApplied?: (days: number) => void;
  dataTestId?: string;
}

const MONTH_ABBR = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatReadableDate(iso: string): string {
  if (!iso) return "Select date";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = MONTH_ABBR[monthIdx];
  if (!month || Number.isNaN(day)) return iso;
  return `${String(day).padStart(2, "0")} ${month} ${year}`;
}

function addDaysIso(baseIso: string, days: number): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function endOfMonthIso(baseIso: string): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  const target = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, "0");
  const d = String(target.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function InlineDatePicker({
  id,
  value,
  onChange,
  ariaLabel = "Pick date",
  className,
  textClassName = "text-body tabular-nums",
  valueClassName,
  align = "start",
  showQuickPresets = true,
  anchorDateForPresets,
  baseDateIso,
  aiFilled = false,
  onPresetDaysApplied,
  dataTestId,
}: InlineDatePickerProps) {
  const [open, setOpen] = React.useState(false);

  const selectedDate = React.useMemo(() => {
    if (!value) return undefined;
    const d = new Date(`${value}T00:00:00`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }, [value]);

  const presetBase =
    anchorDateForPresets || baseDateIso || value || new Date().toISOString().slice(0, 10);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="ghost"
            data-testid={dataTestId}
            aria-label={ariaLabel}
            className={cn(
              "group/inline h-auto min-h-0 max-w-full rounded-control border-0 bg-transparent px-2 py-1 -mx-2 -my-1 font-normal shadow-none transition-colors duration-150 motion-reduce:transition-none",
              align === "end" ? "justify-end text-right" : "justify-start text-left",
              "hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
              open &&
                "bg-surface text-foreground ring-1 ring-focus shadow-(--p-shadow-input-focus)",
              aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
              textClassName,
              valueClassName,
              className,
            )}
          />
        }
      >
        <span className="inline-flex items-center gap-1.5 text-paper-foreground whitespace-nowrap">
          <span>{formatReadableDate(value)}</span>
          <CalendarIcon
            aria-hidden="true"
            className="voucher-no-print size-3.5 shrink-0 text-paper-muted opacity-55 transition-opacity group-hover/inline:opacity-100"
          />
        </span>
      </PopoverTrigger>

      <PopoverContent
        align={align}
        className="w-auto max-w-none rounded-popover border border-border bg-popover p-3 text-popover-foreground shadow-(--p-shadow-popover)"
      >
        {showQuickPresets && (
          <div className="mb-2.5 flex flex-wrap gap-1.5 border-b border-border pb-2.5">
            {[
              { label: "Today", action: () => { onChange(new Date().toISOString().slice(0, 10)); onPresetDaysApplied?.(0); } },
              { label: "+7 Days", action: () => { onChange(addDaysIso(presetBase, 7)); onPresetDaysApplied?.(7); } },
              { label: "+15 Days", action: () => { onChange(addDaysIso(presetBase, 15)); onPresetDaysApplied?.(15); } },
              { label: "+30 Days", action: () => { onChange(addDaysIso(presetBase, 30)); onPresetDaysApplied?.(30); } },
              { label: "End of Month", action: () => { onChange(endOfMonthIso(presetBase)); } },
            ].map((chip) => (
              <Button
                key={chip.label}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  chip.action();
                  setOpen(false);
                }}
                className="h-(--control-h-compact) rounded-full px-2.5 text-caption"
              >
                {chip.label}
              </Button>
            ))}
          </div>
        )}

        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={(d) => {
            if (d) {
              const y = d.getFullYear();
              const m = String(d.getMonth() + 1).padStart(2, "0");
              const day = String(d.getDate()).padStart(2, "0");
              onChange(`${y}-${m}-${day}`);
              setOpen(false);
            }
          }}
        />

        <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
          <span className="text-caption text-muted-foreground">Date:</span>
          <Input
            type="text"
            placeholder="YYYY-MM-DD"
            size="xs"
            value={value}
            onChange={(e) => {
              if (e.target.value) {
                onChange(e.target.value);
              }
            }}
            className="flex-1 tabular-nums"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
