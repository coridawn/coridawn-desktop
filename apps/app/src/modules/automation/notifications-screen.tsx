"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { NotificationRow } from "@indisoftpro/services/automation";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/(shell)/automation/actions";
import { formatDate } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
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

  return (
    <section className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            All notices
          </h2>
          {unread > 0 && (
            <Badge size="sm" variant="default">
              {unread} new
            </Badge>
          )}
        </div>
        {unread > 0 && (
          <Button
            disabled={!canWrite || pending}
            onClick={() => act(() => markAllNotificationsReadAction())}
            size="sm"
            variant="outline"
          >
            <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
            Mark all read
          </Button>
        )}
      </div>

      {error && (
        <p className="border-b px-4 py-2 text-xs text-destructive">{error}</p>
      )}

      {notifications.length === 0 ? (
        <p className="px-4 py-8 text-sm text-muted-foreground">
          Nothing has happened yet. Job results and statement imports will
          appear here.
        </p>
      ) : (
        <ul className="divide-y">
          {notifications.map((notice) => (
            <li
              className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
              key={notice.id}
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm">
                  {!notice.readAt && (
                    <span
                      aria-label="Unread"
                      className="size-2 shrink-0 rounded-full bg-primary"
                    />
                  )}
                  {notice.title}
                </p>
                {notice.body && (
                  <p className="text-xs text-muted-foreground">{notice.body}</p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDate(notice.createdAt)}
                  {notice.link && (
                    <>
                      {" · "}
                      <Link className="underline" href={notice.link}>
                        Open
                      </Link>
                    </>
                  )}
                </p>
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
      )}
    </section>
  );
}
