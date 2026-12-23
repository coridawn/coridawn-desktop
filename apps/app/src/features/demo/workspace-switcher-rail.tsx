"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  AlertTriangleIcon,
  BuildingIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  buildSwitcherRailState,
  getWorkspaceByShortcutDigit,
} from "./catalog";
import type { DemoWorkspaceItem } from "./types";

export interface WorkspaceSwitcherRailProps {
  workspaces: ReadonlyArray<DemoWorkspaceItem>;
  activeCompanyId?: string | null;
  onSelectWorkspace: (workspace: DemoWorkspaceItem) => void;
  onRetry?: () => void;
  onCreateWorkspace?: () => void;
  isLoading?: boolean;
  error?: string | null;
}

/**
 * Discord-style vertical company switcher rail for instant switching between
 * the 3 sandboxed Indian demo companies (keyboard shortcuts: 1, 2, 3).
 */
export function WorkspaceSwitcherRail({
  workspaces,
  activeCompanyId,
  onSelectWorkspace,
  onRetry,
  onCreateWorkspace,
  isLoading = false,
  error = null,
}: WorkspaceSwitcherRailProps) {
  const items = React.useMemo(
    () => buildSwitcherRailState(workspaces, activeCompanyId),
    [workspaces, activeCompanyId],
  );

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const match = getWorkspaceByShortcutDigit(items, event.key);
      if (match && !match.isActive) {
        event.preventDefault();
        onSelectWorkspace(match);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [items, onSelectWorkspace]);

  return (
    <aside
      aria-label="Workspace switcher"
      data-demo-workspace-rail=""
      className="flex w-16 shrink-0 flex-col items-center gap-3 border-r border-border bg-muted/40 py-3"
    >
      {isLoading && (
        <div
          className="flex flex-col items-center gap-3"
          aria-label="Loading workspaces"
        >
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="size-10 rounded-full" />
        </div>
      )}

      {!isLoading && error && (
        <div className="flex flex-col items-center gap-2 px-1 text-center">
          <AlertTriangleIcon
            className="size-4 text-destructive"
            aria-hidden="true"
          />
          <span className="text-xs text-destructive">Failed</span>
          {onRetry && (
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Retry loading workspaces"
              onClick={onRetry}
            >
              <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      {!isLoading && !error && items.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-1 text-center">
          <BuildingIcon
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          {onCreateWorkspace && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onCreateWorkspace}
              aria-label="Load demo workspaces"
            >
              Load
            </Button>
          )}
        </div>
      )}

      {!isLoading &&
        !error &&
        items.map((workspace) => {
          const isActive = Boolean(workspace.isActive);
          return (
            <Tooltip key={workspace.companyId}>
              <TooltipTrigger
                render={
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className={`absolute -left-2 w-1 rounded-full bg-primary transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                        isActive ? "h-6 opacity-100" : "h-2 opacity-0"
                      }`}
                    />
                    <Button
                      type="button"
                      variant={isActive ? "primary" : "secondary"}
                      size="icon"
                      aria-label={`Switch to ${workspace.legalName}`}
                      aria-pressed={isActive}
                      data-workspace-slug={workspace.slug}
                      data-active={isActive ? "true" : "false"}
                      onClick={() => onSelectWorkspace(workspace)}
                      className="size-10 rounded-full font-semibold transition-colors"
                    >
                      <span className="text-xs font-semibold tabular-nums">
                        {workspace.monogram}
                      </span>
                    </Button>
                    {workspace.unreadDraftCount > 0 && (
                      <Badge
                        variant="warning-light"
                        className="pointer-events-none absolute -top-1 -right-1"
                        aria-label={`${workspace.unreadDraftCount} drafts awaiting review`}
                      >
                        {workspace.unreadDraftCount}
                      </Badge>
                    )}
                  </div>
                }
              />
              <TooltipContent side="right" sideOffset={8}>
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    {workspace.legalName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {workspace.archetypeLabel} · Press {workspace.shortcutDigit}
                  </span>
                </div>
              </TooltipContent>
            </Tooltip>
          );
        })}
    </aside>
  );
}
