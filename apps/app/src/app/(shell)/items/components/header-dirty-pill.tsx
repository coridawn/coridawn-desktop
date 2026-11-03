"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeftIcon,
  CheckIcon,
  SparklesIcon,
  CopyIcon,
  MoreHorizontalIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { cn } from "@indisoftpro/ui/lib/utils";

interface HeaderDirtyPillProps {
  title: string;
  isNew: boolean;
  isDirty: boolean;
  isPending: boolean;
  mode: "standard" | "advanced";
  onModeChange: (mode: "standard" | "advanced") => void;
  onSave: () => void;
  onSaveAndAddAnother?: () => void;
  onDuplicate?: () => void;
  onDiscard: () => void;
}

export function HeaderDirtyPill({
  title,
  isNew,
  isDirty,
  isPending,
  mode,
  onModeChange,
  onSave,
  onSaveAndAddAnother,
  onDuplicate,
  onDiscard,
}: HeaderDirtyPillProps) {
  const router = useRouter();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/80 bg-background/95 backdrop-blur-md transition-all">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Left: Round back button + breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/items"
            aria-label="Back to items list"
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/80 bg-card text-foreground shadow-2xs hover:bg-surface-secondary transition-colors"
          >
            <ChevronLeftIcon className="size-4" />
          </Link>

          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-text-secondary truncate">
            <Link href="/items" className="hover:text-foreground transition-colors font-medium">
              Items
            </Link>
            <span className="text-muted-foreground/60 select-none">/</span>
            <span className="text-foreground font-semibold truncate">
              {title.trim() ? title : isNew ? "Add item" : "Edit item"}
            </span>
          </nav>
        </div>

        {/* Center: Floating dirty bar (Shopify-authentic sticky dark pill) */}
        <div
          className={cn(
            "fixed top-3 left-1/2 -translate-x-1/2 z-50 transition-all duration-300 ease-out pointer-events-none",
            isDirty
              ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
              : "opacity-0 -translate-y-4 scale-95 pointer-events-none",
          )}
        >
          <div className="flex items-center gap-3 rounded-full bg-neutral-900 dark:bg-neutral-950 text-neutral-100 px-4 py-1.5 shadow-2xl border border-neutral-700/80 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-neutral-200">
              <span className="size-2 rounded-full bg-amber-400 animate-pulse" />
              Unsaved item
            </span>
            <span className="h-3 w-px bg-neutral-700" />
            <button
              type="button"
              onClick={onDiscard}
              className="text-neutral-400 hover:text-white transition-colors cursor-pointer text-xs font-medium"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={onSave}
              className="rounded-full bg-white text-neutral-950 hover:bg-neutral-100 px-3.5 py-1 text-xs font-semibold shadow-xs cursor-pointer transition-all disabled:opacity-60 flex items-center gap-1.5"
            >
              {isPending ? "Saving..." : "Save"}
            </button>
          </div>
        </div>

        {/* Right: Segmented Mode Toggle + Save Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Standard | Advanced Segmented Control */}
          <div
            role="radiogroup"
            aria-label="Item view mode"
            className="flex items-center rounded-lg bg-surface-secondary/90 p-0.5 border border-border text-xs font-medium"
          >
            <button
              type="button"
              role="radio"
              aria-checked={mode === "standard"}
              onClick={() => onModeChange("standard")}
              className={cn(
                "px-2.5 py-1 rounded-md transition-all cursor-pointer",
                mode === "standard"
                  ? "bg-card text-foreground shadow-2xs font-semibold"
                  : "text-text-secondary hover:text-foreground",
              )}
            >
              Standard
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === "advanced"}
              onClick={() => onModeChange("advanced")}
              className={cn(
                "px-2.5 py-1 rounded-md transition-all cursor-pointer",
                mode === "advanced"
                  ? "bg-card text-foreground shadow-2xs font-semibold"
                  : "text-text-secondary hover:text-foreground",
              )}
            >
              Advanced
            </button>
          </div>

          {/* Quick Actions Dropdown / Secondary Options */}
          {onSaveAndAddAnother && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={onSaveAndAddAnother}
              className="hidden sm:inline-flex text-xs h-8"
            >
              Save & add another
            </Button>
          )}

          {/* Primary Save Button (always visible in header) */}
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={isPending}
            onClick={onSave}
            className="text-xs h-8 px-3.5 font-medium cursor-pointer"
          >
            {isPending ? "Saving..." : "Save item"}
          </Button>
        </div>
      </div>
    </header>
  );
}
