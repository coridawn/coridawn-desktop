"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@coridawn/ui/components/ui/popover";
import { DatePicker } from "@coridawn/ui/components/ui/date-picker";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  CalendarIcon,
  ChevronDownIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  DEFAULT_DATE_RANGE_PRESETS,
  countRangeDays,
  formatDateRangeString,
  formatViewMonth,
  isDateAllowed,
  parseCalendarDate,
  parseDateRangeString,
  toMediumDisplayDate,
  type DateRangePreset,
  type DateRuleInput,
  type WeekdayRuleInput,
} from "@coridawn/ui/lib/date-rules";

export interface DateRangePickerProps {
  id?: string;
  name?: string;
  /** Controlled range value in `"YYYY-MM-DD--YYYY-MM-DD"` format */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Optional convenience callback with split ISO strings */
  onRangeChange?: (from: string, to: string) => void;
  label?: React.ReactNode;
  placeholder?: string;
  /**
   * - `"popover"`: single pill/input trigger opening a dual-month + presets + start/end popover (best for toolbars & filters)
   * - `"fields"`: paired Start date & End date inputs side-by-side (Polaris paired form pattern)
   * - `"inline"`: always-visible dual-month range picker + presets sidebar
   */
  mode?: "popover" | "fields" | "inline";
  visibleMonths?: "1" | "2" | 1 | 2;
  presets?: boolean | DateRangePreset[];
  allow?: DateRuleInput;
  disallow?: DateRuleInput;
  allowDays?: WeekdayRuleInput;
  disallowDays?: WeekdayRuleInput;
  minDate?: Date | string;
  maxDate?: Date | string;
  disabled?: boolean;
  readOnly?: boolean;
  error?: React.ReactNode;
  details?: React.ReactNode;
  className?: string;
}

/**
 * DateRangePicker — Polaris 2.0 interactive date range picker combining:
 * - Paired Start & End DateFields or single formatted pill trigger
 * - Dual-month Polaris Calendar with continuous range band & hover preview
 * - Accounting / Polaris quick-select presets (Last 7 days, This month, This FY, etc.)
 */
export function DateRangePicker({
  id,
  name,
  value: controlledValue,
  defaultValue = "",
  onChange,
  onRangeChange,
  label,
  placeholder = "Select date range",
  mode = "popover",
  visibleMonths = 2,
  presets = true,
  allow,
  disallow,
  allowDays,
  disallowDays,
  minDate,
  maxDate,
  disabled,
  readOnly,
  error,
  details,
  className,
}: DateRangePickerProps): React.ReactElement {
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const value = controlledValue !== undefined ? controlledValue : internalValue;
  const [open, setOpen] = React.useState(false);

  const parsed = React.useMemo(() => parseDateRangeString(value), [value]);
  const dayCount = countRangeDays(parsed.from, parsed.to);

  const commit = React.useCallback(
    (next: string) => {
      if (next) {
        const p = parseDateRangeString(next);
        if (
          p.fromIso &&
          !isDateAllowed(p.fromIso, {
            allow,
            disallow,
            allowDays,
            disallowDays,
            minDate,
            maxDate,
          })
        ) {
          return;
        }
        if (
          p.toIso &&
          !isDateAllowed(p.toIso, {
            allow,
            disallow,
            allowDays,
            disallowDays,
            minDate,
            maxDate,
          })
        ) {
          return;
        }
      }
      if (controlledValue === undefined) {
        setInternalValue(next);
      }
      onChange?.(next);
      const p = parseDateRangeString(next);
      onRangeChange?.(p.fromIso, p.toIso);
    },
    [
      controlledValue,
      onChange,
      onRangeChange,
      allow,
      disallow,
      allowDays,
      disallowDays,
      minDate,
      maxDate,
    ],
  );

  const commitPreset = React.useCallback(
    (preset: DateRangePreset) => {
      const range = preset.getRange();
      const from = parseCalendarDate(range.from);
      const to = parseCalendarDate(range.to);
      if (!from || !to) return;
      const next = formatDateRangeString(from, to);
      if (controlledValue === undefined) {
        setInternalValue(next);
      }
      onChange?.(next);
      onRangeChange?.(range.from, range.to);
    },
    [controlledValue, onChange, onRangeChange],
  );

  const resolvedPresets = React.useMemo(() => {
    if (!presets) return [];
    return presets === true ? DEFAULT_DATE_RANGE_PRESETS : presets;
  }, [presets]);

  const summaryLabel = React.useMemo(() => {
    if (parsed.from && parsed.to) {
      return `${toMediumDisplayDate(parsed.from)} – ${toMediumDisplayDate(parsed.to)}`;
    }
    if (parsed.from) {
      return `From ${toMediumDisplayDate(parsed.from)}`;
    }
    return placeholder;
  }, [parsed.from, parsed.to, placeholder]);

  const activePresetId = React.useMemo(() => {
    for (const p of resolvedPresets) {
      const r = p.getRange();
      if (`${r.from}--${r.to}` === value) return p.id;
    }
    return null;
  }, [resolvedPresets, value]);

  const rangeWorkspace = (
    <div className="flex flex-col gap-3 sm:flex-row">
      {resolvedPresets.length > 0 && (
        <div className="flex flex-row flex-wrap gap-1 border-b border-border pb-2 sm:w-36 sm:flex-col sm:border-b-0 sm:border-e sm:pe-2 sm:pb-0">
          {resolvedPresets.map((preset) => {
            const active = activePresetId === preset.id;
            const range = preset.getRange();
            const presetDisabled =
              !isDateAllowed(range.from, {
                allow,
                disallow,
                allowDays,
                disallowDays,
                minDate,
                maxDate,
              }) ||
              !isDateAllowed(range.to, {
                allow,
                disallow,
                allowDays,
                disallowDays,
                minDate,
                maxDate,
              });
            return (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={active ? "primary" : "tertiary"}
                disabled={presetDisabled}
                aria-pressed={active}
                onClick={() => {
                  if (presetDisabled) return;
                  commitPreset(preset);
                  if (mode === "popover") setOpen(false);
                }}
                className="justify-start text-xs"
              >
                {preset.label}
              </Button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <DateField
            size="sm"
            label="Start date"
            displayFormat="polaris"
            value={parsed.fromIso}
            allow={allow}
            disallow={disallow}
            allowDays={allowDays}
            disallowDays={disallowDays}
            minDate={minDate}
            maxDate={parsed.toIso || maxDate}
            disabled={disabled}
            readOnly={readOnly}
            onChange={(nextFrom) => {
              const fromD = parseCalendarDate(nextFrom);
              const nextVal = formatDateRangeString(fromD, parsed.to);
              commit(nextVal);
            }}
          />
          <DateField
            size="sm"
            label="End date"
            displayFormat="polaris"
            value={parsed.toIso}
            allow={allow}
            disallow={disallow}
            allowDays={allowDays}
            disallowDays={disallowDays}
            minDate={parsed.fromIso || minDate}
            maxDate={maxDate}
            disabled={disabled}
            readOnly={readOnly}
            onChange={(nextTo) => {
              const toD = parseCalendarDate(nextTo);
              const nextVal = formatDateRangeString(parsed.from, toD);
              commit(nextVal);
            }}
          />
        </div>

        <DatePicker
          type="range"
          value={value}
          view={parsed.from ? formatViewMonth(parsed.from) : undefined}
          onChange={commit}
          visibleMonths={visibleMonths}
          allow={allow}
          disallow={disallow}
          allowDays={allowDays}
          disallowDays={disallowDays}
          minDate={minDate}
          maxDate={maxDate}
          showFooter
          className="p-0 shadow-none"
        />
      </div>
    </div>
  );

  if (mode === "inline") {
    return (
      <div
        id={id}
        data-slot="date-range-picker"
        className={cn(
          "inline-flex w-fit flex-col gap-2 rounded-card bg-card p-3 shadow-container",
          className,
        )}
      >
        {name && <input type="hidden" name={name} value={value} />}
        {label && (
          <span className="text-sm font-medium text-foreground">{label}</span>
        )}
        {rangeWorkspace}
        {error && (
          <p className="text-xs font-medium text-destructive">{error}</p>
        )}
        {!error && details && (
          <p className="text-xs text-muted-foreground">{details}</p>
        )}
      </div>
    );
  }

  if (mode === "fields") {
    return (
      <div
        id={id}
        data-slot="date-range-picker"
        className={cn("flex flex-col gap-2", className)}
      >
        {name && <input type="hidden" name={name} value={value} />}
        {label && (
          <span className="text-sm font-medium text-foreground">{label}</span>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DateField
            label="Start date"
            displayFormat="polaris"
            value={parsed.fromIso}
            allow={allow}
            disallow={disallow}
            allowDays={allowDays}
            disallowDays={disallowDays}
            minDate={minDate}
            maxDate={parsed.toIso || maxDate}
            disabled={disabled}
            readOnly={readOnly}
            onChange={(nextFrom) => {
              const fromD = parseCalendarDate(nextFrom);
              commit(formatDateRangeString(fromD, parsed.to));
            }}
          />
          <DateField
            label="End date"
            displayFormat="polaris"
            value={parsed.toIso}
            allow={allow}
            disallow={disallow}
            allowDays={allowDays}
            disallowDays={disallowDays}
            minDate={parsed.fromIso || minDate}
            maxDate={maxDate}
            disabled={disabled}
            readOnly={readOnly}
            onChange={(nextTo) => {
              const toD = parseCalendarDate(nextTo);
              commit(formatDateRangeString(parsed.from, toD));
            }}
          />
        </div>
        {error && (
          <p className="text-xs font-medium text-destructive">{error}</p>
        )}
        {!error && details && (
          <p className="text-xs text-muted-foreground">{details}</p>
        )}
      </div>
    );
  }

  return (
    <div
      id={id}
      data-slot="date-range-picker"
      className={cn("flex flex-col gap-1.5", className)}
    >
      {name && <input type="hidden" name={name} value={value} />}
      {label && (
        <span className="text-sm font-medium text-foreground">{label}</span>
      )}
      <Popover open={open} onOpenChange={(next) => !readOnly && setOpen(next)}>
        <div className="inline-flex items-center gap-1">
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="secondary"
                disabled={disabled}
                className="justify-between gap-2 font-normal tabular-nums"
              >
                <CalendarIcon className="size-4 text-muted-foreground" />
                <span>{summaryLabel}</span>
                {dayCount > 0 && (
                  <span className="rounded-full bg-fill-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                    {dayCount}d
                  </span>
                )}
                <ChevronDownIcon className="size-3.5 text-muted-foreground" />
              </Button>
            }
          />
          {value && !readOnly && !disabled && (
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label="Clear date range"
              onClick={() => commit("")}
            >
              <XIcon className="size-3.5" />
            </Button>
          )}
        </div>
        <PopoverPopup
          align="start"
          side="bottom"
          sideOffset={6}
          className="w-auto max-w-none p-3"
        >
          {rangeWorkspace}
          <div className="mt-2 flex justify-end gap-2 border-t border-border pt-2">
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => setOpen(false)}
            >
              Apply
            </Button>
          </div>
        </PopoverPopup>
      </Popover>
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
      {!error && details && (
        <p className="text-xs text-muted-foreground">{details}</p>
      )}
    </div>
  );
}
