"use client";

import * as React from "react";
import Link from "next/link";
import type { DuplicateMatch } from "@indisoftpro/services/duplicates";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  ExternalLinkIcon,
  LoaderIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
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
  if (match.tier === "variant_similar") return "Size/variant sibling";
  const pct = Math.round(match.score * 100);
  return `${pct}% similar`;
}

export function DuplicateHint({
  state,
  onUseExisting,
  onFocusRename,
  compact = false,
  className,
}: DuplicateHintProps) {
  const { hard, soft, checking, error, acknowledged, setAcknowledged } = state;
  const checkboxId = React.useId();

  if (!checking && !error && hard.length === 0 && soft.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {checking && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <LoaderIcon
            aria-hidden="true"
            className="size-3.5 animate-spin motion-reduce:animate-none"
          />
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
          <AlertDescription className="flex flex-col gap-2">
            <ul className="flex flex-col gap-1.5">
              {hard.slice(0, compact ? 1 : 3).map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">
                      {m.label}
                    </span>
                    {m.secondaryLabel && (
                      <span className="text-xs text-muted-foreground">
                        {" · "}
                        {m.secondaryLabel}
                      </span>
                    )}
                    {m.reasons[0] && (
                      <div className="text-xs text-muted-foreground">
                        {m.reasons[0]}
                      </div>
                    )}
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
                      <ExternalLinkIcon aria-hidden="true" className="size-3" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {hard.length === 0 && soft.length > 0 && (
        <Alert variant="warning" role="status">
          <AlertTitle className="flex flex-wrap items-center gap-2">
            <span>
              {soft[0]!.tier === "variant_similar"
                ? "Possible size or variant sibling"
                : "Similar record found"}
            </span>
            <Badge variant="warning-light">{tierLabel(soft[0]!)}</Badge>
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-2.5">
            <ul className="flex flex-col gap-1.5">
              {soft.slice(0, compact ? 2 : 3).map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">
                      {m.label}
                    </span>
                    {m.secondaryLabel && (
                      <span className="text-xs text-muted-foreground">
                        {" · "}
                        {m.secondaryLabel}
                      </span>
                    )}
                    {m.reasons.length > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {m.reasons.join(" · ")}
                      </div>
                    )}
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
                      <span>Open</span>
                      <ExternalLinkIcon aria-hidden="true" className="size-3" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
            <label
              htmlFor={checkboxId}
              className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none"
            >
              <Checkbox
                id={checkboxId}
                checked={acknowledged}
                onCheckedChange={(next) => setAcknowledged(Boolean(next))}
              />
              <span>Yes, this is a distinct item — keep both</span>
            </label>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
