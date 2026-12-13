"use client";

import * as React from "react";
import {
  DayButton,
  DayPicker,
  getDefaultClassNames,
  type Locale,
} from "@daypicker/react";
import { Button, buttonVariants } from "@coridawn/ui/components/ui/button";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

const MONTH_NAMES_SHORT = [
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
];

interface CalendarInternalContextValue {
  enableQuickJump: boolean;
  jumpOpen: boolean;
  setJumpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  locale?: Partial<Locale>;
}

const CalendarInternalContext =
  React.createContext<CalendarInternalContextValue | null>(null);

function CalendarRoot({
  className,
  rootRef,
  ...props
}: React.ComponentProps<"div"> & { rootRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div
      data-slot="calendar"
      ref={rootRef}
      className={cn(className)}
      {...props}
    />
  );
}

function CalendarChevron({
  className,
  orientation,
  ...props
}: {
  className?: string;
  size?: number;
  disabled?: boolean;
  orientation?: "left" | "right" | "up" | "down";
}) {
  if (orientation === "left") {
    return <ChevronLeftIcon className={cn("size-4", className)} {...props} />;
  }
  if (orientation === "right") {
    return <ChevronRightIcon className={cn("size-4", className)} {...props} />;
  }
  return <ChevronDownIcon className={cn("size-4", className)} {...props} />;
}

function CalendarWeekNumber({
  children,
  ...props
}: React.ComponentProps<"td">) {
  return (
    <td {...props}>
      <div className="flex h-calendar-day w-calendar-cell items-center justify-center text-center">
        {children}
      </div>
    </td>
  );
}

function CalendarMonthCaption({
  calendarMonth,
  displayIndex,
  ...props
}: {
  calendarMonth: { date: Date };
  displayIndex: number;
} & React.HTMLAttributes<HTMLDivElement>) {
  const ctx = React.useContext(CalendarInternalContext);
  const label = calendarMonth.date.toLocaleDateString(
    ctx?.locale?.code ?? "en-US",
    { month: "long", year: "numeric" },
  );
  return (
    <div
      {...props}
      className="flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)"
    >
      {ctx?.enableQuickJump && displayIndex === 0 ? (
        <button
          type="button"
          onClick={() => ctx.setJumpOpen((prev) => !prev)}
          aria-expanded={ctx.jumpOpen}
          title="Jump to month / year"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-fill-secondary"
        >
          <span>{label}</span>
        </button>
      ) : (
        <span className="text-sm font-semibold text-foreground">{label}</span>
      )}
    </div>
  );
}

function Calendar({
  className,
  classNames,
  showOutsideDays = false,
  captionLayout = "label",
  buttonVariant = "tertiary",
  locale,
  formatters,
  components,
  month: controlledMonth,
  defaultMonth,
  onMonthChange,
  enableQuickJump = true,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>["variant"];
  enableQuickJump?: boolean;
}) {
  const defaultClassNames = getDefaultClassNames();
  const [internalMonth, setInternalMonth] = React.useState<Date>(
    () => controlledMonth ?? defaultMonth ?? new Date(),
  );
  const activeMonth = controlledMonth ?? internalMonth;
  const [jumpOpen, setJumpOpen] = React.useState(false);
  const [jumpYear, setJumpYear] = React.useState<number>(() =>
    activeMonth.getFullYear(),
  );

  React.useEffect(() => {
    setJumpYear(activeMonth.getFullYear());
  }, [activeMonth]);

  const handleMonthChange = React.useCallback(
    (next: Date) => {
      setInternalMonth(next);
      onMonthChange?.(next);
    },
    [onMonthChange],
  );

  const contextValue = React.useMemo<CalendarInternalContextValue>(
    () => ({
      enableQuickJump,
      jumpOpen,
      setJumpOpen,
      locale,
    }),
    [enableQuickJump, jumpOpen, locale],
  );

  const mergedComponents = React.useMemo(
    () => ({
      Root: CalendarRoot,
      MonthCaption: CalendarMonthCaption,
      Chevron: CalendarChevron,
      DayButton: CalendarDayButton,
      WeekNumber: CalendarWeekNumber,
      ...components,
    }),
    [components],
  );

  return (
    <CalendarInternalContext.Provider value={contextValue}>
      <div className="relative w-fit">
        <DayPicker
          showOutsideDays={showOutsideDays}
          month={activeMonth}
          onMonthChange={handleMonthChange}
          className={cn(
            "group/calendar bg-transparent [--cell-radius:var(--radius-md)] [--cell-size:var(--calendar-cell-size)] select-none",
            String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
            String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
            className,
          )}
          captionLayout={captionLayout}
          locale={locale}
          formatters={{
            formatMonthDropdown: (date) =>
              date.toLocaleString(locale?.code, { month: "short" }),
            ...formatters,
          }}
          classNames={{
            root: cn("w-fit", defaultClassNames.root),
            months: cn(
              "relative flex flex-col gap-6 sm:flex-row",
              defaultClassNames.months,
            ),
            month: cn("flex w-full flex-col gap-3", defaultClassNames.month),
            nav: cn(
              "absolute inset-x-0 top-0 z-10 flex w-full items-center justify-between gap-1 pointer-events-none",
              defaultClassNames.nav,
            ),
            button_previous: cn(
              buttonVariants({ variant: buttonVariant, size: "icon" }),
              "pointer-events-auto h-calendar-day w-calendar-cell p-0 text-muted-foreground hover:text-foreground select-none aria-disabled:opacity-35",
              defaultClassNames.button_previous,
            ),
            button_next: cn(
              buttonVariants({ variant: buttonVariant, size: "icon" }),
              "pointer-events-auto h-calendar-day w-calendar-cell p-0 text-muted-foreground hover:text-foreground select-none aria-disabled:opacity-35",
              defaultClassNames.button_next,
            ),
            month_caption: cn(
              "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
              defaultClassNames.month_caption,
            ),
            dropdowns: cn(
              "flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-semibold",
              defaultClassNames.dropdowns,
            ),
            dropdown_root: cn(
              "relative rounded-(--cell-radius)",
              defaultClassNames.dropdown_root,
            ),
            dropdown: cn(
              "absolute inset-0 bg-popover opacity-0",
              defaultClassNames.dropdown,
            ),
            caption_label: cn(
              "text-sm font-semibold tracking-tight text-foreground select-none",
              captionLayout !== "label" &&
                "flex items-center gap-1 rounded-(--cell-radius) [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
              defaultClassNames.caption_label,
            ),
            month_grid: cn(
              "w-full border-collapse",
              defaultClassNames.month_grid,
            ),
            weekdays: cn("flex", defaultClassNames.weekdays),
            weekday: cn(
              "flex-1 pb-1 text-center text-xs font-medium text-muted-foreground select-none",
              defaultClassNames.weekday,
            ),
            week: cn("mt-0.5 flex w-full", defaultClassNames.week),
            week_number_header: cn(
              "w-(--cell-size) select-none",
              defaultClassNames.week_number_header,
            ),
            week_number: cn(
              "text-xs text-muted-foreground select-none",
              defaultClassNames.week_number,
            ),
            day: cn(
              "group/day relative h-calendar-day w-calendar-cell p-0 text-center select-none",
              defaultClassNames.day,
            ),
            range_start: cn(
              "calendar-range-start-cell relative",
              defaultClassNames.range_start,
            ),
            range_middle: cn(
              "rounded-none bg-fill-secondary",
              defaultClassNames.range_middle,
            ),
            range_end: cn(
              "calendar-range-end-cell relative",
              defaultClassNames.range_end,
            ),
            today: cn("font-semibold text-foreground", defaultClassNames.today),
            outside: cn("text-text-disabled", defaultClassNames.outside),
            disabled: cn(
              "text-text-disabled cursor-not-allowed",
              defaultClassNames.disabled,
            ),
            hidden: cn("invisible", defaultClassNames.hidden),
            ...classNames,
          }}
          components={mergedComponents}
          {...props}
        />

        {jumpOpen && (
          <div
            data-slot="calendar-jump-panel"
            className="absolute inset-x-0 top-9 z-20 rounded-card bg-popover p-3 shadow-popover"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label="Previous year"
                onClick={() => setJumpYear((y) => y - 1)}
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
              <span className="text-sm font-semibold tabular-nums">
                {jumpYear}
              </span>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label="Next year"
                onClick={() => setJumpYear((y) => y + 1)}
              >
                <ChevronRightIcon className="size-4" />
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {MONTH_NAMES_SHORT.map((mName, idx) => {
                const isCurrent =
                  activeMonth.getFullYear() === jumpYear &&
                  activeMonth.getMonth() === idx;
                return (
                  <Button
                    key={mName}
                    type="button"
                    size="sm"
                    variant={isCurrent ? "primary" : "tertiary"}
                    onClick={() => {
                      handleMonthChange(new Date(jumpYear, idx, 1, 12, 0, 0));
                      setJumpOpen(false);
                    }}
                  >
                    {mName}
                  </Button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </CalendarInternalContext.Provider>
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  locale,
  children,
  ...props
}: React.ComponentProps<typeof DayButton> & { locale?: Partial<Locale> }) {
  const ctx = React.useContext(CalendarInternalContext);
  const resolvedLocale = locale ?? ctx?.locale;
  const defaultClassNames = getDefaultClassNames();

  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  const isSingleSelected =
    Boolean(modifiers.selected) &&
    !modifiers.range_start &&
    !modifiers.range_end &&
    !modifiers.range_middle;

  const isRangeSingleDay =
    Boolean(modifiers.range_start) && Boolean(modifiers.range_end);

  const isRangeEndpoint =
    (Boolean(modifiers.range_start) || Boolean(modifiers.range_end)) &&
    !isRangeSingleDay;

  const isRangePreview = Boolean(
    (modifiers as Record<string, boolean>).range_preview,
  );
  const isRangePreviewEnd = Boolean(
    (modifiers as Record<string, boolean>).range_preview_end,
  );

  return (
    <button
      ref={ref}
      type="button"
      data-day={day.date.toLocaleDateString(resolvedLocale?.code)}
      data-selected-single={isSingleSelected || undefined}
      data-range-start={modifiers.range_start || undefined}
      data-range-end={modifiers.range_end || undefined}
      data-range-middle={modifiers.range_middle || undefined}
      data-range-preview={isRangePreview || undefined}
      data-range-preview-end={isRangePreviewEnd || undefined}
      data-today={modifiers.today || undefined}
      className={cn(
        "relative z-10 flex h-calendar-day w-calendar-cell items-center justify-center rounded-lg border-0 text-sm font-normal font-mono tabular-nums text-foreground outline-none transition-colors",
        "hover:bg-fill-secondary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
        "disabled:pointer-events-none disabled:text-text-disabled",
        modifiers.today &&
          !modifiers.selected &&
          "bg-fill-secondary font-semibold after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-foreground",
        isSingleSelected &&
          "rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary-hover",
        modifiers.range_start &&
          !isRangeSingleDay &&
          "calendar-range-start [&>span]:text-primary-foreground [&>span]:-translate-x-px z-20 rounded-lg font-semibold",
        modifiers.range_end &&
          !isRangeSingleDay &&
          "calendar-range-end [&>span]:text-primary-foreground [&>span]:translate-x-px z-20 rounded-lg font-semibold",
        isRangeSingleDay &&
          "rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary-hover",
        modifiers.range_middle &&
          "rounded-none bg-fill-secondary text-foreground hover:bg-fill-secondary-hover",
        isRangePreview &&
          !modifiers.selected &&
          "rounded-none bg-fill-secondary/75 text-foreground",
        isRangePreviewEnd &&
          !modifiers.selected &&
          "rounded-e-lg rounded-s-none bg-fill-secondary-hover font-semibold text-foreground",
        defaultClassNames.day,
        className,
      )}
      {...props}
    >
      {isRangeEndpoint ? (
        <span className="relative z-1">{children}</span>
      ) : (
        children
      )}
    </button>
  );
}

export { Calendar, CalendarDayButton };
