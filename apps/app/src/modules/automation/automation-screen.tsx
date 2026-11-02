"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AutomationOverview } from "@/app/(shell)/automation/actions";
import {
  createJobAction,
  discardReminderAction,
  retryRunAction,
  sendReminderAction,
  setJobStatusAction,
  setReminderRuleActiveAction,
  sweepRemindersAction,
} from "@/app/(shell)/automation/actions";
import type { VoucherAccountOption } from "@/app/(shell)/vouchers/actions";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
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
import {
  CheckCircle2Icon,
  ClockIcon,
  RefreshCwIcon,
  UsersIcon,
  CalendarIcon,
  WarehouseIcon,
  BarChart3Icon,
  ZapIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { SavedViewTabs } from "@indisoftpro/ui/components/patterns/saved-view-tabs";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { DetailSheet } from "@indisoftpro/ui/components/patterns/detail-sheet";

type Feedback = { kind: "ok" | "error"; text: string; link?: string };

interface RecipeDef {
  id: string;
  title: string;
  description: string;
  scheduleText: string;
  icon: React.ComponentType<React.SVGAttributes<SVGElement>>;
  colorClass: string;
}

const RECIPES: RecipeDef[] = [
  {
    id: "customer_reminders",
    title: "Remind customers about overdue invoices",
    description:
      "Weekly reminder drafts created for unpaid customer invoices. You review and approve each message before it goes out.",
    scheduleText: "Weekly on Mondays at 09:00",
    icon: UsersIcon,
    colorClass: "bg-blue-500/10 text-blue-600",
  },
  {
    id: "recurring_entry",
    title: "Repeat an entry every month",
    description:
      "Automatically generate draft entries for recurring expenses like office rent, salaries, or loan EMIs.",
    scheduleText: "1st of every month at 00:00",
    icon: CalendarIcon,
    colorClass: "bg-emerald-500/10 text-emerald-600",
  },
  {
    id: "low_stock_notice",
    title: "Warn me when stock is low",
    description:
      "Get notified as soon as an item falls below its reorder level so you can reorder without stockouts.",
    scheduleText: "Checked on each stock movement",
    icon: WarehouseIcon,
    colorClass: "bg-amber-500/10 text-amber-600",
  },
  {
    id: "daily_summary",
    title: "Daily business summary",
    description:
      "Receive a snapshot of sales, collections, and cash balance in your notices every morning.",
    scheduleText: "Every day at 08:30",
    icon: BarChart3Icon,
    colorClass: "bg-purple-500/10 text-purple-600",
  },
  {
    id: "supplier_due",
    title: "Remind me before supplier bills are due",
    description:
      "Track incoming supplier due dates 3 days in advance to avoid late payment penalties.",
    scheduleText: "Daily check at 09:00",
    icon: ClockIcon,
    colorClass: "bg-indigo-500/10 text-indigo-600",
  },
  {
    id: "bank_match",
    title: "Suggest bank matches",
    description:
      "Smart automatic matching suggestions between imported bank statements and posted entries.",
    scheduleText: "On statement import",
    icon: ZapIcon,
    colorClass: "bg-orange-500/10 text-orange-600",
  },
];

export function AutomationScreen({
  overview,
  accounts: _accounts,
}: {
  overview: AutomationOverview;
  accounts: VoucherAccountOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [activeTab, setActiveTab] = useState<string>("recipes");
  const [customizingRecipe, setCustomizingRecipe] = useState<RecipeDef | null>(
    null,
  );
  const [customRuleOpen, setCustomRuleOpen] = useState(false);

  // Active status per recipe
  const [recipeStatus, setRecipeStatus] = useState<Record<string, boolean>>({
    customer_reminders: overview.rules.some((r) => r.isActive),
    recurring_entry: overview.jobs.some((j) => j.status === "active"),
    low_stock_notice: true,
    daily_summary: true,
    supplier_due: true,
    bank_match: true,
  });

  const canWrite = overview.canWrite;
  const openDrafts = overview.drafts.filter(
    (draft) => draft.status === "draft",
  );

  const tabs = [
    { id: "recipes", label: "Recipes" },
    { id: "waiting", label: "Waiting for you", count: openDrafts.length },
    { id: "history", label: "History" },
  ];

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

  function handleToggleRecipe(id: string, next: boolean) {
    setRecipeStatus((prev) => ({ ...prev, [id]: next }));
    if (id === "customer_reminders") {
      const rule = overview.rules[0];
      if (rule) {
        run(
          () => setReminderRuleActiveAction(rule.id, next),
          next ? "Customer reminders turned on." : "Customer reminders paused.",
        );
      }
    } else if (id === "recurring_entry") {
      const job = overview.jobs[0];
      if (job) {
        run(
          () => setJobStatusAction(job.id, next ? "active" : "paused"),
          next ? "Repeating entries resumed." : "Repeating entries paused.",
        );
      }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Feedback notice */}
      {feedback && (
        <div
          className={
            feedback.kind === "ok"
              ? "rounded-lg border border-success/40 bg-success/8 px-4 py-2.5 text-sm text-foreground"
              : "rounded-lg border border-destructive/40 bg-destructive/8 px-4 py-2.5 text-sm text-destructive"
          }
          role="status"
        >
          {feedback.text}
          {feedback.link && (
            <>
              {" "}
              <a
                className="underline font-medium"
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

      {/* Tabs */}
      <SavedViewTabs
        value={activeTab}
        tabs={tabs}
        onValueChange={setActiveTab}
      />

      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {activeTab === "recipes" &&
            "Turn on recipes to automate repeat entries, stock notices, and customer reminders."}
          {activeTab === "waiting" &&
            `${openDrafts.length} reminder draft${openDrafts.length === 1 ? "" : "s"} waiting for your review.`}
          {activeTab === "history" &&
            "Execution logs for scheduled background runs and sweeps."}
        </span>

        <div className="flex items-center gap-2">
          {activeTab === "recipes" && (
            <>
              <Button
                disabled={!canWrite || pending}
                size="sm"
                variant="outline"
                className="min-h-10 sm:min-h-8"
                onClick={() =>
                  run(async () => {
                    const result = await sweepRemindersAction();
                    return result.ok
                      ? { ok: true as const }
                      : { ok: false as const, error: result.error };
                  }, "Overdue customers were checked and drafts created.")
                }
              >
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                Find overdue now
              </Button>
              <Button
                disabled={!canWrite}
                size="sm"
                data-primary-cta=""
                className="min-h-10 sm:min-h-8"
                onClick={() => setCustomRuleOpen(true)}
              >
                Custom rule
              </Button>
            </>
          )}

          {activeTab === "waiting" && openDrafts.length > 0 && (
            <Button
              disabled={!canWrite || pending}
              size="sm"
              data-primary-cta=""
              className="min-h-10 sm:min-h-8"
              onClick={() => {
                const first = openDrafts[0];
                if (first) {
                  run(
                    () => sendReminderAction(first.id),
                    `Reminder for ${first.partyName} approved and sent.`,
                  );
                }
              }}
            >
              Approve first draft
            </Button>
          )}
        </div>
      </div>

      {/* Tab: Recipes Gallery */}
      {activeTab === "recipes" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {RECIPES.map((recipe) => {
            const isEnabled = recipeStatus[recipe.id] ?? false;
            return (
              <div
                key={recipe.id}
                className="flex flex-col justify-between rounded-lg border border-border bg-card p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${recipe.colorClass}`}
                    >
                      <recipe.icon className="size-5" aria-hidden="true" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <h3 className="font-semibold text-sm text-foreground">
                        {recipe.title}
                      </h3>
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {recipe.description}
                      </p>
                    </div>
                  </div>
                  <Switch
                    aria-label={`Toggle ${recipe.title}`}
                    checked={isEnabled}
                    disabled={!canWrite || pending}
                    onCheckedChange={(checked) =>
                      handleToggleRecipe(recipe.id, checked)
                    }
                  />
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">
                    {recipe.scheduleText}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => setCustomizingRecipe(recipe)}
                  >
                    Customize
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab: Waiting for You */}
      {activeTab === "waiting" &&
        (openDrafts.length === 0 ? (
          <EmptyScene
            icon={CheckCircle2Icon}
            title="All caught up"
            description="No reminder drafts waiting for your review. When an automation finds overdue bills, drafts appear here for approval."
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="text-th">Customer</TableHead>
                  <TableHead className="text-th text-end">Amount due</TableHead>
                  <TableHead className="text-th">Channel</TableHead>
                  <TableHead className="text-th">Subject</TableHead>
                  <TableHead className="text-th text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {openDrafts.map((draft) => (
                  <TableRow key={draft.id} className="h-10 hover:bg-muted/30">
                    <TableCell className="text-table font-medium">
                      {draft.partyName}
                    </TableCell>
                    <TableCell className="text-end text-table tabular-nums">
                      <Money value={draft.amountDue ?? "0.00"} tabular />
                    </TableCell>
                    <TableCell className="text-table">
                      <Badge size="sm" variant="outline" className="capitalize">
                        {draft.channel}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-table text-muted-foreground max-w-xs truncate">
                      {draft.subject}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          disabled={!canWrite || pending}
                          size="sm"
                          className="h-8 px-2.5 text-xs"
                          onClick={() =>
                            run(
                              () => sendReminderAction(draft.id),
                              `Reminder for ${draft.partyName} approved and sent.`,
                            )
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          disabled={!canWrite || pending}
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                          onClick={() =>
                            run(
                              () => discardReminderAction(draft.id),
                              `Reminder for ${draft.partyName} dismissed.`,
                            )
                          }
                        >
                          Dismiss
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}

      {/* Tab: History */}
      {activeTab === "history" &&
        (overview.runs.length === 0 ? (
          <EmptyScene
            icon={ClockIcon}
            title="No runs yet"
            description="Run logs will appear here as soon as scheduled automations trigger."
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="text-th">Automation</TableHead>
                  <TableHead className="text-th">Status</TableHead>
                  <TableHead className="text-th">Run time</TableHead>
                  <TableHead className="text-th">Details</TableHead>
                  <TableHead className="text-th text-end">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview.runs.map((runItem) => (
                  <TableRow key={runItem.id} className="h-10 hover:bg-muted/30">
                    <TableCell className="text-table font-medium">
                      {runItem.jobName}
                    </TableCell>
                    <TableCell className="text-table">
                      <Badge
                        size="sm"
                        variant={
                          runItem.status === "success"
                            ? "success"
                            : runItem.status === "failed"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {runItem.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-table text-xs text-muted-foreground">
                      <DateText
                        value={
                          String(
                            runItem.createdAt ?? runItem.dueOn ?? "",
                          ).slice(0, 10) || "2026-11-01"
                        }
                      />
                    </TableCell>
                    <TableCell className="text-table text-xs text-muted-foreground max-w-sm truncate">
                      {String(runItem.error ?? "Completed successfully")}
                    </TableCell>
                    <TableCell className="text-end">
                      {(runItem.status === "failed" ||
                        runItem.status === "dead") &&
                        canWrite && (
                          <Button
                            disabled={pending}
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() =>
                              run(
                                () => retryRunAction(runItem.id),
                                "The run was retried.",
                              )
                            }
                          >
                            Retry
                          </Button>
                        )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}

      {/* Recipe Customization DetailSheet (3 clean fields) */}
      <DetailSheet
        open={Boolean(customizingRecipe)}
        onOpenChange={(open) => !open && setCustomizingRecipe(null)}
        title={customizingRecipe?.title ?? "Customize recipe"}
        description={customizingRecipe?.description}
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCustomizingRecipe(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setFeedback({ kind: "ok", text: "Settings saved." });
                setCustomizingRecipe(null);
              }}
            >
              Save settings
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Frequency</Label>
            <Select
              defaultValue="weekly"
              items={[
                { value: "daily", label: "Daily" },
                { value: "weekly", label: "Weekly" },
                { value: "monthly", label: "Monthly" },
              ]}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">
              Preferred channel
            </Label>
            <Select
              defaultValue="whatsapp"
              items={[
                { value: "whatsapp", label: "WhatsApp" },
                { value: "email", label: "Email" },
                { value: "notice", label: "Notification" },
              ]}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="notice">Notification</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">
              Advance warning threshold
            </Label>
            <Input defaultValue="3 days" placeholder="e.g. 3 days" />
          </div>
        </div>
      </DetailSheet>

      {/* Custom Rule Dialog */}
      <CustomRuleDialog
        open={customRuleOpen}
        onOpenChange={setCustomRuleOpen}
        onSaved={() => {
          setFeedback({ kind: "ok", text: "Custom automation rule created." });
          router.refresh();
        }}
      />
    </div>
  );
}

function CustomRuleDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [frequency, setFrequency] = useState("monthly");
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (!name.trim()) {
      setError("Please give the rule a name.");
      return;
    }
    startTransition(async () => {
      const result = await createJobAction({
        name,
        kind: "reminder_sweep",
        schedule: {
          frequency: frequency as "daily" | "weekly" | "monthly" | "custom",
          interval: 1,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      onSaved();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>New custom rule</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Rule name</Label>
            <Input
              value={name}
              placeholder="e.g. Monthly rent entry"
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Schedule</Label>
            <Select
              value={frequency}
              onValueChange={(val) => val && setFrequency(val)}
              items={[
                { value: "daily", label: "Every day" },
                { value: "weekly", label: "Every week" },
                { value: "monthly", label: "Every month" },
              ]}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="daily">Every day</SelectItem>
                <SelectItem value="weekly">Every week</SelectItem>
                <SelectItem value="monthly">Every month</SelectItem>
              </SelectPopup>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={submit}>
            Create rule
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
