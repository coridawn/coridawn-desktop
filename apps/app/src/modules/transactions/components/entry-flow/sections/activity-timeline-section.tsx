"use client";

import * as React from "react";
import {
  getTimelineAction,
  type TimelineEvent,
} from "@/app/(shell)/vouchers/flow-actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  CalendarIcon,
  CheckCircle2Icon,
  CreditCardIcon,
  FileTextIcon,
  MailIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { formatInr } from "../indian-states";

export interface ActivityTimelineSectionProps {
  voucherId: string | null;
  lastSavedAt: string | null;
}

export function ActivityTimelineSection({
  voucherId,
  lastSavedAt,
}: ActivityTimelineSectionProps) {
  const [events, setEvents] = React.useState<TimelineEvent[]>([]);
  const [loadedVoucherId, setLoadedVoucherId] = React.useState<string | null>(
    null,
  );

  React.useEffect(() => {
    if (!voucherId) return;
    let cancelled = false;
    getTimelineAction(voucherId).then((res) => {
      if (cancelled) return;
      setLoadedVoucherId(voucherId);
      if (res.ok) {
        setEvents(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [voucherId, lastSavedAt]);

  const loading = Boolean(voucherId && loadedVoucherId !== voucherId);

  const renderIcon = (label: string) => {
    const l = label.toLowerCase();
    if (l.includes("post") || l.includes("posted")) {
      return (
        <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
      );
    }
    if (l.includes("pay") || l.includes("payment")) {
      return (
        <CreditCardIcon className="size-3.5 text-blue-600 dark:text-blue-400" />
      );
    }
    if (l.includes("remind") || l.includes("mail")) {
      return (
        <MailIcon className="size-3.5 text-amber-600 dark:text-amber-400" />
      );
    }
    if (l.includes("ai")) {
      return (
        <SparklesIcon className="size-3.5 text-violet-600 dark:text-violet-400" />
      );
    }
    return <FileTextIcon className="size-3.5 text-muted-foreground" />;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          Audit trail and lifecycle history for this document
        </span>
        {voucherId ? (
          <Badge variant="outline">Document #{voucherId.slice(0, 8)}</Badge>
        ) : (
          <Badge variant="secondary">Unsaved Draft</Badge>
        )}
      </div>

      {!voucherId ? (
        <div className="flex items-center justify-between rounded-lg border border-dashed border-border/70 bg-muted/15 px-4 py-3 text-xs text-muted-foreground">
          <span>
            Save draft or post this entry to start recording audit timestamps
            and status history.
          </span>
          <Badge variant="outline">Draft session</Badge>
        </div>
      ) : loading ? (
        <div className="py-4 text-center text-xs text-muted-foreground">
          Loading document history…
        </div>
      ) : events.length === 0 ? (
        <div className="flex items-center justify-between rounded-lg border border-border/70 bg-card px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2Icon className="size-4 text-emerald-600" />
            <span className="font-medium text-foreground">
              Draft Created &amp; Auto-saved
            </span>
          </div>
          <span className="text-muted-foreground">
            {lastSavedAt ? `Saved at ${lastSavedAt}` : "Active"}
          </span>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-border/40 rounded-lg border border-border/70 bg-card overflow-hidden">
          {events.map((ev, idx) => (
            <div
              key={`${ev.label}-${idx}`}
              className="flex items-start justify-between gap-3 p-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 rounded-full border border-border/70 bg-muted/30 p-1">
                  {renderIcon(ev.label)}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-foreground">
                    {ev.label}
                  </span>
                  {ev.voucherNumber && (
                    <span className="text-muted-foreground font-mono">
                      Ref: {ev.voucherNumber}
                    </span>
                  )}
                  {ev.amount && (
                    <span className="text-muted-foreground font-mono">
                      Amount: ₹{formatInr(ev.amount)}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 text-muted-foreground font-mono tabular-nums text-[11px]">
                <CalendarIcon className="size-3" />
                <span>{new Date(ev.at).toLocaleString("en-IN")}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
