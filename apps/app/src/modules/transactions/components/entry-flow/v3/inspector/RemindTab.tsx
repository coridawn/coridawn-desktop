"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  AlarmClockIcon,
  MessageSquareIcon,
  MailIcon,
  UserIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SettingRow } from "../rail/RailCard";
import type { ReminderScheduleState } from "../../types";

export interface RemindTabProps {
  reminders: ReminderScheduleState;
  onRemindersChange: (cfg: ReminderScheduleState) => void;
  onOpenRemindersSheet?: () => void;
  selectedPartyName?: string | null;
  className?: string;
}

export function RemindTab({
  reminders,
  onRemindersChange,
  onOpenRemindersSheet,
  selectedPartyName,
  className,
}: RemindTabProps) {
  const activeCount = reminders.rules.filter((r) => r.enabled).length;

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* 1. Automated Customer Reminders Card */}
      <section
        aria-label="Customer Reminders"
        className="rounded-xl bg-surface p-4 shadow-2xs"
      >
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <div className="flex items-center gap-2">
            <AlarmClockIcon className="size-4 text-info-foreground" />
            <h3 className="text-xs font-semibold text-foreground">
              Customer Reminders
            </h3>
          </div>
          <Badge variant={reminders.enabled ? "success-light" : "secondary"}>
            {reminders.enabled ? `${activeCount} rules active` : "Disabled"}
          </Badge>
        </div>

        <div className="pt-1">
          <SettingRow
            label="Automated follow-ups"
            description="Send reminder messages on due dates"
            control={
              <Switch
                aria-label="Automated follow-ups"
                checked={reminders.enabled}
                onCheckedChange={(c) =>
                  onRemindersChange({
                    ...reminders,
                    enabled: Boolean(c),
                  })
                }
              />
            }
          />
        </div>

        {/* Visual Timeline (§6.1) */}
        {reminders.enabled && (
          <div className="mt-3 flex flex-col gap-2 rounded-lg bg-muted/70 p-3">
            <span className="text-caption font-semibold text-foreground">
              Schedule Timeline
            </span>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-caption">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-info" />
                  <span>3 days before due date</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-info/10 px-1 py-0.5 text-caption font-medium text-info-foreground">
                    Email
                  </span>
                  <span className="rounded bg-success/10 px-1 py-0.5 text-caption font-medium text-success-foreground">
                    WhatsApp
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-caption">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-warning" />
                  <span>On due date</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-info/10 px-1 py-0.5 text-caption font-medium text-info-foreground">
                    Email
                  </span>
                  <span className="rounded bg-success/10 px-1 py-0.5 text-caption font-medium text-success-foreground">
                    WhatsApp
                  </span>
                  <span className="rounded bg-info/10 px-1 py-0.5 text-caption font-medium text-info-foreground">
                    SMS
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-caption">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-destructive" />
                  <span>7 days after due date</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-success/10 px-1 py-0.5 text-caption font-medium text-success-foreground">
                    WhatsApp
                  </span>
                  <span className="rounded bg-muted px-1 py-0.5 text-caption font-medium text-foreground">
                    Task
                  </span>
                </div>
              </div>
            </div>

            {onOpenRemindersSheet && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onOpenRemindersSheet}
                className="mt-2 h-7 w-full text-caption"
              >
                Edit Schedule &amp; Templates...
              </Button>
            )}
          </div>
        )}
      </section>

      {/* 2. Channel Configuration Status Card */}
      <section
        aria-label="Communication Channels"
        className="rounded-xl bg-surface p-4 shadow-2xs"
      >
        <h3 className="text-xs font-semibold text-foreground pb-2">
          Delivery Channels
        </h3>

        <div className="space-y-2">
          <div className="flex items-center justify-between py-1 border-b border-border">
            <div className="flex items-center gap-2">
              <MessageSquareIcon className="size-3.5 text-success-foreground" />
              <span className="font-medium text-foreground">
                1-Click WhatsApp (wa.me)
              </span>
            </div>
            <Badge variant="success-light">Active (Zero Setup)</Badge>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-border">
            <div className="flex items-center gap-2">
              <MailIcon className="size-3.5 text-info-foreground" />
              <span className="font-medium text-foreground">
                Email PDF (Resend)
              </span>
            </div>
            <Badge variant="secondary">Ready</Badge>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-border">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-info ml-1" />
              <span className="font-medium text-foreground">
                Cashfree Customer SMS
              </span>
            </div>
            <span className="text-caption text-info-foreground font-medium">
              Gateway Managed
            </span>
          </div>

          <div className="flex items-center justify-between py-1">
            <div className="flex items-center gap-2">
              <MessageSquareIcon className="size-3.5 text-muted-foreground" />
              <span className="font-medium text-muted-foreground">
                Direct SMS (DLT route)
              </span>
            </div>
            <span className="text-caption text-warning-foreground font-medium">
              Optional · Disabled
            </span>
          </div>
          <p className="text-caption text-muted-foreground pt-0.5">
            SMS requires DLT registration (one-time fee). Not required to use
            the app.
          </p>
        </div>
      </section>

      {/* 3. Internal Follow-up Task Assignment Card */}
      <section
        aria-label="Internal Follow-up"
        className="rounded-xl bg-surface p-4 shadow-2xs"
      >
        <div className="flex items-center gap-2 pb-2">
          <UserIcon className="size-3.5 text-muted-foreground" />
          <h3 className="text-xs font-semibold text-foreground">
            Internal Team Follow-up
          </h3>
        </div>

        <p className="text-caption text-muted-foreground">
          Assign an internal follow-up task to a team member if{" "}
          {selectedPartyName || "the customer"} does not clear payment within 15
          days.
        </p>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-muted p-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex size-6 items-center justify-center rounded-full bg-info/10 text-info-foreground font-semibold text-caption">
              ME
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-medium text-foreground truncate">
                Account Owner (Default)
              </span>
              <span className="text-caption text-muted-foreground">
                High priority task
              </span>
            </div>
          </div>
          <Badge variant="outline">Auto-created</Badge>
        </div>
      </section>
    </div>
  );
}
