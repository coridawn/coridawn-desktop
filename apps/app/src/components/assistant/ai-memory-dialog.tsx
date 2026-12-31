"use client";

import * as React from "react";
import type { AdaptationProfileSummaryDto } from "@coridawn/services/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { TrashIcon } from "@coridawn/ui/components/ui/icons";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";

export interface MemoryPreferenceRow {
  id: string;
  key: string;
  value: string;
  updatedAt: string;
}

export function AiMemoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [items, setItems] = React.useState<MemoryPreferenceRow[]>([]);
  const [adaptation, setAdaptation] =
    React.useState<AdaptationProfileSummaryDto>({
      learningEnabled: true,
      totalPatterns: 0,
      suppressedCount: 0,
      patterns: [],
      promptLines: [],
    });
  const [adaptationBusy, setAdaptationBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadMemories = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [memRes, adaptRes] = await Promise.all([
        fetch("/api/assistant/memory"),
        fetch("/api/assistant/adaptation", { cache: "no-store" }),
      ]);
      const json = (await memRes.json()) as {
        ok?: boolean;
        items?: MemoryPreferenceRow[];
        error?: string;
      };
      if (!memRes.ok || !json.ok) {
        setError(json.error ?? "Could not load preferences.");
        return;
      }
      setItems(json.items ?? []);
      if (adaptRes.ok) {
        const aJson = (await adaptRes.json()) as AdaptationProfileSummaryDto & {
          ok?: boolean;
        };
        if (aJson.ok) setAdaptation(aJson);
      }
    } catch {
      setError("Could not reach AI preference store.");
    } finally {
      setLoading(false);
    }
  }, []);

  const toggleLearning = async () => {
    setAdaptationBusy(true);
    try {
      const res = await fetch("/api/assistant/adaptation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learningEnabled: !adaptation.learningEnabled }),
      });
      if (res.ok) {
        const data = (await res.json()) as AdaptationProfileSummaryDto & {
          ok?: boolean;
        };
        if (data.ok) setAdaptation(data);
      }
    } finally {
      setAdaptationBusy(false);
    }
  };

  const resetLearned = async () => {
    setAdaptationBusy(true);
    try {
      const res = await fetch("/api/assistant/adaptation?all=true", {
        method: "DELETE",
      });
      if (res.ok) {
        const data = (await res.json()) as AdaptationProfileSummaryDto & {
          ok?: boolean;
        };
        if (data.ok) setAdaptation(data);
      }
    } finally {
      setAdaptationBusy(false);
    }
  };

  React.useEffect(() => {
    if (open) void loadMemories();
  }, [open, loadMemories]);

  const deleteOne = async (id: string) => {
    await fetch(`/api/assistant/memory?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const clearAll = async () => {
    await fetch("/api/assistant/memory?all=true", { method: "DELETE" });
    setItems([]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        data-testid="copilot-memory-dialog"
        className="max-w-lg bg-card"
      >
        <DialogHeader>
          <DialogTitle>AI Memory &amp; Preferences</DialogTitle>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            Workflow &amp; style preferences learned from your feedback (capped
            at 150 tokens). Statutory GST &amp; accounting rules are never
            overridden.
          </p>

          {error && (
            <Alert variant="error">
              <AlertDescription className="text-xs">{error}</AlertDescription>
            </Alert>
          )}

          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-control bg-surface-subdued p-4 text-center text-xs text-muted-foreground">
              <Illustration name="ai-memory-empty" size="sm" />
              <p>
                No saved style preferences yet. Feedback notes or concise
                requests will appear here.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-control border border-border bg-background p-2.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Badge variant="outline" className="w-fit text-xs">
                      {item.key.replace(/_/g, " ")}
                    </Badge>
                    <p className="text-xs text-foreground">{item.value}</p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    aria-label={`Delete preference ${item.key}`}
                    onClick={() => void deleteOne(item.id)}
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-foreground">
                  Background workflow learning
                </span>
                <Badge
                  variant={
                    adaptation.learningEnabled ? "success-light" : "secondary"
                  }
                  size="xs"
                >
                  {adaptation.learningEnabled ? "Active" : "Paused"}
                </Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={adaptationBusy}
                  onClick={() => void toggleLearning()}
                >
                  {adaptation.learningEnabled ? "Pause" : "Resume"}
                </Button>
                {adaptation.patterns.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    disabled={adaptationBusy}
                    onClick={() => void resetLearned()}
                  >
                    Reset learned
                  </Button>
                )}
              </div>
            </div>
            {adaptation.learningEnabled && adaptation.patterns.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {adaptation.patterns
                  .filter((p) => !p.suppressed)
                  .slice(0, 5)
                  .map((p) => (
                    <Badge key={p.id} variant="outline" size="xs">
                      {p.candidateLabel} ({Math.round(p.confidence * 100)}%)
                    </Badge>
                  ))}
              </div>
            )}
          </div>
        </DialogPanel>

        <DialogFooter>
          {items.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void clearAll()}
            >
              Clear all memory
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
