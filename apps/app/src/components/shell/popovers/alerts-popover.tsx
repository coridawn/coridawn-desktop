"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { NotificationRow } from "@indisoftpro/services/automation";
import {
  getAutomationOverviewAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/(shell)/automation/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  BellIcon,
  CheckCircle2Icon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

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

export function AlertsPopover({
  side = "right",
  triggerClassName,
}: {
  side?: "right" | "top" | "bottom";
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [notifications, setNotifications] = React.useState<NotificationRow[]>(
    [],
  );
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [isPending, startTransition] = React.useTransition();

  const loadAlerts = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAutomationOverviewAction();
      if (res.ok) {
        setNotifications(res.data.notifications);
        setUnreadCount(res.data.unread);
      }
    } catch {
      // Keep existing state on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  React.useEffect(() => {
    if (open) loadAlerts();
  }, [open, loadAlerts]);

  const visible = React.useMemo(
    () =>
      unreadOnly ? notifications.filter((n) => !n.readAt) : notifications,
    [notifications, unreadOnly],
  );

  const handleMarkAllRead = () => {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      if (res.ok) {
        const now = new Date().toISOString();
        setNotifications((prev) =>
          prev.map((n) => (n.readAt ? n : { ...n, readAt: now })),
        );
        setUnreadCount(0);
        router.refresh();
      }
    });
  };

  const handleRowClick = (notice: NotificationRow) => {
    if (!notice.readAt) {
      startTransition(async () => {
        await markNotificationReadAction(notice.id);
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notice.id
              ? { ...n, readAt: new Date().toISOString() }
              : n,
          ),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      });
    }
    setOpen(false);
    if (notice.link) {
      router.push(notice.link);
    } else {
      router.push("/notifications");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              unreadCount > 0
                ? `Alerts (${unreadCount} unread)`
                : "Alerts"
            }
            className={cn(
              "relative size-9 rounded-[var(--nav-radius)] text-[var(--shell-text)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-[var(--shell-hover-text)] focus-visible:ring-2 focus-visible:ring-white/40",
              triggerClassName,
            )}
          />
        }
      >
        <BellIcon className="size-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-4 text-white tabular-nums"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent
        align="end"
        side={side}
        sideOffset={8}
        className="w-96 max-w-[calc(100vw-16px)] rounded-2xl border border-border bg-surface p-0 text-foreground shadow-dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-sm font-semibold text-foreground">Alerts</span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={unreadOnly ? "secondary" : "ghost"}
              size="icon-xs"
              aria-label={unreadOnly ? "Show all alerts" : "Show unread only"}
              title={unreadOnly ? "Showing unread only" : "Filter unread"}
              onClick={() => setUnreadOnly((v) => !v)}
            >
              <SlidersIcon className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={isPending || unreadCount === 0}
              onClick={handleMarkAllRead}
              className="gap-1.5 text-xs font-medium"
            >
              <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
              Mark all as read
            </Button>
          </div>
        </div>

        {/* List */}
        <div className="max-h-80 overflow-y-auto divide-y divide-border/70">
          {loading && notifications.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              Loading alerts…
            </div>
          ) : visible.length > 0 ? (
            visible.slice(0, 12).map((notice) => (
              <Button
                key={notice.id}
                type="button"
                variant="ghost"
                onClick={() => handleRowClick(notice)}
                className="flex h-auto w-full items-start justify-start gap-2.5 rounded-none px-4 py-3 text-left font-normal transition-colors duration-[var(--motion-fast)] hover:bg-muted/50 focus-visible:bg-muted/60"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    notice.readAt ? "bg-transparent" : "bg-blue-700",
                  )}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    System · {formatRelativeTime(notice.createdAt)}
                  </span>
                  <span className="text-sm font-semibold text-foreground">
                    {notice.title}
                  </span>
                  {notice.body && (
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {notice.body}
                    </span>
                  )}
                </div>
              </Button>
            ))
          ) : null}
        </div>

        {/* Empty / Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="font-medium">
            {visible.length === 0 ? "No more alerts" : "End of recent alerts"}
          </span>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="font-medium text-primary hover:underline"
          >
            View all notices
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
