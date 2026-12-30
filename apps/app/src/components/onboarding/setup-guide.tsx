"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { type ModuleBadgeId } from "@coridawn/ui";
import {
  Illustration,
  type IllustrationName,
} from "@coridawn/ui/components/ui/illustration";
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
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useCompanyHref } from "@/lib/company-urls";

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
  moduleId?: ModuleBadgeId;
  illustration: IllustrationName;
  benefitTag?: string;
  serverDone: boolean;
}

interface SetupGuideProps {
  companyName: string;
  initialTasks?: SetupTask[];
  onCompleteAll?: () => void;
}

const STORAGE_COLLAPSED_KEY = "indisoftpro_setup_guide_collapsed";

export function SetupGuide({ companyName, initialTasks }: SetupGuideProps) {
  const hrefFor = useCompanyHref();
  // Track open accordion step (default: 0)
  const [activeStep, setActiveStep] = React.useState<number | null>(0);
  const [isCollapsed, setIsCollapsed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedCollapsed = localStorage.getItem(STORAGE_COLLAPSED_KEY);
        if (savedCollapsed !== null) {
          setIsCollapsed(savedCollapsed === "true");
        }
      } catch {
        // ignore
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const defaultTasks: SetupTask[] = React.useMemo(
    () => [
      {
        id: "item",
        title: "Add your first item or service",
        subtitle: "Track inventory, prices, units, and GST tax rates.",
        description:
          "Add items or services you buy and sell. Coridawn automatically computes your stock valuation, warns on low stock, and populates tax slabs in sales and purchases.",
        primaryAction: {
          label: "Add item",
          href: "/items/new",
        },
        secondaryAction: {
          label: "Import from spreadsheet",
          href: "/import",
        },
        icon: PackageIcon,
        accentColor: "text-foreground",
        moduleId: "inventory",
        illustration: "inventory-items-empty",
        benefitTag: "HSN & stock",
        serverDone: false,
      },
      {
        id: "sale",
        title: "Issue a GST sales invoice",
        subtitle:
          "Bill customers with automatic CGST, SGST, IGST calculations.",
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
        moduleId: "sales",
        illustration: "sales-invoices-empty",
        benefitTag: "Auto GST & UPI",
        serverDone: false,
      },
      {
        id: "parties",
        title: "Add customers & suppliers",
        subtitle: "Maintain party accounts, GSTINs, and credit terms.",
        description:
          "Keep complete customer and vendor profiles with verified GSTIN, state code, credit limits, and contact details for automated payment reminders.",
        primaryAction: {
          label: "Add customer or party",
          href: "/parties",
        },
        secondaryAction: {
          label: "Import contacts",
          href: "/import",
        },
        icon: UsersIcon,
        accentColor: "text-ai",
        moduleId: "parties",
        illustration: "parties-empty",
        benefitTag: "GSTIN & dues",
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
        moduleId: "gst",
        illustration: "compliance-gst-empty",
        benefitTag: "GSTR-1 & 3B",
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
        moduleId: "banking",
        illustration: "banking-reconciliation-empty",
        benefitTag: "UPI & bank sync",
        serverDone: false,
      },
    ],
    [],
  );

  const tasks =
    initialTasks && initialTasks.length > 0 ? initialTasks : defaultTasks;

  const isTaskCompleted = (task: SetupTask): boolean => {
    return Boolean(task.serverDone);
  };

  const completedCount = tasks.filter((t) => isTaskCompleted(t)).length;
  const progressPercent = Math.round((completedCount / tasks.length) * 100);
  const allCompleted = completedCount === tasks.length;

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
      className="w-full max-w-4xl rounded-card border-0 bg-card p-card-pad sm:p-gutter shadow-container"
    >
      {/* Setup Guide Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-border/80">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-semibold text-foreground tracking-tight">
              Setup guide
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
              {completedCount} of {tasks.length} tasks complete
            </span>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Use this guide to get {companyName} fully configured and ready for
            business.
          </p>

          {/* Smooth progress bar */}
          <div className="pt-1.5 flex items-center gap-3">
            <div className="h-1.5 w-44 rounded-full bg-surface-secondary overflow-hidden">
              <div
                className="h-full w-full origin-left bg-foreground rounded-full transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{ transform: `scaleX(${progressPercent / 100})` }}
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
            variant="tertiary"
            size="sm"
            onClick={toggleCollapsed}
            className="rounded-md text-xs font-medium text-muted-foreground hover:text-foreground border-transparent gap-1.5"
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
            <div className="my-3 flex items-center justify-between rounded-xl bg-shell-bg/80 p-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-full bg-success text-primary-foreground shadow-100">
                  <CheckIcon aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold text-foreground">
                    All setup tasks completed!
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Your company is completely configured. You can start
                    creating transactions anytime.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tasks.map((task, idx) => {
            const isCompleted = isTaskCompleted(task);
            const isExpanded = activeStep === idx;

            return (
              <div key={task.id} className="py-2 transition-colors">
                {/* Task Accordion Row Header */}
                <Button
                  type="button"
                  variant="tertiary"
                  aria-expanded={isExpanded}
                  onClick={() => toggleAccordion(idx)}
                  className={cn(
                    "h-auto w-full justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left font-normal transition-colors [&>span]:w-full [&>span]:justify-between",
                    isExpanded
                      ? "bg-surface-secondary/60 hover:bg-surface-secondary/70"
                      : "hover:bg-surface-secondary/40",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    {/* Server-derived completion status indicator */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                        isCompleted
                          ? "bg-primary text-primary-foreground"
                          : isExpanded
                            ? "bg-primary-subtle text-primary"
                            : "bg-surface-secondary text-muted-foreground",
                      )}
                    >
                      {isCompleted ? (
                        <CheckIcon className="size-3.5" aria-hidden="true" />
                      ) : (
                        idx + 1
                      )}
                    </span>

                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block truncate text-sm tracking-tight",
                          isCompleted
                            ? "font-medium text-muted-foreground line-through"
                            : "font-semibold text-foreground",
                        )}
                      >
                        {task.title}
                      </span>
                      {!isExpanded && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {task.subtitle}
                        </span>
                      )}
                    </span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2">
                    {isCompleted ? (
                      <Badge variant="success-light">Done</Badge>
                    ) : task.benefitTag ? (
                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {task.benefitTag}
                      </span>
                    ) : null}
                    <ChevronDownIcon
                      aria-hidden="true"
                      className={cn(
                        "size-4 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
                        isExpanded && "rotate-180",
                      )}
                    />
                  </span>
                </Button>

                {/* Expanded Step Body */}
                {isExpanded && (
                  <div className="pt-2 pb-1 sm:pl-9">
                    <div className="flex flex-col gap-4 rounded-xl bg-shell-bg/80 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="max-w-lg space-y-3">
                        <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                          {task.description}
                        </p>

                        {/* Action buttons */}
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <Button
                            variant="primary"
                            size="sm"
                            shape="pill"
                            render={
                              <Link href={hrefFor(task.primaryAction.href)} />
                            }
                          >
                            <span>{task.primaryAction.label}</span>
                            <ArrowRightIcon
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </Button>

                          {task.secondaryAction && (
                            <Button
                              variant="secondary"
                              size="sm"
                              render={
                                <Link
                                  href={hrefFor(task.secondaryAction.href)}
                                />
                              }
                            >
                              {task.secondaryAction.label}
                            </Button>
                          )}
                        </div>
                      </div>

                      <Illustration
                        name={task.illustration}
                        size="sm"
                        className="hidden shrink-0 sm:block"
                      />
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
