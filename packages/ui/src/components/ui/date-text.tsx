"use client";

import { format as formatDateFns } from "date-fns";
import { formatDate as formatIndianDate } from "@indisoftpro/i18n";
import { cn } from "@indisoftpro/ui/lib/utils";

export type DateFormat =
  | "short" // dd/mm/yyyy
  | "long" // dd MMM yyyy
  | "full" // dd MMMM yyyy
  | "withDay" // EEE, dd MMM yyyy
  | "iso" // yyyy-MM-dd
  | "fiscal" // FY yyyy-yy
  | "monthYear"; // MMM yyyy

export interface DateTextProps {
  /** Date as ISO string (YYYY-MM-DD) or Date object */
  value: string | Date | null | undefined;
  /** Display format (defaults to "short" = dd/mm/yyyy per U8) */
  format?: DateFormat;
  /** Custom format string (date-fns format) */
  customFormat?: string;
  /** Show relative time (e.g., "2d ago") for recent dates */
  relative?: boolean;
  /** Custom className */
  className?: string;
  /** Show time component */
  showTime?: boolean;
  /** Time format (if showTime) */
  timeFormat?: "12h" | "24h";
}

const formatMap: Record<DateFormat, string> = {
  short: "dd/MM/yyyy",
  long: "dd MMM yyyy",
  full: "dd MMMM yyyy",
  withDay: "EEE, dd MMM yyyy",
  iso: "yyyy-MM-dd",
  fiscal: "yyyy-'yy",
  monthYear: "MMM yyyy",
};

/**
 * DateText display component — defaults to dd/mm/yyyy (`U8`) with `tabular-nums`
 * and `data-date` attribute for `M2` machine verification.
 */
export function DateText({
  value,
  format: formatType = "short",
  customFormat,
  relative = false,
  className,
  showTime = false,
  timeFormat = "24h",
}: DateTextProps) {
  if (!value) {
    return (
      <span
        data-date=""
        className={cn("text-muted-foreground tabular-nums", className)}
      >
        —
      </span>
    );
  }

  // Fast path for standard ISO YYYY-MM-DD in short mode
  if (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    formatType === "short" &&
    !customFormat &&
    !relative &&
    !showTime
  ) {
    return (
      <span
        data-date=""
        className={cn("whitespace-nowrap tabular-nums", className)}
      >
        {formatIndianDate(value)}
      </span>
    );
  }

  const date = typeof value === "string" ? new Date(value) : value;

  if (isNaN(date.getTime())) {
    return (
      <span
        data-date=""
        className={cn("text-muted-foreground tabular-nums", className)}
      >
        —
      </span>
    );
  }

  if (relative) {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMinutes = Math.floor(diffMs / (1000 * 60));

    const relativeText =
      diffMinutes < 1
        ? "Just now"
        : diffMinutes < 60
          ? `${diffMinutes}m ago`
          : diffHours < 24
            ? `${diffHours}h ago`
            : diffDays < 7
              ? `${diffDays}d ago`
              : diffDays < 30
                ? `${Math.floor(diffDays / 7)}w ago`
                : diffDays < 365
                  ? `${Math.floor(diffDays / 30)}mo ago`
                  : `${Math.floor(diffDays / 365)}y ago`;

    return (
      <span
        className={cn("text-muted-foreground tabular-nums", className)}
        title={formatDateFns(date, "dd/MM/yyyy")}
      >
        {relativeText}
      </span>
    );
  }

  if (formatType === "fiscal") {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const fyStart = month >= 4 ? year : year - 1;
    const fyEnd = fyStart + 1;
    const fyText = `FY ${fyStart}-${String(fyEnd).slice(-2)}`;

    return <span className={cn("tabular-nums", className)}>{fyText}</span>;
  }

  let formatStr = customFormat || formatMap[formatType];

  if (showTime) {
    const timeStr = timeFormat === "12h" ? "hh:mm a" : "HH:mm";
    formatStr = `${formatStr} ${timeStr}`;
  }

  const formatted = formatDateFns(date, formatStr);

  return (
    <span
      data-date={formatType === "short" && !showTime ? "" : undefined}
      className={cn("whitespace-nowrap tabular-nums", className)}
    >
      {formatted}
    </span>
  );
}

/**
 * Date range display — shows "dd/mm/yyyy to dd/mm/yyyy"
 */
export function DateRangeText({
  start,
  end,
  format = "short",
  separator = " to ",
  className,
}: {
  start: string | Date;
  end: string | Date;
  format?: DateFormat;
  separator?: string;
  className?: string;
}) {
  const startDate = typeof start === "string" ? new Date(start) : start;
  const endDate = typeof end === "string" ? new Date(end) : end;
  const formatStr = formatMap[format];

  return (
    <span className={cn("tabular-nums", className)}>
      {formatDateFns(startDate, formatStr)}
      {separator}
      {formatDateFns(endDate, formatStr)}
    </span>
  );
}
