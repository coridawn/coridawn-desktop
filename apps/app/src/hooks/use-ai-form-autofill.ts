"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  FormAutofillRequest,
  FormAutofillResponse,
  MissingMasterCandidate,
} from "@/lib/ai/form-autofill-engine";

export interface UseAiFormAutofillOptions {
  formType: FormAutofillRequest["formType"];
  /** Primary trigger string (e.g. item name, party name, ledger name). */
  triggerKey: string;
  values: Record<string, unknown>;
  context?: FormAutofillRequest["context"];
  enabled?: boolean;
  debounceMs?: number;
  onApplyFields: (
    fields: Record<string, string | number | boolean | null>,
    response: FormAutofillResponse,
  ) => void;
}

/**
 * Direct empty-field AI form autopilot hook.
 * Applies suggested values directly into empty/AI-managed fields without confirm pills,
 * and removes AI styling + locks the field permanently as soon as the user types/selects.
 */
export function useAiFormAutofill({
  formType,
  triggerKey,
  values,
  context,
  enabled = true,
  debounceMs = 300,
  onApplyFields,
}: UseAiFormAutofillOptions) {
  const [aiFields, setAiFields] = useState<Set<string>>(() => new Set());
  const [manuallyEdited, setManuallyEdited] = useState<Set<string>>(
    () => new Set(),
  );
  const [loading, setLoading] = useState(false);
  const [missingMasters, setMissingMasters] = useState<
    MissingMasterCandidate[]
  >([]);
  const [reasoning, setReasoning] = useState<string>("");

  const aiFieldsRef = useRef(aiFields);
  aiFieldsRef.current = aiFields;
  const manuallyEditedRef = useRef(manuallyEdited);
  manuallyEditedRef.current = manuallyEdited;
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const contextRef = useRef(context);
  contextRef.current = context;
  const onApplyRef = useRef(onApplyFields);
  onApplyRef.current = onApplyFields;

  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);

  const markUserEdited = useCallback((field: string) => {
    setAiFields((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
    setManuallyEdited((prev) => {
      if (prev.has(field)) return prev;
      const next = new Set(prev);
      next.add(field);
      return next;
    });
  }, []);

  const markAiApplied = useCallback((fields: string[]) => {
    if (fields.length === 0) return;
    setAiFields((prev) => {
      const next = new Set(prev);
      for (const f of fields) {
        if (!manuallyEditedRef.current.has(f)) {
          next.add(f);
        }
      }
      return next;
    });
  }, []);

  const resetTracking = useCallback(() => {
    abortRef.current?.abort();
    setAiFields(new Set());
    setManuallyEdited(new Set());
    setMissingMasters([]);
    setReasoning("");
    setLoading(false);
  }, []);

  useEffect(() => {
    const cleanTrigger = triggerKey.trim();
    if (!enabled || cleanTrigger.length < 3) {
      setMissingMasters([]);
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++reqSeqRef.current;

      setLoading(true);
      try {
        const res = await fetch("/api/ai/form-autofill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            formType,
            values: valuesRef.current,
            manuallyEdited: Array.from(manuallyEditedRef.current),
            context: contextRef.current,
          }),
        });
        if (!res.ok || controller.signal.aborted || seq !== reqSeqRef.current) {
          return;
        }
        const json = (await res.json()) as FormAutofillResponse;
        if (controller.signal.aborted || seq !== reqSeqRef.current) return;

        // Enforce client-side empty-only + manual-edit lock before applying
        const applicable: Record<string, string | number | boolean | null> = {};
        for (const [k, v] of Object.entries(json.fields ?? {})) {
          if (v === null || v === undefined || v === "") continue;
          if (manuallyEditedRef.current.has(k)) continue;
          const cur = valuesRef.current[k];
          const curEmpty =
            cur === null ||
            cur === undefined ||
            (typeof cur === "string" && cur.trim() === "");
          if (!curEmpty && !aiFieldsRef.current.has(k)) continue;
          applicable[k] = v;
        }

        if (Object.keys(applicable).length > 0) {
          onApplyRef.current(applicable, json);
          setAiFields((prev) => {
            const next = new Set(prev);
            for (const k of Object.keys(applicable)) next.add(k);
            return next;
          });
        }
        setMissingMasters(json.missingMasters ?? []);
        setReasoning(json.reasoning ?? "");
      } catch {
        // Silent failure: manual entry remains effortless
      } finally {
        if (!controller.signal.aborted && seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [debounceMs, enabled, formType, triggerKey]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isAiField = useCallback(
    (field: string) => aiFields.has(field),
    [aiFields],
  );

  return {
    aiFields,
    isAiField,
    manuallyEdited,
    loading,
    missingMasters,
    reasoning,
    markUserEdited,
    markAiApplied,
    resetTracking,
  };
}
