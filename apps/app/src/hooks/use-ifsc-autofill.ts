"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicIfscResult } from "@coridawn/services/gst";

export const IFSC_FORMAT_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function normalizeIfscInput(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .slice(0, 11);
}

export interface UseIfscAutofillOptions {
  value: string;
  endpointBase?: string;
  disabled?: boolean;
  debounceMs?: number;
  onResolved?: (result: PublicIfscResult) => void;
}

/**
 * Zero-click IFSC lookup hook powered by `/api/lookup/ifsc/[code]`
 * (free Razorpay IFSC directory + 90-day Postgres cache).
 */
export function useIfscAutofill({
  value,
  endpointBase = "/api/lookup/ifsc",
  disabled = false,
  debounceMs = 220,
  onResolved,
}: UseIfscAutofillOptions) {
  const clean = normalizeIfscInput(value);
  const validFormat =
    clean.length === 11 ? IFSC_FORMAT_REGEX.test(clean) : null;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicIfscResult | null>(null);

  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;
  const lastFetchedRef = useRef<string>("");
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  const runFetch = useCallback(
    async (targetIfsc: string) => {
      if (disabled || !IFSC_FORMAT_REGEX.test(targetIfsc)) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++seqRef.current;

      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${endpointBase}/${encodeURIComponent(targetIfsc)}`,
          {
            method: "GET",
            signal: controller.signal,
          },
        );
        const body = (await res.json().catch(() => null)) as
          (PublicIfscResult & { error?: string }) | null;
        if (controller.signal.aborted || seq !== seqRef.current) return;

        if (!res.ok || !body) {
          setError(body?.error ?? "IFSC branch not found.");
          setResult(null);
          lastFetchedRef.current = targetIfsc;
          return;
        }
        setResult(body);
        lastFetchedRef.current = targetIfsc;
        onResolvedRef.current?.(body);
      } catch (err) {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setError(err instanceof Error ? err.message : "IFSC lookup failed.");
        lastFetchedRef.current = targetIfsc;
      } finally {
        if (!controller.signal.aborted && seq === seqRef.current) {
          setLoading(false);
        }
      }
    },
    [disabled, endpointBase],
  );

  useEffect(() => {
    if (clean.length < 11 || validFormat === false) {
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
