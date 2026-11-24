"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicPincodeResult } from "@indisoftpro/services/gst";

export const PINCODE_FORMAT_REGEX = /^[1-9][0-9]{5}$/;

export function normalizePincodeInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

export interface UsePincodeAutofillOptions {
  value: string;
  endpointBase?: string;
  disabled?: boolean;
  skipInitial?: boolean;
  debounceMs?: number;
  onResolved?: (result: PublicPincodeResult) => void;
}

/**
 * Zero-click Indian PIN code lookup hook powered by `/api/lookup/pincode/[pin]`
 * (free India Post API + 90-day Postgres cache).
 */
export function usePincodeAutofill({
  value,
  endpointBase = "/api/lookup/pincode",
  disabled = false,
  skipInitial = false,
  debounceMs = 220,
  onResolved,
}: UsePincodeAutofillOptions) {
  const clean = normalizePincodeInput(value);
  const validFormat = clean.length === 6 ? PINCODE_FORMAT_REGEX.test(clean) : null;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicPincodeResult | null>(null);

  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;
  const lastFetchedRef = useRef<string>(skipInitial && validFormat ? clean : "");
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  const runFetch = useCallback(
    async (targetPin: string) => {
      if (disabled || !PINCODE_FORMAT_REGEX.test(targetPin)) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++seqRef.current;

      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${endpointBase}/${encodeURIComponent(targetPin)}`,
          {
            method: "GET",
            signal: controller.signal,
          },
        );
        const body = (await res.json().catch(() => null)) as
          | (PublicPincodeResult & { error?: string })
          | null;
        if (controller.signal.aborted || seq !== seqRef.current) return;

        if (!res.ok || !body) {
          setError(body?.error ?? "PIN code not found.");
          setResult(null);
          lastFetchedRef.current = targetPin;
          return;
        }
        setResult(body);
        lastFetchedRef.current = targetPin;
        onResolvedRef.current?.(body);
      } catch (err) {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setError(err instanceof Error ? err.message : "PIN lookup failed.");
        lastFetchedRef.current = targetPin;
      } finally {
        if (!controller.signal.aborted && seq === seqRef.current) {
          setLoading(false);
        }
      }
    },
    [disabled, endpointBase],
  );

  useEffect(() => {
    if (clean.length < 6 || validFormat === false) {
      abortRef.current?.abort();
      setLoading(false);
      setError(null);
      if (result) setResult(null);
      lastFetchedRef.current = "";
      return;
    }

    if (disabled || clean === lastFetchedRef.current) return;
    const timer = window.setTimeout(() => {
      void runFetch(clean);
    }, debounceMs);

    return () => window.clearTimeout(timer);
  }, [clean, debounceMs, disabled, result, runFetch, validFormat]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const refresh = useCallback(() => {
    if (validFormat) {
      lastFetchedRef.current = "";
      void runFetch(clean);
    }
  }, [clean, runFetch, validFormat]);

  return {
    clean,
    validFormat,
    loading,
    error,
    result,
    refresh,
  };
}
