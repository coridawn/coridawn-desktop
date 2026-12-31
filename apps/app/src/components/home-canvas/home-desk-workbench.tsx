"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCounts,
  type NotificationFeedItem,
} from "@coridawn/services/notifications/types";
import type { NavIconName } from "@/config/nav-manifest";
import {
  archiveNotificationAction,
  getNotificationsFeedAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/(shell)/automation/actions";
import { useOptionalFavorites } from "@/components/shell/favorites-context";
import { getNavIcon } from "@/components/shell/nav-icons";
import { useCompanyHref } from "@/lib/company-urls";
import {
  publishNotificationPayload,
  subscribeNotificationsStream,
} from "@/lib/notifications-stream";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  ArrowRightIcon,
  BellIcon,
  HistoryIcon,
  RefreshCwIcon,
  TickIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { cn } from "@coridawn/ui/lib/utils";
import { BusinessScoreCard } from "@/modules/work/business-score-card";

export interface HomeDeskWorkbenchProps {
  sectionId?: string;
}

const FALLBACK_QUICK_REOPEN: Array<{
  targetKey: string;
  title: string;
  parentTitle: string;
  href: string;
  icon: NavIconName;
}> = [
  {
    targetKey: "fallback:sales",
    title: "Sales Invoices",
    parentTitle: "Sales",
    href: "/sales/invoices",
    icon: "sales",
  },
  {
    targetKey: "fallback:items",
    title: "Items & Stock",
    parentTitle: "Inventory",
    href: "/items",
    icon: "items",
  },
  {
    targetKey: "fallback:parties",
    title: "Parties",
    parentTitle: "Masters",
    href: "/parties",
    icon: "parties",
  },
  {
    targetKey: "fallback:gst",
    title: "GST Center",
    parentTitle: "Taxes",
    href: "/gst",
    icon: "gst",
  },
  {
    targetKey: "fallback:banking",
    title: "Banking",
    parentTitle: "Cash",
    href: "/banking",
    icon: "banking",
  },
];

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function severityDotClass(severity: NotificationFeedItem["severity"]): string {
  switch (severity) {
    case "error":
      return "bg-destructive";
    case "warning":
      return "bg-warning";
    case "success":
      return "bg-success";
    default:
      return "bg-primary";
  }
}

export function HomeDeskWorkbench({
  sectionId = "home-workbench",
}: HomeDeskWorkbenchProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const fav = useOptionalFavorites();

  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<NotificationFeedItem[]>([]);
  const [counts, setCounts] = React.useState<NotificationCounts>({
    unread: 0,
    pendingApprovals: 0,
    total: 0,
  });
  const [isActing, setIsActing] = React.useState(false);

  const loadNotifications = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNotificationsFeedAction({
        filter: "all",
        limit: 25,
      });
      if (res.ok) {
        setItems(res.data.items);
        setCounts(res.data.counts);
        publishNotificationPayload({
          items: res.data.items,
          counts: res.data.counts,
        });
      } else {
        setError(res.error);
      }
    } catch {
      setError("Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadNotifications();
    const unsubscribe = subscribeNotificationsStream((payload) => {
      if (payload.counts) setCounts(payload.counts);
      if (Array.isArray(payload.items)) setItems(payload.items);
      setError(null);
      setLoading(false);
    });
    return unsubscribe;
  }, [loadNotifications]);

  const visibleItems = React.useMemo(() => {
    if (filter === "unread") return items.filter((n) => !n.readAt);
    return items;
  }, [items, filter]);

  const handleMarkAllRead = async () => {
    setIsActing(true);
    try {
      const res = await markAllNotificationsReadAction();
      if (res.ok) {
        const now = new Date().toISOString();
        setItems((prev) =>
          prev.map((n) => (n.readAt ? n : { ...n, readAt: now })),
        );
        setCounts((c) => ({ ...c, unread: 0 }));
      }
    } finally {
      setIsActing(false);
    }
  };

  const handleOpenNotification = (notice: NotificationFeedItem) => {
    if (!notice.readAt) {
      void markNotificationReadAction(notice.id).then(() => {
        setItems((prev) =>
          prev.map((n) =>
            n.id === notice.id ? { ...n, readAt: new Date().toISOString() } : n,
          ),
        );
        setCounts((c) => ({ ...c, unread: Math.max(0, c.unread - 1) }));
      });
    }
    router.push(hrefFor(notice.link ?? "/notifications"));
  };

  const handleArchive = async (noticeId: string) => {
    setIsActing(true);
    try {
      const res = await archiveNotificationAction(noticeId);
      if (res.ok) {
        setItems((prev) => prev.filter((n) => n.id !== noticeId));
        setCounts((c) => ({
          ...c,
          total: Math.max(0, c.total - 1),
        }));
      }
    } finally {
      setIsActing(false);
    }
  };

  const liveRecents = React.useMemo(
    () =>
      (fav?.recents ?? []).filter(
        (r) => r.href !== "/" && r.href !== "/dashboard",
      ),
    [fav?.recents],
  );
  const usingFallback = liveRecents.length === 0;
  const tabItems = React.useMemo(
    () =>
      usingFallback
        ? FALLBACK_QUICK_REOPEN.map((item) => ({
            ...item,
            subtitle: item.parentTitle,
          }))
        : liveRecents.map((item) => ({
            targetKey: item.targetKey,
            title: item.title,
            href: item.href,
            icon: item.icon,
            subtitle: item.parentTitle ?? "Recently visited",
          })),
    [usingFallback, liveRecents],
  );

  return (
    <section
      id={sectionId}
      aria-label="Notifications, recently closed tabs, and Business Score"
      className="grid w-full grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch"
    >
      {/* LEFT 6 COLS: Vertically grouped Notifications (scroll-y) + Jump back in (scroll-x), height-locked to Business Score on desktop */}
      <div className="relative min-w-0 lg:col-span-6">
        <div
          data-testid="home-activity-dock"
          className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-container lg:absolute lg:inset-0"
        >
          {/* Top section: Fixed-height scrollable Notifications */}
          <div className="flex min-h-0 flex-1 flex-col max-lg:h-72">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subdued px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <BellIcon
                  className="size-4.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <h2 className="truncate text-heading-sm font-semibold text-foreground">
                  Notifications
                </h2>
                {counts.unread > 0 && (
                  <Badge variant="info-light" className="tabular-nums">
                    {counts.unread} unread
                  </Badge>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  aria-pressed={filter === "all"}
                  onClick={() => setFilter("all")}
                  className={cn(
                    "h-7 rounded-full px-2.5 text-xs font-medium",
                    filter === "all"
                      ? "bg-primary-subtle text-primary-subtle-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  All
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  aria-pressed={filter === "unread"}
                  onClick={() => setFilter("unread")}
                  className={cn(
                    "h-7 rounded-full px-2.5 text-xs font-medium",
                    filter === "unread"
                      ? "bg-primary-subtle text-primary-subtle-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  Unread
                </Button>
                {counts.unread > 0 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    disabled={isActing}
                    aria-label="Mark all notifications as read"
                    onClick={() => void handleMarkAllRead()}
                    className="size-7 shrink-0"
                  >
                    <TickIcon className="size-4" aria-hidden="true" />
                  </Button>
                )}
                <Link
                  href={hrefFor("/notifications")}
                  className="ml-1 inline-flex items-center gap-1 text-caption font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground"
                >
                  <span>View all</span>
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {error && (
              <div className="shrink-0 border-b border-border-subdued p-3">
                <Alert variant="error">
                  <AlertDescription>{error}</AlertDescription>
                  <AlertAction>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void loadNotifications()}
                    >
                      <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                  </AlertAction>
                </Alert>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-5">
              {loading && items.length === 0 ? (
                <div className="flex flex-col gap-2.5 py-4" aria-busy="true">
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
              ) : visibleItems.length > 0 ? (
                <div className="divide-y divide-border-subdued">
                  {visibleItems.map((notice) => (
                    <div
                      key={notice.id}
                      className="flex items-start justify-between gap-2 py-3 transition-colors hover:bg-surface-hover/40 -mx-2 px-2 rounded-xl"
                    >
                      <Button
                        type="button"
                        variant="tertiary"
                        onClick={() => handleOpenNotification(notice)}
                        className="h-auto min-w-0 flex-1 justify-start rounded-none p-0 text-left font-normal whitespace-normal hover:bg-transparent [&>span]:flex [&>span]:w-full [&>span]:items-start [&>span]:gap-2.5"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-1.5 size-2 shrink-0 rounded-full",
                            notice.readAt
                              ? "bg-transparent"
                              : severityDotClass(notice.severity),
                          )}
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span>
                              {NOTIFICATION_CATEGORY_LABELS[notice.category]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatRelativeTime(notice.createdAt)}
                            </span>
                          </span>
                          <span className="truncate text-sm font-semibold text-foreground">
                            {notice.title}
                          </span>
                          {notice.body && (
                            <span className="truncate text-xs text-muted-foreground">
                              {notice.body}
                            </span>
                          )}
                        </span>
                      </Button>

                      <Button
                        type="button"
                        size="icon"
                        variant="tertiary"
                        disabled={isActing}
                        aria-label={`Archive ${notice.title}`}
                        onClick={() => void handleArchive(notice.id)}
                        className="size-7 shrink-0"
                      >
                        <XIcon
                          className="size-3.5 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 py-8 text-center">
                  <Illustration name="notifications-clear" size="sm" />
                  <p className="text-sm font-semibold text-foreground">
                    {filter === "unread"
                      ? "No unread notifications"
                      : "All caught up"}
                  </p>
                  <p className="max-w-xs text-xs text-muted-foreground">
                    Approvals, GST reminders, and billing updates appear here
                    live.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Bottom section: Jump back in / Recently closed tabs (strictly horizontal x-axis scroll) */}
          <div className="shrink-0 border-t border-border-subdued bg-surface-subdued/60 px-5 py-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <HistoryIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-foreground">
                  Jump back in
                </span>
                <span className="text-xs text-muted-foreground">
                  · {usingFallback ? "Quick reopen" : "Recently closed"}
                </span>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {tabItems.length} tabs
              </span>
            </div>

            <div
              data-home-jump-back="true"
              className="flex flex-nowrap items-stretch gap-2 overflow-x-auto overflow-y-hidden pb-1"
            >
              {tabItems.map((item) => {
                const Icon = getNavIcon(item.icon);
                return (
                  <Link
                    key={item.targetKey}
                    href={hrefFor(item.href)}
                    className="group flex shrink-0 items-center gap-2.5 rounded-xl bg-card px-3 py-2 shadow-100 transition-colors hover:bg-surface-hover focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-secondary/80 text-muted-foreground transition-colors group-hover:text-primary">
                      <Icon className="size-4 shrink-0" aria-hidden={true} />
                    </span>
                    <span className="flex flex-col whitespace-nowrap">
                      <span className="text-xs font-semibold leading-snug text-foreground">
                        {item.title}
                      </span>
                      <span className="text-xs leading-snug text-muted-foreground">
                        {item.subtitle}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT 6 COLS: Business Score (dictates row height on desktop) */}
      <div className="min-w-0 lg:col-span-6">
        <BusinessScoreCard compact />
      </div>
    </section>
  );
}
