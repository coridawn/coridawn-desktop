"use client";

import * as React from "react";
import Image from "next/image";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  BuildingIcon,
  CheckCircle2Icon,
} from "@indisoftpro/ui/components/ui/icons";
import { GST_STATE_MAP, validateGstin } from "@indisoftpro/tax";

export interface CompanyCardPreviewProps {
  legalName?: string;
  tradeName?: string;
  gstin?: string;
  stateCode?: string;
  fyStart?: string;
  booksBeginDate?: string;
  logoDataUri?: string;
  sourceBadge?: string;
}

export function CompanyCardPreview({
  legalName,
  tradeName,
  gstin,
  stateCode,
  fyStart,
  booksBeginDate,
  logoDataUri,
  sourceBadge,
}: CompanyCardPreviewProps) {
  const displayName = legalName?.trim() || "Your Company Name";
  const stateName = stateCode ? GST_STATE_MAP.get(stateCode) : undefined;

  const gstinStatus = React.useMemo(() => {
    if (!gstin || !gstin.trim()) return null;
    return validateGstin(gstin.trim());
  }, [gstin]);

  const fyLabel = React.useMemo(() => {
    if (!fyStart || !/^\d{4}/.test(fyStart)) return "FY 2026-27";
    const startYear = parseInt(fyStart.slice(0, 4), 10);
    return `FY ${startYear}-${(startYear + 1).toString().slice(-2)}`;
  }, [fyStart]);

  return (
    <div className="flex w-full flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-100)">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <span className="font-medium text-xs text-muted-foreground uppercase tracking-wider">
          Company Card Preview
        </span>
        {sourceBadge && (
          <Badge variant="secondary" className="text-xs">
            {sourceBadge}
          </Badge>
        )}
      </div>

      <div className="flex items-start gap-3.5">
        <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface">
          {logoDataUri ? (
            <Image
              src={logoDataUri}
              alt="Company logo preview"
              width={56}
              height={56}
              unoptimized
              className="size-full object-contain p-1"
            />
          ) : (
            <BuildingIcon className="size-7 text-muted-foreground" />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <h2
            className="truncate font-semibold text-base text-foreground"
            title={displayName}
          >
            {displayName}
          </h2>
          {tradeName && (
            <p
              className="truncate text-xs text-muted-foreground"
              title={tradeName}
            >
              Trade: {tradeName}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="tabular-nums text-xs text-muted-foreground">
              {gstin?.trim() || "No GSTIN entered"}
            </span>
            {gstinStatus?.valid && (
              <Badge variant="success" className="h-4 gap-1 px-1.5 text-2xs">
                <CheckCircle2Icon className="size-2.5" />
                Verified
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-surface/50 p-3 text-xs">
        <div>
          <span className="text-xs text-muted-foreground">State / Region</span>
          <p className="font-medium text-foreground">
            {stateName ? (
              <span>
                <span className="me-1 tabular-nums text-xs text-muted-foreground">
                  ({stateCode})
                </span>
                {stateName}
              </span>
            ) : (
              <span className="text-muted-foreground italic">Not selected</span>
            )}
          </p>
        </div>

        <div>
          <span className="text-xs text-muted-foreground">Fiscal Period</span>
          <p className="font-medium text-foreground">{fyLabel}</p>
        </div>

        <div>
          <span className="text-xs text-muted-foreground">Books Begin</span>
          <p className="tabular-nums font-medium text-foreground">
            {booksBeginDate
              ? booksBeginDate.split("-").reverse().join("/")
              : "01/04/2026"}
          </p>
        </div>

        <div>
          <span className="text-xs text-muted-foreground">
            Currency & Format
          </span>
          <p className="font-medium text-foreground">₹ INR (Lakhs/Crores)</p>
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Live preview • Updates as you complete each step
      </p>
    </div>
  );
}
