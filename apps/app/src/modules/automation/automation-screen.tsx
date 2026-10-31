"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AutomationOverview } from "@/app/(shell)/automation/actions";
import {
  approveReminderRuleAction,
  createJobAction,
  createReminderRuleAction,
  discardReminderAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  retryRunAction,
  runJobNowAction,
  sendReminderAction,
  setJobStatusAction,
  setReminderRuleActiveAction,
  sweepRemindersAction,
} from "@/app/(shell)/automation/actions";
import type { VoucherAccountOption } from "@/app/(shell)/vouchers/actions";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  BellIcon,
  CheckCircle2Icon,
  MessageSquareIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";

type Feedback = { kind: "ok" | "error"; text: string; link?: string };

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const FREQUENCIES = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "custom", label: "Chosen dates" },
] as const;

const KINDS = [
  { value: "recurring_entry", label: "Repeating entry" },
  { value: "reminder_sweep", label: "Find overdue customers" },
] as const;

const MODES = [
  { value: "draft", label: "Save as draft for me to check" },
  { value: "post", label: "Post it straight away" },
] as const;

const VOUCHER_TYPES = [
  { value: "sales", label: "Sale" },
  { value: "purchase", label: "Purchase" },
  { value: "journal", label: "Adjustment" },
] as const;

const CHANNELS = [
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
] as const;

function scheduleLabel(schedule: {
  frequency: string;
  interval?: number;
  weekday?: number;
  dayOfMonth?: number;
  dates?: string[];
  time?: string;
}): string {
  const every =
    schedule.interval && schedule.interval > 1
      ? `every ${schedule.interval} `
      : "";
  if (schedule.frequency === "daily")
    return `Every ${schedule.interval ?? 1} day(s)`;
  if (schedule.frequency === "weekly") {
    return `${every}week on ${WEEKDAYS[schedule.weekday ?? 1]}`;
  }
  if (schedule.frequency === "monthly") {
    return `${every}month on day ${schedule.dayOfMonth ?? 1}`;
  }
  return `On ${(schedule.dates ?? []).map(formatDate).join(", ") || "chosen dates"}`;
}

function statusVariant(
  status: string,
): "success" | "warning" | "error" | "secondary" {
  if (status === "success" || status === "active" || status === "sent")
    return "success";
  if (status === "running" || status === "draft" || status === "paused")
    return "warning";
  if (status === "failed" || status === "dead") return "error";
  return "secondary";
}

function FormRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs">{label}</Label>
      {children}
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}

export function AutomationScreen({
  overview,
  accounts,
}: {
  overview: AutomationOverview;
  accounts: VoucherAccountOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [jobOpen, setJobOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);

  const partyAccounts = accounts.filter((account) => account.isParty);
  const canWrite = overview.canWrite;
  const openDrafts = overview.drafts.filter(
    (draft) => draft.status === "draft",
  );

  function run(
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done: string,
  ) {
    setFeedback(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setFeedback({ kind: "ok", text: done });
        router.refresh();
      } else {
        setFeedback({ kind: "error", text: result.error });
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {feedback && (
        <div
          className={
            feedback.kind === "ok"
              ? "rounded-lg border border-success/40 bg-success/8 px-3 py-2 text-sm"
              : "rounded-lg border border-destructive/40 bg-destructive/8 px-3 py-2 text-sm"
          }
          role="status"
        >
          {feedback.text}
          {feedback.link && (
            <>
              {" "}
              <a
                className="underline"
                href={feedback.link}
                rel="noreferrer"
                target="_blank"
              >
                Open WhatsApp share
              </a>
            </>
          )}
        </div>
      )}

      <section className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Repeating entries
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Each run creates a fresh draft, or posts it if you chose that.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              disabled={!canWrite}
              onClick={() => setJobOpen(true)}
              size="sm"
              variant="chunky"
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              New job
            </Button>
          </div>
        </div>

        {overview.jobs.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Nothing repeats yet. Create a job for rent, a monthly fee, or a
            reminder sweep.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead>Runs</TableHead>
                <TableHead>Next run</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.jobs.map((job) => (
                <TableRow key={job.id}>
                  <TableCell>
                    <span className="text-sm font-medium">{job.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {job.kind === "reminder_sweep"
                        ? "Reminder sweep"
                        : `Repeating ${job.template.voucherType} · ${job.mode}`}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs">
                    {scheduleLabel(job.schedule)}
                  </TableCell>
                  <TableCell className="text-xs">
                    {formatDate(job.nextRunAt)}
                  </TableCell>
                  <TableCell>
                    <Badge size="sm" variant={statusVariant(job.status)}>
                      {job.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {job.kind === "recurring_entry" && (
                        <Button
                          disabled={!canWrite || pending}
                          onClick={() =>
                            run(
                              () => runJobNowAction(job.id),
                              `"${job.name}" ran now.`,
                            )
                          }
                          size="xs"
                          variant="ghost"
                        >
                          Run now
                        </Button>
                      )}
                      <Button
                        disabled={!canWrite || pending}
                        onClick={() =>
                          run(
                            () =>
                              setJobStatusAction(
                                job.id,
                                job.status === "active" ? "paused" : "active",
                              ),
                            job.status === "active"
                              ? `"${job.name}" paused.`
                              : `"${job.name}" resumed.`,
                          )
                        }
                        size="xs"
                        variant="ghost"
                      >
                        {job.status === "active" ? "Pause" : "Resume"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Customer reminders
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Reminders are drafted for you. Nothing leaves until you approve
              the wording and send it.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              disabled={!canWrite || pending}
              onClick={() =>
                run(async () => {
                  const result = await sweepRemindersAction();
                  return result.ok
                    ? { ok: true as const }
                    : { ok: false as const, error: result.error };
                }, "Overdue customers were checked and drafts created.")
              }
              size="sm"
              variant="outline"
            >
              <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              Find overdue
            </Button>
            <Button
              disabled={!canWrite}
              onClick={() => setRuleOpen(true)}
              size="sm"
              variant="outline"
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              New rule
            </Button>
          </div>
        </div>

        {overview.rules.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No reminder rules yet. A rule says how many days after the due date
            to nudge a customer.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Wording</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.rules.map((rule) => (
                <TableRow key={rule.id}>
                  <TableCell className="text-sm">
                    {rule.name}
                    {rule.partyName && (
                      <span className="block text-xs text-muted-foreground">
                        {rule.partyName}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    {rule.daysAfterDue} day(s) after due
                  </TableCell>
                  <TableCell className="text-xs capitalize">
                    {rule.channel}
                  </TableCell>
                  <TableCell>
                    <Badge
                      size="sm"
                      variant={rule.approved ? "success" : "warning"}
                    >
                      {rule.approved ? "Approved" : "Needs approval"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {!rule.approved && (
                        <Button
                          disabled={!canWrite || pending}
                          onClick={() =>
                            run(
                              () => approveReminderRuleAction(rule.id),
                              `The wording for "${rule.name}" is approved once.`,
                            )
                          }
                          size="xs"
                          variant="ghost"
                        >
                          <CheckCircle2Icon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                          Approve
                        </Button>
                      )}
                      <Button
                        disabled={!canWrite || pending}
                        onClick={() =>
                          run(
                            () =>
                              setReminderRuleActiveAction(
                                rule.id,
                                !rule.isActive,
                              ),
                            rule.isActive
                              ? `"${rule.name}" paused.`
                              : `"${rule.name}" resumed.`,
                          )
                        }
                        size="xs"
                        variant="ghost"
                      >
                        {rule.isActive ? "Pause" : "Resume"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <div className="border-b bg-muted/40 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Drafts waiting for you
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Review the wording, then send by email or share the WhatsApp message
            yourself.
          </p>
        </div>
        {openDrafts.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No reminders are waiting. Use Find overdue to prepare one.
          </p>
        ) : (
          <ul className="divide-y">
            {openDrafts.map((draft) => (
              <li className="flex flex-col gap-2 px-4 py-3" key={draft.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{draft.partyName}</span>
                  <Badge size="sm" variant="secondary">
                    {draft.channel}
                  </Badge>
                  {draft.amountDue && (
                    <span className="text-xs text-muted-foreground">
                      {formatINR(draft.amountDue)} due
                    </span>
                  )}
                </div>
                {draft.subject && (
                  <p className="text-xs font-medium">{draft.subject}</p>
                )}
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                  {draft.body}
                </p>
                <div className="flex justify-end gap-1">
                  <Button
                    disabled={!canWrite || pending}
                    onClick={() =>
                      run(
                        () => discardReminderAction(draft.id),
                        "The reminder was discarded.",
                      )
                    }
                    size="xs"
                    variant="ghost"
                  >
                    <TrashIcon aria-hidden="true" className="size-3.5" />
                    Discard
                  </Button>
                  <Button
                    disabled={!canWrite || pending}
                    onClick={() =>
                      startTransition(async () => {
                        setFeedback(null);
                        const result = await sendReminderAction(draft.id);
                        if (result.ok) {
                          setFeedback({
                            kind: "ok",
                            text:
                              result.data.transport === "whatsapp"
                                ? "Open the share link and send the message yourself."
                                : "The reminder was sent.",
                            link: result.data.link,
                          });
                          router.refresh();
                        } else {
                          setFeedback({ kind: "error", text: result.error });
                        }
                      })
                    }
                    size="xs"
                    variant="outline"
                  >
                    <MessageSquareIcon
                      aria-hidden="true"
                      className="size-3.5"
                    />
                    {draft.channel === "whatsapp"
                      ? "Get share link"
                      : "Send now"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <div className="border-b bg-muted/40 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Run history
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Recent runs, including failures you can retry. A retry never makes a
            second entry for the same day.
          </p>
        </div>
        {overview.runs.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No job has run yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>Detail</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.runs.slice(0, 25).map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="text-sm">{entry.jobName}</TableCell>
                  <TableCell className="text-xs">
                    {formatDate(entry.dueOn)}
                  </TableCell>
                  <TableCell>
                    <Badge size="sm" variant={statusVariant(entry.status)}>
                      {entry.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-64 truncate text-xs text-muted-foreground">
                    {entry.error ??
                      (entry.voucherId ? "Entry created" : "Done")}
                  </TableCell>
                  <TableCell>
                    {(entry.status === "failed" || entry.status === "dead") && (
                      <div className="flex justify-end">
                        <Button
                          disabled={!canWrite || pending}
                          onClick={() =>
                            run(async () => {
                              const result = await retryRunAction(entry.id);
                              return result.ok
                                ? { ok: true as const }
                                : { ok: false as const, error: result.error };
                            }, "The run was retried.")
                          }
                          size="xs"
                          variant="ghost"
                        >
                          Retry
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
            <BellIcon aria-hidden="true" className="size-3.5" />
            Recent notices
            {overview.unread > 0 && (
              <Badge size="sm" variant="default">
                {overview.unread} new
              </Badge>
            )}
          </h2>
          <div className="flex items-center gap-1">
            {overview.unread > 0 && (
              <Button
                disabled={!canWrite || pending}
                onClick={() =>
                  run(
                    () => markAllNotificationsReadAction(),
                    "All notices marked read.",
                  )
                }
                size="xs"
                variant="ghost"
              >
                Mark all read
              </Button>
            )}
            <Button
              size="xs"
              variant="ghost"
              render={<Link href="/notifications" />}
            >
              See all
            </Button>
          </div>
        </div>
        {overview.notifications.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No notices yet. Job results and imports appear here.
          </p>
        ) : (
          <ul className="divide-y">
            {overview.notifications.slice(0, 5).map((notice) => (
              <li
                className="flex items-start justify-between gap-3 px-4 py-2.5"
                key={notice.id}
              >
                <div>
                  <p className="text-sm">{notice.title}</p>
                  {notice.body && (
                    <p className="text-xs text-muted-foreground">
                      {notice.body}
                    </p>
                  )}
                </div>
                {!notice.readAt && (
                  <Button
                    disabled={!canWrite || pending}
                    onClick={() =>
                      run(
                        () => markNotificationReadAction(notice.id),
                        "Notice marked read.",
                      )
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

      <NewJobDialog
        accounts={accounts}
        onClose={() => setJobOpen(false)}
        onSaved={(name) => {
          setJobOpen(false);
          setFeedback({ kind: "ok", text: `"${name}" was created.` });
          router.refresh();
        }}
        open={jobOpen}
        parties={partyAccounts}
      />
      <NewRuleDialog
        onClose={() => setRuleOpen(false)}
        onSaved={(name) => {
          setRuleOpen(false);
          setFeedback({
            kind: "ok",
            text: `"${name}" was saved. Approve the wording before sending.`,
          });
          router.refresh();
        }}
        open={ruleOpen}
        parties={partyAccounts}
      />
    </div>
  );
}

function NewJobDialog({
  open,
  onClose,
  onSaved,
  accounts,
  parties,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (name: string) => void;
  accounts: VoucherAccountOption[];
  parties: VoucherAccountOption[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    kind: "recurring_entry" as "recurring_entry" | "reminder_sweep",
    frequency: "monthly" as "daily" | "weekly" | "monthly" | "custom",
    weekday: "1",
    dayOfMonth: "1",
    dates: "",
    time: "09:00",
    voucherType: "sales" as "sales" | "purchase" | "journal",
    amount: "",
    debitAccountId: "",
    creditAccountId: "",
    partyAccountId: "",
    narration: "",
    mode: "draft" as "draft" | "post",
  });

  function save() {
    setError(null);
    if (form.name.trim() === "") {
      setError("Give the job a name.");
      return;
    }
    if (form.kind === "recurring_entry") {
      if (!form.debitAccountId || !form.creditAccountId) {
        setError("Choose the accounts to debit and credit.");
        return;
      }
      if (
        !/^\d+(\.\d{1,2})?$/.test(form.amount.trim()) ||
        Number(form.amount) <= 0
      ) {
        setError("Enter an amount such as 5000 or 5000.00.");
        return;
      }
    }
    const customDates = form.dates
      .split(",")
      .map((date) => date.trim())
      .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
    const schedule =
      form.frequency === "weekly"
        ? {
            frequency: form.frequency,
            weekday: Number(form.weekday),
            time: form.time,
          }
        : form.frequency === "monthly"
          ? {
              frequency: form.frequency,
              dayOfMonth: Number(form.dayOfMonth),
              time: form.time,
            }
          : form.frequency === "custom"
            ? { frequency: form.frequency, dates: customDates, time: form.time }
            : { frequency: form.frequency, time: form.time };
    if (form.frequency === "custom" && customDates.length === 0) {
      setError("Add at least one date as YYYY-MM-DD.");
      return;
    }

    setSaving(true);
    void createJobAction({
      name: form.name.trim(),
      kind: form.kind,
      schedule,
      mode: form.mode,
      template:
        form.kind === "recurring_entry"
          ? {
              voucherType: form.voucherType,
              amount: form.amount.trim(),
              debitAccountId: form.debitAccountId,
              creditAccountId: form.creditAccountId,
              partyAccountId: form.partyAccountId || undefined,
              partyName:
                parties.find((party) => party.id === form.partyAccountId)
                  ?.name ?? undefined,
              narration: form.narration.trim() || undefined,
            }
          : undefined,
    })
      .then((result) => {
        if (result.ok) onSaved(form.name.trim());
        else setError(result.error);
      })
      .finally(() => setSaving(false));
  }

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New job</DialogTitle>
        </DialogHeader>
        <div className="grid max-h-[70vh] gap-3 overflow-y-auto p-6 pt-2 sm:grid-cols-2">
          <FormRow label="Name">
            <Input
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              placeholder="Office rent"
              value={form.name}
            />
          </FormRow>
          <FormRow label="What it does">
            <Select
              items={KINDS.map((kind) => ({
                value: kind.value,
                label: kind.label,
              }))}
              onValueChange={(value) =>
                setForm({
                  ...form,
                  kind: (value as typeof form.kind) ?? "recurring_entry",
                })
              }
              value={form.kind}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {KINDS.map((kind) => (
                  <SelectItem key={kind.value} value={kind.value}>
                    {kind.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormRow>
          <FormRow label="How often">
            <Select
              items={FREQUENCIES.map((item) => ({
                value: item.value,
                label: item.label,
              }))}
              onValueChange={(value) =>
                setForm({
                  ...form,
                  frequency: (value as typeof form.frequency) ?? "monthly",
                })
              }
              value={form.frequency}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {FREQUENCIES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormRow>
          {form.frequency === "weekly" && (
            <FormRow label="Day of week">
              <Select
                items={WEEKDAYS.map((day, index) => ({
                  value: String(index),
                  label: day,
                }))}
                onValueChange={(value) =>
                  setForm({ ...form, weekday: String(value ?? "1") })
                }
                value={form.weekday}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {WEEKDAYS.map((day, index) => (
                    <SelectItem key={day} value={String(index)}>
                      {day}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </FormRow>
          )}
          {form.frequency === "monthly" && (
            <FormRow
              hint="Shorter months use their last day."
              label="Day of month"
            >
              <Input
                max={31}
                min={1}
                onChange={(event) =>
                  setForm({ ...form, dayOfMonth: event.target.value })
                }
                type="number"
                value={form.dayOfMonth}
              />
            </FormRow>
          )}
          {form.frequency === "custom" && (
            <FormRow hint="Separate dates with commas." label="Dates">
              <Input
                onChange={(event) =>
                  setForm({ ...form, dates: event.target.value })
                }
                placeholder="2026-11-15, 2026-12-15"
                value={form.dates}
              />
            </FormRow>
          )}
          <FormRow label="Time">
            <Input
              onChange={(event) =>
                setForm({ ...form, time: event.target.value })
              }
              type="time"
              value={form.time}
            />
          </FormRow>

          {form.kind === "recurring_entry" && (
            <>
              <FormRow label="Entry type">
                <Select
                  items={VOUCHER_TYPES.map((type) => ({
                    value: type.value,
                    label: type.label,
                  }))}
                  onValueChange={(value) =>
                    setForm({
                      ...form,
                      voucherType:
                        (value as typeof form.voucherType) ?? "sales",
                    })
                  }
                  value={form.voucherType}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {VOUCHER_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </FormRow>
              <FormRow label="Amount">
                <Input
                  inputMode="decimal"
                  onChange={(event) =>
                    setForm({ ...form, amount: event.target.value })
                  }
                  placeholder="5000.00"
                  value={form.amount}
                />
              </FormRow>
              <FormRow label="Debit account">
                <Select
                  items={accounts.map((account) => ({
                    value: account.id,
                    label: account.name,
                  }))}
                  onValueChange={(value) =>
                    setForm({ ...form, debitAccountId: String(value ?? "") })
                  }
                  value={form.debitAccountId}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose an account" />
                  </SelectTrigger>
                  <SelectPopup>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </FormRow>
              <FormRow label="Credit account">
                <Select
                  items={accounts.map((account) => ({
                    value: account.id,
                    label: account.name,
                  }))}
                  onValueChange={(value) =>
                    setForm({ ...form, creditAccountId: String(value ?? "") })
                  }
                  value={form.creditAccountId}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose an account" />
                  </SelectTrigger>
                  <SelectPopup>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </FormRow>
              <FormRow label="Customer or supplier">
                <Select
                  items={parties.map((party) => ({
                    value: party.id,
                    label: party.name,
                  }))}
                  onValueChange={(value) =>
                    setForm({ ...form, partyAccountId: String(value ?? "") })
                  }
                  value={form.partyAccountId}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectPopup>
                    {parties.map((party) => (
                      <SelectItem key={party.id} value={party.id}>
                        {party.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </FormRow>
              <FormRow label="What it is for">
                <Input
                  onChange={(event) =>
                    setForm({ ...form, narration: event.target.value })
                  }
                  placeholder="Monthly rent"
                  value={form.narration}
                />
              </FormRow>
              <FormRow label="After each run">
                <Select
                  items={MODES.map((mode) => ({
                    value: mode.value,
                    label: mode.label,
                  }))}
                  onValueChange={(value) =>
                    setForm({
                      ...form,
                      mode: (value as typeof form.mode) ?? "draft",
                    })
                  }
                  value={form.mode}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {MODES.map((mode) => (
                      <SelectItem key={mode.value} value={mode.value}>
                        {mode.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </FormRow>
            </>
          )}

          {error && (
            <p className="text-xs text-destructive sm:col-span-2">{error}</p>
          )}
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" variant="outline">
            Cancel
          </Button>
          <Button disabled={saving} onClick={save} size="sm" variant="chunky">
            {saving ? "Saving…" : "Create job"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function NewRuleDialog({
  open,
  onClose,
  onSaved,
  parties,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (name: string) => void;
  parties: VoucherAccountOption[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    daysAfterDue: "7",
    channel: "email" as "email" | "whatsapp",
    subject: "Payment reminder",
    body: "Hello, invoice {invoice} for {amount} is overdue. Please pay when you can.",
    partyAccountId: "",
  });

  function save() {
    setError(null);
    if (form.name.trim() === "" || form.body.trim() === "") {
      setError("Give the rule a name and wording.");
      return;
    }
    const days = Number(form.daysAfterDue);
    if (!Number.isInteger(days) || days < 0) {
      setError("Days after due must be zero or more.");
      return;
    }
    setSaving(true);
    void createReminderRuleAction({
      name: form.name.trim(),
      daysAfterDue: days,
      channel: form.channel,
      subject: form.subject.trim() || null,
      body: form.body.trim(),
      partyAccountId: form.partyAccountId || null,
    })
      .then((result) => {
        if (result.ok) onSaved(form.name.trim());
        else setError(result.error);
      })
      .finally(() => setSaving(false));
  }

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New reminder rule</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 p-6 pt-2">
          <FormRow label="Name">
            <Input
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              placeholder="Nudge after a week"
              value={form.name}
            />
          </FormRow>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormRow label="Days after due">
              <Input
                min={0}
                onChange={(event) =>
                  setForm({ ...form, daysAfterDue: event.target.value })
                }
                type="number"
                value={form.daysAfterDue}
              />
            </FormRow>
            <FormRow label="Channel">
              <Select
                items={CHANNELS.map((channel) => ({
                  value: channel.value,
                  label: channel.label,
                }))}
                onValueChange={(value) =>
                  setForm({
                    ...form,
                    channel: (value as typeof form.channel) ?? "email",
                  })
                }
                value={form.channel}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {CHANNELS.map((channel) => (
                    <SelectItem key={channel.value} value={channel.value}>
                      {channel.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </FormRow>
          </div>
          <FormRow label="One customer only">
            <Select
              items={parties.map((party) => ({
                value: party.id,
                label: party.name,
              }))}
              onValueChange={(value) =>
                setForm({ ...form, partyAccountId: String(value ?? "") })
              }
              value={form.partyAccountId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="All customers" />
              </SelectTrigger>
              <SelectPopup>
                {parties.map((party) => (
                  <SelectItem key={party.id} value={party.id}>
                    {party.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormRow>
          {form.channel === "email" && (
            <FormRow label="Subject">
              <Input
                onChange={(event) =>
                  setForm({ ...form, subject: event.target.value })
                }
                value={form.subject}
              />
            </FormRow>
          )}
          <FormRow
            hint="Use {invoice}, {amount} and {party} where the details go."
            label="Wording"
          >
            <Textarea
              onChange={(event) =>
                setForm({ ...form, body: event.target.value })
              }
              rows={4}
              value={form.body}
            />
          </FormRow>
          <p className="text-xs text-muted-foreground">
            You approve this wording once. Each reminder still waits for you to
            send it.
          </p>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" variant="outline">
            Cancel
          </Button>
          <Button disabled={saving} onClick={save} size="sm" variant="chunky">
            {saving ? "Saving…" : "Save rule"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
