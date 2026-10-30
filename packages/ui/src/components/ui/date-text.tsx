"use client";

import { format as formatDate } from "date-fns";
import { cn } from "@indisoftpro/ui/lib/utils";

export type DateFormat =
  | "short"      // DD/MM/YYYY
  | "long"       // DD MMM YYYY
  | "full"       // DD MMMM YYYY
  | "withDay"    // EEE, DD MMM YYYY
  | "iso"        // YYYY-MM-DD
  | "fiscal"     // FY YYYY-YY (for financial year)
  | "monthYear"; // MMM YYYY

export interface DateTextProps {
  /** Date as ISO string (YYYY-MM-DD) or Date object */
  value: string | Date;
  /** Display format */
  format?: DateFormat;
  /** Custom format string (date-fns format) */
  customFormat?: string;
  /** Show relative time (e.g., "2 days ago") for recent dates */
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
  fiscal: "yyyy-'yy", // Will be computed
  monthYear: "MMM yyyy",
};

/**
 * DateText display component — handles multiple date formats,
 * relative time, and financial year display.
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
  const date = typeof value === "string" ? new Date(value) : value;

  if (isNaN(date.getTime())) {
    return <span className={cn("text-destructive", className)}>Invalid date</span>;
  }

  // Handle relative time
  if (relative) {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMinutes = Math.floor(diffMs / (1000 * 60));

    let relativeText = "";
    if (diffMinutes < 1) relativeText = "Just now";
    else if (diffMinutes < 60) relativeText = `${diffMinutes}m ago`;
    else if (diffHours < 24) relativeText = `${diffHours}h ago`;
    else if (diffDays < 7) relativeText = `${diffDays}d ago`;
    else if (diffDays < 30) relativeText = `${Math.floor(diffDays / 7)}w ago`;
    else if (diffDays < 365) relativeText = `${Math.floor(diffDays / 30)}mo ago`;
    else relativeText = `${Math.floor(diffDays / 365)}y ago`;

    return (
      <span className={cn("text-muted-foreground", className)} title={formatDate(date, "dd MMM yyyy")}>
        {relativeText}
      </span>
    );
  }

  // Handle financial year format
  if (formatType === "fiscal") {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const fyStart = month >= 4 ? year : year - 1;
    const fyEnd = fyStart + 1;
    const fyText = `FY ${fyStart}-${String(fyEnd).slice(-2)}`;

    return (
      <span className={cn("font-mono tabular-nums", className)}>
        {fyText}
      </span>
    );
  }

  let formatStr = customFormat || formatMap[formatType];

  if (showTime) {
    const timeStr = timeFormat === "12h" ? "hh:mm a" : "HH:mm";
    formatStr = `${formatStr} ${timeStr}`;
  }

  const formatted = formatDate(date, formatStr);

  return (
    <span className={cn("font-mono tabular-nums whitespace-nowrap", className)}>
      {formatted}
    </span>
  );
}

/**
 * Date range display — shows "DD MMM - DD MMM YYYY" or "DD MMM YYYY - DD MMM YYYY"
 */
export function DateRangeText({
  start,
  end,
  format = "long",
  separator = " – ",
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

  const formatMap: Record<DateFormat, string> = {
    short: "dd/MM/yyyy",
    long: "dd MMM yyyy",
    full: "dd MMMM yyyy",
    withDay: "EEE, dd MMM yyyy",
    iso: "yyyy-MM-dd",
    fiscal: "yyyy-'yy",
    monthYear: "MMM yyyy",
  };

  const formatStr = formatMap[format];

  // If same month/year, show compact
  const sameMonth = startDate.getMonth() === endDate.getMonth() &&
                    startDate.getFullYear() === endDate.getFullYear();

  if (sameMonth && format !== "iso" && format !== "fiscal") {
    const dayFormat = (date: Date) => formatDate(date, "dd");
    const monthYearFormat = formatDate(endDate, "MMM yyyy");
    return (
      <span className={cn("font-mono tabular-nums", className)}>
        {dayFormat(startDate)} – {dayFormat(endDate)} {monthYearFormat}
      </span>
    );
  }

  return (
    <span className={cn("font-mono tabular-nums", className)}>
      {formatDate(startDate, formatStr)}{separator}{formatDate(endDate, formatStr)}
    </span>
  );
}
