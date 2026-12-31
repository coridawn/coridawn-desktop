"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCounts,
  type NotificationFeedItem,
} from "@coridawn/services/notifications/types";
import {
  archiveNotificationAction,
  getNotificationsFeedAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  resolveNotificationApprovalAction,
} from "@/app/(shell)/automation/actions";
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
import {
  BellIcon,
  CancelCircleIcon,
  InfoIcon,
  RefreshCwIcon,
  TickIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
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
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { cn } from "@coridawn/ui/lib/utils";

type PopoverTab = "all" | "unread" | "approvals";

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

export function AlertsPopover({
  side = "right",
  triggerClassName,
}: {
  side?: "right" | "top" | "bottom";
  triggerClassName?: string;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState<PopoverTab>("all");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<NotificationFeedItem[]>([]);
  const [counts, setCounts] = React.useState<NotificationCounts>({
    unread: 0,
    pendingApprovals: 0,
    total: 0,
  });
  const [canWrite, setCanWrite] = React.useState(true);
  const [isActing, setIsActing] = React.useState(false);

  const loadAlerts = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNotificationsFeedAction({
        filter: "all",
        limit: 40,
      });
      if (res.ok) {
        setItems(res.data.items);
        setCounts(res.data.counts);
        setCanWrite(res.data.canWrite);
        publishNotificationPayload({
          items: res.data.items,
          counts: res.data.counts,
        });
      } else {
        setError(res.error);
      }
    } catch {
      setError("Could not refresh alerts.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open) void loadAlerts();
  }, [open, loadAlerts]);

  // Shared SSE subscription across mounted popover triggers (prevents duplicate sockets)
  React.useEffect(() => {
    const unsubscribe = subscribeNotificationsStream((payload) => {
      if (payload.counts) setCounts(payload.counts);
      if (Array.isArray(payload.items)) setItems(payload.items);
      setError(null);
    });
    return unsubscribe;
  }, []);

  const visible = React.useMemo(() => {
    if (tab === "unread") {
      return items.filter((n) => !n.readAt);
    }
    if (tab === "approvals") {
      return items.filter(
        (n) => n.actionType === "po_approval" && !n.actionResolvedAt,
      );
    }
    return items;
  }, [items, tab]);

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
        router.refresh();
      }
    } finally {
      setIsActing(false);
    }
  };

  const handleOpenLink = (notice: NotificationFeedItem) => {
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
    setOpen(false);
    router.push(hrefFor(notice.link ?? "/notifications"));
  };

  const handleArchive = async (noticeId: string) => {
    setIsActing(true);
    try {
      const res = await archiveNotificationAction(noticeId);
      if (res.ok) {
        setItems((prev) => prev.filter((n) => n.id !== noticeId));
        await loadAlerts();
      }
    } finally {
      setIsActing(false);
    }
  };

  const handleResolvePo = async (
    notice: NotificationFeedItem,
    action: "approve" | "return",
  ) => {
    setIsActing(true);
    try {
      const res = await resolveNotificationApprovalAction({
        notificationId: notice.id,
        action,
        comment:
          action === "return"
            ? "Returned from quick alerts popover."
            : "Approved from quick alerts popover.",
      });
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Approval failed",
          description: res.error,
        });
        return;
      }
      toastManager.add({
        type: res.data.resolution === "approved" ? "success" : "warning",
        title:
          res.data.resolution === "approved"
            ? `PO ${res.data.poNumber} approved`
            : `PO ${res.data.poNumber} returned`,
        description: `Purchase order status is now ${res.data.poStatus.replace("_", " ")}.`,
      });
      await loadAlerts();
      router.refresh();
    } catch {
      toastManager.add({
        type: "error",
        title: "Approval failed",
        description: "Request could not be completed. Please retry.",
      });
    } finally {
      setIsActing(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip disabled={open}>
        <PopoverTrigger
          render={
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  aria-label={
                    counts.unread > 0
                      ? `Alerts (${counts.unread} unread)`
                      : "Alerts"
                  }
                  className={cn(
                    "relative h-7.5 w-8 rounded-nav text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-shell-text-hover",
                    triggerClassName,
                  )}
                />
              }
            />
          }
        >
          <BellIcon aria-hidden="true" />
          {counts.unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 flex size-3.5 aspect-square items-center justify-center rounded-full bg-product-activity-light text-3xs font-semibold leading-none text-tooltip-foreground tabular-nums"
            >
              {counts.unread > 99 ? "99+" : counts.unread}
            </span>
          )}
        </PopoverTrigger>
        <TooltipPopup side="bottom" sideOffset={6}>
          {counts.unread > 0
            ? `Alerts (${counts.unread} unread)`
            : "Alerts & approvals"}
        </TooltipPopup>
      </Tooltip>

      <PopoverContent
        align="end"
        side={side}
        sideOffset={8}
        className="w-95 max-w-popover-mobile rounded-2xl bg-surface p-0 text-foreground shadow-dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              Alerts
            </span>
            {counts.pendingApprovals > 0 && (
              <Badge variant="warning-light">
                {counts.pendingApprovals} pending
              </Badge>
            )}
          </div>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            disabled={isActing || counts.unread === 0}
            onClick={() => void handleMarkAllRead()}
            className="-mr-1"
          >
            <TickIcon aria-hidden="true" />
            Mark all as read
          </Button>
        </div>

        {/* Filter tabs */}
        <div
          className="flex items-center gap-1 border-b border-border/70 px-3 py-1.5"
          role="tablist"
          aria-label="Filter notifications"
        >
          {(
            [
              { id: "all", label: "All" },
              {
                id: "unread",
                label:
                  counts.unread > 0 ? `Unread (${counts.unread})` : "Unread",
              },
              {
                id: "approvals",
                label:
                  counts.pendingApprovals > 0
                    ? `Approvals (${counts.pendingApprovals})`
                    : "Approvals",
              },
            ] as const
          ).map((entry) => (
            <Button
              key={entry.id}
              type="button"
              size="sm"
              variant={tab === entry.id ? "primary" : "tertiary"}
              aria-pressed={tab === entry.id}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </Button>
          ))}
        </div>

        {/* Error state */}
        {error && (
          <div className="border-b border-border/70 p-3">
            <Alert variant="error">
              <AlertDescription>{error}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void loadAlerts()}
                >
                  <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                  Retry
                </Button>
              </AlertAction>
            </Alert>
          </div>
        )}

        {/* List */}
        <div className="max-h-80 overflow-y-auto divide-y divide-border/70">
          {loading && items.length === 0 ? (
            <div className="flex flex-col gap-3 p-3">
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          ) : visible.length > 0 ? (
            visible.slice(0, 12).map((notice) => {
              const isActionablePo =
                notice.actionType === "po_approval" && !notice.actionResolvedAt;
              return (
                <div
                  key={notice.id}
                  className="flex flex-col gap-2 px-3 py-2.5 transition-colors hover:bg-muted/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Button
                      type="button"
                      variant="tertiary"
                      onClick={() => handleOpenLink(notice)}
                      className="flex h-auto! max-h-auto! min-w-0 flex-1 items-start justify-start p-0 rounded-none text-left font-normal whitespace-normal hover:bg-transparent"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2 mr-1 shrink-0 rounded-full",
                          notice.readAt
                            ? "bg-transparent"
                            : severityDotClass(notice.severity),
                        )}
                      />
                      <span className="flex h-full min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span>
                            {NOTIFICATION_CATEGORY_LABELS[notice.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(notice.createdAt)}</span>
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                          {notice.title}
                        </span>
                        {notice.body && (
                          <span className="line-clamp-2 text-xs text-muted-foreground">
                            {notice.body}
                          </span>
                        )}
                      </span>
                    </Button>

                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            disabled={isActing}
                            aria-label={`Archive ${notice.title}`}
                            onClick={() => void handleArchive(notice.id)}
                          >
                            <XIcon
                              className="size-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Button>
                        }
                      />
                      <TooltipPopup side="left">Archive alert</TooltipPopup>
                    </Tooltip>
                  </div>

                  {isActionablePo && canWrite && (
                    <div className="flex items-center gap-1.5 pl-4">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={isActing}
                        onClick={() => void handleResolvePo(notice, "approve")}
                      >
                        <TickIcon className="size-3.5" aria-hidden="true" />
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isActing}
                        onClick={() => void handleResolvePo(notice, "return")}
                      >
                        <CancelCircleIcon
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        Return
                      </Button>
                    </div>
                  )}

                  {notice.actionResolvedAt && notice.actionResolution && (
                    <div className="pl-4">
                      <Badge
                        variant={
                          notice.actionResolution === "approved"
                            ? "success-light"
                            : "secondary"
                        }
                      >
                        {notice.actionResolution === "approved"
                          ? "Approved"
                          : "Returned"}
                      </Badge>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
              <InfoIcon
                className="size-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                No {tab === "all" ? "" : `${tab} `}alerts
              </p>
              <p className="text-xs text-muted-foreground">
                Approvals, GST reminders, and billing updates appear here live.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="font-medium">
            {visible.length === 0
              ? "All caught up"
              : `${visible.length} active alert${visible.length === 1 ? "" : "s"}`}
          </span>
          <Link
            href={hrefFor("/notifications")}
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
