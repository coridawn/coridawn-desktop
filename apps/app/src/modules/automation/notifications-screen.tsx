"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_LABELS,
  type EmailDeliveryMode,
  type NotificationCategory,
  type NotificationCounts,
  type NotificationFeedItem,
  type NotificationFilter,
  type NotificationPreferenceItem,
} from "@coridawn/services/notifications/types";
import {
  archiveNotificationAction,
  getNotificationsFeedAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  resolveNotificationApprovalAction,
  updateNotificationPreferenceAction,
} from "@/app/(shell)/automation/actions";
import { useCompanyHref } from "@/lib/company-urls";
import {
  publishNotificationPayload,
  subscribeNotificationsStream,
} from "@/lib/notifications-stream";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  BellIcon,
  CancelCircleIcon,
  InfoIcon,
  RefreshCwIcon,
  SlidersIcon,
  TickIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { cn } from "@coridawn/ui/lib/utils";

function formatNoticeTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dayBucket(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const today = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, today)) return "Today";
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";
  return "Earlier";
}

function severityBadgeVariant(
  severity: NotificationFeedItem["severity"],
): "destructive-light" | "warning-light" | "success-light" | "info-light" {
  switch (severity) {
    case "error":
      return "destructive-light";
    case "warning":
      return "warning-light";
    case "success":
      return "success-light";
    default:
      return "info-light";
  }
}

export function NotificationsScreen({
  initialItems,
  initialCounts,
  initialPreferences,
  canWrite,
}: {
  initialItems: NotificationFeedItem[];
  initialCounts: NotificationCounts;
  initialPreferences: NotificationPreferenceItem[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [filter, setFilter] = React.useState<NotificationFilter>("all");
  const [category, setCategory] = React.useState<NotificationCategory | "all">(
    "all",
  );
  const [items, setItems] =
    React.useState<NotificationFeedItem[]>(initialItems);
  const [counts, setCounts] = React.useState<NotificationCounts>(initialCounts);
  const [preferences, setPreferences] =
    React.useState<NotificationPreferenceItem[]>(initialPreferences);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const [prefsOpen, setPrefsOpen] = React.useState(false);
  const [returnTarget, setReturnTarget] =
    React.useState<NotificationFeedItem | null>(null);
  const [returnReason, setReturnReason] = React.useState("");

  const refreshFeed = React.useCallback(
    async (
      nextFilter: NotificationFilter = filter,
      nextCat: NotificationCategory | "all" = category,
    ) => {
      setLoading(true);
      setError(null);
      try {
        const res = await getNotificationsFeedAction({
          filter: nextFilter,
          category: nextCat,
          limit: 100,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setItems(res.data.items);
        setCounts(res.data.counts);
        if (nextFilter === "all" && nextCat === "all") {
          publishNotificationPayload({
            items: res.data.items,
            counts: res.data.counts,
          });
        }
      } catch {
        setError("Could not refresh notifications.");
      } finally {
        setLoading(false);
      }
    },
    [filter, category],
  );

  // Shared SSE updates for live unread & approval counters
  React.useEffect(() => {
    return subscribeNotificationsStream((payload) => {
      if (payload.counts) setCounts(payload.counts);
    });
  }, []);

  const handleFilterChange = (next: NotificationFilter) => {
    setFilter(next);
    void refreshFeed(next, category);
  };

  const handleCategoryChange = (next: NotificationCategory | "all") => {
    setCategory(next);
    void refreshFeed(filter, next);
  };

  const groups = React.useMemo(() => {
    const buckets: Record<string, NotificationFeedItem[]> = {};
    for (const n of items) {
      const key = dayBucket(n.createdAt);
      (buckets[key] ??= []).push(n);
    }
    return ["Today", "Yesterday", "Earlier"]
      .filter((k) => (buckets[k]?.length ?? 0) > 0)
      .map((label) => ({ label, items: buckets[label]! }));
  }, [items]);

  const handleMarkRead = (id: string) => {
    startTransition(async () => {
      const res = await markNotificationReadAction(id);
      if (res.ok) {
        await refreshFeed();
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  const handleMarkAllRead = () => {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      if (res.ok) {
        await refreshFeed();
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  const handleArchive = (id: string) => {
    startTransition(async () => {
      const res = await archiveNotificationAction(id);
      if (res.ok) {
        await refreshFeed();
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  const handleApprove = (notice: NotificationFeedItem) => {
    startTransition(async () => {
      const res = await resolveNotificationApprovalAction({
        notificationId: notice.id,
        action: "approve",
        comment: "Approved from notification inbox.",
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
        type: "success",
        title: `PO ${res.data.poNumber} approved`,
        description: `Status updated to ${res.data.poStatus.replace("_", " ")}.`,
      });
      await refreshFeed();
      router.refresh();
    });
  };

  const handleConfirmReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const reason = returnReason.trim();
    if (!reason) {
      toastManager.add({
        type: "warning",
        title: "Reason required",
        description: "Enter a brief note explaining why this PO is returned.",
      });
      return;
    }
    const targetId = returnTarget.id;
    startTransition(async () => {
      const res = await resolveNotificationApprovalAction({
        notificationId: targetId,
        action: "return",
        comment: reason,
      });
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Return failed",
          description: res.error,
        });
        return;
      }
      toastManager.add({
        type: "warning",
        title: `PO ${res.data.poNumber} returned`,
        description: "Sent back for revision.",
      });
      setReturnTarget(null);
      setReturnReason("");
      await refreshFeed();
      router.refresh();
    });
  };

  const handlePreferenceUpdate = (
    prefCategory: NotificationCategory,
    patch: { inAppEnabled?: boolean; emailMode?: EmailDeliveryMode },
  ) => {
    const current = preferences.find((p) => p.category === prefCategory);
    if (!current) return;
    const nextInApp = patch.inAppEnabled ?? current.inAppEnabled;
    const nextEmail = patch.emailMode ?? current.emailMode;

    setPreferences((prev) =>
      prev.map((p) =>
        p.category === prefCategory
          ? { ...p, inAppEnabled: nextInApp, emailMode: nextEmail }
          : p,
      ),
    );

    startTransition(async () => {
      const res = await updateNotificationPreferenceAction({
        category: prefCategory,
        inAppEnabled: nextInApp,
        emailMode: nextEmail,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toastManager.add({
        type: "success",
        title: "Preference updated",
        description: `${current.label} delivery settings saved.`,
      });
    });
  };

  return (
    <section className="flex flex-col gap-6">
      {/* Summary & Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Inbox view tabs"
        >
          {(
            [
              { id: "all", label: `All (${counts.total})` },
              { id: "unread", label: `Unread (${counts.unread})` },
              {
                id: "approvals",
                label: `Approvals (${counts.pendingApprovals})`,
              },
              { id: "archived", label: "Archived" },
            ] as const
          ).map((entry) => (
            <Button
              key={entry.id}
              type="button"
              size="sm"
              variant={filter === entry.id ? "primary" : "secondary"}
              aria-pressed={filter === entry.id}
              onClick={() => handleFilterChange(entry.id)}
            >
              {entry.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setPrefsOpen(true)}
          >
            <SlidersIcon className="size-3.5" aria-hidden="true" />
            Preferences
          </Button>
          <Button
            disabled={pending || counts.unread === 0}
            onClick={handleMarkAllRead}
            size="sm"
            variant="secondary"
          >
            <TickIcon className="size-3.5" aria-hidden="true" />
            Mark all read
          </Button>
        </div>
      </div>

      {/* Category chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={category === "all" ? "secondary" : "tertiary"}
          aria-pressed={category === "all"}
          onClick={() => handleCategoryChange("all")}
        >
          All categories
        </Button>
        {NOTIFICATION_CATEGORIES.map((cat) => (
          <Button
            key={cat}
            type="button"
            size="sm"
            variant={category === cat ? "secondary" : "tertiary"}
            aria-pressed={category === cat}
            onClick={() => handleCategoryChange(cat)}
          >
            {NOTIFICATION_CATEGORY_LABELS[cat]}
          </Button>
        ))}
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
          <AlertAction>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void refreshFeed()}
            >
              <RefreshCwIcon className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      {loading && items.length === 0 ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : items.length === 0 ? (
        <Frame>
          <FramePanel className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Illustration
              name="notifications-clear"
              size="md"
              fallback={
                <BellIcon
                  className="size-7 text-muted-foreground"
                  aria-hidden="true"
                />
              }
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                No notices match this view
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                PO approvals, GST compliance reminders, billing updates, and
                budget alerts will surface here automatically.
              </p>
            </div>
            {(filter !== "all" || category !== "all") && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFilter("all");
                  setCategory("all");
                  void refreshFeed("all", "all");
                }}
              >
                Show all notices
              </Button>
            )}
          </FramePanel>
        </Frame>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <Frame key={group.label}>
              <FrameHeader>
                <FrameTitle>{group.label}</FrameTitle>
              </FrameHeader>
              <FramePanel className="divide-y divide-border p-0">
                {group.items.map((notice) => {
                  const isActionablePo =
                    notice.actionType === "po_approval" &&
                    !notice.actionResolvedAt &&
                    !notice.archivedAt;
                  return (
                    <div
                      key={notice.id}
                      className="flex flex-wrap items-start justify-between gap-4 p-4 transition-colors hover:bg-muted/40"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span
                          aria-label={notice.readAt ? "Read" : "Unread"}
                          className={cn(
                            "mt-1.5 size-2 shrink-0 rounded-full",
                            notice.readAt ? "bg-transparent" : "bg-primary",
                          )}
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={severityBadgeVariant(notice.severity)}
                            >
                              {NOTIFICATION_CATEGORY_LABELS[notice.category]}
                            </Badge>
                            {notice.actionResolvedAt &&
                              notice.actionResolution && (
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
                              )}
                            <span className="text-xs text-muted-foreground">
                              {formatNoticeTimestamp(notice.createdAt)}
                            </span>
                          </div>

                          <p className="text-sm font-medium text-foreground">
                            {notice.link ? (
                              <Link
                                className="hover:underline"
                                href={hrefFor(notice.link)}
                              >
                                {notice.title}
                              </Link>
                            ) : (
                              notice.title
                            )}
                          </p>

                          {notice.body && (
                            <p className="text-xs text-muted-foreground">
                              {notice.body}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {isActionablePo && canWrite && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              disabled={pending}
                              onClick={() => handleApprove(notice)}
                            >
                              <TickIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              Approve
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={pending}
                              onClick={() => {
                                setReturnTarget(notice);
                                setReturnReason("");
                              }}
                            >
                              <CancelCircleIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              Return
                            </Button>
                          </>
                        )}

                        {!notice.readAt && (
                          <Button
                            disabled={pending}
                            onClick={() => handleMarkRead(notice.id)}
                            size="sm"
                            variant="tertiary"
                          >
                            Mark read
                          </Button>
                        )}

                        {!notice.archivedAt && (
                          <Button
                            disabled={pending}
                            onClick={() => handleArchive(notice.id)}
                            size="sm"
                            variant="tertiary"
                            aria-label={`Archive ${notice.title}`}
                          >
                            <XIcon className="size-3.5" aria-hidden="true" />
                            Archive
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </FramePanel>
            </Frame>
          ))}
        </div>
      )}

      {/* Return PO Reason Dialog */}
      <Dialog
        open={Boolean(returnTarget)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setReturnTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Return purchase order for revision</DialogTitle>
            <DialogDescription>
              {returnTarget?.title ?? "Add a reason for returning this PO."}
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={handleConfirmReturn}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-return-reason">Return reason</Label>
              <Input
                id="po-return-reason"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="e.g. Clarify supplier HSN rate or reduce quantity"
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReturnTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Confirm return
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Notification Preferences Dialog */}
      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Notification Preferences</DialogTitle>
            <DialogDescription>
              Control in-app and email delivery for each notification category.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col divide-y divide-border">
            {preferences.map((pref) => (
              <div
                key={pref.category}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    {pref.label}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {pref.inAppEnabled
                      ? "In-app inbox enabled"
                      : "In-app muted"}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <Label
                      htmlFor={`pref-inapp-${pref.category}`}
                      className="text-xs text-muted-foreground"
                    >
                      In-app
                    </Label>
                    <Switch
                      id={`pref-inapp-${pref.category}`}
                      checked={pref.inAppEnabled}
                      disabled={pending}
                      onCheckedChange={(checked) =>
                        handlePreferenceUpdate(pref.category, {
                          inAppEnabled: Boolean(checked),
                        })
                      }
                    />
                  </div>
                  <Select
                    value={pref.emailMode}
                    onValueChange={(val) => {
                      if (val) {
                        handlePreferenceUpdate(pref.category, {
                          emailMode: val as EmailDeliveryMode,
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label={`${pref.label} email mode`}
                      size="sm"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="instant">Instant email</SelectItem>
                      <SelectItem value="daily_digest">Daily digest</SelectItem>
                      <SelectItem value="off">Email off</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <div className="flex w-full items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <InfoIcon className="size-3.5" aria-hidden="true" />
                Saved automatically per company &amp; user.
              </span>
              <Button type="button" onClick={() => setPrefsOpen(false)}>
                Done
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
