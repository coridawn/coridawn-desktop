"use client";

import React, { useMemo, useState } from "react";
import type { GstinLookupResult } from "@indisoftpro/services/gst";
import { validateGstin } from "@indisoftpro/tax";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  LoaderIcon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";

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
  onLookupSuccess?: (result: GstinLookupResult) => void;
  endpoint?: string;
  disabled?: boolean;
  required?: boolean;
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
  disabled = false,
  required = false,
  duplicateWarning = null,
  fieldDiffs = [],
}: GstinFieldProps) {
  const [loading, setLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<GstinLookupResult | null>(
    null,
  );
  const [fetchError, setFetchError] = useState<string | null>(null);

  const clean = value.trim().toUpperCase().replace(/\s+/g, "");
  const validation = useMemo(() => {
    if (!clean) return null;
    if (clean.length < 15) {
      return { valid: false, reason: `${clean.length}/15 characters` };
    }
    return validateGstin(clean);
  }, [clean]);

  const handleFetch = async (forceRefresh = false) => {
    if (loading || disabled) return;
    const check = validateGstin(clean);
    if (!check.valid) {
      setFetchError(check.reason ?? "Enter a valid 15-character GSTIN.");
      return;
    }
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gstin: clean, forceRefresh }),
      });
      const body = (await res.json()) as GstinLookupResult & {
        error?: string;
      };
      if (!res.ok) {
        setFetchError(body.error ?? "Unable to fetch GSTIN details.");
        return;
      }
      setLookupResult(body);
      onLookupSuccess?.(body);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to look up GSTIN.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-medium">
          {label} {required ? "*" : ""}
        </Label>
        {lookupResult?.valid && (
          <div className="flex items-center gap-1.5">
            <Badge
              variant={
                lookupResult.isInactive ? "destructive-light" : "success-light"
              }
              size="xs"
            >
              {lookupResult.isInactive ? (
                <AlertTriangleIcon className="size-3" aria-hidden="true" />
              ) : (
                <CheckCircle2Icon className="size-3" aria-hidden="true" />
              )}
              <span>{lookupResult.status}</span>
            </Badge>
            {lookupResult.isMock && (
              <Badge variant="neutral" size="xs">
                Mock
              </Badge>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Input
          id={id}
          size="sm"
          maxLength={15}
          value={value}
          disabled={disabled}
          placeholder="e.g. 06AAJCT1081G1ZF"
          className="uppercase tracking-wide"
          onChange={(e) => {
            const next = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "");
            onChange(next);
            setFetchError(null);
            if (lookupResult && lookupResult.gstin !== next) {
              setLookupResult(null);
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={
            disabled || loading || clean.length !== 15 || !validation?.valid
          }
          onClick={() => void handleFetch(false)}
        >
          {loading ? (
            <LoaderIcon className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
          )}
          Fetch details
        </Button>
      </div>

      {clean.length > 0 && validation && !validation.valid && (
        <p className="text-xs text-muted-foreground">{validation.reason}</p>
      )}

      {fetchError && (
        <Alert variant="error">
          <AlertDescription>{fetchError}</AlertDescription>
        </Alert>
      )}

      {duplicateWarning && (
        <Alert variant="warning">
          <AlertDescription>{duplicateWarning}</AlertDescription>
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
                size="xs"
                variant="outline"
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
