"use client";

import * as React from "react";
import Link from "next/link";
import { useCompanyHref } from "@/lib/company-urls";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  BookmarkIcon,
  PlusIcon,
  StarFilledIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { DEFAULT_BOOKMARKS } from "@/config/app-modules";
import type { NavIconName } from "@/config/nav-manifest";
import { getNavIcon } from "../nav-icons";
import { useOptionalFavorites } from "../favorites-context";
import { useOptionalShell } from "../shell-context";

const LOCAL_BOOKMARKS_KEY = "coridawn_bookmarks_v1";

interface LocalBookmarkItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconName;
}

function readStoredBookmarks(): LocalBookmarkItem[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOKMARKS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((x): x is LocalBookmarkItem =>
      Boolean(
        x &&
        typeof x.id === "string" &&
        typeof x.label === "string" &&
        typeof x.href === "string",
      ),
    );
  } catch {
    return null;
  }
}

function writeStoredBookmarks(items: LocalBookmarkItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_BOOKMARKS_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota/storage errors
  }
}

export function BookmarksPopover({
  isRail = true,
  mode,
  onSelect,
}: {
  isRail?: boolean;
  mode?: "rail" | "topbar" | "expanded";
  onSelect?: () => void;
}): React.ReactElement {
  const resolvedMode = mode ?? (isRail ? "rail" : "expanded");
  const [open, setOpen] = React.useState(false);
  const hrefFor = useCompanyHref();
  const shell = useOptionalShell();
  const favorites = useOptionalFavorites();
  const visibleFavorites = React.useMemo(
    () => favorites?.visibleFavorites ?? [],
    [favorites?.visibleFavorites],
  );
  const currentPageCandidate = favorites?.currentPageCandidate ?? null;
  const isStarred = favorites?.isStarred ?? (() => false);
  const toggleStar = favorites?.toggleStar;
  const removeStar = favorites?.removeStar;
  const setStarredManagerOpen = favorites?.setStarredManagerOpen;

  // Initialize with DEFAULT_BOOKMARKS identically on SSR + first CSR render, then hydrate localStorage
  const [localBookmarks, setLocalBookmarks] = React.useState<
    LocalBookmarkItem[]
  >(() =>
    DEFAULT_BOOKMARKS.map((item) => ({
      id: item.id,
      label: item.label,
      href: item.href,
      icon: item.icon,
    })),
  );
  const [hydratedLocal, setHydratedLocal] = React.useState(false);

  React.useEffect(() => {
    const stored = readStoredBookmarks();
    if (stored) {
      setLocalBookmarks(stored);
    }
    setHydratedLocal(true);
  }, []);

  const hasDbFavorites = visibleFavorites.length > 0;

  const displayItems = React.useMemo(() => {
    if (hasDbFavorites) {
      return visibleFavorites.map((fav) => ({
        key: fav.targetKey,
        label: fav.label,
        href: fav.href,
        icon: fav.icon,
        source: "db" as const,
      }));
    }
    return localBookmarks.map((b) => ({
      key: b.id,
      label: b.label,
      href: b.href,
      icon: b.icon,
      source: "local" as const,
    }));
  }, [hasDbFavorites, localBookmarks, visibleFavorites]);

  const currentAlreadyBookmarked = Boolean(
    currentPageCandidate &&
    (isStarred(currentPageCandidate.targetKey) ||
      (!hasDbFavorites &&
        localBookmarks.some((b) => b.href === currentPageCandidate.href))),
  );

  const handleQuickBookmarkCurrent = async () => {
    if (!currentPageCandidate) return;
    if (!currentAlreadyBookmarked) {
      if (!hasDbFavorites) {
        const next: LocalBookmarkItem[] = [
          ...localBookmarks,
          {
            id: currentPageCandidate.targetKey,
            label: currentPageCandidate.label,
            href: currentPageCandidate.href,
            icon: currentPageCandidate.icon,
          },
        ];
        setLocalBookmarks(next);
        if (hydratedLocal) writeStoredBookmarks(next);
      }
      if (toggleStar) {
        try {
          await toggleStar({
            targetKey: currentPageCandidate.targetKey,
            label: currentPageCandidate.label,
            href: currentPageCandidate.href,
            icon: currentPageCandidate.icon,
            parentLabel: currentPageCandidate.parentLabel,
          });
        } catch {
          // Local fallback already applied
        }
      }
    }
  };

  const handleRemoveItem = async (item: {
    key: string;
    source: "db" | "local";
  }) => {
    if (item.source === "db" && removeStar) {
      try {
        await removeStar(item.key);
      } catch {
        // ignore unauthenticated dev errors
      }
      return;
    }
    const next = localBookmarks.filter((b) => b.id !== item.key);
    setLocalBookmarks(next);
    if (hydratedLocal) writeStoredBookmarks(next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {resolvedMode === "topbar" ? (
        <Tooltip disabled={open}>
          <PopoverTrigger
            render={
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label="Bookmarks"
                    data-bookmarks-trigger="topbar"
                    className={cn(
                      "size-8 shrink-0 rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground",
                      open && "bg-surface-hover text-foreground",
                    )}
                  />
                }
              />
            }
          >
            <BookmarkIcon className="size-4 shrink-0" aria-hidden="true" />
          </PopoverTrigger>
          <TooltipPopup side="bottom" sideOffset={6}>
            Bookmarks
          </TooltipPopup>
        </Tooltip>
      ) : resolvedMode === "rail" ? (
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              aria-label="Bookmarks"
              data-bookmarks-trigger="rail"
              className={cn(
                "group mx-auto h-auto w-rail-item rounded-xl px-0.5 py-1 text-center transition-colors duration-fast hover:bg-transparent [&>span]:flex-col [&>span]:gap-1",
                open
                  ? "text-foreground"
                  : "text-shell-text hover:text-chrome-fg",
              )}
            />
          }
        >
          <span
            data-rail-icon-slot="true"
            className={cn(
              "flex size-9 items-center justify-center rounded-rail-tile transition-colors duration-fast",
              open
                ? "bg-primary/12 text-primary"
                : "bg-transparent text-shell-text group-hover:bg-shell-nav-hover-bg group-hover:text-chrome-fg",
            )}
          >
            <BookmarkIcon className="size-4.5 shrink-0" aria-hidden="true" />
          </span>
          <span className="max-w-full whitespace-nowrap text-rail-label font-medium">
            Bookmarks
          </span>
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              data-bookmarks-trigger="expanded"
              className="h-9 w-full justify-start gap-2.5 rounded-xl px-2.5 text-sm font-medium [&>span]:w-full [&>span]:justify-start [&>span]:gap-2.5"
            />
          }
        >
          <BookmarkIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>Bookmarks</span>
        </PopoverTrigger>
      )}

      <PopoverContent
        side={resolvedMode === "rail" ? "right" : "bottom"}
        align={resolvedMode === "topbar" ? "end" : "start"}
        sideOffset={resolvedMode === "rail" ? 10 : 8}
        collisionPadding={16}
        className="w-80 max-w-popover-mobile overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              Bookmarks
            </span>
            {displayItems.length > 0 && (
              <span className="rounded-md bg-surface-secondary px-1.5 py-0.5 text-rail-label font-medium text-muted-foreground tabular-nums">
                {displayItems.length}
              </span>
            )}
          </div>
          {currentPageCandidate && !currentAlreadyBookmarked && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => void handleQuickBookmarkCurrent()}
              className="-mr-1 h-7 gap-1 px-2 text-xs font-medium text-primary hover:bg-primary-subtle hover:text-primary"
            >
              <PlusIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Add page</span>
            </Button>
          )}
        </div>

        {/* Scrollable list */}
        <div className="max-h-80 overflow-y-auto p-1.5">
          {displayItems.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
              <BookmarkIcon
                className="size-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                No bookmarks yet
              </p>
              <p className="text-xs text-muted-foreground">
                Star any page from its sidebar or header for quick access.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {displayItems.map((item) => {
                const Icon = getNavIcon(item.icon);
                return (
                  <div
                    key={item.key}
                    className="group flex h-9 shrink-0 items-center justify-between gap-1 rounded-lg px-2.5 text-sm font-medium text-foreground transition-colors duration-fast hover:bg-muted/60"
                  >
                    <Link
                      href={hrefFor(item.href)}
                      onClick={() => {
                        setOpen(false);
                        onSelect?.();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
                    >
                      <Icon
                        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                        aria-hidden={true}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            variant="tertiary"
                            size="icon"
                            aria-label={`Remove ${item.label} bookmark`}
                            onClick={() =>
                              void handleRemoveItem({
                                key: item.key,
                                source: item.source,
                              })
                            }
                            className="size-6 shrink-0 rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-surface hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
                          >
                            <XIcon className="size-3.5" aria-hidden="true" />
                          </Button>
                        }
                      />
                      <TooltipPopup side="left">Remove bookmark</TooltipPopup>
                    </Tooltip>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium">
            <StarFilledIcon
              className="size-3.5 text-warning"
              aria-hidden="true"
            />
            <span>
              {displayItems.length === 0
                ? "Quick access"
                : `${displayItems.length} saved shortcut${displayItems.length === 1 ? "" : "s"}`}
            </span>
          </span>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => {
              setOpen(false);
              if (hasDbFavorites && setStarredManagerOpen) {
                setStarredManagerOpen(true);
              } else if (shell) {
                shell.setCustomizeOpen(true);
              } else {
                setStarredManagerOpen?.(true);
              }
            }}
            className="h-auto gap-1 px-1 py-0.5 text-xs font-medium text-primary hover:bg-transparent hover:underline"
          >
            <span>Manage</span>
            <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
