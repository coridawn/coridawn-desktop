"use client";

import * as React from "react";
import { format, parse, isValid } from "date-fns";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@indisoftpro/ui/components/ui/popover";
import { Calendar } from "@indisoftpro/ui/components/ui/calendar";
import { CalendarIcon } from "@indisoftpro/ui/components/ui/icons";

export interface DateFieldProps {
  /** Date in ISO (yyyy-MM-dd) or dd/MM/yyyy format or Date object */
  value?: string | Date;
  onChange?: (val: string) => void;
  label?: string;
  disabled?: boolean;
  minDate?: Date;
  maxDate?: Date;
  className?: string;
}

/**
 * DateField per U8 & U15:
 * Typed dd/mm/yyyy entry with popover calendar, replacing native date input.
 */
export function DateField({
  value,
  onChange,
  disabled,
  minDate,
  maxDate,
  className,
}: DateFieldProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);

  // Compute display string derived from value
  const displayValue = React.useMemo(() => {
    if (!value) return "";
    if (value instanceof Date) return isValid(value) ? format(value, "dd/MM/yyyy") : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const d = parse(value, "yyyy-MM-dd", new Date());
      return isValid(d) ? format(d, "dd/MM/yyyy") : "";
    }
    return value;
  }, [value]);

  const [localText, setLocalText] = React.useState<string | null>(null);
  const textValue = localText ?? displayValue;

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setLocalText(raw);

    if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
      const d = parse(raw, "dd/MM/yyyy", new Date());
      if (isValid(d)) {
        onChange?.(format(d, "yyyy-MM-dd"));
        setLocalText(null);
      }
    }
  };

  const handleSelectDate = (date: Date | undefined) => {
    if (date && isValid(date)) {
      onChange?.(format(date, "yyyy-MM-dd"));
      setLocalText(null);
      setOpen(false);
    }
  };

  const parsedDate = React.useMemo(() => {
    if (!value) return new Date();
    if (value instanceof Date) return isValid(value) ? value : new Date();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const d = parse(value, "yyyy-MM-dd", new Date());
      return isValid(d) ? d : new Date();
    }
    return new Date();
  }, [value]);

  return (
    <div
      data-slot="date-field"
      className={cn("relative inline-flex items-center w-full", className)}
    >
      <div className="relative w-full">
        <Input
          data-date=""
          value={textValue}
          onChange={handleTextChange}
          placeholder="dd/mm/yyyy"
          disabled={disabled}
          className="pr-9 tabular-nums sm:h-8"
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost"
                disabled={disabled}
                aria-label="Open calendar"
                className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <CalendarIcon className="size-4" />
              </Button>
            }
          />
          <PopoverPopup align="end" side="bottom" sideOffset={6} className="p-2 bg-popover z-50">
            <Calendar
              mode="single"
              selected={parsedDate}
              onSelect={handleSelectDate}
              disabled={(d) => {
                if (minDate && d < minDate) return true;
                if (maxDate && d > maxDate) return true;
                return false;
              }}
            />
          </PopoverPopup>
        </Popover>
      </div>
    </div>
  );
}
