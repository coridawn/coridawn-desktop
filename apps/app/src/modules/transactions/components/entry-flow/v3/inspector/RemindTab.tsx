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
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-2">
            <AlarmClockIcon className="size-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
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
          <div className="mt-3 flex flex-col gap-2 rounded-lg bg-slate-50/70 p-3 dark:bg-zinc-950/40">
            <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
              Schedule Timeline
            </span>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                  <span className="size-1.5 rounded-full bg-blue-500" />
                  <span>3 days before due date</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-blue-100 px-1 py-0.5 text-[10px] font-medium text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                    Email
                  </span>
                  <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    WhatsApp
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                  <span className="size-1.5 rounded-full bg-amber-500" />
                  <span>On due date</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-blue-100 px-1 py-0.5 text-[10px] font-medium text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                    Email
                  </span>
                  <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    WhatsApp
                  </span>
                  <span className="rounded bg-purple-100 px-1 py-0.5 text-[10px] font-medium text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                    SMS
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                  <span className="size-1.5 rounded-full bg-rose-500" />
                  <span>7 days after due date</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    WhatsApp
                  </span>
                  <span className="rounded bg-slate-200 px-1 py-0.5 text-[10px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    Task
                  </span>
                </div>
              </div>
            </div>

            {onOpenRemindersSheet && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onOpenRemindersSheet}
                className="mt-2 h-7 w-full text-[11px]"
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
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Delivery Channels
        </h3>

        <div className="space-y-2">
          <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800/60">
            <div className="flex items-center gap-2">
              <MessageSquareIcon className="size-3.5 text-emerald-600" />
              <span className="font-medium text-zinc-800 dark:text-zinc-200">1-Click WhatsApp (wa.me)</span>
            </div>
            <Badge variant="success-light">Active (Zero Setup)</Badge>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800/60">
            <div className="flex items-center gap-2">
              <MailIcon className="size-3.5 text-blue-600" />
              <span className="font-medium text-zinc-800 dark:text-zinc-200">Email PDF (Resend)</span>
            </div>
            <Badge variant="secondary">Ready</Badge>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800/60">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-indigo-500 ml-1" />
              <span className="font-medium text-zinc-800 dark:text-zinc-200">Cashfree Customer SMS</span>
            </div>
            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">Gateway Managed</span>
          </div>

          <div className="flex items-center justify-between py-1">
            <div className="flex items-center gap-2">
              <MessageSquareIcon className="size-3.5 text-zinc-400" />
              <span className="font-medium text-zinc-500">Direct SMS (DLT route)</span>
            </div>
            <span className="text-[10px] text-amber-600 font-medium">Optional · Disabled</span>
          </div>
          <p className="text-[10px] text-zinc-400 pt-0.5">
            SMS requires DLT registration (one-time fee). Not required to use the app.
          </p>
        </div>
      </section>

      {/* 3. Internal Follow-up Task Assignment Card */}
      <section
        aria-label="Internal Follow-up"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center gap-2 pb-2">
          <UserIcon className="size-3.5 text-zinc-500" />
          <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Internal Team Follow-up
          </h3>
        </div>

        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Assign an internal follow-up task to a team member if {selectedPartyName || "the customer"} does not clear payment within 15 days.
        </p>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 p-2.5 dark:bg-zinc-950/40">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 font-semibold text-[10px] dark:bg-blue-950 dark:text-blue-300">
              ME
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate">
                Account Owner (Default)
              </span>
              <span className="text-[10px] text-zinc-400">High priority task</span>
            </div>
          </div>
          <Badge variant="outline">Auto-created</Badge>
        </div>
      </section>
    </div>
  );
}
