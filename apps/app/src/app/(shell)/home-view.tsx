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
  SendIcon,
  ClockIcon,
  PlusIcon,
  MicIcon,
  CheckIcon,
  PackageIcon,
  UsersIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "@/components/shell/ai-panel-context";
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

// 6 Setup Tasks with Custom SVG Illustrations (in brand tints)
interface SetupCardItem {
  id: string;
  title: string;
  description: string;
  href: string;
  actionText: string;
  done: boolean;
  illustration: React.ReactNode;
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
  userName,
  isDemo = false,
  dashboardData,
  checklist: _checklist = [],
}: HomeViewProps) {
  const { ask } = useAiPanel();
  const [prompt, setPrompt] = React.useState("");
  const [, setIsFocused] = React.useState(false);
  const [isListening, setIsListening] = React.useState(false);
  const [hasSpeechSupport] = React.useState(() => {
    if (typeof window === "undefined") return false;
    const win = window as unknown as WindowWithSpeech;
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  });
  const recognitionRef = React.useRef<SpeechRecognitionInstance | null>(null);

  // Setup completion check
  const totalTasks = 6;
  const itemsCount = dashboardData.topCustomers.length > 0 || isDemo;
  const salesCount = dashboardData.recent.length > 0 || isDemo;

  const [setupCardsState] = React.useState<Record<string, boolean>>({
    item: itemsCount,
    party: dashboardData.topCustomers.length > 0 || isDemo,
    sale: salesCount,
    gst: true,
    import: false,
    team: false,
  });

  const completedTasksCount =
    Object.values(setupCardsState).filter(Boolean).length;
  const defaultToSetup = !isDemo && dashboardData.recent.length === 0;
  const [viewMode, setViewMode] = React.useState<"setup" | "briefing">(
    defaultToSetup ? "setup" : "briefing",
  );

  // Speech Recognition (en-IN)
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const win = window as unknown as WindowWithSpeech;
      const SpeechClass = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechClass) {
        const recog = new SpeechClass();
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
    if (!recognitionRef.current) return;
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
    ask(q);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSendPrompt();
    }
  };

  // Twin H2 Suggestion Trigger Rows
  const suggestions = [
    {
      title: "Add a sale",
      desc: "Create and print customer invoice",
      href: "/vouchers/new?type=sales",
      isAction: true,
    },
    {
      title: "Who owes me money?",
      desc: "Outstanding customer receivables & dues",
      action: () => handleSendPrompt("Who owes me money?"),
    },
    {
      title: "Show this month's sales",
      desc: "Revenue breakdown and invoices this month",
      action: () => handleSendPrompt("Show this month's sales"),
    },
    {
      title: "Add an item",
      desc: "Create goods or service product",
      href: "/items/new",
      isAction: true,
    },
  ];

  // Setup Cards Data with Clean SVGs in Brand Tints
  const setupCards: SetupCardItem[] = [
    {
      id: "item",
      title: "Add your first item",
      description:
        "Track inventory, unit conversions, cost prices and HSN codes.",
      href: "/items/new",
      actionText: setupCardsState.item ? "Add another" : "Add item",
      done: Boolean(setupCardsState.item),
      illustration: (
        <svg
          viewBox="0 0 160 80"
          className="size-full"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="30"
            y="20"
            width="100"
            height="44"
            rx="8"
            fill="var(--surface-secondary)"
          />
          <path
            d="M44 32H74M44 42H64M44 52H56"
            stroke="var(--border-strong)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect
            x="88"
            y="28"
            width="32"
            height="28"
            rx="6"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <path
            d="M104 36V48M98 42H110"
            stroke="var(--interactive-primary)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      ),
    },
    {
      id: "party",
      title: "Add a customer or supplier",
      description:
        "Save party contacts, GSTIN numbers, billing addresses and credit terms.",
      href: "/parties",
      actionText: setupCardsState.party ? "Add another" : "Add customer",
      done: Boolean(setupCardsState.party),
      illustration: (
        <svg
          viewBox="0 0 160 80"
          className="size-full"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="25"
            y="16"
            width="110"
            height="50"
            rx="8"
            fill="var(--surface-secondary)"
          />
          <circle
            cx="56"
            cy="38"
            r="14"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <circle cx="56" cy="35" r="5" fill="var(--border-strong)" />
          <path
            d="M47 47C47 43 51 41 56 41C61 41 65 43 65 47"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <rect
            x="80"
            y="30"
            width="42"
            height="6"
            rx="3"
            fill="var(--border-strong)"
          />
          <rect
            x="80"
            y="42"
            width="28"
            height="5"
            rx="2.5"
            fill="var(--border)"
          />
        </svg>
      ),
    },
    {
      id: "sale",
      title: "Make your first sale",
      description:
        "Create and print professional GST tax invoices or delivery challans.",
      href: "/vouchers/new?type=sales",
      actionText: setupCardsState.sale ? "Create another" : "Make a sale",
      done: Boolean(setupCardsState.sale),
      illustration: (
        <svg
          viewBox="0 0 160 80"
          className="size-full"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="35"
            y="14"
            width="90"
            height="54"
            rx="8"
            fill="var(--surface-secondary)"
          />
          <rect
            x="47"
            y="24"
            width="66"
            height="34"
            rx="4"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <path
            d="M57 32H75M57 40H85M57 48H70"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle
            cx="97"
            cy="40"
            r="7"
            fill="var(--success)"
            fillOpacity="0.15"
          />
          <path
            d="M94 40L96 42L100 38"
            stroke="var(--success)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    {
      id: "gst",
      title: "Set up GST & taxes",
      description:
        "Configure your GSTIN, default tax rates (18%, 12%, 5%) and state rules.",
      href: "/gst",
      actionText: "Review tax setup",
      done: Boolean(setupCardsState.gst),
      illustration: (
        <svg
          viewBox="0 0 160 80"
          className="size-full"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="30"
            y="18"
            width="100"
            height="46"
            rx="8"
            fill="var(--surface-secondary)"
          />
          <path
            d="M80 26L98 33V45C98 52 90 58 80 61C70 58 62 52 62 45V33L80 26Z"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <path
            d="M75 43L78 46L85 39"
            stroke="var(--interactive-primary)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    {
      id: "import",
      title: "Import your old data",
      description:
        "Bring opening stock, accounts and parties directly from previous software or Excel files.",
      href: "/import",
      actionText: "Import data",
      done: Boolean(setupCardsState.import),
      illustration: (
        <svg
          viewBox="0 0 160 80"
          className="size-full"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="32"
            y="18"
            width="96"
            height="46"
            rx="8"
            fill="var(--surface-secondary)"
          />
          <rect
            x="46"
            y="28"
            width="28"
            height="26"
            rx="4"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <path
            d="M82 41H98M94 37L98 41L94 45"
            stroke="var(--interactive-primary)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect
            x="106"
            y="28"
            width="24"
            height="26"
            rx="4"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
        </svg>
      ),
    },
    {
      id: "team",
      title: "Invite your accountant",
      description:
        "Give your Chartered Accountant read/write access to review your books.",
      href: "/settings",
      actionText: "Invite CA",
      done: Boolean(setupCardsState.team),
      illustration: (
        <svg
          viewBox="0 0 160 80"
          className="size-full"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="30"
            y="18"
            width="100"
            height="46"
            rx="8"
            fill="var(--surface-secondary)"
          />
          <circle
            cx="68"
            cy="36"
            r="10"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <circle
            cx="92"
            cy="36"
            r="10"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <path
            d="M77 41L83 41"
            stroke="var(--interactive-primary)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M60 52C60 48 64 47 68 47C72 47 76 48 76 52"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M84 52C84 48 88 47 92 47C96 47 100 48 100 52"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      ),
    },
  ];

  // Briefing metrics
  const salesKpi = dashboardData.kpis.find((k) => k.key === "sales");
  const cashKpi = dashboardData.kpis.find((k) => k.key === "cash_and_bank");
  const overdueTotal = dashboardData.overdue.reduce((acc, row) => {
    try {
      return acc.plus(new Decimal(row.amount || "0"));
    } catch {
      return acc;
    }
  }, new Decimal(0));

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 max-w-5xl mx-auto w-full">
      {/* Top Bar with Mode Switcher Pill */}
      <div className="flex items-center justify-between">
        <div className="text-xs text-text-secondary font-medium">
          Workspace •{" "}
          <span className="text-foreground font-semibold">{companyName}</span>
        </div>
        <div className="inline-flex items-center rounded-full bg-surface-secondary p-0.5 border border-border">
          <Button
            variant={viewMode === "setup" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("setup")}
            className={cn(
              "rounded-full text-xs h-7 px-3 font-medium",
              viewMode === "setup" && "bg-card text-foreground shadow-xs",
            )}
          >
            Setup Guide ({completedTasksCount}/{totalTasks})
          </Button>
          <Button
            variant={viewMode === "briefing" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("briefing")}
            className={cn(
              "rounded-full text-xs h-7 px-3 font-medium",
              viewMode === "briefing" && "bg-card text-foreground shadow-xs",
            )}
          >
            Briefing
          </Button>
        </div>
      </div>

      {/* Centered Greeting (Twin H1) */}
      <div className="text-center space-y-2 pt-2 pb-1">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
          Hello {userName}. Welcome to Indisoftpro. Let&apos;s set up{" "}
          <span className="underline decoration-border-strong underline-offset-4 decoration-2">
            {companyName}
          </span>
        </h1>
        <p className="text-sm text-text-secondary max-w-lg mx-auto">
          Ask questions in plain English or Hinglish, record transactions, and
          track your business in real time.
        </p>
      </div>

      {/* Sidekick Composer (Twin H1 / H2) */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-card transition-all focus-within:ring-2 focus-within:ring-ai/30 focus-within:border-ai/50">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ai/10 text-ai">
            <SparklesIcon className="size-4" />
          </div>
          <span className="text-xs font-semibold text-foreground">
            Sidekick
          </span>
          <span className="text-[11px] text-text-secondary">
            • Your accounting assistant
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Sidekick anything about your business..."
            className="border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0 placeholder:text-text-secondary"
          />
          {hasSpeechSupport && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleMic}
              title={
                isListening
                  ? "Listening... click to stop"
                  : "Voice input (en-IN)"
              }
              className={cn(
                "size-8 rounded-full shrink-0 text-text-secondary hover:text-foreground",
                isListening && "text-critical animate-pulse bg-critical/10",
              )}
            >
              <MicIcon className="size-4" />
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => handleSendPrompt()}
            disabled={!prompt.trim()}
            className="rounded-full px-3.5 py-1.5 gap-1.5 h-8 shrink-0"
          >
            <SendIcon className="size-3.5" />
            <span>Ask</span>
          </Button>
        </div>

        {/* Suggestion Rows with Arrows (Twin H2) */}
        <div className="mt-3.5 pt-3 border-t border-border/60">
          <div className="text-[11px] font-medium text-text-secondary mb-2 px-1">
            Suggested actions &amp; queries:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {suggestions.map((item) => {
              if (item.isAction && item.href) {
                return (
                  <Link
                    key={item.title}
                    href={item.href}
                    className="group flex items-center justify-between rounded-lg px-2.5 py-2 hover:bg-surface-secondary transition-colors text-left"
                  >
                    <div>
                      <div className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        {item.desc}
                      </div>
                    </div>
                    <ArrowRightIcon className="size-3.5 text-text-secondary group-hover:text-foreground group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </Link>
                );
              }
              return (
                <div
                  key={item.title}
                  role="button"
                  tabIndex={0}
                  onClick={() => item.action?.()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      item.action?.();
                    }
                  }}
                  className="group flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 hover:bg-surface-secondary transition-colors text-left w-full"
                >
                  <div>
                    <div className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-text-secondary">
                      {item.desc}
                    </div>
                  </div>
                  <ArrowRightIcon className="size-3.5 text-text-secondary group-hover:text-foreground group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                </div>
              );
            })}
          </div>
        </div>

        {/* Toolbar Footer */}
        <div className="mt-3 pt-2.5 border-t border-border/40 flex items-center justify-between text-xs text-text-secondary">
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => ask("Show my recent activity")}
              className="h-6 px-2 text-[11px] text-text-secondary hover:text-foreground gap-1"
            >
              <ClockIcon className="size-3" />
              <span>Recents</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => ask("Attach bill photo")}
              className="h-6 px-2 text-[11px] text-text-secondary hover:text-foreground gap-1"
            >
              <PlusIcon className="size-3" />
              <span>Attach</span>
            </Button>
          </div>
          <span className="text-[11px] text-text-secondary hidden sm:inline">
            Sidekick creates drafts only • AI does not post entries
          </span>
        </div>
      </div>

      <p className="text-[11px] text-text-secondary text-center -mt-3">
        Sidekick can make mistakes. Verify important numbers with your
        accountant.
      </p>

      {/* VIEW MODE: Setup Guide Cards Grid (Twin H1 / H2) */}
      {viewMode === "setup" && (
        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Getting started setup checklist
              </h2>
              <span className="inline-flex items-center rounded-full bg-surface-secondary px-2.5 py-0.5 text-xs font-medium text-text-secondary border border-border">
                {completedTasksCount} of {totalTasks} tasks done
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setViewMode("briefing")}
              className="text-xs text-text-secondary hover:text-foreground"
            >
              Skip to live briefing →
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {setupCards.map((card) => (
              <div
                key={card.id}
                className={cn(
                  "flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:shadow-card",
                  card.done && "bg-surface/50 border-border/70",
                )}
              >
                <div>
                  <div className="h-20 w-full rounded-lg bg-surface-secondary mb-3 flex items-center justify-center overflow-hidden">
                    {card.illustration}
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-xs text-foreground leading-snug">
                      {card.title}
                    </h3>
                    {card.done && (
                      <span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
                        <CheckIcon className="size-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-secondary mt-1 leading-normal">
                    {card.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-border/50 flex items-center justify-between">
                  <Button
                    render={<Link href={card.href} />}
                    size="sm"
                    variant={card.done ? "outline" : "primary"}
                    className={cn(
                      "text-xs h-7 px-3",
                      !card.done && "rounded-full",
                    )}
                  >
                    {card.actionText}
                  </Button>
                  <span className="text-[11px] font-medium text-text-secondary">
                    {card.done ? "Completed" : "Pending"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW MODE: Live Briefing Dashboard */}
      {viewMode === "briefing" && (
        <div className="space-y-6 pt-2">
          {/* Today Strip */}
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
            <div className="p-2 sm:px-4 sm:first:pl-0">
              <span className="text-xs text-text-secondary font-medium">
                Sales recorded
              </span>
              <div className="mt-1 text-xl font-semibold text-foreground tracking-tight tabular-nums">
                <Money value={salesKpi?.value ?? "0.00"} />
              </div>
              <span className="text-[11px] text-text-secondary">
                {dashboardData.recent.length} recent transactions
              </span>
            </div>

            <div className="p-2 sm:px-4">
              <span className="text-xs text-text-secondary font-medium">
                Money in bank &amp; cash
              </span>
              <div className="mt-1 text-xl font-semibold text-foreground tracking-tight tabular-nums">
                <Money value={cashKpi?.value ?? "0.00"} />
              </div>
              <span className="text-[11px] text-text-secondary">
                Settled account balances
              </span>
            </div>

            <div className="p-2 sm:px-4 sm:last:pr-0">
              <span className="text-xs text-text-secondary font-medium">
                Customers owe you
              </span>
              <div className="mt-1 text-xl font-semibold text-critical tracking-tight tabular-nums">
                <Money value={overdueTotal.toFixed(2)} />
              </div>
              <span className="text-[11px] text-text-secondary">
                {dashboardData.overdue.length} overdue invoices
              </span>
            </div>
          </div>

          {/* Needs Attention Section */}
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <TriangleAlertIcon className="size-4 text-warning" />
                <h3 className="text-xs font-semibold text-foreground">
                  Needs your attention
                </h3>
              </div>
              <span className="text-[11px] text-text-secondary">
                {dashboardData.overdue.length} items flagged
              </span>
            </div>

            {dashboardData.overdue.length === 0 ? (
              <div className="rounded-lg bg-surface-secondary/50 p-4 text-center text-xs text-text-secondary">
                All caught up! No overdue customer balances or critical stock
                warnings today.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {dashboardData.overdue.slice(0, 4).map((item, idx) => (
                  <div
                    key={idx}
                    className="py-2.5 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        {item.partyName}
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        Invoice {item.voucherNumber} • Due {item.dueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-critical tabular-nums">
                        <Money value={item.amount} />
                      </span>
                      <Button
                        render={<Link href={`/vouchers/${item.voucherId}`} />}
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                      >
                        Remind
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Customers & Top Items */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <UsersIcon className="size-4 text-primary" />
                    <h3 className="text-xs font-semibold text-foreground">
                      Top customers
                    </h3>
                  </div>
                  <Button
                    render={<Link href="/parties" />}
                    variant="ghost"
                    size="sm"
                    className="text-xs h-6 px-1.5 text-text-secondary"
                  >
                    View all
                  </Button>
                </div>
                {dashboardData.topCustomers.length === 0 ? (
                  <div className="py-6 text-center text-xs text-text-secondary">
                    No customer sales recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {dashboardData.topCustomers.map((cust, idx) => (
                      <div
                        key={idx}
                        className="py-2 flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-foreground">
                          {cust.name}
                        </span>
                        <span className="tabular-nums text-foreground">
                          <Money value={cust.revenue} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <PackageIcon className="size-4 text-primary" />
                    <h3 className="text-xs font-semibold text-foreground">
                      Recent transactions
                    </h3>
                  </div>
                  <Button
                    render={<Link href="/vouchers" />}
                    variant="ghost"
                    size="sm"
                    className="text-xs h-6 px-1.5 text-text-secondary"
                  >
                    View day book
                  </Button>
                </div>
                {dashboardData.recent.length === 0 ? (
                  <div className="py-6 text-center text-xs text-text-secondary">
                    No transactions recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {dashboardData.recent.slice(0, 5).map((entry, idx) => (
                      <div
                        key={idx}
                        className="py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-medium text-foreground">
                            {entry.partyName || "Direct entry"}
                          </div>
                          <div className="text-[11px] text-text-secondary">
                            {entry.voucherNumber} • {entry.date}
                          </div>
                        </div>
                        <span className="tabular-nums font-medium text-foreground">
                          <Money value={entry.amount} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
