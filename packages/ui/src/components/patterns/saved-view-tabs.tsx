"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { PlusIcon, XIcon, EditIcon } from "@coridawn/ui/components/ui/icons";

export interface SavedViewTabItem {
  id: string;
  label: string;
  count?: number;
  countTone?: "default" | "warning" | "destructive" | "success";
  isCustom?: boolean;
}

export interface SavedViewTabsProps {
  tabs: SavedViewTabItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** Optional persistence key (e.g. "entries", "items", "parties") for custom user-saved views */
  storageKey?: string;
  /** Callback when a custom view is created */
  onSaveView?: (name: string) => void;
  /** Callback when a custom view is renamed */
  onRenameView?: (id: string, newName: string) => void;
  /** Callback when a custom view is deleted */
  onDeleteView?: (id: string) => void;
  className?: string;
}

/**
 * SavedViewTabs per B1 & D-05:
 * Left-aligned compact saved-view pill tabs (never stretched across full width),
 * with real count badges and a "+" popover to save, rename, or delete custom views.
 */
export function SavedViewTabs({
  tabs,
  value,
  onValueChange,
  storageKey,
  onSaveView,
  onRenameView,
  onDeleteView,
  className,
}: SavedViewTabsProps): React.ReactElement {
  const [customViews, setCustomViews] = React.useState<SavedViewTabItem[]>([]);
  const [newViewName, setNewViewName] = React.useState("");
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameText, setRenameText] = React.useState("");

  React.useEffect(() => {
    if (!storageKey || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(`hisab.savedViews.${storageKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setCustomViews(parsed);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  const persistCustomViews = React.useCallback(
    (next: SavedViewTabItem[]) => {
      setCustomViews(next);
      if (storageKey && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `hisab.savedViews.${storageKey}`,
            JSON.stringify(next),
          );
        } catch {
          // Ignore storage errors
        }
      }
    },
    [storageKey],
  );

  const allTabs = React.useMemo(() => {
    const existingIds = new Set(tabs.map((t) => t.id));
    const extras = customViews.filter((cv) => !existingIds.has(cv.id));
    return [...tabs, ...extras];
  }, [tabs, customViews]);

  const handleCreateView = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newViewName.trim();
    if (!trimmed) return;
    if (onSaveView) {
      onSaveView(trimmed);
    } else {
      const id = `custom-${crypto.randomUUID()}`;
      const next = [...customViews, { id, label: trimmed, isCustom: true }];
      persistCustomViews(next);
      onValueChange(id);
    }
    setNewViewName("");
    setSaveOpen(false);
  };

  const handleRenameSubmit = (id: string) => {
    const trimmed = renameText.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    if (onRenameView) {
      onRenameView(id, trimmed);
    } else {
      persistCustomViews(
        customViews.map((v) => (v.id === id ? { ...v, label: trimmed } : v)),
      );
    }
    setRenamingId(null);
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onDeleteView) {
      onDeleteView(id);
    } else {
      persistCustomViews(customViews.filter((v) => v.id !== id));
    }
    if (value === id && tabs[0]) {
      onValueChange(tabs[0].id);
    }
  };

  return (
    <div
      data-slot="saved-view-tabs"
      className={cn(
        "flex w-full items-center justify-start gap-0 overflow-x-auto overflow-y-hidden scrollbar-none border-b border-grid-border px-0",
        className,
      )}
    >
      <div
        role="tablist"
        aria-label="Saved views"
        className="flex items-center gap-0"
      >
        {allTabs.map((tab) => {
          const isActive = tab.id === value;
          const isCustom = Boolean(tab.isCustom);

          if (renamingId === tab.id) {
            return (
              <form
                key={tab.id}
                role="none"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRenameSubmit(tab.id);
                }}
                className="inline-flex items-center gap-1 py-1"
              >
                <Input
                  size="sm"
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  className="w-32"
                  autoFocus
                  aria-label="Rename view"
                />
                <Button type="submit" size="sm" variant="secondary">
                  Save
                </Button>
              </form>
            );
          }

          return (
            <React.Fragment key={tab.id}>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                data-active={isActive ? "" : undefined}
                onClick={() => onValueChange(tab.id)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-1.5 px-3 text-label font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "cd-view-tab-active font-semibold text-foreground"
                    : "rounded-none text-muted-foreground hover:bg-surface-hover/70 hover:text-foreground",
                )}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && tab.count > 0 && (
                  <span
                    data-qty=""
                    className={cn(
                      "inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-badge font-medium leading-none tabular-nums",
                      tab.countTone === "warning"
                        ? "bg-badge-warning text-badge-warning-foreground"
                        : tab.countTone === "destructive"
                          ? "bg-destructive/15 text-destructive"
                          : tab.countTone === "success"
                            ? "bg-badge-success text-badge-success-foreground"
                            : isActive
                              ? "bg-primary/10 text-primary"
                              : "bg-surface-secondary text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
              {isCustom && isActive && (
                <span role="none" className="inline-flex items-center gap-0.5">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Rename view ${tab.label}`}
                          onClick={() => {
                            setRenamingId(tab.id);
                            setRenameText(tab.label);
                          }}
                        >
                          <EditIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      }
                    />
                    <TooltipPopup>Rename view</TooltipPopup>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Delete view ${tab.label}`}
                          onClick={(e) => handleDelete(tab.id, e)}
                        >
                          <XIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      }
                    />
                    <TooltipPopup>Delete view</TooltipPopup>
                  </Tooltip>
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>

      <Popover open={saveOpen} onOpenChange={setSaveOpen}>
        <Tooltip disabled={saveOpen}>
          <PopoverTrigger
            render={
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="tertiary"
                    aria-label="New saved view"
                    className="ms-1 size-7 shrink-0 rounded-control text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                }
              />
            }
          />
          <TooltipPopup>New saved view</TooltipPopup>
        </Tooltip>
        <PopoverPopup align="start" className="w-64 p-3">
          <form onSubmit={handleCreateView} className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-foreground">
              Save current view
            </div>
            <Input
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder="e.g., High value unpaid"
              aria-label="View name"
              autoFocus
            />
            <div className="flex items-center justify-end gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={() => setSaveOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" variant="secondary">
                Save view
              </Button>
            </div>
          </form>
        </PopoverPopup>
      </Popover>
    </div>
  );
}
