"use client";

import type { ValidationIssue } from "@indisoftpro/validation";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { AlertTriangleIcon } from "@indisoftpro/ui/components/ui/icons";

export interface FormIssueProps {
  issues: ValidationIssue[];
  field?: string;
  showHindi?: boolean;
  onApplyFix?: (issue: ValidationIssue) => void;
}

export function FormIssue({
  issues,
  field,
  showHindi = false,
  onApplyFix,
}: FormIssueProps) {
  const filtered = field
    ? issues.filter((i) => i.field === field || i.field.startsWith(`${field}.`))
    : issues;

  if (filtered.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      {filtered.map((issue) => (
        <Alert
          key={issue.id}
          variant={issue.severity === "blocking" ? "error" : "warning"}
        >
          <AlertTriangleIcon aria-hidden="true" className="size-4" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
            <div>
              <AlertTitle>{issue.title}</AlertTitle>
              <AlertDescription>
                {showHindi ? issue.messageHi : issue.messageEn}
              </AlertDescription>
            </div>
            {issue.fix && onApplyFix && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onApplyFix(issue)}
              >
                {issue.fix.label}
              </Button>
            )}
          </div>
        </Alert>
      ))}
    </div>
  );
}
