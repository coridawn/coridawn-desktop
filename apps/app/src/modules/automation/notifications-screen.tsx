"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { NotificationRow } from "@indisoftpro/services/automation";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/(shell)/automation/actions";
import { formatDate } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { CheckCircle2Icon } from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";

export function NotificationsScreen({
  notifications,
  unread,
  canWrite,
}: {
  notifications: NotificationRow[];
  unread: number;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function act(
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  // Group notifications into Today, Yesterday, Earlier
  const groups = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    const bucketToday: NotificationRow[] = [];
    const bucketYesterday: NotificationRow[] = [];
    const bucketEarlier: NotificationRow[] = [];

    for (const notice of notifications) {
      const createdDate = new Date(notice.createdAt).toISOString().slice(0, 10);
      if (createdDate === todayStr) {
        bucketToday.push(notice);
      } else if (createdDate === yesterdayStr) {
        bucketYesterday.push(notice);
      } else {
        bucketEarlier.push(notice);
      }
    }

    const res: { label: string; items: NotificationRow[] }[] = [];
    if (bucketToday.length > 0)
      res.push({ label: "Today", items: bucketToday });
    if (bucketYesterday.length > 0)
      res.push({ label: "Yesterday", items: bucketYesterday });
    if (bucketEarlier.length > 0)
      res.push({ label: "Earlier", items: bucketEarlier });
    return res;
  }, [notifications]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            All notices
          </h2>
          {unread > 0 ? (
            <Badge size="sm" variant="default">
              {unread} new
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">All caught up</span>
          )}
        </div>
        {unread > 0 && (
          <div>
            <Button
              className="h-9 sm:h-8"
              data-primary-cta
              disabled={!canWrite || pending}
              onClick={() => act(() => markAllNotificationsReadAction())}
              size="sm"
            >
              <CheckCircle2Icon aria-hidden className="mr-1.5 size-3.5" />
              Mark all read
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p className="rounded-md border border-destructive/20 bg-destructive/5 px-4 py-2 text-xs text-destructive">
          {error}
        </p>
      )}

      {notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border bg-card p-12 text-center">
          <p className="text-sm font-medium text-foreground">No notices yet</p>
          <p className="max-w-md text-xs text-muted-foreground">
            Updates on entries, reminders, and statement imports will appear
            here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <div className="flex flex-col gap-2" key={group.label}>
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h3>
              <div className="overflow-hidden rounded-lg border bg-card">
                <ul className="divide-y divide-border">
                  {group.items.map((notice) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-muted/40"
                      key={notice.id}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {!notice.readAt ? (
                          <span
                            aria-label="Unread"
                            className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                          />
                        ) : (
                          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-transparent" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground">
                            {notice.link ? (
                              <Link
                                className="hover:underline"
                                href={notice.link}
                              >
                                {notice.title}
                              </Link>
                            ) : (
                              notice.title
                            )}
                          </p>
                          {notice.body && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {notice.body}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatDate(notice.createdAt)}
                            {notice.link && (
                              <>
                                {" · "}
                                <Link
                                  className="font-medium text-primary hover:underline"
                                  href={notice.link}
                                >
                                  View details
                                </Link>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      {!notice.readAt && (
                        <Button
                          disabled={!canWrite || pending}
                          onClick={() =>
                            act(() => markNotificationReadAction(notice.id))
                          }
                          size="xs"
                          variant="ghost"
                        >
                          Mark read
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
