"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  FileTextIcon,
  HistoryIcon,
  MicIcon,
  PackageIcon,
  PlusIcon,
  SalesIcon,
  SendIcon,
  SparklesIcon,
  TaxesIcon,
  UploadIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useOptionalShell } from "@/components/shell/shell-context";
import { useEffectsMode } from "@/hooks/use-effects-mode";
import type { DashboardData } from "@/lib/dashboard-data";

const SLASH_COMMANDS = [
  {
    cmd: "/invoice",
    label: "Create a GST sales invoice",
    hint: "Draft",
    prompt: "Create a new GST sales invoice step by step",
  },
  {
    cmd: "/bill",
    label: "Record a supplier purchase bill or expense",
    hint: "Draft",
    prompt: "Record a supplier purchase bill or operating expense",
  },
  {
    cmd: "/gst",
    label: "Preview GSTR-1 & GSTR-3B liability",
    hint: "Tax",
    prompt:
      "Preview my GSTR-1 and GSTR-3B summary, output tax, and eligible ITC for this period",
  },
  {
    cmd: "/remind",
    label: "Draft overdue payment reminders",
    hint: "Agentic",
    prompt:
      "Draft polite WhatsApp and email payment reminders for all overdue customer invoices",
  },
  {
    cmd: "/reconcile",
    label: "Match unmatched bank transactions",
    hint: "Banking",
    prompt:
      "Inspect unmatched bank feed entries and propose voucher matches for review",
  },
  {
    cmd: "/import",
    label: "Import Tally XML or Excel data",
    hint: "Setup",
    prompt:
      "Guide me through importing Tally XML or Excel ledgers, parties, and opening stock",
  },
];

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

export interface ScoutActionPill {
  id: string;
  label: string;
  count?: number | string;
  tone?: "default" | "warning" | "critical" | "info";
  icon?: React.ComponentType<{ className?: string }>;
  onClick: () => void;
}

export interface ScoutCommandStageProps {
  companyName: string;
  isFreshWorkspace: boolean;
  dashboardData: DashboardData;
  quickFixCount: number;
  completedSetupCount: number;
  totalSetupCount: number;
  onSubmitPrompt: (prompt: string) => void;
  onOpenQuickFix: () => void;
  onOpenSetup: () => void;
}

export function ScoutCommandStage({
  companyName,
  isFreshWorkspace,
  dashboardData,
  quickFixCount,
  completedSetupCount,
  totalSetupCount,
  onSubmitPrompt,
  onOpenQuickFix,
  onOpenSetup,
}: ScoutCommandStageProps) {
  const shell = useOptionalShell();
  const setHeroVisible = shell?.setHomeHeroComposerVisible;
  const effects = useEffectsMode();
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const recognitionRef = React.useRef<SpeechRecognitionInstance | null>(null);

  const [value, setValue] = React.useState("");
  const [dragOver, setDragOver] = React.useState(false);
  const [isListening, setIsListening] = React.useState(false);
  const [slashOpen, setSlashOpen] = React.useState(false);
  const [selectedSlashIdx, setSelectedSlashIdx] = React.useState(0);

  // Hide bottom CopilotFloatingDock while Hero Composer is in viewport
  React.useEffect(() => {
    const el = stageRef.current;
    if (!el || !setHeroVisible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setHeroVisible(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      setHeroVisible(false);
    };
  }, [setHeroVisible]);

  // Close slash popover on outside click
  React.useEffect(() => {
    if (!slashOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (!stageRef.current?.contains(e.target as Node)) {
        setSlashOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [slashOpen]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as WindowWithSpeech;
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) return;
    const recog = new SR();
    recog.lang = "en-IN";
    recog.continuous = false;
    recog.interimResults = false;
    recog.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setValue((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setIsListening(false);
    };
    recog.onerror = () => setIsListening(false);
    recog.onend = () => setIsListening(false);
    recognitionRef.current = recog;
  }, []);

  const filteredSlash = React.useMemo(() => {
    if (!value.startsWith("/")) return SLASH_COMMANDS;
    const q = value.slice(1).toLowerCase();
    return SLASH_COMMANDS.filter(
      (item) =>
        item.cmd.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q),
    );
  }, [value]);

  const handleSubmit = React.useCallback(
    (overridePrompt?: string) => {
      const q = (overridePrompt ?? value).trim();
      if (!q) return;
      setValue("");
      setSlashOpen(false);
      onSubmitPrompt(q);
    },
    [value, onSubmitPrompt],
  );

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    onSubmitPrompt(
      `I attached "${file.name}" (${Math.max(1, Math.round(file.size / 1024))} KB). Extract line items and draft the matching voucher or bank entry for review.`,
    );
  };

  const toggleMic = () => {
    if (!recognitionRef.current) {
      onSubmitPrompt("Voice input requested");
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

  // Build Shopify-style live-count horizontal action pills
  const actionPills: ScoutActionPill[] = React.useMemo(() => {
    const pills: ScoutActionPill[] = [];
    const drafts = dashboardData.catchUpMetrics?.draftVouchersCount ?? 0;
    const unmatchedBank =
      dashboardData.catchUpMetrics?.unreconciledBankCount ?? 0;

    if (drafts > 0) {
      pills.push({
        id: "drafts",
        label: "Post drafts",
        count: drafts,
        tone: "warning",
        icon: FileTextIcon,
        onClick: () =>
          handleSubmit(
            `Review my ${drafts} unposted draft vouchers, verify HSN/GSTIN fields, and stage them for posting.`,
          ),
      });
    }
    if (dashboardData.overdue.length > 0) {
      pills.push({
        id: "overdue",
        label: "Overdue bills",
        count: dashboardData.overdue.length,
        tone: "critical",
        icon: SalesIcon,
        onClick: () =>
          handleSubmit(
            "Draft polite payment reminders for my overdue customer invoices",
          ),
      });
    }
    if (unmatchedBank > 0) {
      pills.push({
        id: "bank",
        label: "Match bank feed",
        count: unmatchedBank,
        tone: "info",
        icon: TaxesIcon,
        onClick: () =>
          handleSubmit(
            "Inspect unmatched bank statement entries and suggest voucher matches",
          ),
      });
    }
    if (quickFixCount > 0) {
      pills.push({
        id: "quick-fix",
        label: "Quick-Fix",
        count: quickFixCount,
        tone: "info",
        onClick: onOpenQuickFix,
      });
    }
    if (isFreshWorkspace) {
      if (completedSetupCount < totalSetupCount) {
        pills.push({
          id: "setup",
          label: "Setup tasks",
          count: `${completedSetupCount}/${totalSetupCount}`,
          onClick: onOpenSetup,
        });
      }
      pills.push(
        {
          id: "create-invoice",
          label: "Create GST invoice",
          icon: SalesIcon,
          onClick: () => handleSubmit("Create a GST sales invoice"),
        },
        {
          id: "add-item",
          label: "Add items",
          icon: PackageIcon,
          onClick: () =>
            handleSubmit(
              `Help me add my first items, HSN codes, and GST rates for ${companyName}`,
            ),
        },
        {
          id: "import-data",
          label: "Import Tally / Excel",
          icon: UploadIcon,
          onClick: () =>
            handleSubmit("Guide me through importing Tally XML or Excel data"),
        },
      );
    } else if (pills.length < 3) {
      pills.push(
        {
          id: "create-invoice",
          label: "Create invoice",
          icon: SalesIcon,
          onClick: () => handleSubmit("Create a GST sales invoice"),
        },
        {
          id: "gst-summary",
          label: "GSTR-3B preview",
          icon: TaxesIcon,
          onClick: () =>
            handleSubmit("Preview my GSTR-3B summary and eligible ITC"),
        },
      );
    }
    return pills.slice(0, 4);
  }, [
    dashboardData,
    quickFixCount,
    isFreshWorkspace,
    completedSetupCount,
    totalSetupCount,
    companyName,
    handleSubmit,
    onOpenQuickFix,
    onOpenSetup,
  ]);

  return (
    <div
      ref={stageRef}
      className="relative z-40 flex w-full max-w-2xl flex-col items-center gap-3.5"
    >
      {/* Composer Container (relative anchor for z-50 slash popover) */}
      <div className="relative w-full">
        <div
          data-home-composer=""
          data-disabled={!effects.richSurfaces ? "true" : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFilePicked(e.dataTransfer.files?.[0]);
          }}
          className="scout-prism-shell scout-prism-shell-pill w-full"
        >
          <div aria-hidden="true" className="scout-prism-halo" />
          <div aria-hidden="true" className="scout-prism-rim" />

          <div
            className={cn(
              "scout-prism-card scout-hero-surface relative rounded-4xl px-5 pt-4 pb-3.5",
              dragOver && "ring-2 ring-primary",
            )}
          >
            <Input
              ref={fileInputRef}
              type="file"
              unstyled
              accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.xml"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0])}
            />

            {dragOver && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-4xl bg-card/95 text-sm font-semibold text-primary">
                <UploadIcon className="mr-2 size-4" aria-hidden="true" />
                Drop bill, receipt, Tally XML, or bank CSV for Scout
              </div>
            )}

            <textarea
              ref={textareaRef}
              rows={2}
              aria-label="Work with Coridawn Scout"
              value={value}
              onChange={(e) => {
                const next = e.target.value;
                setValue(next);
                setSlashOpen(next.startsWith("/"));
                setSelectedSlashIdx(0);
              }}
              onKeyDown={(e) => {
                if (slashOpen && filteredSlash.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelectedSlashIdx((i) => (i + 1) % filteredSlash.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelectedSlashIdx(
                      (i) =>
                        (i - 1 + filteredSlash.length) % filteredSlash.length,
                    );
                    return;
                  }
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    const picked = filteredSlash[selectedSlashIdx];
                    if (picked) handleSubmit(picked.prompt);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                } else if (e.key === "Escape") {
                  setSlashOpen(false);
                }
              }}
              placeholder={
                isFreshWorkspace
                  ? `Work with Scout — type / for commands or ask how to set up ${companyName}`
                  : "Work with Scout — draft an invoice, check GST, or type / for commands"
              }
              className="w-full resize-none bg-transparent text-body leading-relaxed text-foreground placeholder:text-muted-foreground/85 focus:outline-none"
            />

            {/* Clean Sidekick Footer Row — uniform h-control-sm height and size-4 icons */}
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label="Open Scout Assistant"
                        onClick={() =>
                          handleSubmit(
                            value.trim() ||
                              "How can you help with my books today?",
                          )
                        }
                        className="size-control-sm bg-ai-surface/80 text-ai hover:bg-ai-surface"
                      >
                        <SparklesIcon className="size-4" aria-hidden="true" />
                      </Button>
                    }
                  />
                  <TooltipPopup>Open Scout Assistant</TooltipPopup>
                </Tooltip>

                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  aria-expanded={slashOpen}
                  onClick={() => {
                    setSlashOpen((prev) => !prev);
                    textareaRef.current?.focus();
                  }}
                  className="h-control-sm text-caption text-muted-foreground hover:text-foreground"
                >
                  <kbd className="rounded-sm bg-surface-secondary px-1.5 py-0.5 text-kbd text-foreground">
                    /
                  </kbd>
                  <span className="hidden sm:inline">Commands</span>
                </Button>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => handleSubmit("Show my recent Scout questions")}
                  className="h-control-sm text-caption text-muted-foreground hover:text-foreground"
                >
                  <HistoryIcon className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Recents</span>
                </Button>

                <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label="Attach bill, receipt, or bank statement"
                        onClick={() => fileInputRef.current?.click()}
                        className="size-control-sm"
                      >
                        <PlusIcon className="size-4" aria-hidden="true" />
                      </Button>
                    }
                  />
                  <TooltipPopup>
                    Attach bill, receipt, or bank statement
                  </TooltipPopup>
                </Tooltip>

                {isListening ? (
                  <Button
                    type="button"
                    variant="secondary"
                    tone="critical"
                    size="sm"
                    onClick={toggleMic}
                    aria-label="Stop voice input"
                    className="h-control-sm"
                  >
                    <span
                      className="scout-matrix-loader"
                      data-pattern="wave"
                      data-mode="processing"
                      data-size="sm"
                      aria-hidden="true"
                    >
                      {Array.from({ length: 9 }).map((_, idx) => (
                        <span key={idx} className="scout-matrix-cell" />
                      ))}
                    </span>
                    <span>Listening</span>
                  </Button>
                ) : (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          aria-label="Voice input"
                          onClick={toggleMic}
                          className="size-control-sm"
                        >
                          <MicIcon className="size-4" aria-hidden="true" />
                        </Button>
                      }
                    />
                    <TooltipPopup>Voice input</TooltipPopup>
                  </Tooltip>
                )}

                {value.trim().length > 0 && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="primary"
                          size="icon"
                          aria-label="Send to Scout"
                          onClick={() => handleSubmit()}
                          className="size-control-sm"
                        >
                          <SendIcon className="size-4" aria-hidden="true" />
                        </Button>
                      }
                    />
                    <TooltipPopup>Send to Scout (Enter)</TooltipPopup>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Slash Commands Popover — rendered OUTSIDE .scout-prism-shell so z-50 is never trapped! */}
        {slashOpen && filteredSlash.length > 0 && (
          <div
            role="listbox"
            aria-label="Scout slash commands"
            className="absolute right-0 left-0 top-full z-50 mt-2 overflow-hidden rounded-popover border-0 bg-popover p-1.5 shadow-popover"
          >
            <div className="px-2.5 py-1 text-caption font-semibold text-muted-foreground">
              Quick Scout commands
            </div>
            {filteredSlash.map((item, idx) => (
              <Button
                key={item.cmd}
                type="button"
                variant="tertiary"
                size="sm"
                inlineSize="fill"
                role="option"
                aria-selected={idx === selectedSlashIdx}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSubmit(item.prompt);
                }}
                className={cn(
                  "text-caption [&>span]:w-full [&>span]:justify-between",
                  idx === selectedSlashIdx
                    ? "bg-surface-selected text-foreground"
                    : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="shrink-0 rounded-sm bg-ai-surface px-1.5 py-0.5 tabular-nums text-kbd font-semibold text-ai">
                    {item.cmd}
                  </span>
                  <span className="truncate font-medium text-foreground">
                    {item.label}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-caption text-muted-foreground">
                    {item.hint}
                  </span>
                  <ArrowRightIcon
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </span>
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* Integrated Quick-Action Bar */}
      <div className="flex w-full flex-wrap items-center justify-center gap-1.5">
        {actionPills.map((pill) => {
          const Icon = pill.icon;
          return (
            <Button
              key={pill.id}
              type="button"
              variant="secondary"
              size="sm"
              onClick={pill.onClick}
              className="h-8 rounded-full bg-card px-3 text-xs shadow-100 hover:bg-surface-hover hover:shadow-100"
            >
              {Icon && (
                <Icon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              <span>{pill.label}</span>
              {pill.count !== undefined && (
                <span
                  className={cn(
                    "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-caption font-semibold tabular-nums",
                    pill.tone === "critical"
                      ? "bg-badge-critical text-badge-critical-foreground"
                      : pill.tone === "warning"
                        ? "bg-badge-warning text-badge-warning-foreground"
                        : pill.tone === "info"
                          ? "bg-badge-info text-badge-info-foreground"
                          : "bg-surface-secondary text-foreground",
                  )}
                >
                  {pill.count}
                </span>
              )}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
