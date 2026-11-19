"use client";

import { useEffect, useState } from "react";
import type { DuplicateMatchResult } from "@indisoftpro/contracts";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { AlertTriangleIcon } from "@indisoftpro/ui/components/ui/icons";
import { checkDuplicateNameAction } from "@/app/(shell)/charges/actions";

export interface DuplicateNameWarningProps {
  entity: "account" | "party" | "item" | "charge";
  name: string;
  side?: "debtor" | "creditor";
  excludeId?: string | null;
}

export function DuplicateNameWarning({
  entity,
  name,
  side,
  excludeId,
}: DuplicateNameWarningProps) {
  const [match, setMatch] = useState<DuplicateMatchResult | null>(null);
  const trimmed = name.trim();

  useEffect(() => {
    if (trimmed.length < 3) {
      setMatch(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await checkDuplicateNameAction({
        entity,
        name: trimmed,
        side,
        excludeId,
      });
      if (!cancelled && res.ok) {
        setMatch(res.data);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [entity, trimmed, side, excludeId]);

  if (!match || (!match.exact && match.similar.length === 0)) {
    return null;
  }

  if (match.exact) {
    return (
      <Alert variant="error">
        <AlertTriangleIcon aria-hidden="true" className="size-4" />
        <AlertTitle>Duplicate already in your books</AlertTitle>
        <AlertDescription>
          Matches existing <strong>{match.exact.name}</strong> after normalizing
          spacing and legal suffixes. Use the existing record instead of
          creating a duplicate.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant="warning">
      <AlertTriangleIcon aria-hidden="true" className="size-4" />
      <AlertTitle>Did you mean an existing record?</AlertTitle>
      <AlertDescription>
        Similar name{match.similar.length > 1 ? "s" : ""} found:{" "}
        <strong>{match.similar.map((s) => s.name).join(", ")}</strong>. Check
        before creating a duplicate.
      </AlertDescription>
    </Alert>
  );
}
