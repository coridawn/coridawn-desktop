"use client";

import * as React from "react";
import {
  ModuleBadgeIcon,
  SortableList,
  type ModuleBadgeId,
} from "@coridawn/ui";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BookmarkIcon,
  CheckIcon,
  GripVerticalIcon,
  RefreshCwIcon,
  StarFilledIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  APP_MODULES,
  APP_MODULE_BY_ID,
  DEFAULT_PINNED_BY_MODE,
  MAX_PINNED_MODULES,
} from "@/config/app-modules";
import { useOptionalFavorites } from "../favorites-context";
import { useShell } from "../shell-context";

type CustomizeTab = "navigation" | "bookmarks";

export function CustomizeRailDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  const { workspaceMode, pinnedModules, setPinnedModules, togglePinnedModule } =
    useShell();
  const favorites = useOptionalFavorites();
  const setStarredManagerOpen = favorites?.setStarredManagerOpen;
  const visibleFavorites = favorites?.visibleFavorites ?? [];
  const [activeTab, setActiveTab] = React.useState<CustomizeTab>("navigation");

  const pinnedSet = React.useMemo(
    () => new Set(pinnedModules),
    [pinnedModules],
  );

  const pinnedDefs = React.useMemo(
    () =>
      pinnedModules
        .map((id) => APP_MODULE_BY_ID.get(id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m)),
    [pinnedModules],
  );

  const unpinnedDefs = React.useMemo(
    () => APP_MODULES.filter((m) => !pinnedSet.has(m.id)),
    [pinnedSet],
  );

  const movePinned = (moduleId: ModuleBadgeId, direction: -1 | 1) => {
    const idx = pinnedModules.indexOf(moduleId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= pinnedModules.length) return;
    const next = [...pinnedModules];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(targetIdx, 0, moved);
    setPinnedModules(next);
  };

  const resetDefaults = () => {
    setPinnedModules([...DEFAULT_PINNED_BY_MODE[workspaceMode]]);
  };

  const modeLabel = workspaceMode === "ca_pro" ? "Accountant" : "Business";
  const atPinLimit = pinnedModules.length >= MAX_PINNED_MODULES;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        size="lg"
        data-customize-rail-dialog="true"
        className="flex h-[min(560px,82dvh)] max-w-2xl flex-col overflow-hidden p-0"
      >
        {/* Header */}
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4">
          <div className="flex items-center gap-2 pr-8">
            <DialogTitle>Customize preferences</DialogTitle>
            <Badge variant="info-light">{modeLabel} view</Badge>
          </div>
          <DialogDescription>
            Personalize your Chalkhill Dock apps and saved bookmarks.
          </DialogDescription>
        </DialogHeader>

        {/* 2-Pane QuickBooks-Clean Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Tab Rail */}
          <nav
            aria-label="Customization sections"
            className="flex shrink-0 flex-row gap-1 border-b border-border p-2.5 sm:w-44 sm:flex-col sm:border-r sm:border-b-0 sm:p-3"
          >
            {(
              [
                { id: "navigation", label: "Navigation" },
                { id: "bookmarks", label: "Bookmarks" },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <Button
                  key={tab.id}
                  type="button"
                  variant="tertiary"
                  size="sm"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "h-9 w-full justify-start rounded-lg px-3 text-left text-sm transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                    selected
                      ? "bg-surface-secondary font-semibold text-foreground hover:bg-surface-secondary"
                      : "font-medium text-muted-foreground hover:bg-surface-hover/60 hover:text-foreground",
                  )}
                >
                  {tab.label}
                </Button>
              );
            })}
          </nav>

          {/* Right Scrollable Content Pane */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {activeTab === "navigation" ? (
              <div className="flex flex-col gap-3">
                {/* Section Header + 5-Segment Capacity Meter */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      Pinned dock apps
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Choose up to {MAX_PINNED_MODULES} apps to show in your
                      left dock. Hidden apps stay in Apps.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={resetDefaults}
                    className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                    <span>Reset defaults</span>
                  </Button>
                </div>

                {/* Capacity Meter */}
                <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                  <span className="font-medium tabular-nums">
                    {pinnedModules.length} of {MAX_PINNED_MODULES} pinned
                  </span>
                  <div
                    aria-hidden="true"
                    data-pin-capacity-meter="true"
                    className="flex items-center gap-1"
                  >
                    {Array.from({ length: MAX_PINNED_MODULES }).map(
                      (_, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            "h-1.5 w-5 rounded-full transition-colors duration-fast",
                            idx < pinnedModules.length
                              ? "bg-primary"
                              : "bg-muted",
                          )}
                        />
                      ),
                    )}
                  </div>
                </div>

                {/* Realtime Drag-and-Drop Pinned List */}
                <SortableList
                  items={pinnedDefs}
                  className="gap-0.5"
                  onReorder={(nextItems) => {
                    setPinnedModules(nextItems.map((m) => m.id));
                  }}
                  renderOverlay={(mod) => (
                    <div className="flex h-11 items-center gap-2.5 px-2.5">
                      <GripVerticalIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-primary"
                      />
                      <span
                        aria-hidden="true"
                        className="flex size-5 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
                      >
                        <CheckIcon className="size-3.5" />
                      </span>
                      <ModuleBadgeIcon
                        module={mod.id}
                        variant="medallion"
                        surface="none"
                        size="sm"
                      />
                      <span className="truncate text-sm font-medium text-foreground">
                        {mod.title}
                      </span>
                    </div>
                  )}
                  renderItem={(
                    mod,
                    { attributes, listeners, setActivatorNodeRef, index },
                  ) => (
                    <div
                      data-customize-module-row={mod.id}
                      className="group flex h-11 items-center justify-between gap-2 rounded-xl px-2.5 transition-colors duration-fast hover:bg-surface-hover/70"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Button
                          ref={setActivatorNodeRef}
                          type="button"
                          variant="tertiary"
                          size="icon"
                          aria-label={`Drag to reorder ${mod.title}`}
                          {...(attributes as React.ButtonHTMLAttributes<HTMLButtonElement>)}
                          {...(listeners as React.ButtonHTMLAttributes<HTMLButtonElement>)}
                          className="size-6 shrink-0 cursor-grab rounded-md p-0 text-muted-foreground/70 transition-colors hover:bg-surface-secondary hover:text-foreground active:cursor-grabbing"
                        >
                          <GripVerticalIcon
                            aria-hidden="true"
                            className="size-4"
                          />
                        </Button>

                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          role="checkbox"
                          aria-checked="true"
                          aria-label={`Unpin ${mod.title}`}
                          data-customize-pin-toggle={mod.id}
                          onClick={() => togglePinnedModule(mod.id)}
                          className="size-5 shrink-0 rounded-md bg-primary p-0 text-primary-foreground transition-colors hover:bg-primary/90 hover:text-primary-foreground"
                        >
                          <CheckIcon className="size-3.5" aria-hidden="true" />
                        </Button>

                        <ModuleBadgeIcon
                          module={mod.id}
                          variant="medallion"
                          surface="none"
                          size="sm"
                        />

                        <span className="truncate text-sm font-medium text-foreground">
                          {mod.title}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                variant="tertiary"
                                size="icon"
                                disabled={index <= 0}
                                aria-label={`Move ${mod.title} up`}
                                onClick={() => movePinned(mod.id, -1)}
                                className="size-7 rounded-lg"
                              >
                                <ArrowUpIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                            }
                          />
                          <TooltipPopup>Move up</TooltipPopup>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                variant="tertiary"
                                size="icon"
                                disabled={index >= pinnedDefs.length - 1}
                                aria-label={`Move ${mod.title} down`}
                                onClick={() => movePinned(mod.id, 1)}
                                className="size-7 rounded-lg"
                              >
                                <ArrowDownIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                            }
                          />
                          <TooltipPopup>Move down</TooltipPopup>
                        </Tooltip>
                      </div>
                    </div>
                  )}
                />

                {/* Unpinned Apps Section */}
                {unpinnedDefs.length > 0 && (
                  <div className="mt-2 border-t border-border/70 pt-3">
                    <div className="mb-1.5 flex items-center justify-between px-2.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        More apps
                      </span>
                      {atPinLimit && (
                        <span className="text-xs text-muted-foreground">
                          Unpin an app above to add another
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {unpinnedDefs.map((mod) => (
                        <Button
                          key={mod.id}
                          type="button"
                          variant="tertiary"
                          aria-disabled={atPinLimit}
                          role="checkbox"
                          aria-checked="false"
                          data-customize-module-row={mod.id}
                          data-customize-pin-toggle={mod.id}
                          onClick={() => {
                            if (atPinLimit) return;
                            togglePinnedModule(mod.id);
                          }}
                          className={cn(
                            "h-10 w-full justify-start gap-2.5 rounded-xl bg-transparent px-2.5 text-left font-normal transition-colors duration-fast [&>span]:justify-start [&>span]:gap-2.5",
                            atPinLimit
                              ? "cursor-not-allowed opacity-55 hover:bg-transparent"
                              : "hover:bg-surface-hover/70",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="size-6 shrink-0"
                          />
                          <span
                            aria-hidden="true"
                            className="flex size-5 shrink-0 items-center justify-center rounded-md border border-border-strong bg-surface"
                          />
                          <ModuleBadgeIcon
                            module={mod.id}
                            variant="medallion"
                            surface="none"
                            size="sm"
                          />
                          <span className="truncate text-sm font-medium text-foreground">
                            {mod.title}
                          </span>
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Bookmarks
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Saved shortcuts appear in the Bookmarks menu in your top
                    bar.
                  </p>
                </div>

                {visibleFavorites.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl bg-surface-secondary/50 px-6 py-10 text-center">
                    <BookmarkIcon
                      className="size-5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-foreground">
                      No custom bookmarks yet
                    </p>
                    <p className="max-w-xs text-xs text-muted-foreground">
                      Star any report or register page from its sidebar to keep
                      it one click away.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {visibleFavorites.map((fav) => (
                      <div
                        key={fav.targetKey}
                        className="flex h-10 items-center gap-2.5 rounded-xl px-2.5 text-sm font-medium text-foreground"
                      >
                        <StarFilledIcon
                          className="size-3.5 shrink-0 text-warning"
                          aria-hidden="true"
                        />
                        <span className="truncate">{fav.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {setStarredManagerOpen && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      setStarredManagerOpen(true);
                    }}
                    className="w-fit gap-1.5"
                  >
                    <span>Open bookmarks manager</span>
                    <ArrowRightIcon
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <DialogFooter className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-border px-6 py-3.5">
          <span className="text-xs text-muted-foreground">
            {activeTab === "navigation"
              ? "Drag pinned rows to reorder in real time"
              : "Changes save automatically"}
          </span>
          <Button
            type="button"
            variant="primary"
            size="sm"
            shape="pill"
            onClick={() => onOpenChange(false)}
          >
            Save and close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
