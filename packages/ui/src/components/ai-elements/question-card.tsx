"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card } from "@indisoftpro/ui/components/ui/card";
import { HelpCircleIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface ClarifyingQuestionOption {
  label: string;
  promptValue: string;
  description?: string;
}

export function IndiQuestionCard({
  question,
  contextHint,
  options,
  onSelect,
  className,
}: {
  question: string;
  contextHint?: string;
  options: ClarifyingQuestionOption[];
  onSelect?: (promptValue: string) => void;
  className?: string;
}) {
  const [selected, setSelected] = React.useState<string | null>(null);

  return (
    <Card
      data-slot="ai-question-card"
      data-testid="indi-question-card"
      className={cn("gap-2.5 p-3", className)}
    >
      <div className="flex items-start gap-2">
        <HelpCircleIcon
          className="mt-0.5 size-4 shrink-0 text-ai"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium text-foreground">{question}</p>
          {contextHint && (
            <p className="text-xs text-muted-foreground">{contextHint}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const isChosen = selected === opt.promptValue;
          return (
            <Button
              key={opt.label}
              type="button"
              size="sm"
              variant={isChosen ? "primary" : "secondary"}
              disabled={selected !== null && !isChosen}
              onClick={() => {
                if (selected !== null) return;
                setSelected(opt.promptValue);
                onSelect?.(opt.promptValue);
              }}
            >
              {opt.label}
            </Button>
          );
        })}
      </div>
    </Card>
  );
}
