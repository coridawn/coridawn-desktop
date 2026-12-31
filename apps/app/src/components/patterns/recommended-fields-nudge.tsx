"use client";

import * as React from "react";
import {
  applyRecommendedPatchSafe,
  evaluateRecommendedFields,
  type RecommendedEntityType,
  type RecommendedFieldContext,
  type RecommendedFieldFinding,
} from "@coridawn/validation";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  SparklesIcon,
  UndoIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface RecommendedFieldsNudgeProps {
  entityType: RecommendedEntityType;
  values: Record<string, unknown>;
  context?: RecommendedFieldContext;
  /** Called with only safe fields (never overwrites non-empty user fields). */
  onApplyPatch: (patch: Record<string, unknown>) => void;
  /** Optional async AI enhancement when deterministic lookup has no match. */
  onRequestAiSuggestion?: () => Promise<Record<string, unknown> | null>;
  className?: string;
}

/**
 * Calm inline suggestion strip for optional recommended fields.
 * Never blocks saving and never overwrites user-entered values.
 */
export function RecommendedFieldsNudge({
  entityType,
  values,
  context,
  onApplyPatch,
  onRequestAiSuggestion,
  className,
}: RecommendedFieldsNudgeProps) {
  const [expanded, setExpanded] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [lastUndoPatch, setLastUndoPatch] = React.useState<Record<
    string,
    unknown
  > | null>(null);
  const [aiLoading, setAiLoading] = React.useState(false);

  const evaluation = React.useMemo(
    () => evaluateRecommendedFields(entityType, values, context),
    [entityType, values, context],
  );

  const applySafe = React.useCallback(
    (patch: Record<string, unknown>, isUndo = false) => {
      const { nextRecord, appliedFields, undoPatch } =
        applyRecommendedPatchSafe(values, patch, { isUndo });
      if (appliedFields.length === 0) return;
      const delta: Record<string, unknown> = {};
      for (const field of appliedFields) {
        delta[field] = nextRecord[field];
      }
      onApplyPatch(delta);
      setLastUndoPatch(isUndo ? null : undoPatch);
    },
    [values, onApplyPatch],
  );

  const handleApplyAllSuggestions = () => {
    if (Object.keys(evaluation.suggestedPatch).length === 0) return;
    applySafe(evaluation.suggestedPatch, false);
  };

  const handleRequestAi = async () => {
    if (!onRequestAiSuggestion || aiLoading) return;
    setAiLoading(true);
    try {
      const patch = await onRequestAiSuggestion();
      if (patch && Object.keys(patch).length > 0) {
        applySafe(patch, false);
      }
    } finally {
      setAiLoading(false);
    }
  };

  if (dismissed || (evaluation.missingCount === 0 && !lastUndoPatch)) {
    return null;
  }

  const firstFinding: RecommendedFieldFinding | undefined =
    evaluation.findings[0];
  const hasMultiple = evaluation.findings.length > 1;
  const hasActionablePatch = Object.keys(evaluation.suggestedPatch).length > 0;

  return (
    <div
      role="status"
      data-recommended-nudge=""
      className={cn(
        "flex flex-col gap-2 rounded-xl bg-surface-secondary/75 px-3 py-2 text-xs text-muted-foreground",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <SparklesIcon
            className="size-4 shrink-0 text-ai"
            aria-hidden="true"
          />
          {lastUndoPatch ? (
            <span className="truncate font-medium text-foreground">
              Recommended fields updated
            </span>
          ) : !hasMultiple && firstFinding ? (
            <span className="truncate">
              <strong className="font-medium text-foreground">
                {firstFinding.label}:
              </strong>{" "}
              {firstFinding.hint}
            </span>
          ) : (
            <span>
              <strong className="font-medium text-foreground">
                {evaluation.missingCount} optional{" "}
                {evaluation.missingCount === 1 ? "detail" : "details"}
              </strong>{" "}
              can be filled automatically
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {lastUndoPatch && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => applySafe(lastUndoPatch, true)}
            >
              <UndoIcon className="size-3.5" aria-hidden="true" />
              Undo
            </Button>
          )}
          {hasActionablePatch && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleApplyAllSuggestions}
            >
              {!hasMultiple && firstFinding?.suggestion
                ? firstFinding.suggestion.label
                : "Apply all"}
            </Button>
          )}
          {onRequestAiSuggestion && !hasActionablePatch && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={aiLoading}
              onClick={() => void handleRequestAi()}
            >
              {aiLoading ? "Checking…" : "Suggest"}
            </Button>
          )}
          {hasMultiple && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? (
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronRightIcon className="size-3.5" aria-hidden="true" />
              )}
              <span>
                {expanded ? "Hide" : `${evaluation.findings.length} details`}
              </span>
            </Button>
          )}
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Dismiss suggestion"
            onClick={() => setDismissed(true)}
            className="size-7 text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {expanded && hasMultiple && (
        <ul className="flex flex-col gap-1.5 border-t border-border-subdued pt-2">
          {evaluation.findings.map((finding) => (
            <li
              key={finding.id}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="min-w-0 flex-1">
                <strong className="font-medium text-foreground">
                  {finding.label}:
                </strong>{" "}
                {finding.hint}
              </span>
              {finding.suggestion && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => applySafe(finding.suggestion!.patch, false)}
                >
                  {finding.suggestion.label}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
