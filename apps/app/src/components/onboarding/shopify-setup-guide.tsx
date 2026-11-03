"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  PackageIcon,
  SalesIcon,
  UsersIcon,
  TaxesIcon,
  LandmarkIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ArrowRightIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface SetupTask {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  primaryAction: {
    label: string;
    href: string;
  };
  secondaryAction?: {
    label: string;
    href: string;
  };
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  serverDone: boolean;
}

interface ShopifySetupGuideProps {
  companyName: string;
  initialTasks?: SetupTask[];
  onCompleteAll?: () => void;
}

const STORAGE_COLLAPSED_KEY = "indisoftpro_setup_guide_collapsed";
const STORAGE_COMPLETED_KEY = "indisoftpro_setup_tasks_overrides";

export function ShopifySetupGuide({
  companyName,
  initialTasks,
}: ShopifySetupGuideProps) {
  // Track open accordion step (default: 0)
  const [activeStep, setActiveStep] = React.useState<number | null>(0);
  const [isCollapsed, setIsCollapsed] = React.useState(false);
  const [manualDone, setManualDone] = React.useState<Record<string, boolean>>({});
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    try {
      const savedCollapsed = localStorage.getItem(STORAGE_COLLAPSED_KEY);
      if (savedCollapsed !== null) {
        setIsCollapsed(savedCollapsed === "true");
      }
      const savedDone = localStorage.getItem(STORAGE_COMPLETED_KEY);
      if (savedDone) {
        setManualDone(JSON.parse(savedDone));
      }
    } catch {
      // ignore
    }
  }, []);

  const defaultTasks: SetupTask[] = React.useMemo(
    () => [
      {
        id: "item",
        title: "Add your first item or service",
        subtitle: "Track inventory, prices, units, and GST tax rates.",
        description:
          "Add products or services you buy and sell. Indisoftpro automatically computes your stock valuation, warns on low stock, and populates tax slabs in sales and purchases.",
        primaryAction: {
          label: "Add item",
          href: "/items/new",
        },
        secondaryAction: {
          label: "Import from spreadsheet",
          href: "/imports",
        },
        icon: PackageIcon,
        accentColor: "text-foreground",
        serverDone: false,
      },
      {
        id: "sale",
        title: "Issue a GST sales invoice",
        subtitle: "Bill customers with automatic CGST, SGST, IGST calculations.",
        description:
          "Issue a GST-compliant tax invoice. Our engine automatically calculates taxes based on customer location, generates UPI payment QR code, and updates books.",
        primaryAction: {
          label: "Create invoice",
          href: "/vouchers/new?type=sales",
        },
        secondaryAction: {
          label: "View sales register",
          href: "/vouchers?type=sales",
        },
        icon: SalesIcon,
        accentColor: "text-brand",
        serverDone: false,
      },
      {
        id: "parties",
        title: "Add customers & suppliers",
        subtitle: "Maintain party ledgers, GSTINs, and credit terms.",
        description:
          "Keep complete customer and vendor profiles with verified GSTIN, state code, credit limits, and contact details for automated payment reminders.",
        primaryAction: {
          label: "Add customer or party",
          href: "/parties",
        },
        secondaryAction: {
          label: "Import contacts",
          href: "/imports",
        },
        icon: UsersIcon,
        accentColor: "text-ai",
        serverDone: false,
      },
      {
        id: "gst",
        title: "Configure GST & business details",
        subtitle: "State code, invoice prefix, and tax categories.",
        description:
          "Ensure your 15-digit GSTIN, state code, registered business name, and invoice numbering sequence are verified for compliant GSTR-1, GSTR-3B, and e-invoicing.",
        primaryAction: {
          label: "Configure GST",
          href: "/gst/settings",
        },
        secondaryAction: {
          label: "Company settings",
          href: "/settings",
        },
        icon: TaxesIcon,
        accentColor: "text-success",
        serverDone: true,
      },
      {
        id: "banking",
        title: "Set up bank account & UPI",
        subtitle: "Receive payments and reconcile bank transactions.",
        description:
          "Add your bank account details and UPI VPA. Payment links and QR codes print automatically on customer invoices for instant receivables collection.",
        primaryAction: {
          label: "Configure banking",
          href: "/banking",
        },
        secondaryAction: {
          label: "Import bank statement",
          href: "/banking",
        },
        icon: LandmarkIcon,
        accentColor: "text-interactive",
        serverDone: false,
      },
    ],
    [],
  );

  const tasks = initialTasks && initialTasks.length > 0 ? initialTasks : defaultTasks;

  const isTaskCompleted = (task: SetupTask): boolean => {
    if (manualDone[task.id] !== undefined) {
      return Boolean(manualDone[task.id]);
    }
    return Boolean(task.serverDone);
  };

  const completedCount = tasks.filter((t) => isTaskCompleted(t)).length;
  const progressPercent = Math.round((completedCount / tasks.length) * 100);
  const allCompleted = completedCount === tasks.length;

  const toggleTaskDone = (e: React.MouseEvent, taskId: string) => {
    e.stopPropagation();
    setManualDone((prev) => {
      const nextVal = !prev[taskId];
      const updated = { ...prev, [taskId]: nextVal };
      try {
        localStorage.setItem(STORAGE_COMPLETED_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_COLLAPSED_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleAccordion = (idx: number) => {
    setActiveStep((curr) => (curr === idx ? null : idx));
  };

  return (
    <div
      data-slot="card"
      className="w-full max-w-[860px] rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs transition-shadow hover:shadow-sm"
    >
      {/* Setup Guide Header (Shopify Polaris Pattern) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-border/80">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-semibold text-foreground tracking-tight">
              Setup guide
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
              {completedCount} of {tasks.length} tasks complete
            </span>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Use this guide to get {companyName} fully configured and ready for business.
          </p>

          {/* Shopify-styled smooth progress bar */}
          <div className="pt-1.5 flex items-center gap-3">
            <div className="h-1.5 w-44 rounded-full bg-surface-secondary overflow-hidden">
              <div
                className="h-full bg-foreground rounded-full transition-all duration-400 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {progressPercent}%
            </span>
          </div>
        </div>

        {/* Collapsible toggle button */}
        <div className="flex items-center gap-2 self-start sm:self-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleCollapsed}
            className="rounded-full text-xs font-medium text-muted-foreground hover:text-foreground border-transparent gap-1.5"
          >
            <span>{isCollapsed ? "Show guide" : "Hide guide"}</span>
            {isCollapsed ? (
              <ChevronDownIcon className="size-3.5" />
            ) : (
              <ChevronUpIcon className="size-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Accordion Tasks List (Expanded by default unless collapsed by user) */}
      {!isCollapsed && (
        <div className="divide-y divide-border/60 pt-1">
          {allCompleted && (
            <div className="my-3 flex items-center justify-between rounded-xl bg-surface-secondary/70 p-3.5 border border-border">
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-full bg-success text-white shadow-xs">
                  <CheckIcon className="size-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold text-foreground">
                    All setup tasks completed!
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Your company is completely configured. You can start creating transactions anytime.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tasks.map((task, idx) => {
            const isCompleted = isTaskCompleted(task);
            const isExpanded = activeStep === idx;
            const Icon = task.icon;

            return (
              <div key={task.id} className="py-2.5 transition-colors">
                {/* Task Accordion Row Header */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleAccordion(idx)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleAccordion(idx);
                    }
                  }}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl p-2 cursor-pointer transition-colors select-none",
                    isExpanded ? "bg-surface-secondary/50" : "hover:bg-surface-secondary/30",
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Circular toggle checkbox button (Shopify check style) */}
                    <button
                      type="button"
                      aria-label={isCompleted ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`}
                      onClick={(e) => toggleTaskDone(e, task.id)}
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer",
                        isCompleted
                          ? "bg-foreground border-foreground text-background"
                          : "border-muted-foreground/50 hover:border-foreground bg-transparent text-transparent",
                      )}
                    >
                      <CheckIcon className={cn("size-3 stroke-[2.5]", isCompleted ? "opacity-100" : "opacity-0")} />
                    </button>

                    <div className="min-w-0">
                      <span
                        className={cn(
                          "text-sm font-medium tracking-tight block truncate",
                          isCompleted ? "text-muted-foreground line-through" : "text-foreground font-semibold",
                        )}
                      >
                        {task.title}
                      </span>
                      {!isExpanded && (
                        <span className="text-xs text-muted-foreground block truncate">
                          {task.subtitle}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isCompleted && (
                      <span className="hidden sm:inline-flex rounded-full bg-surface-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        Done
                      </span>
                    )}
                    <ChevronDownIcon
                      className={cn(
                        "size-4 text-muted-foreground transition-transform duration-200",
                        isExpanded && "rotate-180",
                      )}
                    />
                  </div>
                </div>

                {/* Expanded Step Body (Shopify Action Card Pattern) */}
                {isExpanded && (
                  <div className="pl-10 pr-2 pt-2.5 pb-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl bg-surface-secondary/40 p-4 border border-border/60">
                      <div className="space-y-3 max-w-lg">
                        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                          {task.description}
                        </p>

                        {/* Action buttons (Shopify black capsule primary CTA + outline secondary) */}
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <Button
                            variant="default"
                            size="sm"
                            render={<Link href={task.primaryAction.href} />}
                            className="rounded-full px-4 text-xs font-semibold bg-interactive text-white hover:bg-interactive/90 border-transparent shadow-xs"
                          >
                            <span>{task.primaryAction.label}</span>
                            <ArrowRightIcon className="size-3.5 ml-1" />
                          </Button>

                          {task.secondaryAction && (
                            <Button
                              variant="outline"
                              size="sm"
                              render={<Link href={task.secondaryAction.href} />}
                              className="rounded-full px-3.5 text-xs font-medium text-foreground hover:bg-surface-secondary"
                            >
                              {task.secondaryAction.label}
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Right illustrative badge tile (Brand rule: icons barrel only) */}
                      <div className="hidden sm:flex size-20 shrink-0 items-center justify-center rounded-2xl border border-border bg-card shadow-xs">
                        <Icon className={cn("size-8", task.accentColor)} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
