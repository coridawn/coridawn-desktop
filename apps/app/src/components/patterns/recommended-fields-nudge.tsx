"use client";

import * as React from "react";
import {
  applyRecommendedPatchSafe,
  evaluateRecommendedFields,
  type RecommendedEntityType,
  type RecommendedFieldContext,
  type RecommendedFieldFinding,
} from "@indisoftpro/validation";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  LightbulbIcon,
  SparklesIcon,
  UndoIcon,
} from "@indisoftpro/ui/components/ui/icons";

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

const SOURCE_BADGE_LABEL: Record<"deterministic" | "historical" | "ai", string> =
  {
    deterministic: "Rule",
    historical: "History",
    ai: "AI",
  };

/**
 * Low-intensity, strictly non-blocking nudge strip for optional-but-recommended fields.
 * Never prevents saving or posting and never overwrites user-entered values.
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

  const actionableFindings = React.useMemo(
    () => evaluation.findings.filter((f) => Boolean(f.suggestion)),
    [evaluation.findings],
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

  const visibleFindings: RecommendedFieldFinding[] = expanded
    ? evaluation.findings
    : evaluation.findings.slice(0, 2);

  return (
    <Alert variant="info" className={className} data-recommended-nudge="">
      <div className="flex w-full flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <LightbulbIcon
              className="size-3.5 text-info"
              aria-hidden="true"
            />
            <span className="text-xs font-medium text-foreground">
              {evaluation.missingCount > 0
                ? `${evaluation.missingCount} optional detail${evaluation.missingCount === 1 ? "" : "s"} recommended (never blocks saving)`
                : "Recommended details updated"}
            </span>
            {actionableFindings.length > 0 && (
              <Badge variant="info-light" size="xs">
                {actionableFindings.length} 1-click ready
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {lastUndoPatch && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => applySafe(lastUndoPatch, true)}
              >
                <UndoIcon className="size-3.5" aria-hidden="true" />
                Undo fill
              </Button>
            )}
            {Object.keys(evaluation.suggestedPatch).length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleApplyAllSuggestions}
              >
                <SparklesIcon className="size-3.5" aria-hidden="true" />
                Auto-fill suggested
              </Button>
            )}
            {onRequestAiSuggestion &&
              Object.keys(evaluation.suggestedPatch).length === 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={aiLoading}
                  onClick={() => void handleRequestAi()}
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  {aiLoading ? "Checking…" : "Suggest with AI"}
                </Button>
              )}
            {evaluation.findings.length > 2 && (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? (
                  <>
                    <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                    Less
                  </>
                ) : (
                  <>
                    <ChevronRightIcon className="size-3.5" aria-hidden="true" />
                    +{evaluation.findings.length - 2} more
                  </>
                )}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setDismissed(true)}
            >
              Hide
            </Button>
          </div>
        </div>

        {visibleFindings.length > 0 && (
          <AlertDescription>
            <ul className="flex flex-col gap-1.5">
              {visibleFindings.map((finding) => (
                <li
                  key={finding.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
                >
                  <span>
                    <strong className="font-medium text-foreground">
                      {finding.label}:
                    </strong>{" "}
                    {finding.hint}
                  </span>
                  {finding.suggestion && (
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" size="xs">
                        {SOURCE_BADGE_LABEL[finding.suggestion.source]} ·{" "}
                        {Math.round(finding.suggestion.confidence * 100)}%
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          applySafe(finding.suggestion!.patch, false)
                        }
                      >
                        {finding.suggestion.label}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </AlertDescription>
        )}
      </div>
    </Alert>
  );
}
