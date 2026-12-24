"use client";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import { formatIndianMetric } from "@coridawn/ui/components/analytics";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  PlusIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useCompanyHref } from "@/lib/company-urls";
import { HomeQuickFixCard } from "@/modules/work/home-quick-fix-card";
import { BusinessScoreCard } from "@/modules/work/business-score-card";
import type { HomeQuickFixSummaryDto } from "@coridawn/services/quick-fix";
import type { WorkTaskDto } from "@coridawn/contracts";
import type { DashboardData } from "@/lib/dashboard-data";
import type { CpcDashboardWidgets } from "@coridawn/services/cpc";

export type WorkbenchTab = "my_day" | "quick_fix" | "automations";

export interface HomeDeskWorkbenchProps {
  sectionId?: string;
  activeTab: WorkbenchTab;
  onTabChange: (tab: WorkbenchTab) => void;
  dashboardData: DashboardData;
  cpcEnabled: boolean;
  cpcWidgets: CpcDashboardWidgets | null;
  initialTasks: WorkTaskDto[];
  initialQuickFixes?: HomeQuickFixSummaryDto;
  canWriteWorkTasks: boolean;
  canEdit: boolean;
  onAskScout: (prompt: string) => void;
  onToggleTask?: (
    task: WorkTaskDto,
    done: boolean,
  ) => Promise<WorkTaskDto | null>;
  onCreateTask?: (title: string) => Promise<WorkTaskDto | null>;
}

const SUGGESTED_AUTOMATIONS = [
  {
    id: "auto-reminders",
    title: "Overdue payment reminders",
    detail: "Auto-draft WhatsApp & email nudges at +3d, +10d, and +21d past due.",
    prompt:
      "Set up an automated payment reminder workflow for overdue customer invoices",
    badge: "Collections",
  },
  {
    id: "auto-bank-match",
    title: "Bank feed auto-matching",
    detail: "Match imported NEFT/UPI entries against open sales & purchase bills.",
    prompt:
      "Configure smart bank transaction matching rules for my connected bank ledgers",
    badge: "Banking",
  },
  {
    id: "auto-gst-sweep",
    title: "Pre-filing GST sanity check",
    detail: "Flag missing GSTINs, HSN gaps, and unposted drafts before the 11th.",
    prompt:
      "Run a pre-filing GST readiness sweep across this month's sales and purchases",
    badge: "Monthly",
  },
];

export function HomeDeskWorkbench({
  sectionId = "home-workbench",
  activeTab,
  onTabChange,
  dashboardData,
  cpcEnabled,
  cpcWidgets,
  initialTasks,
  initialQuickFixes,
  canWriteWorkTasks,
  canEdit,
  onAskScout,
  onToggleTask,
  onCreateTask,
}: HomeDeskWorkbenchProps) {
  const hrefFor = useCompanyHref();
  const [tasks, setTasks] = React.useState<WorkTaskDto[]>(initialTasks);
  const [completedIds, setCompletedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [newTaskTitle, setNewTaskTitle] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [todayLabel, setTodayLabel] = React.useState("");

  React.useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

  React.useEffect(() => {
    setTodayLabel(
      new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }).format(new Date()),
    );
  }, []);

  const quickFixCount = initialQuickFixes?.totalRecordsNeedingAttention ?? 0;

  const pulseItems = React.useMemo(() => {
    const items: Array<{
      id: string;
      severity: "critical" | "warning" | "info";
      title: string;
      detail: string;
      ctaLabel: string;
      href?: string;
      prompt?: string;
    }> = [];
    const m = dashboardData.catchUpMetrics;

    if (m && m.draftVouchersCount > 0) {
      items.push({
        id: "drafts",
        severity: "critical",
        title: `${m.draftVouchersCount} unposted draft ${m.draftVouchersCount === 1 ? "voucher" : "vouchers"}`,
        detail: "Verify GST/HSN fields and post so ledgers stay reconciled.",
        ctaLabel: "Review",
        prompt: `Review my ${m.draftVouchersCount} unposted draft vouchers, verify GST/HSN fields, and prepare fixes for review.`,
      });
    }
    if (dashboardData.overdue.length > 0) {
      items.push({
        id: "overdue",
        severity: "critical",
        title: `${dashboardData.overdue.length} overdue customer ${dashboardData.overdue.length === 1 ? "invoice" : "invoices"}`,
        detail: "Draft polite WhatsApp or email payment reminders.",
        ctaLabel: "Remind",
        prompt: "Draft payment reminders for my overdue customer invoices",
      });
    }
    if (m && m.unreconciledBankCount > 0) {
      items.push({
        id: "bank",
        severity: "warning",
        title: `${m.unreconciledBankCount} unmatched bank ${m.unreconciledBankCount === 1 ? "entry" : "entries"}`,
        detail: "Reconcile imported bank statement lines with vouchers.",
        ctaLabel: "Reconcile",
        href: "/banking",
      });
    }
    const payablesTotal = new Decimal(dashboardData.payablesSummary.total || "0");
    if (payablesTotal.gt(0)) {
      items.push({
        id: "payables",
        severity: "warning",
        title: `${formatIndianMetric(payablesTotal.toFixed(2), { compact: false, kind: "money" })} payables due`,
        detail: "Schedule NEFT/UPI supplier payouts from bill-wise ageing.",
        ctaLabel: "Payables",
        href: "/reports/payables",
      });
    }
    if (cpcEnabled && cpcWidgets && cpcWidgets.unallocatedCount > 0) {
      items.push({
        id: "cpc",
        severity: "info",
        title: `${cpcWidgets.unallocatedCount} unallocated P&L entries`,
        detail: "Tag cost/profit centres for accurate branch margins.",
        ctaLabel: "Auto-tag",
        prompt: `Inspect my ${cpcWidgets.unallocatedCount} unallocated P&L entries and stage Cost/Profit Centre allocations.`,
      });
    }
    return items.slice(0, 4);
  }, [dashboardData, cpcEnabled, cpcWidgets]);

  const handleToggle = async (task: WorkTaskDto) => {
    const nextDone = !completedIds.has(task.id);
    setCompletedIds((prev) => {
      const next = new Set(prev);
      if (nextDone) next.add(task.id);
      else next.delete(task.id);
      return next;
    });
    if (onToggleTask) {
      const updated = await onToggleTask(task, nextDone);
      if (updated) {
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      }
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title || adding) return;
    setAdding(true);
    try {
      if (onCreateTask) {
        const created = await onCreateTask(title);
        if (created) setTasks((prev) => [created, ...prev]);
      } else {
        onAskScout(`Add a Work Hub task for today: "${title}"`);
      }
      setNewTaskTitle("");
    } finally {
      setAdding(false);
    }
  };

  return (
    <section
      id={sectionId}
      aria-label="Daily tasks and business insights"
      className="grid w-full grid-cols-1 gap-6 lg:grid-cols-12"
    >
      {/* LEFT 6 COLS: CORIDAWN WORKSPACE TASKS / QUICK-FIX / AUTOMATIONS */}
      <div
        data-testid="home-my-day-card"
        className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-container lg:col-span-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subdued px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-heading-sm font-semibold text-foreground">
              Today&apos;s queue
            </h2>
            {todayLabel && (
              <span className="text-caption text-muted-foreground">
                · {todayLabel}
              </span>
            )}
          </div>
          <Link
            href={hrefFor("/work")}
            className="inline-flex items-center gap-1 text-caption font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground"
          >
            Work Hub
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Clean Segmented Filter Pills */}
        <div className="border-b border-border-subdued bg-surface-subdued/60 px-5 py-2.5">
          <Tabs
            value={activeTab}
            onValueChange={(next) => {
              if (
                next === "my_day" ||
                next === "quick_fix" ||
                next === "automations"
              ) {
                onTabChange(next);
              }
            }}
          >
            <TabsList size="sm" aria-label="Workspace queue views">
              <TabsTab value="my_day">My Day ({tasks.length})</TabsTab>
              <TabsTab value="quick_fix">
                <span>Quick-Fix</span>
                {quickFixCount > 0 && (
                  <span className="rounded-full bg-badge-info px-1.5 py-0 text-xs font-semibold text-badge-info-foreground tabular-nums">
                    {quickFixCount}
                  </span>
                )}
              </TabsTab>
              <TabsTab value="automations">Automations</TabsTab>
            </TabsList>
          </Tabs>
        </div>

        {/* Queue Body */}
        <div className="flex flex-1 flex-col justify-between p-5">
          {activeTab === "my_day" && (
            <div className="flex h-full flex-col justify-between gap-4">
              {tasks.length === 0 ? (
                <div className="flex flex-col items-start gap-2 py-4">
                  <span className="text-sm font-semibold text-foreground">
                    Nothing queued for today
                  </span>
                  <p className="max-w-md text-caption leading-relaxed text-muted-foreground">
                    Add billing follow-ups, GST checks, or approvals below—or let
                    Scout build today&apos;s action list from your ledger.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onAskScout(
                        "Create a concise daily checklist of my most important accounting tasks today",
                      )
                    }
                    className="mt-1"
                  >
                    <SparklesIcon
                      className="size-3.5 text-ai"
                      aria-hidden="true"
                    />
                    Suggest tasks with Scout
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-border-subdued">
                  {tasks.map((task) => {
                    const done = completedIds.has(task.id);
                    return (
                      <li
                        key={task.id}
                        className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <Checkbox
                          checked={done}
                          disabled={!canWriteWorkTasks}
                          onCheckedChange={() => void handleToggle(task)}
                          aria-label={
                            done
                              ? `Mark ${task.title} incomplete`
                              : `Complete ${task.title}`
                          }
                          className={cn("mt-0.5", done && "cd-check-pop")}
                        />
                        <div className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "block text-sm font-medium leading-snug transition-opacity",
                              done
                                ? "line-through text-muted-foreground opacity-60"
                                : "text-foreground",
                            )}
                          >
                            {task.title}
                          </span>
                          {task.dueDate && (
                            <span className="text-2xs text-muted-foreground tabular-nums">
                              Due {task.dueDate}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {canWriteWorkTasks && (
                <form
                  onSubmit={(e) => void handleQuickAdd(e)}
                  className="mt-auto flex items-center gap-2 rounded-control border border-border bg-surface-subdued px-3 py-2 transition-colors focus-within:border-primary focus-within:bg-card"
                >
                  <PlusIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="text"
                    unstyled
                    aria-label="Add a task for today"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add a task for today…"
                    className="min-w-0 flex-1 text-caption"
                  />
                  {newTaskTitle.trim() && (
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      disabled={adding}
                    >
                      Add
                    </Button>
                  )}
                </form>
              )}
            </div>
          )}

          {activeTab === "quick_fix" && (
            <div className="shell-nav-scroll max-h-85 overflow-y-auto pr-1">
              {initialQuickFixes && quickFixCount > 0 ? (
                <HomeQuickFixCard
                  initialSummary={initialQuickFixes}
                  canWrite={canWriteWorkTasks && canEdit}
                />
              ) : (
                <div className="flex items-center gap-2.5 py-6 text-caption text-muted-foreground">
                  <CheckCircle2Icon
                    className="size-4 text-success"
                    aria-hidden="true"
                  />
                  <span>All master records and draft vouchers are complete.</span>
                </div>
              )}
            </div>
          )}

          {activeTab === "automations" && (
            <div className="divide-y divide-border-subdued">
              {SUGGESTED_AUTOMATIONS.map((auto) => (
                <div
                  key={auto.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {auto.title}
                      </span>
                      <Badge variant="outline">{auto.badge}</Badge>
                    </div>
                    <p className="text-caption text-muted-foreground">
                      {auto.detail}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onAskScout(auto.prompt)}
                  >
                    Configure
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT 6 COLS: SCOUT PULSE (COMPACT WHEN CLEAR) + REDESIGNED BUSINESS SCORE */}
      <div className="flex flex-col gap-6 lg:col-span-6">
        {pulseItems.length === 0 ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-card px-5 py-3.5 shadow-container">
            <div className="flex items-center gap-2.5">
              <CheckCircle2Icon
                className="size-4 shrink-0 text-success"
                aria-hidden="true"
              />
              <span className="text-caption font-medium text-foreground">
                Scout Pulse: All caught up — no pending drafts, overdue dues, or
                unmatched bank entries.
              </span>
            </div>
            <Badge variant="success-light" className="shrink-0">
              Clear
            </Badge>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl bg-card shadow-container">
            <div className="flex items-center justify-between gap-2 border-b border-border-subdued px-5 py-3.5">
              <div className="flex items-center gap-2">
                <SparklesIcon className="size-4 text-ai" aria-hidden="true" />
                <h2 className="text-heading-sm font-semibold text-foreground">
                  Needs your attention
                </h2>
              </div>
              <Badge variant="warning-light">{pulseItems.length} open</Badge>
            </div>
            <div className="divide-y divide-border-subdued px-5">
              {pulseItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          item.severity === "critical"
                            ? "bg-critical"
                            : item.severity === "warning"
                              ? "bg-warning"
                              : "bg-info",
                        )}
                      />
                      <span className="truncate text-sm font-medium text-foreground">
                        {item.title}
                      </span>
                    </div>
                    <p className="truncate text-caption text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>

                  {item.prompt ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onAskScout(item.prompt!)}
                      className="shrink-0"
                    >
                      {item.ctaLabel}
                    </Button>
                  ) : item.href ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      render={<Link href={hrefFor(item.href)} />}
                      className="shrink-0"
                    >
                      {item.ctaLabel}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Redesigned Business Score / Operational Insights Card */}
        <BusinessScoreCard compact />
      </div>
    </section>
  );
}
