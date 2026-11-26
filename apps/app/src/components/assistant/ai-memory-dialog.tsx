"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";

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
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadMemories = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/assistant/memory");
      const json = (await res.json()) as {
        ok?: boolean;
        items?: MemoryPreferenceRow[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Could not load preferences.");
        return;
      }
      setItems(json.items ?? []);
    } catch {
      setError("Could not reach AI preference store.");
    } finally {
      setLoading(false);
    }
  }, []);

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
            Workflow &amp; style preferences learned from your feedback (capped at
            150 tokens). Statutory GST &amp; accounting rules are never overridden.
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
            <div className="rounded-control border border-border bg-surface-subdued p-4 text-center text-xs text-muted-foreground">
              No saved style preferences yet. Feedback notes or concise requests
              will appear here.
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
