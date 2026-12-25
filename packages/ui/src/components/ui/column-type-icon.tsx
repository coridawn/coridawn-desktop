"use client";

import type * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  CalendarIcon,
  CircleHalfIcon,
  FunctionIcon,
  HashIcon,
  ImageIcon,
  IndianRupeeIcon,
  LinkIcon,
  PackageIcon,
  PercentIcon,
  SparklesIcon,
  TagIcon,
  TextAlignLeftIcon,
  TextIcon,
  UserIcon,
} from "@coridawn/ui/components/ui/icons";
import type { ColumnDataType } from "@coridawn/ui/components/data-grid/types";

export interface ColumnTypeIconProps {
  dataType?: ColumnDataType | string | null;
  className?: string;
}

/**
 * Shared typed column header icon mapper for both lightweight `DataTable`
 * and full `DataGrid`, mirroring Airtable's instant column-type readability.
 * Uses 100% Hugeicons via `@coridawn/ui/components/ui/icons`.
 */
export function ColumnTypeIcon({
  dataType,
  className,
}: ColumnTypeIconProps): React.ReactElement | null {
  if (!dataType) return null;

  const base = cn("size-3.5 shrink-0 text-muted-foreground", className);

  switch (dataType) {
    case "text":
    case "title":
    case "documentNumber":
      return <TextIcon className={base} aria-hidden="true" />;
    case "longText":
    case "note":
      return <TextAlignLeftIcon className={base} aria-hidden="true" />;
    case "number":
    case "qty":
    case "quantity":
    case "rating":
    case "progress":
      return <HashIcon className={base} aria-hidden="true" />;
    case "currency":
    case "money":
    case "drCrBalance":
      return <IndianRupeeIcon className={base} aria-hidden="true" />;
    case "percent":
    case "tax":
    case "gstRate":
      return <PercentIcon className={base} aria-hidden="true" />;
    case "date":
    case "datetime":
    case "dateTime":
    case "ageingBucket":
      return <CalendarIcon className={base} aria-hidden="true" />;
    case "status":
    case "boolean":
      return <CircleHalfIcon className={base} aria-hidden="true" />;
    case "enum":
    case "select":
      return <TagIcon className={base} aria-hidden="true" />;
    case "reference":
    case "relation":
      return <LinkIcon className={base} aria-hidden="true" />;
    case "stock":
    case "inventory":
    case "stockLevel":
      return <PackageIcon className={base} aria-hidden="true" />;
    case "person":
    case "party":
    case "avatar":
      return <UserIcon className={base} aria-hidden="true" />;
    case "media":
    case "attachment":
      return <ImageIcon className={base} aria-hidden="true" />;
    case "formula":
    case "computed":
    case "sparkline":
      return <FunctionIcon className={base} aria-hidden="true" />;
    case "ai":
      return (
        <SparklesIcon
          className={cn("size-3.5 shrink-0 text-ai", className)}
          aria-hidden="true"
        />
      );
    default:
      return null;
  }
}
