"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { Calendar } from "@coridawn/ui/components/ui/calendar";
import {
  DEFAULT_DATE_RANGE_PRESETS,
  countRangeDays,
  formatDateRangeString,
  formatViewMonth,
  isDateAllowed,
  parseCalendarDate,
  parseDateRangeString,
  parseViewMonth,
  toIsoDateLocal,
  toLongDisplayDate,
  type DateRangePreset,
  type DateRuleInput,
  type WeekdayRuleInput,
} from "@coridawn/ui/lib/date-rules";

export interface DatePickerProps {
  id?: string;
  name?: string;
  type?: "single" | "range";
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onInput?: (value: string) => void;
  onFocus?: React.FocusEventHandler<HTMLDivElement>;
  onBlur?: React.FocusEventHandler<HTMLDivElement>;
  view?: string;
  defaultView?: string;
  onViewChange?: (view: string) => void;
  visibleMonths?: "auto" | "1" | "2" | 1 | 2;
  allow?: DateRuleInput;
  disallow?: DateRuleInput;
  allowDays?: WeekdayRuleInput;
  disallowDays?: WeekdayRuleInput;
  minDate?: Date | string;
  maxDate?: Date | string;
  min?: Date | string;
  max?: Date | string;
  /** Pass `true` for built-in accounting/Polaris presets or a custom list */
  presets?: boolean | DateRangePreset[];
  /** Show live summary footer with Clear & Today shortcut */
  showFooter?: boolean;
  className?: string;
}

/**
 * Polaris 2.0 DatePicker — standalone visual calendar picker supporting
 * single & range modes, 1 or 2 visible months, live hover range preview,
 * `allow`/`disallow`/`allowDays`/`disallowDays` rules, and quick preset pills.
 */
export function DatePicker({
  id,
  name,
  type = "single",
  value: controlledValue,
  defaultValue = "",
  onChange,
  onInput,
  onFocus,
  onBlur,
  view: controlledView,
  defaultView,
  onViewChange,
  visibleMonths = "auto",
  allow,
  disallow,
  allowDays,
  disallowDays,
  minDate,
  maxDate,
  min,
  max,
  presets,
  showFooter = false,
  className,
}: DatePickerProps): React.ReactElement {
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const value = controlledValue !== undefined ? controlledValue : internalValue;

  const parsedSingle = React.useMemo(
    () => (type === "single" ? parseCalendarDate(value) : undefined),
    [type, value],
  );
  const parsedRange = React.useMemo(
    () => (type === "range" ? parseDateRangeString(value) : undefined),
    [type, value],
  );

  // Determine initial displayed month
  const initialMonth = React.useMemo(() => {
    return (
      parseViewMonth(controlledView) ??
      parseViewMonth(defaultView) ??
      parsedSingle ??
      parsedRange?.from ??
      new Date()
    );
  }, [controlledView, defaultView, parsedSingle, parsedRange?.from]);

  const [internalMonth, setInternalMonth] = React.useState<Date>(initialMonth);
  const activeMonth = React.useMemo(
    () => parseViewMonth(controlledView) ?? internalMonth,
    [controlledView, internalMonth],
  );

  // Range hover preview when start is picked and end is not yet picked
  const [hoveredDate, setHoveredDate] = React.useState<Date | undefined>(
    undefined,
  );

  React.useEffect(() => {
    if (controlledView) return;
    const nextDate = type === "range" ? parsedRange?.from : parsedSingle;
    if (!nextDate) return;
    setInternalMonth(
      new Date(nextDate.getFullYear(), nextDate.getMonth(), 1, 12),
    );
  }, [controlledView, type, parsedRange?.from, parsedSingle]);

  const monthCount = visibleMonths === "2" || visibleMonths === 2 ? 2 : 1;

  const commitValue = React.useCallback(
    (next: string) => {
      if (controlledValue === undefined) {
        setInternalValue(next);
      }
      onInput?.(next);
      onChange?.(next);
    },
    [controlledValue, onChange, onInput],
  );

  const handleMonthChange = React.useCallback(
    (next: Date) => {
      setInternalMonth(next);
      onViewChange?.(formatViewMonth(next));
    },
    [onViewChange],
  );

  const isDisabledDay = React.useCallback(
    (d: Date) =>
      !isDateAllowed(toIsoDateLocal(d), {
        allow,
        disallow,
        allowDays,
        disallowDays,
        minDate,
        maxDate,
        min,
        max,
      }),
    [allow, disallow, allowDays, disallowDays, minDate, maxDate, min, max],
  );

  // Range click state machine:
  // 1. If neither start nor end OR both start & end are set -> clicking starts a fresh open range `YYYY-MM-DD--`
  // 2. If start is set and end is empty -> clicking completes `start--end` (swapping if clicked earlier date)
  const handleRangeDayClick = React.useCallback(
    (day: Date) => {
      const iso = toIsoDateLocal(day);
      if (
        !isDateAllowed(iso, {
          allow,
          disallow,
          allowDays,
          disallowDays,
          minDate,
          maxDate,
          min,
          max,
        })
      ) {
        return;
      }
      const from = parsedRange?.from;
      const to = parsedRange?.to;

      if (!from || (from && to)) {
        commitValue(`${iso}--`);
        setHoveredDate(undefined);
        return;
      }
      const fromIso = toIsoDateLocal(from);
      if (iso < fromIso) {
        commitValue(`${iso}--${fromIso}`);
      } else {
        commitValue(`${fromIso}--${iso}`);
      }
      setHoveredDate(undefined);
    },
    [
      parsedRange?.from,
      parsedRange?.to,
      commitValue,
      allow,
      disallow,
      allowDays,
      disallowDays,
      minDate,
      maxDate,
      min,
      max,
    ],
  );

  // Compute range preview modifiers when user has picked start (`from` set, `to` unset) and hovers a date
  const rangePreviewModifiers = React.useMemo(() => {
    if (
      type !== "range" ||
      !parsedRange?.from ||
      parsedRange.to ||
      !hoveredDate
    ) {
      return undefined;
    }
    const startIso = toIsoDateLocal(parsedRange.from);
    const hoverIso = toIsoDateLocal(hoveredDate);
    if (hoverIso === startIso) return undefined;
    const minIso = startIso < hoverIso ? startIso : hoverIso;
    const maxIso = startIso < hoverIso ? hoverIso : startIso;
    return {
      range_preview: (d: Date) => {
        const cur = toIsoDateLocal(d);
        return cur > minIso && cur < maxIso;
      },
      range_preview_end: (d: Date) => toIsoDateLocal(d) === hoverIso,
    };
  }, [type, parsedRange?.from, parsedRange?.to, hoveredDate]);

  const resolvedPresets = React.useMemo(() => {
    if (!presets) return [];
    return presets === true ? DEFAULT_DATE_RANGE_PRESETS : presets;
  }, [presets]);

  const rangeDayCount =
    type === "range" ? countRangeDays(parsedRange?.from, parsedRange?.to) : 0;

  return (
    <div
      id={id}
      data-slot="date-picker"
      onFocus={onFocus}
      onBlur={onBlur}
      className={cn(
        "inline-flex w-fit flex-col gap-3 rounded-card bg-card p-3 shadow-container",
        className,
      )}
    >
      {name && <input type="hidden" name={name} value={value} />}

      {resolvedPresets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-border pb-2.5">
          {resolvedPresets.map((preset) => {
            const { from, to } = preset.getRange();
            const targetVal = type === "single" ? from : `${from}--${to}`;
            const isSelected = value === targetVal;
            const presetDisabled =
              type === "single"
                ? !isDateAllowed(from, {
                    allow,
                    disallow,
                    allowDays,
                    disallowDays,
                    minDate,
                    maxDate,
                    min,
                    max,
                  })
                : !isDateAllowed(from, {
                    allow,
                    disallow,
                    allowDays,
                    disallowDays,
                    minDate,
                    maxDate,
                    min,
                    max,
                  }) ||
                  !isDateAllowed(to, {
                    allow,
                    disallow,
                    allowDays,
                    disallowDays,
                    minDate,
                    maxDate,
                    min,
                    max,
                  });
            return (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={isSelected ? "primary" : "secondary"}
                disabled={presetDisabled}
                aria-pressed={isSelected}
                onClick={() => {
                  if (presetDisabled) return;
                  commitValue(targetVal);
                  const d = parseCalendarDate(from);
                  if (d)
                    handleMonthChange(
                      new Date(d.getFullYear(), d.getMonth(), 1, 12),
                    );
                }}
              >
                {preset.label}
              </Button>
            );
          })}
        </div>
      )}

      {type === "single" ? (
        <Calendar
          mode="single"
          month={activeMonth}
          onMonthChange={handleMonthChange}
          numberOfMonths={monthCount}
          selected={parsedSingle}
          onSelect={(date) => {
            if (!date) return;
            const iso = toIsoDateLocal(date);
            if (!isDisabledDay(date)) {
              commitValue(iso);
            }
          }}
          disabled={isDisabledDay}
        />
      ) : (
        <Calendar
          mode="range"
          month={activeMonth}
          onMonthChange={handleMonthChange}
          numberOfMonths={monthCount}
          selected={
            parsedRange?.from
              ? {
                  from: parsedRange.from,
                  to: parsedRange.to ?? parsedRange.from,
                }
              : undefined
          }
          onDayClick={handleRangeDayClick}
          onDayMouseEnter={(d) => {
            if (parsedRange?.from && !parsedRange.to) {
              setHoveredDate(d);
            }
          }}
          onDayMouseLeave={() => setHoveredDate(undefined)}
          modifiers={rangePreviewModifiers}
          disabled={isDisabledDay}
        />
      )}

      {showFooter && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {type === "single" ? (
              parsedSingle ? (
                <>
                  Selected:{" "}
                  <strong className="font-medium text-foreground">
                    {toLongDisplayDate(parsedSingle)}
                  </strong>
                </>
              ) : (
                "No date selected"
              )
            ) : parsedRange?.from && parsedRange?.to ? (
              <>
                <strong className="font-medium text-foreground">
                  {toLongDisplayDate(parsedRange.from)} –{" "}
                  {toLongDisplayDate(parsedRange.to)}
                </strong>{" "}
                ({rangeDayCount} {rangeDayCount === 1 ? "day" : "days"})
              </>
            ) : parsedRange?.from ? (
              <>
                Start:{" "}
                <strong className="font-medium text-foreground">
                  {toLongDisplayDate(parsedRange.from)}
                </strong>{" "}
                — select end date
              </>
            ) : (
              "Select a date range"
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => {
                const today = new Date();
                const iso = toIsoDateLocal(today);
                if (!isDisabledDay(today)) {
                  commitValue(type === "single" ? iso : `${iso}--${iso}`);
                }
                handleMonthChange(
                  new Date(today.getFullYear(), today.getMonth(), 1, 12),
                );
              }}
            >
              Today
            </Button>
            {value && (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={() => commitValue("")}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export { formatDateRangeString, parseDateRangeString };
