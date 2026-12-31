"use client";

import * as React from "react";
import Link from "next/link";
import type { DuplicateMatch } from "@coridawn/services/duplicates";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { ExternalLinkIcon, LockIcon } from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import { cn } from "@coridawn/ui/lib/utils";
import type { DuplicateCheckState } from "./use-duplicate-check";

export interface DuplicateHintProps {
  state: DuplicateCheckState;
  onUseExisting?: (match: DuplicateMatch) => void;
  onFocusRename?: () => void;
  compact?: boolean;
  className?: string;
}

function tierLabel(match: DuplicateMatch): string {
  if (match.severity === "hard") {
    return match.tier === "exact" ? "Exact match" : "Normalized match";
  }
  if (match.isMultiBranch) return "Multi-branch GST";
  if (match.tier === "variant_similar") return "Size/variant sibling";
  const pct = Math.round(match.score * 100);
  return `${pct}% match`;
}

function softTitle(top: DuplicateMatch): string {
  if (top.isMultiBranch) {
    return "Multi-branch GST notice — same legal entity";
  }
  const pct = Math.round(top.score * 100);
  if (top.tierClass === "LIKELY_DUPLICATE" || top.score >= 0.88) {
    return `Similar record already exists — ${pct}% match`;
  }
  return "Possible similar record found";
}

function FieldComparisonRow({ match }: { match: DuplicateMatch }) {
  const matched = match.matchedFields ?? [];
  const differing = match.differingFields ?? [];
  if (matched.length === 0 && differing.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {matched.slice(0, 3).map((item) => (
        <Badge key={`m:${item}`} variant="success-light" size="sm">
          Matches · {item}
        </Badge>
      ))}
      {differing.slice(0, 3).map((item) => (
        <Badge key={`d:${item}`} variant="warning-light" size="sm">
          Differs · {item}
        </Badge>
      ))}
    </div>
  );
}

export function DuplicateHint({
  state,
  onUseExisting,
  onFocusRename,
  compact = false,
  className,
}: DuplicateHintProps) {
  const {
    hard,
    soft,
    checking,
    error,
    acknowledged,
    setAcknowledged,
    canOverrideDuplicates,
    overrideReason,
    setOverrideReason,
  } = state;
  const checkboxId = React.useId();
  const reasonId = React.useId();

  if (!checking && !error && hard.length === 0 && soft.length === 0) {
    return null;
  }

  const requiresOverridePerm = soft.some(
    (m) => m.tierClass === "LIKELY_DUPLICATE" || m.score >= 0.88,
  );
  const overrideDisabled = requiresOverridePerm && !canOverrideDuplicates;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {checking && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <Spinner aria-hidden="true" className="size-3.5" />
          <span>Checking for duplicates…</span>
        </div>
      )}

      {error && (
        <p role="status" className="text-xs text-muted-foreground">
          {error}
        </p>
      )}

      {hard.length > 0 && (
        <Alert variant="error" role="alert">
          <AlertTitle className="flex flex-wrap items-center gap-2">
            <span>Already exists in your books</span>
            <Badge variant="destructive-light">{tierLabel(hard[0]!)}</Badge>
          </AlertTitle>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <ul className="flex flex-col gap-1.5">
                {hard.slice(0, compact ? 1 : 3).map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div>
                        <span className="font-medium text-foreground">
                          {m.label}
                        </span>
                        {m.secondaryLabel && (
                          <span className="text-xs text-muted-foreground">
                            {" · "}
                            {m.secondaryLabel}
                          </span>
                        )}
                      </div>
                      {m.reasons[0] && (
                        <div className="text-xs text-muted-foreground">
                          {m.reasons[0]}
                        </div>
                      )}
                      {!compact && <FieldComparisonRow match={m} />}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onUseExisting && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => onUseExisting(m)}
                        >
                          Use existing
                        </Button>
                      )}
                      {onFocusRename && (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={onFocusRename}
                        >
                          Rename
                        </Button>
                      )}
                      <Link
                        href={m.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                      >
                        <span>Open existing</span>
                        <ExternalLinkIcon
                          aria-hidden="true"
                          className="size-3"
                        />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {hard.length === 0 && soft.length > 0 && (
        <Alert
          variant={soft[0]!.isMultiBranch ? "info" : "warning"}
          role="status"
        >
          <AlertTitle className="flex flex-wrap items-center gap-2">
            <span>{softTitle(soft[0]!)}</span>
            <Badge
              variant={soft[0]!.isMultiBranch ? "info-light" : "warning-light"}
            >
              {tierLabel(soft[0]!)}
            </Badge>
          </AlertTitle>
          <AlertDescription>
            <div className="flex flex-col gap-2.5">
              <ul className="flex flex-col gap-1.5">
                {soft.slice(0, compact ? 2 : 3).map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div>
                        <span className="font-medium text-foreground">
                          {m.label}
                        </span>
                        {m.secondaryLabel && (
                          <span className="text-xs text-muted-foreground">
                            {" · "}
                            {m.secondaryLabel}
                          </span>
                        )}
                      </div>
                      {m.reasons.length > 0 && (
                        <div className="text-xs text-muted-foreground">
                          {m.reasons.join(" · ")}
                        </div>
                      )}
                      {!compact && <FieldComparisonRow match={m} />}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onUseExisting && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => onUseExisting(m)}
                        >
                          Use existing
                        </Button>
                      )}
                      <Link
                        href={m.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                      >
                        <span>Open existing</span>
                        <ExternalLinkIcon
                          aria-hidden="true"
                          className="size-3"
                        />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>

              {overrideDisabled ? (
                <div className="flex items-center gap-1.5 rounded-md bg-surface-secondary px-2.5 py-1.5 text-xs text-muted-foreground">
                  <LockIcon aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>
                    Requires Admin or Accountant duplicate override permission
                    to create anyway.
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={checkboxId}
                    className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none"
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={acknowledged}
                      onCheckedChange={(next) => setAcknowledged(Boolean(next))}
                    />
                    <span>
                      {soft[0]!.isMultiBranch
                        ? "Confirm distinct GST branch — keep both"
                        : "Create anyway — confirm this is a distinct record"}
                    </span>
                  </label>
                  {acknowledged && !compact && (
                    <Input
                      id={reasonId}
                      size="sm"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Reason (optional, recorded in audit trail)"
                      aria-label="Override reason (optional)"
                      className="max-w-sm"
                    />
                  )}
                </div>
              )}
            </div>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
