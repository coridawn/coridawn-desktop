"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Calendar } from "@coridawn/ui/components/ui/calendar";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { CalendarIcon } from "@coridawn/ui/components/ui/icons";
import {
  parseCalendarDate,
  toIsoDateLocal,
} from "@coridawn/ui/components/patterns/date-field";
import { cn } from "@coridawn/ui/lib/utils";
import { formatDate } from "@coridawn/i18n";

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

const QUICK_DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "7", label: "+7 Days" },
  { value: "15", label: "+15 Days" },
  { value: "30", label: "+30 Days" },
  { value: "60", label: "+60 Days" },
  { value: "90", label: "+90 Days" },
  { value: "end-of-month", label: "End of Month" },
  { value: "custom", label: "Custom days…" },
] as const;

function addDaysIso(baseIso: string, days: number): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return toIsoDateLocal(new Date());
  base.setDate(base.getDate() + days);
  return toIsoDateLocal(base);
}

function endOfMonthIso(baseIso: string): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  const target = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, "0");
  const d = String(target.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function tryAddDaysIso(baseIso: string, days: number): string | null {
  if (!Number.isSafeInteger(days) || days < 0) return null;

  const date = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;

  date.setDate(date.getDate() + days);
  if (Number.isNaN(date.getTime())) return null;

  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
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
  const [quickPreset, setQuickPreset] = React.useState<string | null>(null);
  const [customDays, setCustomDays] = React.useState("");
  const [dateDraft, setDateDraft] = React.useState(() =>
    value ? formatDate(value) : "",
  );
  const customDaysInputId = React.useId();

  React.useEffect(() => {
    setDateDraft(value ? formatDate(value) : "");
  }, [value, open]);

  const selectedDate = React.useMemo(() => {
    if (!value) return undefined;
    const d = new Date(`${value}T00:00:00`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }, [value]);

  const presetBase =
    anchorDateForPresets || baseDateIso || value || toIsoDateLocal(new Date());
  const customDaysOffset = customDays.trim() ? Number(customDays) : null;
  const customDate =
    customDaysOffset !== null &&
    Number.isSafeInteger(customDaysOffset) &&
    customDaysOffset >= 0
      ? tryAddDaysIso(presetBase, customDaysOffset)
      : null;

  const handleQuickPresetChange = (preset: string | null) => {
    setQuickPreset(preset);
    if (!preset || preset === "custom") return;

    if (preset === "today") {
      onChange(toIsoDateLocal(new Date()));
      onPresetDaysApplied?.(0);
    } else if (preset === "end-of-month") {
      onChange(endOfMonthIso(presetBase));
    } else {
      const days = Number(preset);
      if (!Number.isSafeInteger(days)) return;
      onChange(addDaysIso(presetBase, days));
      onPresetDaysApplied?.(days);
    }

    setQuickPreset(null);
    setOpen(false);
  };

  const applyCustomDays = () => {
    if (customDate === null || customDaysOffset === null) return;

    onChange(customDate);
    onPresetDaysApplied?.(customDaysOffset);
    setQuickPreset(null);
    setCustomDays("");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="tertiary"
            data-testid={dataTestId}
            aria-label={
              value
                ? `${ariaLabel}: ${formatDate(value)}`
                : `${ariaLabel}: Select date`
            }
            className={cn(
              "group/inline h-auto max-w-full border-0 shadow-none transition-colors duration-150 motion-reduce:transition-none",
              "rounded-control bg-transparent px-2 py-1",
              align === "end"
                ? "justify-end text-right"
                : "justify-start text-left",
              open && "bg-surface text-foreground shadow-input-focus",
              aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
              textClassName,
              valueClassName,
              className,
            )}
          />
        }
      >
        <span className="inline-flex items-center gap-1.5 text-paper-foreground whitespace-nowrap">
          <span>{value ? formatDate(value) : "Select date"}</span>
          <CalendarIcon
            aria-hidden="true"
            className="voucher-no-print size-3.5 shrink-0 text-paper-muted opacity-55 transition-opacity group-hover/inline:opacity-100"
          />
        </span>
      </PopoverTrigger>

      <PopoverContent
        align={align}
        className="w-auto max-w-none rounded-popover border-0 bg-popover p-3 text-popover-foreground shadow-popover"
      >
        {showQuickPresets && (
          <div className="mb-2.5 flex flex-col gap-2 border-b border-border pb-2.5">
            <Select value={quickPreset} onValueChange={handleQuickPresetChange}>
              <SelectTrigger
                size="sm"
                aria-label="Quick date preset"
                className="w-full"
              >
                <SelectValue placeholder="Quick date" />
              </SelectTrigger>
              <SelectContent>
                {QUICK_DATE_PRESETS.map((preset) => (
                  <SelectItem key={preset.value} value={preset.value}>
                    {preset.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {quickPreset === "custom" && (
              <div className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label
                    htmlFor={customDaysInputId}
                    className="text-caption text-muted-foreground"
                  >
                    Days from base date
                  </label>
                  <Input
                    id={customDaysInputId}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    size="sm"
                    value={customDays}
                    onChange={(event) => setCustomDays(event.target.value)}
                    placeholder="e.g. 45"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={customDate === null}
                  onClick={applyCustomDays}
                >
                  Apply
                </Button>
              </div>
            )}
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
            placeholder="DD/MM/YYYY"
            inputMode="numeric"
            size="xs"
            value={dateDraft}
            onChange={(e) => {
              const next = e.target.value;
              setDateDraft(next);
              const parsed = parseCalendarDate(next);
              if (parsed) {
                onChange(toIsoDateLocal(parsed));
              }
            }}
            onBlur={() => {
              const parsed = parseCalendarDate(dateDraft);
              if (parsed) {
                const iso = toIsoDateLocal(parsed);
                onChange(iso);
                setDateDraft(formatDate(iso));
              } else {
                setDateDraft(value ? formatDate(value) : "");
              }
            }}
            className="flex-1 tabular-nums"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
