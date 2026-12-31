"use client";

import * as React from "react";
import type { ScoutEffortLevel } from "@coridawn/ai";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EditIcon,
  PlusIcon,
  SearchIcon,
  SlidersIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import { cn } from "@coridawn/ui/lib/utils";
import { isUuidLike, stripUuidsFromText } from "@coridawn/ai";

export interface ScoutHistoryItem {
  id: string;
  title: string;
  scope: "company" | "all";
  updatedAt: string;
}

export function formatThreadTitleForDisplay(rawTitle: string): string {
  const cleaned = stripUuidsFromText(rawTitle).trim();
  if (!cleaned || isUuidLike(cleaned)) return "New conversation";
  return cleaned;
}

export function formatRelativeAge(
  isoDate: string,
  nowMs: number | null,
): string {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return "";
  if (nowMs === null) {
    return new Date(ts).toLocaleDateString("en-IN", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  }
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d`;
  return new Date(ts).toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function groupHistoryItems(items: ScoutHistoryItem[], nowMs: number | null) {
  if (nowMs === null) {
    return items.length > 0 ? [{ key: "recent", label: "RECENT", items }] : [];
  }

  const ref = new Date(nowMs);
  const startOfToday = Date.UTC(
    ref.getUTCFullYear(),
    ref.getUTCMonth(),
    ref.getUTCDate(),
  );
  const thirtyDaysAgo = startOfToday - 30 * 24 * 60 * 60 * 1000;

  const today: ScoutHistoryItem[] = [];
  const last30Days: ScoutHistoryItem[] = [];
  const older: ScoutHistoryItem[] = [];

  for (const item of items) {
    const ts = new Date(item.updatedAt).getTime();
    if (ts >= startOfToday) {
      today.push(item);
    } else if (ts >= thirtyDaysAgo) {
      last30Days.push(item);
    } else {
      older.push(item);
    }
  }

  return [
    { key: "today", label: "TODAY", items: today },
    { key: "last30", label: "LAST 30 DAYS", items: last30Days },
    { key: "older", label: "OLDER", items: older },
  ].filter((g) => g.items.length > 0);
}

const EFFORT_LABELS: Record<ScoutEffortLevel, string> = {
  auto: "Auto",
  fast: "Fast",
  smart: "Smart",
};

export interface ScoutHistorySidebarProps {
  items: ScoutHistoryItem[];
  activeChatId: string | null;
  isStreaming: boolean;
  loading: boolean;
  error: string | null;
  search: string;
  onSearchChange: (val: string) => void;
  renamingId: string | null;
  renameDraft: string;
  onRenameDraftChange: (val: string) => void;
  onStartRename: (item: ScoutHistoryItem) => void;
  onSaveRename: (id: string) => void;
  onCancelRename: () => void;
  onDeleteRequest: (item: ScoutHistoryItem) => void;
  onSelectThread: (id: string) => void;
  onNewChat: () => void;
  onRetryLoad: () => void;
  onOpenMemory: () => void;
  effortLevel: ScoutEffortLevel;
  onCycleEffortLevel: () => void;
  initialNowMs?: number | null;
  className?: string;
}

/**
 * Full-screen collapsible left rail showing TODAY / LAST 30 DAYS / OLDER chats
 * plus Memory and Thinking mode utilities.
 */
export function ScoutHistorySidebar({
  items,
  activeChatId,
  isStreaming,
  loading,
  error,
  search,
  onSearchChange,
  renamingId,
  renameDraft,
  onRenameDraftChange,
  onStartRename,
  onSaveRename,
  onCancelRename,
  onDeleteRequest,
  onSelectThread,
  onNewChat,
  onRetryLoad,
  onOpenMemory,
  effortLevel,
  onCycleEffortLevel,
  initialNowMs = null,
  className,
}: ScoutHistorySidebarProps) {
  const [nowMs, setNowMs] = React.useState<number | null>(() => initialNowMs);
  React.useEffect(() => {
    setNowMs(Date.now());
  }, [items]);

  const [collapsedGroups, setCollapsedGroups] = React.useState<
    Record<string, boolean>
  >({});

  const filtered = React.useMemo(
    () =>
      items.filter((h) =>
        formatThreadTitleForDisplay(h.title)
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      ),
    [items, search],
  );
  const groups = React.useMemo(
    () => groupHistoryItems(filtered, nowMs),
    [filtered, nowMs],
  );

  return (
    <aside
      data-testid="scout-history-sidebar"
      aria-label="Chat history"
      className={cn(
        "flex h-full w-64 shrink-0 flex-col border-e border-border/70 bg-surface-subdued",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 border-b border-border/60 p-3">
        <div className="relative flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search chat history"
            size="sm"
            aria-label="Search chat history"
            className="pl-7"
          />
        </div>
        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label="New chat"
          data-testid="scout-sidebar-new-chat"
          onClick={onNewChat}
          className="size-control-sm shrink-0"
        >
          <PlusIcon aria-hidden="true" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2.5">
        {error ? (
          <Alert variant="error" className="my-2">
            <AlertDescription>{error}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRetryLoad}
              >
                Retry
              </Button>
            </AlertAction>
          </Alert>
        ) : loading ? (
          <div className="flex flex-col gap-2 px-1 py-2">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-4/5" />
            <Skeleton className="h-7 w-full" />
          </div>
        ) : filtered.length === 0 ? (
          <Empty className="px-2 py-8 md:py-10">
            <EmptyHeader>
              <Illustration
                name={
                  search.trim() ? "system-search-empty" : "ai-scout-welcome"
                }
                size="sm"
              />
              <EmptyTitle className="text-sm font-medium">
                {search.trim() ? "No matching chats" : "No chats yet"}
              </EmptyTitle>
              <EmptyDescription className="text-xs">
                {search.trim()
                  ? "Try another search term."
                  : "Start a thread with Scout to analyze your books."}
              </EmptyDescription>
            </EmptyHeader>
            {!search.trim() && (
              <EmptyContent>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={onNewChat}
                >
                  Start a conversation
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);
              return (
                <div key={group.key} className="flex flex-col gap-1">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                    className="h-auto w-fit justify-start gap-1 px-2 py-0.5 text-left text-xs font-medium tracking-wide text-muted-foreground hover:text-foreground"
                  >
                    <span>{group.label}</span>
                    {isCollapsed ? (
                      <ChevronRightIcon className="size-3" aria-hidden="true" />
                    ) : (
                      <ChevronDownIcon className="size-3" aria-hidden="true" />
                    )}
                  </Button>

                  {!isCollapsed && (
                    <div className="flex flex-col gap-0.5">
                      {group.items.map((item) => {
                        const isActive = item.id === activeChatId;
                        const isWorkingHere = isActive && isStreaming;
                        const displayTitle = formatThreadTitleForDisplay(
                          item.title,
                        );
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "group flex items-center justify-between gap-1 rounded-control px-2 py-1.5 text-xs transition-colors",
                              isActive
                                ? "bg-surface-selected font-semibold text-foreground"
                                : "text-muted-foreground hover:bg-surface-secondary hover:text-foreground",
                            )}
                          >
                            {renamingId === item.id ? (
                              <div className="flex flex-1 items-center gap-1">
                                <Input
                                  value={renameDraft}
                                  onChange={(e) =>
                                    onRenameDraftChange(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter")
                                      onSaveRename(item.id);
                                    if (e.key === "Escape") onCancelRename();
                                  }}
                                  size="sm"
                                  className="flex-1"
                                  aria-label="Rename conversation"
                                />
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label="Save title"
                                  onClick={() => onSaveRename(item.id)}
                                  className="size-control-sm"
                                >
                                  <CheckIcon
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </Button>
                              </div>
                            ) : (
                              <>
                                <Button
                                  type="button"
                                  variant="tertiary"
                                  size="sm"
                                  aria-current={isActive ? "page" : undefined}
                                  onClick={() => onSelectThread(item.id)}
                                  className={cn(
                                    "h-auto min-w-0 flex-1 justify-start gap-2 px-0 py-0 text-left",
                                    isActive ? "font-semibold" : "font-medium",
                                  )}
                                >
                                  {isWorkingHere && (
                                    <Spinner
                                      className="size-3 shrink-0 text-ai"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="truncate">
                                    {displayTitle}
                                  </span>
                                </Button>

                                <span className="shrink-0 text-xs tabular-nums text-muted-foreground group-hover:hidden group-focus-within:hidden">
                                  {formatRelativeAge(item.updatedAt, nowMs)}
                                </span>

                                <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="tertiary"
                                    aria-label={`Rename ${displayTitle}`}
                                    onClick={() => onStartRename(item)}
                                    className="size-control-xs"
                                  >
                                    <EditIcon
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="tertiary"
                                    aria-label={`Delete ${displayTitle}`}
                                    onClick={() => onDeleteRequest(item)}
                                    className="size-control-xs"
                                  >
                                    <TrashIcon
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                  </Button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-border/60 p-2">
        <Button
          type="button"
          size="sm"
          variant="tertiary"
          onClick={onOpenMemory}
          className="w-full justify-start gap-2 text-muted-foreground hover:text-foreground"
        >
          <BookOpenIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>AI Memory</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="tertiary"
          onClick={onCycleEffortLevel}
          className="w-full justify-between text-muted-foreground hover:text-foreground"
        >
          <span className="flex items-center gap-2">
            <SlidersIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Thinking Mode</span>
          </span>
          <span className="text-xs font-medium text-foreground">
            {EFFORT_LABELS[effortLevel]}
          </span>
        </Button>
      </div>
    </aside>
  );
}
