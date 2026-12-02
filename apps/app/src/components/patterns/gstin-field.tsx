"use client";

import React from "react";
import type { GstinLookupResult } from "@indisoftpro/services/gst";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  normalizeGstinInput,
  useGstinAutofill,
  type GstinAutofillResponse,
} from "@/hooks/use-gstin-autofill";

export interface GstinFieldDiffItem {
  key: string;
  label: string;
  current: string;
  suggested: string;
  onApply: () => void;
}

export interface GstinFieldProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onLookupSuccess?: (result: GstinAutofillResponse) => void;
  endpoint?: string;
  excludeAccountId?: string;
  disabled?: boolean;
  required?: boolean;
  ai?: boolean;
  duplicateWarning?: string | null;
  fieldDiffs?: GstinFieldDiffItem[];
}

export function GstinField({
  id = "gstin-field",
  label = "GSTIN (15 characters)",
  value,
  onChange,
  onLookupSuccess,
  endpoint = "/api/gstin/lookup",
  excludeAccountId,
  disabled = false,
  required = false,
  ai = false,
  duplicateWarning = null,
  fieldDiffs = [],
}: GstinFieldProps) {
  const {
    clean,
    validation,
    status,
    loading,
    error: fetchError,
    lookupResult,
    duplicateParty,
    refresh,
  } = useGstinAutofill({
    value,
    endpoint,
    excludeAccountId,
    disabled,
    onResolved: (res: GstinLookupResult & GstinAutofillResponse) => {
      onLookupSuccess?.(res);
    },
  });

  const resolvedDupWarning =
    duplicateWarning ??
    (duplicateParty
      ? `GSTIN already linked to ${duplicateParty.name}${duplicateParty.side ? ` (${duplicateParty.side === "creditor" ? "Supplier" : "Customer"})` : ""}.`
      : null);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-medium">
          {label} {required ? "*" : ""}
        </Label>
        <div className="flex items-center gap-1.5">
          {lookupResult?.valid && (
            <>
              <Badge
                variant={
                  lookupResult.isInactive
                    ? "destructive-light"
                    : "success-light"
                }
                size="xs"
              >
                {lookupResult.isInactive ? (
                  <AlertTriangleIcon className="size-3" aria-hidden="true" />
                ) : (
                  <CheckCircle2Icon className="size-3" aria-hidden="true" />
                )}
                <span>
                  {lookupResult.status}
                  {lookupResult.stateName ? ` · ${lookupResult.stateName}` : ""}
                </span>
              </Badge>
              {lookupResult.taxpayerType && (
                <Badge variant="neutral" size="xs">
                  {lookupResult.taxpayerType}
                </Badge>
              )}
              {lookupResult.isMock && (
                <Badge variant="neutral" size="xs">
                  Mock
                </Badge>
              )}
            </>
          )}
          {!lookupResult && status === "invalid" && (
            <Badge variant="destructive-light" size="xs">
              Invalid
            </Badge>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Input
          id={id}
          size="sm"
          maxLength={15}
          value={value}
          disabled={disabled}
          loading={loading}
          ai={ai}
          invalid={status === "invalid"}
          placeholder="e.g. 06AAJCT1081G1ZF"
          className="uppercase tracking-wide tabular-nums"
          onChange={(e) => {
            onChange(normalizeGstinInput(e.target.value));
          }}
        />
        {clean.length === 15 &&
          validation?.valid &&
          (lookupResult || fetchError) && (
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              disabled={disabled || loading}
              aria-label="Refresh GSTIN details"
              title="Refresh GSTIN details"
              onClick={() => refresh(true)}
            >
              <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
      </div>

      {clean.length > 0 && validation && !validation.valid && (
        <p className="text-xs text-muted-foreground">{validation.reason}</p>
      )}

      {fetchError && (
        <Alert variant="error">
          <AlertDescription>{fetchError}</AlertDescription>
          <AlertAction>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loading}
              onClick={() => refresh(true)}
            >
              Retry lookup
            </Button>
          </AlertAction>
        </Alert>
      )}

      {resolvedDupWarning && (
        <Alert variant="warning">
          <AlertDescription>{resolvedDupWarning}</AlertDescription>
        </Alert>
      )}

      {lookupResult?.isInactive && (
        <Alert variant="warning">
          <AlertDescription>
            GSTIN {lookupResult.gstin} is marked{" "}
            <strong>{lookupResult.status}</strong> on the GST portal. Verify
            before transacting.
          </AlertDescription>
        </Alert>
      )}

      {fieldDiffs.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/30 p-2.5">
          <span className="text-xs font-medium text-foreground">
            GST portal values differ from your current entries:
          </span>
          {fieldDiffs.map((diff) => (
            <div
              key={diff.key}
              className="flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span className="text-muted-foreground">
                <strong className="text-foreground">{diff.label}:</strong>{" "}
                {diff.suggested}
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={diff.onApply}
              >
                Use GST value
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
