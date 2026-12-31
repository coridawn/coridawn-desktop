"use client";

import * as React from "react";
import type {
  DuplicateCandidate,
  DuplicateCheckResult,
  DuplicateEntityType,
  DuplicateMatch,
} from "@coridawn/services/duplicates";

export interface UseDuplicateCheckOptions {
  entity: DuplicateEntityType;
  candidate: DuplicateCandidate;
  excludeId?: string | null;
  enabled?: boolean;
  debounceMs?: number;
}

export interface DuplicateCheckState {
  hard: DuplicateMatch[];
  soft: DuplicateMatch[];
  checking: boolean;
  error: string | null;
  acknowledged: boolean;
  setAcknowledged: (checked: boolean) => void;
  acknowledgedMatchIds: string[];
  canOverrideDuplicates: boolean;
  overrideReason: string;
  setOverrideReason: (reason: string) => void;
  canSubmit: boolean;
  applyServerDuplicateError: (code: string, matches?: DuplicateMatch[]) => void;
  reset: () => void;
}

function hasSearchableInput(candidate: DuplicateCandidate): boolean {
  const fields = [
    candidate.name,
    candidate.sku,
    candidate.alias,
    candidate.barcode,
    candidate.symbol,
    candidate.code,
    candidate.gstin,
    candidate.pan,
    candidate.phone,
    candidate.email,
    candidate.voucherNumber,
    candidate.supplierBillNo,
  ];
  return fields.some((v) => typeof v === "string" && v.trim().length >= 2);
}

export function useDuplicateCheck({
  entity,
  candidate,
  excludeId = null,
  enabled = true,
  debounceMs = 250,
}: UseDuplicateCheckOptions): DuplicateCheckState {
  const [hard, setHard] = React.useState<DuplicateMatch[]>([]);
  const [soft, setSoft] = React.useState<DuplicateMatch[]>([]);
  const [checking, setChecking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [canOverrideDuplicates, setCanOverrideDuplicates] = React.useState(true);
  const [overrideReason, setOverrideReason] = React.useState("");
  const softSigRef = React.useRef("");

  const candidateKey = JSON.stringify({
    name: candidate.name?.trim() || null,
    sku: candidate.sku?.trim() || null,
    alias: candidate.alias?.trim() || null,
    barcode: candidate.barcode?.trim() || null,
    symbol: candidate.symbol?.trim() || null,
    code: candidate.code?.trim() || null,
    gstin: candidate.gstin?.trim() || null,
    pan: candidate.pan?.trim() || null,
    phone: candidate.phone?.trim() || null,
    email: candidate.email?.trim() || null,
    city: candidate.city?.trim() || null,
    stateCode: candidate.stateCode?.trim() || null,
    hsnSac: candidate.hsnSac?.trim() || null,
    category: candidate.category?.trim() || null,
    partyId: candidate.partyId || null,
    voucherType: candidate.voucherType || null,
    voucherNumber: candidate.voucherNumber?.trim() || null,
    supplierBillNo: candidate.supplierBillNo?.trim() || null,
    financialYear: candidate.financialYear || null,
    voucherDate: candidate.voucherDate || null,
    totalAmount: candidate.totalAmount ?? null,
    parentId: candidate.parentId || null,
  });

  const reset = React.useCallback(() => {
    setHard([]);
    setSoft([]);
    setChecking(false);
    setError(null);
    setAcknowledged(false);
    setOverrideReason("");
    softSigRef.current = "";
  }, []);

  React.useEffect(() => {
    if (!enabled || !hasSearchableInput(candidate)) {
      reset();
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setChecking(true);
      setError(null);
      try {
        const res = await fetch("/api/duplicates/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            entity,
            candidate: JSON.parse(candidateKey) as DuplicateCandidate,
            excludeId: excludeId || undefined,
          }),
        });
        if (!res.ok) {
          if (res.status === 429) {
            setError("Too many checks — pause a moment.");
          }
          setChecking(false);
          return;
        }
        const data = (await res.json()) as DuplicateCheckResult & {
          canOverrideDuplicates?: boolean;
        };
        if (controller.signal.aborted) return;
        const nextHard = Array.isArray(data.hard) ? data.hard : [];
        const nextSoft = Array.isArray(data.soft) ? data.soft : [];
        const nextSoftSig = nextSoft
          .map((m) => m.id)
          .sort()
          .join(",");
        if (nextSoftSig !== softSigRef.current) {
          softSigRef.current = nextSoftSig;
          setAcknowledged(false);
          setOverrideReason("");
        }
        if (typeof data.canOverrideDuplicates === "boolean") {
          setCanOverrideDuplicates(data.canOverrideDuplicates);
        }
        setHard(nextHard);
        setSoft(nextSoft);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError("Could not check duplicates right now.");
      } finally {
        if (!controller.signal.aborted) {
          setChecking(false);
        }
      }
    }, debounceMs);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, candidateKey, excludeId, enabled, debounceMs, reset]);

  const applyServerDuplicateError = React.useCallback(
    (code: string, matches?: DuplicateMatch[]) => {
      if (code === "ROLE_FORBIDDEN") {
        setCanOverrideDuplicates(false);
        return;
      }
      if (!matches || matches.length === 0) return;
      if (code === "DUPLICATE_HARD_BLOCK") {
        setHard(matches);
      } else if (code === "DUPLICATE_SOFT_ACK_REQUIRED") {
        softSigRef.current = matches
          .map((m) => m.id)
          .sort()
          .join(",");
        setSoft(matches);
        setAcknowledged(false);
      }
    },
    [],
  );

  const acknowledgedMatchIds = React.useMemo(
    () => (acknowledged ? soft.map((m) => m.id) : []),
    [acknowledged, soft],
  );

  const requiresOverridePerm = React.useMemo(
    () =>
      soft.some(
        (m) => m.tierClass === "LIKELY_DUPLICATE" || m.score >= 0.88,
      ),
    [soft],
  );

  const canSubmit =
    hard.length === 0 &&
    (soft.length === 0 ||
      (acknowledged && (!requiresOverridePerm || canOverrideDuplicates)));

  return {
    hard,
    soft,
    checking,
    error,
    acknowledged,
    setAcknowledged,
    acknowledgedMatchIds,
    canOverrideDuplicates,
    overrideReason,
    setOverrideReason,
    canSubmit,
    applyServerDuplicateError,
    reset,
  };
}
