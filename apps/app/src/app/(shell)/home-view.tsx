"use client";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  SparklesIcon,
  ArrowRightIcon,
  ClockIcon,
  PlusIcon,
  MicIcon,
  CheckIcon,
  PackageIcon,
  UsersIcon,
  SalesIcon,
  TaxesIcon,
  UploadIcon,
  TriangleAlertIcon,
  LandmarkIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "@/components/shell/ai-panel-context";
import { SetupGuide, type SetupTask } from "@/components/onboarding/setup-guide";
import type { DashboardData } from "@/lib/dashboard-data";
import type { ChecklistItem } from "@indisoftpro/services/automation";
import { cn } from "@indisoftpro/ui/lib/utils";

interface HomeViewProps {
  companyName: string;
  userName: string;
  isDemo?: boolean;
  dashboardData: DashboardData;
  checklist?: ChecklistItem[];
}

interface SetupCardItem {
  id: string;
  title: string;
  description: string;
  href: string;
  actionText: string;
  done: boolean;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithSpeech {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

export function HomeView({
  companyName,
  dashboardData,
  checklist = [],
}: HomeViewProps) {
  const { ask } = useAiPanel();
  const [prompt, setPrompt] = React.useState("");
  const [isFocused, setIsFocused] = React.useState(false);
  const [isListening, setIsListening] = React.useState(false);
  const [hasSpeechSupport] = React.useState(() => {
    if (typeof window === "undefined") return false;
    const win = window as unknown as WindowWithSpeech;
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  });
  const recognitionRef = React.useRef<SpeechRecognitionInstance | null>(null);

  const completedChecklist = checklist.filter((c) => c.done).length;
  const totalChecklist = checklist.length || 5;

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const win = window as unknown as WindowWithSpeech;
      const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recog = new SpeechRecognition();
        recog.lang = "en-IN";
        recog.continuous = false;
        recog.interimResults = false;

        recog.onresult = (event) => {
          const transcript = event.results[0]?.[0]?.transcript;
          if (transcript) {
            setPrompt(transcript);
          }
          setIsListening(false);
        };

        recog.onerror = () => setIsListening(false);
        recog.onend = () => setIsListening(false);

        recognitionRef.current = recog;
      }
    }
  }, []);

  const toggleMic = () => {
    if (!hasSpeechSupport || !recognitionRef.current) {
      ask("Voice input requested");
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      setIsListening(true);
      recognitionRef.current.start();
    }
  };

  const handleSendPrompt = (textToSend?: string) => {
    const q = (textToSend ?? prompt).trim();
    if (!q) return;
    setPrompt("");
    setIsFocused(false);
    ask(q);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSendPrompt();
    } else if (e.key === "Escape") {
      setIsFocused(false);
    }
  };

  // Twin 05: Arrow-prefixed suggestion list shown when composer is focused
  const suggestions = [
    {
      label: "Create a sales invoice",
      onClick: () => handleSendPrompt("Create a sales invoice"),
      active: true,
    },
    {
      label: "Help me add items and opening stock",
      onClick: () => handleSendPrompt("Help me add items and opening stock"),
    },
    {
      label: "Show who owes me money this month",
      onClick: () => handleSendPrompt("Show who owes me money this month"),
    },
    {
      label: "Check my GST summary for this period",
      onClick: () => handleSendPrompt("Check my GST summary for this period"),
    },
    {
      label: "Record a supplier bill or expense",
      onClick: () => handleSendPrompt("Record a supplier bill or expense"),
    },
    {
      label: "Explain how to import bank statements",
      onClick: () => handleSendPrompt("Explain how to import bank statements"),
    },
  ];

  // Setup Guide Tasks with live database status
  const setupTasks: SetupTask[] = React.useMemo(() => {
    const openingCheck =
      checklist.find((c) => c.key === "opening")?.done ?? false;
    const saleCheck = checklist.find((c) => c.key === "sale")?.done ?? false;
    const bankCheck = checklist.find((c) => c.key === "bank")?.done ?? false;
    const gstCheck = checklist.find((c) => c.key === "gst")?.done ?? true;

    return [
      {
        id: "item",
        title: "Add your first item or service",
        subtitle: "Track inventory, prices, units, and GST tax rates.",
        description:
          "Add items or services you buy and sell. Indisoftpro automatically computes your stock valuation, warns on low stock, and populates tax slabs in sales and purchases.",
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
        serverDone: openingCheck || dashboardData.recent.length > 0,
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
        serverDone: saleCheck || dashboardData.recent.length > 0,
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
          href: "/imports",
        },
        icon: UsersIcon,
        accentColor: "text-ai",
        serverDone: dashboardData.topCustomers.length > 0,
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
        serverDone: gstCheck,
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
        serverDone: bankCheck,
      },
    ];
  }, [checklist, dashboardData]);

  // Twin 06: 3-column Setup Cards Grid with soft rounded icon tiles (Brand Rule)
  const setupCards: SetupCardItem[] = [
    {
      id: "item",
      title: "Add your first item",
      description:
        "Start with a name, HSN/SAC code, unit, and sale price. You can always add batch or godown details later.",
      href: "/items/new",
      actionText: "Add item",
      done: dashboardData.recent.length > 0,
      icon: PlusIcon,
      accentClass: "text-foreground",
    },
    {
      id: "sale",
      title: "Create a tax invoice",
      description:
        "Issue a GST-compliant sales invoice with automatic CGST, SGST, or IGST calculation and print layout.",
      href: "/vouchers/new?type=sales",
      actionText: "Create invoice",
      done: dashboardData.recent.length > 0,
      icon: SalesIcon,
      accentClass: "text-brand",
    },
    {
      id: "banking",
      title: "Set up bank & UPI",
      description:
        "Connect your current account or add a UPI ID so customers can pay you directly from shared invoices.",
      href: "/banking",
      actionText: "Configure banking",
      done: false,
      icon: LandmarkIcon,
      accentClass: "text-interactive",
    },
    {
      id: "gst",
      title: "Configure GST & e-invoicing",
      description:
        "Verify your state code, GSTIN, default tax slabs, and e-invoice credentials before filing returns.",
      href: "/gst/settings",
      actionText: "Review GST setup",
      done: true,
      badge: "GST ready",
      icon: TaxesIcon,
      accentClass: "text-success",
    },
    {
      id: "parties",
      title: "Add customers & suppliers",
      description:
        "Maintain party GSTINs, billing addresses, credit limits, and opening receivable or payable balances.",
      href: "/parties",
      actionText: "Add party",
      done: dashboardData.topCustomers.length > 0,
      icon: UsersIcon,
      accentClass: "text-ai",
    },
    {
      id: "import",
      title: "Import existing records",
      description:
        "Bring your chart of accounts, stock items, and party balances from XML or spreadsheet backups.",
      href: "/imports",
      actionText: "Import data",
      done: false,
      badge: `${completedChecklist}/${totalChecklist} tasks completed`,
      icon: UploadIcon,
      accentClass: "text-warning",
    },
  ];

  const salesKpi = dashboardData.kpis.find((k) => k.key === "sales");
  const cashKpi = dashboardData.kpis.find(
    (k) => k.key === "cash" || k.key === "bank",
  );
  const overdueTotal = dashboardData.overdue.reduce((acc, row) => {
    try {
      return acc.plus(new Decimal(row.amount || "0"));
    } catch {
      return acc;
    }
  }, new Decimal(0));

  return (
    <div className="flex flex-col items-center px-4 py-8 sm:px-8 sm:py-10 w-full max-w-[1040px] mx-auto">
      {/* Centered Two-Line Greeting (Twins 05 & 06) */}
      <div className="text-center space-y-1 pt-2 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground leading-tight">
          <span className="block">Welcome to Indisoftpro</span>
          <span className="block">
            Let&apos;s set up{" "}
            <span className="underline decoration-dotted decoration-muted-foreground/60 underline-offset-6">
              {companyName}
            </span>
          </span>
        </h1>
      </div>

      {/* Centered Composer Card (Twins 05 & 06: 660px max width, Recents + Plus + Mic) */}
      <div
        data-home-composer=""
        className="w-full max-w-[660px] rounded-2xl border border-border bg-card px-4 pt-3.5 pb-3 shadow-(--p-shadow-100) transition-shadow focus-within:shadow-(--p-shadow-input-focus) focus-within:border-border-strong"
      >
        <Input
          aria-label="Work with Assistant"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder="Work with Assistant"
          className="h-9 border-0! bg-transparent px-0 text-sm text-foreground shadow-none! ring-0! focus-visible:ring-0! focus-visible:border-transparent! placeholder:text-muted-foreground"
        />

        <div className="mt-3 flex items-center justify-between">
          {/* Left: Assistant avatar badge */}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Open Assistant"
            onClick={() => ask(prompt.trim() || "How can you help with my books?")}
            className="flex size-7 items-center justify-center rounded-full bg-ai/15 text-ai hover:bg-ai/25 hover:text-ai border-transparent"
          >
            <SparklesIcon className="size-4" />
          </Button>

          {/* Right: Recents | + | Mic */}
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => ask("Show my recent questions")}
              className="h-7 rounded-full px-2.5 text-xs font-medium text-foreground hover:bg-surface-secondary gap-1.5 border-transparent"
            >
              <ClockIcon className="size-3.5 text-muted-foreground" />
              <span>Recents</span>
            </Button>

            <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Attach file or bill"
              onClick={() => ask("Attach a supplier bill")}
              className="size-7 rounded-full text-foreground hover:bg-surface-secondary border-transparent"
            >
              <PlusIcon className="size-4" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Voice input"
              onClick={toggleMic}
              className={cn(
                "size-7 rounded-full text-foreground hover:bg-surface-secondary border-transparent",
                isListening && "bg-destructive/10 text-destructive animate-pulse",
              )}
            >
              <MicIcon className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Twin 05: Arrow-prefixed suggestion list shown when composer is focused (D-12) */}
      {isFocused && (
        <div
          data-home-suggestions=""
          role="listbox"
          aria-label="Suggested prompts"
          className="mt-3 w-full max-w-[660px] space-y-1"
        >
          {suggestions.map((item, idx) => (
            <Button
              key={item.label}
              type="button"
              variant="ghost"
              role="option"
              aria-selected={idx === 0}
              onMouseDown={(e) => {
                e.preventDefault();
                item.onClick();
              }}
              onClick={() => item.onClick()}
              className={cn(
                "flex h-9 w-full items-center justify-start gap-3 rounded-full px-4 text-left text-body-lg text-foreground transition-colors border-transparent",
                idx === 0
                  ? "bg-surface-secondary font-medium"
                  : "hover:bg-surface-secondary/80 font-normal",
              )}
            >
              <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{item.label}</span>
            </Button>
          ))}
        </div>
      )}

      {/* Setup Guide (Accordion checklist with progress and actions) */}
      <div className="mt-8 w-full flex justify-center">
        <SetupGuide
          companyName={companyName}
          initialTasks={setupTasks}
        />
      </div>

      {/* Twin 06: 3-Column Setup Cards Grid with Soft Rounded Icon Tiles */}
      <div
        data-home-setup-grid=""
        className="mt-8 grid w-full max-w-[920px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {setupCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.id}
              data-slot="card"
              className="flex flex-col justify-between rounded-lg border border-border bg-card p-3 shadow-(--p-shadow-100) transition-shadow hover:shadow-(--p-shadow-200)"
            >
              <div>
                {/* Soft rounded illustration tile using our icon barrel (Brand Rule) */}
                <div className="relative mb-3.5 flex h-36 w-full items-center justify-center overflow-hidden rounded-xl bg-surface-secondary">
                  {card.badge && (
                    <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-chip-selected px-2.5 py-1 text-xs font-medium text-white">
                      {card.done && <CheckIcon className="size-3 text-white" />}
                      <span>{card.badge}</span>
                    </span>
                  )}
                  <div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-card shadow-(--p-shadow-100)">
                    <Icon className={cn("size-6", card.accentClass)} />
                  </div>
                </div>

                <div className="px-1.5">
                  <h2 className="text-sm font-semibold text-foreground leading-snug">
                    {card.title}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                    {card.description}
                  </p>
                </div>
              </div>

              <div className="mt-4 px-1.5 pb-1 pt-2">
                <Button
                  variant="secondary"
                  size="sm"
                  render={<Link href={card.href} />}
                  className="rounded-full px-3.5 text-xs font-semibold"
                >
                  {card.actionText}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Business Summary Strip (Real Database Data Only — Zero Hardcoded Mock Values) */}
      {(dashboardData.recent.length > 0 || dashboardData.overdue.length > 0) && (
        <div className="mt-8 w-full max-w-[920px] space-y-4">
          <div
            data-slot="card"
            className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-card p-4 sm:grid-cols-3 sm:divide-y-0 sm:divide-x"
          >
            <div className="py-2 sm:py-0 sm:pr-4">
              <span className="text-xs font-medium text-muted-foreground">
                Sales recorded
              </span>
              <div className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                <Money value={salesKpi?.value ?? "0.00"} />
              </div>
              <span className="text-xs text-muted-foreground">
                {dashboardData.recent.length} recent entries
              </span>
            </div>

            <div className="py-2 sm:py-0 sm:px-4">
              <span className="text-xs font-medium text-muted-foreground">
                Cash &amp; bank balance
              </span>
              <div className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                <Money value={cashKpi?.value ?? "0.00"} />
              </div>
              <span className="text-xs text-muted-foreground">
                From active accounts
              </span>
            </div>

            <div className="py-2 sm:py-0 sm:pl-4">
              <span className="text-xs font-medium text-muted-foreground">
                Overdue receivables
              </span>
              <div className="mt-1 text-lg font-semibold text-destructive tabular-nums">
                <Money value={overdueTotal.toFixed(2)} />
              </div>
              <span className="text-xs text-muted-foreground">
                {dashboardData.overdue.length} overdue invoices
              </span>
            </div>
          </div>

          {dashboardData.overdue.length > 0 && (
            <div
              data-slot="card"
              className="rounded-lg border border-border bg-card p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TriangleAlertIcon className="size-4 text-warning" />
                  <h3 className="text-xs font-semibold text-foreground">
                    Overdue customer invoices
                  </h3>
                </div>
                <Link
                  href="/vouchers?type=sales"
                  className="text-xs font-medium text-interactive hover:underline"
                >
                  View all
                </Link>
              </div>
              <div className="divide-y divide-border">
                {dashboardData.overdue.slice(0, 3).map((item) => (
                  <div
                    key={item.voucherId}
                    className="flex items-center justify-between gap-4 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-foreground">
                        {item.partyName}
                      </div>
                      <div className="text-2xs text-muted-foreground">
                        {item.voucherNumber} • Due {item.dueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-destructive tabular-nums">
                        <Money value={item.amount} />
                      </span>
                      <Button
                        render={<Link href={`/vouchers/${item.voucherId}`} />}
                        variant="secondary"
                        size="sm"
                        className="h-7 rounded-full px-3 text-xs"
                      >
                        Open
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
