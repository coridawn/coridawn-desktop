"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GstinLookupResult } from "@indisoftpro/services/gst";
import { validateGstin, type GstinValidationResult } from "@indisoftpro/tax";

export type GstinAutofillStatus =
  | "idle"
  | "incomplete"
  | "invalid"
  | "validating"
  | "verified"
  | "inactive"
  | "duplicate"
  | "error";

export interface DuplicatePartyMatch {
  id: string;
  name: string;
  side: "debtor" | "creditor" | null;
}

export interface GstinAutofillResponse extends GstinLookupResult {
  duplicateParty?: DuplicatePartyMatch | null;
}

export interface UseGstinAutofillOptions {
  value: string;
  endpoint?: string;
  excludeAccountId?: string;
  disabled?: boolean;
  debounceMs?: number;
  /** Optional synchronous client-side duplicate lookup before/alongside API call. */
  findLocalDuplicate?: (cleanGstin: string) => DuplicatePartyMatch | null;
  onResolved?: (
    result: GstinAutofillResponse,
    meta: { forceRefresh: boolean },
  ) => void;
}

export function normalizeGstinInput(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 15);
}

export function deriveGstinState(params: {
  clean: string;
  validation: GstinValidationResult | null;
  loading: boolean;
  error: string | null;
  duplicate: DuplicatePartyMatch | null;
  lookupResult: GstinAutofillResponse | null;
}): GstinAutofillStatus {
  const { clean, validation, loading, error, duplicate, lookupResult } = params;
  if (!clean) return "idle";
  if (clean.length < 15) return "incomplete";
  if (validation && !validation.valid) return "invalid";
  if (loading) return "validating";
  if (error) return "error";
  if (duplicate) return "duplicate";
  if (lookupResult?.valid) {
    return lookupResult.isInactive ? "inactive" : "verified";
  }
  return "idle";
}

/**
 * Zero-click automatic GSTIN validation & portal lookup hook.
 * Validates format + Mod-36 checksum locally, then debounces `POST /api/gstin/lookup`
 * automatically as soon as 15 valid characters are entered.
 */
export function useGstinAutofill({
  value,
  endpoint = "/api/gstin/lookup",
  excludeAccountId,
  disabled = false,
  debounceMs = 280,
  findLocalDuplicate,
  onResolved,
}: UseGstinAutofillOptions) {
  const clean = normalizeGstinInput(value);
  const validation =
    clean.length === 15
      ? validateGstin(clean)
      : clean.length > 0
        ? {
            valid: false,
            reason: `${clean.length}/15 characters`,
          }
        : null;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] =
    useState<GstinAutofillResponse | null>(null);
  const [duplicateParty, setDuplicateParty] =
    useState<DuplicatePartyMatch | null>(null);

  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;
  const findLocalDupRef = useRef(findLocalDuplicate);
  findLocalDupRef.current = findLocalDuplicate;

  const lastFetchedRef = useRef<string>("");
  const reqSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const runFetch = useCallback(
    async (targetGstin: string, forceRefresh: boolean) => {
      if (disabled || targetGstin.length !== 15) return;
      const check = validateGstin(targetGstin);
      if (!check.valid) return;

      const localDup = findLocalDupRef.current?.(targetGstin) ?? null;
      if (localDup) {
        setDuplicateParty(localDup);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++reqSeqRef.current;

      setLoading(true);
      setError(null);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            gstin: targetGstin,
            forceRefresh,
            ...(excludeAccountId ? { excludeAccountId } : {}),
          }),
        });
        const body = (await res.json().catch(() => null)) as
          | (GstinAutofillResponse & { error?: string })
          | null;

        if (controller.signal.aborted || seq !== reqSeqRef.current) return;

        if (!res.ok || !body) {
          setError(body?.error ?? "Unable to fetch GSTIN details.");
          lastFetchedRef.current = targetGstin;
          return;
        }
        if (!body.valid) {
          setError(body.error ?? "Invalid GSTIN format or checksum.");
          setLookupResult(null);
          lastFetchedRef.current = targetGstin;
          return;
        }

        const resolvedDup = body.duplicateParty ?? localDup ?? null;
        setDuplicateParty(resolvedDup);
        setLookupResult(body);
        lastFetchedRef.current = targetGstin;
        onResolvedRef.current?.(
          { ...body, duplicateParty: resolvedDup },
          { forceRefresh },
        );
      } catch (err) {
        if (controller.signal.aborted || seq !== reqSeqRef.current) return;
        setError(
          err instanceof Error ? err.message : "Failed to look up GSTIN.",
        );
        lastFetchedRef.current = targetGstin;
      } finally {
        if (!controller.signal.aborted && seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [disabled, endpoint, excludeAccountId],
  );

  // Sync duplicate status & clear stale lookup when user edits GSTIN away
  useEffect(() => {
    if (clean.length < 15) {
      abortRef.current?.abort();
      setLoading(false);
      setError(null);
      setDuplicateParty(null);
      if (lookupResult) setLookupResult(null);
      lastFetchedRef.current = "";
      return;
    }

    const check = validateGstin(clean);
    if (!check.valid) {
      abortRef.current?.abort();
      setLoading(false);
      setError(null);
      setLookupResult(null);
      setDuplicateParty(null);
      lastFetchedRef.current = "";
      return;
    }

    const localDup = findLocalDupRef.current?.(clean) ?? null;
    setDuplicateParty(localDup);

    if (disabled || clean === lastFetchedRef.current) return;

    const timer = window.setTimeout(() => {
      void runFetch(clean, false);
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [clean, debounceMs, disabled, lookupResult, runFetch]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const refresh = useCallback(
    (forceRefresh = true) => {
      if (clean.length === 15) {
        lastFetchedRef.current = "";
        void runFetch(clean, forceRefresh);
      }
    },
    [clean, runFetch],
  );

  const status = deriveGstinState({
    clean,
    validation,
    loading,
    error,
    duplicate: duplicateParty,
    lookupResult,
  });

  return {
    clean,
    validation,
    status,
    loading,
    error,
    lookupResult,
    duplicateParty,
    refresh,
  };
}
