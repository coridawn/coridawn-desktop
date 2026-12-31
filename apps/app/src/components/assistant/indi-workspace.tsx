"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai";
import {
  APP_ROUTE_ATLAS,
  getStarterSuggestionsForRoute,
  isUuidLike,
  parseUserFacingAiError,
  stripUuidsFromText,
  type CopilotClarificationPayload,
  type CopilotTodoPlanPayload,
  type ScoutEffortLevel,
  type StagedWorkspaceChange,
} from "@coridawn/ai";
import {
  collectLiveDomPageContext,
  collectLiveDomTableRecords,
} from "./live-dom-context";
import { announcePolite } from "@coridawn/ui/components/ui/live-announcer";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { readA11yPreferencesClient } from "@/lib/a11y-preferences";
import { AiMemoryDialog } from "./ai-memory-dialog";
import { ClarificationDock } from "./clarification-dock";
import { StagedChangesCard } from "./staged-changes-card";
import { TodoPlanCard } from "./todo-plan-card";
import {
  getSavedVoiceScriptPreference,
  saveVoiceScriptPreference,
  startNoiseResilientVoiceCapture,
  type VoiceCaptureHandle,
} from "./voice-engine";
import { useWorkspaceReview } from "./workspace-review-context";
import {
  ROLLING_WAVEFORM_BAR_COUNT,
  commitDictationText,
  createDictationSession,
  createEmptyWaveform,
  discardDictationText,
  mergeDictationInterim,
  readDictationText,
  transitionDictationState,
  type DictationSession,
  type DictationState,
  type VoiceScriptPreference,
} from "./dictation-session";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
  PromptInput,
  Suggestion,
  Suggestions,
  WorkingPulse,
  type MentionCandidate,
} from "@coridawn/ui/components/ai-elements";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { Sheet, SheetPopup } from "@coridawn/ui/components/ui/sheet";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowDownIcon,
  ArrowExpandIcon,
  ArrowRightIcon,
  AudioWaveIcon,
  BarChart3Icon,
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  CopyIcon,
  EditIcon,
  ListTreeIcon,
  MicIcon,
  PackageIcon,
  PanelLeftIcon,
  ReceiptIcon,
  ScaleIcon,
  SparklesIcon,
  TaxesIcon,
  TrashIcon,
  TrendingUpIcon,
  UploadIcon,
  WalletIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  resolveProductionDraftRoute,
  stashScoutDraft,
} from "@/lib/ai/scout-live-bridge";
import { cn } from "@coridawn/ui/lib/utils";
import { useAiPanel } from "@/components/shell/ai-panel-context";
import { useCompanyHref } from "@/lib/company-urls";
import {
  ScoutHistorySidebar,
  formatRelativeAge,
  formatThreadTitleForDisplay,
  type ScoutHistoryItem,
} from "./scout-history-sidebar";
import {
  ScoutMessageItem,
  type ReportReaderArtifact,
  type ScoutMessageMetadata,
} from "./indi-message-parts";
import { ScoutReportReader } from "./scout-report-reader";
import { ScoutVoiceCall, type ScoutVoiceCallResult } from "./scout-voice-call";

interface PendingAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  previewUrl?: string;
}

interface CapabilityChip {
  id: string;
  label: string;
  intent: string;
  prompt: string;
  Icon: React.ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
}

const PANEL_CAPABILITY_CHIPS: CapabilityChip[] = [
  {
    id: "gst-tax",
    label: "GST & ITC audit",
    intent: "Liability, GSTR-2B ITC & pending filings",
    prompt:
      "Summarize my GST liability, GSTR-2B ITC eligibility, and pending filings for this period.",
    Icon: TaxesIcon,
  },
  {
    id: "pnl",
    label: "Profit & Loss snapshot",
    intent: "Income, expenses & net margin",
    prompt:
      "Generate a Profit & Loss breakdown for the current financial year.",
    Icon: TrendingUpIcon,
  },
  {
    id: "vouchers",
    label: "Draft or review vouchers",
    intent: "Stage invoices or inspect unposted drafts",
    prompt: "Help me draft a voucher or review recent unposted drafts.",
    Icon: ReceiptIcon,
  },
  {
    id: "overdue-stock",
    label: "Overdue dues & stock alerts",
    intent: "Receivables aging & low-stock items",
    prompt:
      "Check overdue receivables, payables aging, and items below reorder point.",
    Icon: ScaleIcon,
  },
];

const HERO_CAPABILITY_CHIPS: CapabilityChip[] = [
  {
    id: "pnl",
    label: "Profit & Loss",
    intent: "Full FY breakdown & net margin",
    prompt:
      "Generate a Profit & Loss breakdown for the current financial year.",
    Icon: TrendingUpIcon,
  },
  {
    id: "gst-gstr",
    label: "GST & GSTR",
    intent: "Outward tax, ITC & net payable",
    prompt:
      "Summarize outward GST, GSTR-2B ITC eligibility, and net GST payable.",
    Icon: TaxesIcon,
  },
  {
    id: "vouchers-drafts",
    label: "Vouchers & Drafts",
    intent: "Stage invoices or inspect drafts",
    prompt: "Draft a new sales invoice or review my saved voucher drafts.",
    Icon: ReceiptIcon,
  },
  {
    id: "cost-centres",
    label: "Cost & Profit Centres",
    intent: "Revenue & spend by branch",
    prompt:
      "Break down revenue, expenses, and net margin by Cost & Profit Centre.",
    Icon: ListTreeIcon,
  },
  {
    id: "inventory-stock",
    label: "Inventory & Stock",
    intent: "Category value & reorder alerts",
    prompt:
      "Show stock valuation by category and highlight items below reorder point.",
    Icon: PackageIcon,
  },
  {
    id: "reconciliation",
    label: "Ledger Reconciliation",
    intent: "Aging & bank match gaps",
    prompt:
      "Analyze overdue receivables, payables aging, and bank reconciliation gaps.",
    Icon: ScaleIcon,
  },
  {
    id: "cash-flow",
    label: "Cash Flow",
    intent: "90-day inflows vs outflows",
    prompt:
      "Summarize cash and bank inflows vs outflows over the last 90 days.",
    Icon: WalletIcon,
  },
  {
    id: "compliance-docs",
    label: "Compliance Docs",
    intent: "HSN/SAC & e-Invoice readiness",
    prompt:
      "Check HSN/SAC coverage, e-Invoice readiness, and statutory compliance.",
    Icon: BookOpenIcon,
  },
];

const SCOUT_TOOLS = [
  {
    label: "Query ledgers",
    description:
      "Read live P&L, balance sheet, receivables, payables, and party statements.",
    Icon: BarChart3Icon,
  },
  {
    label: "Draft vouchers",
    description:
      "Stage invoice, receipt, payment, or journal drafts for your explicit approval.",
    Icon: ReceiptIcon,
  },
  {
    label: "GST & ITC audit",
    description:
      "Check GSTR-1/2B/3B figures, HSN/SAC codes, and tax liabilities.",
    Icon: TaxesIcon,
  },
  {
    label: "Cost & Profit Centres",
    description:
      "Compare branch, project, and department profitability across periods.",
    Icon: ListTreeIcon,
  },
  {
    label: "Stock & inventory",
    description:
      "Inspect item stock balances, reorder alerts, and group summaries.",
    Icon: PackageIcon,
  },
];

function ScoutToolsStrip() {
  return (
    <div
      data-testid="scout-tools-strip"
      className="flex items-center justify-center pt-1.5"
    >
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              aria-label="View Scout accounting tools"
              className="h-control-xs rounded-full bg-surface-secondary px-2.5 text-caption font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground gap-1.5"
            >
              <SparklesIcon
                className="size-3.5 shrink-0 text-ai"
                weight="fill"
                aria-hidden="true"
              />
              <span>Tools ({SCOUT_TOOLS.length} active)</span>
              <ChevronDownIcon
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          }
        />
        <PopoverContent
          align="center"
          className="w-72 rounded-popover border-0 bg-popover p-3 shadow-popover"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Active accounting tools
              </span>
              <Badge variant="info-light">{SCOUT_TOOLS.length} ready</Badge>
            </div>
            <div className="flex flex-col gap-2">
              {SCOUT_TOOLS.map((tool) => {
                const Icon = tool.Icon;
                return (
                  <div key={tool.label} className="flex items-start gap-2.5">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-ai">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-xs font-medium text-foreground">
                        {tool.label}
                      </span>
                      <span className="text-xs leading-snug text-muted-foreground">
                        {tool.description}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

export interface ScoutWorkspaceProps {
  variant: "panel" | "page";
  initialChatId?: string | null;
  initialMessages?: UIMessage<ScoutMessageMetadata>[];
  initialHistory?: ScoutHistoryItem[];
  initialNowMs?: number | null;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onClosePanel?: () => void;
}

export function ScoutWorkspace({
  variant,
  initialChatId = null,
  initialMessages = [],
  initialHistory = [],
  initialNowMs = null,
  isExpanded = false,
  onToggleExpand,
  onClosePanel,
}: ScoutWorkspaceProps) {
  const router = useRouter();
  const buildCompanyHref = useCompanyHref();
  const assistantBaseHref = buildCompanyHref("/assistant");

  const {
    pageContext,
    preset,
    clearPreset,
    draftInput,
    setDraftInput,
    setOpen: setAiPanelOpen,
    handoffChatId,
    setHandoffChatId,
    lastNonAssistantRoute,
  } = useAiPanel();

  const {
    stagedChanges,
    pendingVerificationPrompt,
    registerStagedChanges,
    selectReviewItem,
    closeReview,
    updateStagedFields,
    startReview,
    discardAll,
    clearFinishedChanges,
    clearVerificationPrompt,
  } = useWorkspaceReview();

  const fallbackSessionId = React.useId();
  const [chatSessionId, setChatSessionId] = React.useState<string>(
    () => initialChatId ?? `scout-session-${fallbackSessionId}`,
  );
  const [chatId, setChatId] = React.useState<string | null>(initialChatId);
  const [chatTitle, setChatTitle] = React.useState<string | null>(() => {
    if (!initialChatId) return null;
    const found = initialHistory.find((h) => h.id === initialChatId);
    return found?.title ? formatThreadTitleForDisplay(found.title) : null;
  });
  const [effortLevel, setEffortLevel] =
    React.useState<ScoutEffortLevel>("auto");
  const [input, setInput] = React.useState("");
  const [mentions, setMentions] = React.useState<MentionCandidate[]>([]);
  const [pendingFiles, setPendingFiles] = React.useState<PendingAttachment[]>(
    [],
  );
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  // Full-screen sidebar & report canvas (auto-collapses below lg so narrow viewports stay spacious)
  const [sidebarOpen, setSidebarOpen] = React.useState(true);
  const [isNarrowViewport, setIsNarrowViewport] = React.useState(false);
  React.useEffect(() => {
    if (variant !== "page" || typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    setSidebarOpen(mq.matches);
    setIsNarrowViewport(!mq.matches);
    const onChange = (e: MediaQueryListEvent) => {
      setSidebarOpen(e.matches);
      setIsNarrowViewport(!e.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [variant]);

  const [reportReader, setReportReader] =
    React.useState<ReportReaderArtifact | null>(null);
  const [copiedThreadLink, setCopiedThreadLink] = React.useState(false);

  // Sync browser URL and document.title cleanly in full-page mode (zero UUID leakage in title)
  React.useEffect(() => {
    if (variant !== "page" || typeof window === "undefined") return;
    const desiredPath = chatId
      ? `${assistantBaseHref}/${encodeURIComponent(chatId)}`
      : assistantBaseHref;
    if (window.location.pathname !== desiredPath) {
      window.history.replaceState(null, "", desiredPath);
    }
  }, [assistantBaseHref, chatId, variant]);

  React.useEffect(() => {
    if (variant !== "page" || typeof document === "undefined") return;
    const cleaned = stripUuidsFromText(chatTitle ?? "").trim();
    document.title =
      cleaned && !isUuidLike(cleaned)
        ? `${cleaned} · Coridawn Scout`
        : "Coridawn Scout";
  }, [chatTitle, variant]);

  // History view & thread management
  const [showHistory, setShowHistory] = React.useState(false);
  const [historyList, setHistoryList] =
    React.useState<ScoutHistoryItem[]>(initialHistory);
  const [loadingHistory, setLoadingHistory] = React.useState(false);
  const [nowMs, setNowMs] = React.useState<number | null>(() => initialNowMs);
  React.useEffect(() => {
    setNowMs(Date.now());
  }, [historyList]);
  const [historyError, setHistoryError] = React.useState<string | null>(null);
  const [historySearch, setHistorySearch] = React.useState("");
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [deleteTarget, setDeleteTarget] =
    React.useState<ScoutHistoryItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // Debug telemetry
  const [showDebug, setShowDebug] = React.useState(false);
  const [lastMetrics, setLastMetrics] = React.useState<{
    clientTtftMs: number | null;
    clientTotalMs: number | null;
    serverTtftMs?: number;
    serverTotalMs?: number;
    modelId?: string;
    provider?: string;
    totalTokens?: number;
  }>({ clientTtftMs: null, clientTotalMs: null });

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const scrollViewportRef = React.useRef<HTMLDivElement | null>(null);
  const activeUserMsgRef = React.useRef<HTMLDivElement | null>(null);
  const lastScrolledUserIdRef = React.useRef<string | null>(null);
  const sendClockRef = React.useRef<number | null>(null);
  const firstTokenClockRef = React.useRef<number | null>(null);
  const requestBodyRef = React.useRef<Record<string, unknown>>({});

  const [recentsOpen, setRecentsOpen] = React.useState(false);
  const [memoryOpen, setMemoryOpen] = React.useState(false);
  const [dismissedClarificationMsgId, setDismissedClarificationMsgId] =
    React.useState<string | null>(null);
  // Removed dynamic topSpacerPx blank-void spacer; scroll naturally to bottom.
  const [userScrolledUp, setUserScrolledUp] = React.useState(false);

  // Realtime Noise-Resilient Voice Mode & Voice Call state
  const [voiceCallOpen, setVoiceCallOpen] = React.useState(false);
  const [voiceState, setVoiceState] = React.useState<
    DictationState | "processing"
  >("idle");
  const [voiceWaveform, setVoiceWaveform] = React.useState<number[]>(() =>
    createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT),
  );
  const [voiceScriptPref, setVoiceScriptPref] =
    React.useState<VoiceScriptPreference>("hinglish");
  React.useEffect(() => {
    setVoiceScriptPref(getSavedVoiceScriptPreference());
  }, []);
  const [voiceInterim, setVoiceInterim] = React.useState("");
  const [voiceError, setVoiceError] = React.useState<string | null>(null);
  const voiceHandleRef = React.useRef<VoiceCaptureHandle | null>(null);
  const dictationSessionRef = React.useRef<DictationSession | null>(null);
  const dictationActionRef = React.useRef<"commit" | "send" | null>(null);

  requestBodyRef.current = {
    chatId,
    pageContext,
    includePageContext: true,
    mentions,
    attachmentIds: pendingFiles.map((f) => f.id),
    effortLevel,
  };

  const transport = React.useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/assistant/chat",
        body: () => {
          const current = requestBodyRef.current;
          const basePageContext = (current.pageContext ?? null) as Parameters<
            typeof collectLiveDomPageContext
          >[0];
          return {
            ...current,
            pageContext: collectLiveDomPageContext(basePageContext),
          };
        },
        fetch: async (url, init) => {
          const res = await fetch(url, init);
          const headerChatId = res.headers.get("X-Scout-Chat-Id");
          const headerChatTitle = res.headers.get("X-Scout-Chat-Title");
          if (headerChatId) setChatId(headerChatId);
          if (headerChatTitle) {
            setChatTitle(formatThreadTitleForDisplay(headerChatTitle));
          }
          return res;
        },
      }),
    [],
  );

  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    stop,
    status,
    error,
    clearError,
    addToolApprovalResponse,
  } = useChat<UIMessage<ScoutMessageMetadata>>({
    id: chatSessionId,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onData: (part) => {
      if (
        part &&
        typeof part === "object" &&
        part.type === "data-scout-title" &&
        part.data &&
        typeof part.data === "object" &&
        typeof (part.data as { title?: unknown }).title === "string"
      ) {
        const nextTitle = (part.data as { title: string }).title.trim();
        if (nextTitle) setChatTitle(formatThreadTitleForDisplay(nextTitle));
      }
      if (
        part &&
        typeof part === "object" &&
        part.type === "data-scout-staged-update" &&
        part.data &&
        typeof part.data === "object"
      ) {
        const upd = part.data as {
          stagedId?: string;
          fields?: Record<string, unknown>;
          summary?: string;
          validationWarnings?: string[];
        };
        if (upd.stagedId && upd.fields) {
          updateStagedFields(upd.stagedId, upd.fields, {
            summary: upd.summary,
            validationWarnings: upd.validationWarnings,
          });
        }
      }
    },
    onFinish: ({ message }) => {
      const now = performance.now();
      const sendAt = sendClockRef.current;
      const clientTotalMs = sendAt ? Math.round(now - sendAt) : null;
      const meta = message.metadata;
      setLastMetrics({
        clientTtftMs: firstTokenClockRef.current,
        clientTotalMs,
        serverTtftMs: meta?.ttftMs,
        serverTotalMs: meta?.totalMs,
        modelId: meta?.modelId,
        provider: meta?.provider,
        totalTokens: meta?.totalTokens,
      });

      setMessages((current) =>
        current.map((item) =>
          item.id === message.id && item.metadata?.createdAt == null
            ? {
                ...item,
                metadata: {
                  ...item.metadata,
                  createdAt: Date.now(),
                },
              }
            : item,
        ),
      );

      if (process.env.NODE_ENV !== "production") {
        console.debug("[Scout telemetry]", {
          clientTtftMs: firstTokenClockRef.current,
          clientTotalMs,
          serverTtftMs: meta?.ttftMs,
          serverTotalMs: meta?.totalMs,
          modelId: meta?.modelId,
        });
      }
    },
  });

  const [copiedErrorRef, setCopiedErrorRef] = React.useState(false);
  const parsedChatError = React.useMemo(
    () => (error ? parseUserFacingAiError(error.message) : null),
    [error],
  );
  React.useEffect(() => {
    setCopiedErrorRef(false);
  }, [parsedChatError?.requestId]);

  const isBusy = status === "submitted" || status === "streaming";

  const lastUserMessageId = React.useMemo(() => {
    const rev = [...messages].reverse().find((m) => m.role === "user");
    return rev?.id ?? null;
  }, [messages]);

  // Top-anchor active user turn when a new user message is added
  useIsomorphicLayoutEffect(() => {
    if (
      !lastUserMessageId ||
      lastUserMessageId === lastScrolledUserIdRef.current
    ) {
      return;
    }
    const viewport = scrollViewportRef.current;
    const userNode = activeUserMsgRef.current;
    if (!viewport || !userNode) return;

    lastScrolledUserIdRef.current = lastUserMessageId;
    setUserScrolledUp(false);

    const reducedMotion =
      typeof window !== "undefined" &&
      (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.reducedMotion === "reduce");

    requestAnimationFrame(() => {
      const targetTop = Math.max(0, userNode.offsetTop - 12);
      viewport.scrollTo({
        top: targetTop,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    });
  }, [lastUserMessageId]);

  const activeTodoPlan = React.useMemo<CopilotTodoPlanPayload | null>(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg?.role !== "assistant") continue;
      for (let j = (msg.parts?.length ?? 0) - 1; j >= 0; j--) {
        const part = msg.parts[j] as {
          type?: string;
          toolName?: string;
          state?: string;
          output?: unknown;
          data?: unknown;
        };
        if (part?.type === "data-scout-todo" && part.data) {
          return part.data as CopilotTodoPlanPayload;
        }
        const tName =
          part?.type === "dynamic-tool"
            ? part.toolName
            : part?.type?.replace(/^tool-/, "");
        if (
          tName === "manage_todo_plan" &&
          part?.state === "output-available" &&
          part.output &&
          typeof part.output === "object" &&
          (part.output as { kind?: string }).kind === "todo_plan"
        ) {
          return part.output as CopilotTodoPlanPayload;
        }
      }
    }
    return null;
  }, [messages]);

  const activeClarification = React.useMemo<{
    messageId: string;
    payload: CopilotClarificationPayload;
  } | null>(() => {
    const latest = messages[messages.length - 1];
    if (!latest || latest.role !== "assistant") return null;
    if (dismissedClarificationMsgId === latest.id) return null;
    for (let j = (latest.parts?.length ?? 0) - 1; j >= 0; j--) {
      const part = latest.parts[j] as {
        type?: string;
        toolName?: string;
        state?: string;
        output?: unknown;
        data?: unknown;
      };
      if (part?.type === "data-scout-clarification" && part.data) {
        return {
          messageId: latest.id,
          payload: part.data as CopilotClarificationPayload,
        };
      }
      const tName =
        part?.type === "dynamic-tool"
          ? part.toolName
          : part?.type?.replace(/^tool-/, "");
      if (
        tName === "ask_clarifying_question" &&
        part?.state === "output-available" &&
        part.output &&
        typeof part.output === "object" &&
        Array.isArray((part.output as { options?: unknown }).options)
      ) {
        return {
          messageId: latest.id,
          payload: part.output as CopilotClarificationPayload,
        };
      }
    }
    return null;
  }, [dismissedClarificationMsgId, messages]);

  // Capture TTFT on first streamed assistant delta/part
  React.useEffect(() => {
    if (
      !isBusy ||
      sendClockRef.current === null ||
      firstTokenClockRef.current !== null
    )
      return;
    const last = messages[messages.length - 1];
    if (last?.role === "assistant" && (last.parts?.length ?? 0) > 0) {
      firstTokenClockRef.current = Math.round(
        performance.now() - sendClockRef.current,
      );
    }
  }, [isBusy, messages]);

  // Announce completed Scout replies to screen readers when enabled in Accessibility settings
  const prevBusyRef = React.useRef(false);
  React.useEffect(() => {
    const wasBusy = prevBusyRef.current;
    prevBusyRef.current = isBusy;
    if (!wasBusy || isBusy) return;
    if (!readA11yPreferencesClient().scoutAutoAnnounce) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    const textPart = last.parts?.find(
      (p): p is { type: "text"; text: string } => p.type === "text",
    );
    const snippet = textPart?.text
      ? textPart.text.replace(/\s+/g, " ").trim().slice(0, 140)
      : "Response ready.";
    announcePolite(`Scout replied: ${snippet}`);
  }, [isBusy, messages]);

  // Global keyboard shortcuts: Ctrl+Shift+D debug overlay, Esc stop generation
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "d"
      ) {
        e.preventDefault();
        setShowDebug((prev) => !prev);
      } else if (e.key === "Escape" && isBusy) {
        stop();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isBusy, stop]);

  const handleSubmitText = React.useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean || isBusy) return;
      clearError();
      setUploadError(null);
      setReportReader(null);
      sendClockRef.current = performance.now();
      firstTokenClockRef.current = null;
      setInput("");
      await sendMessage({
        text: clean,
        metadata: { createdAt: Date.now() },
      });
      setPendingFiles([]);
      setMentions([]);
    },
    [clearError, isBusy, sendMessage],
  );

  // Execute preset queries pushed from "Explain" buttons inside app pages
  React.useEffect(() => {
    if (preset && !isBusy) {
      clearPreset();
      void handleSubmitText(preset);
    }
  }, [clearPreset, handleSubmitText, isBusy, preset]);

  // Hydrate composer draft carried over when docking between Floating Dock, Side Panel, and Full-Screen
  React.useEffect(() => {
    if (draftInput && !input && !isBusy) {
      setInput(draftInput);
      setDraftInput?.("");
    }
  }, [draftInput, input, isBusy, setDraftInput]);

  // Extract staged Workspace Changes emitted by stage_draft_* or stage_ledger_allocation tool calls or stream parts
  React.useEffect(() => {
    const collected: StagedWorkspaceChange[] = [];
    for (const msg of messages) {
      if (msg.role !== "assistant") continue;
      for (const rawPart of msg.parts ?? []) {
        const part = rawPart as {
          type?: string;
          toolName?: string;
          state?: string;
          output?: unknown;
          data?: unknown;
        };
        if (part.type === "data-scout-staged-change" && part.data) {
          collected.push(part.data as StagedWorkspaceChange);
        } else {
          const tName =
            part.type === "dynamic-tool"
              ? part.toolName
              : part.type?.replace(/^tool-/, "");
          if (
            (tName?.startsWith("stage_draft_") ||
              tName === "stage_ledger_allocation") &&
            part.state === "output-available" &&
            part.output &&
            typeof part.output === "object" &&
            (part.output as { kind?: string }).kind ===
              "staged_workspace_change"
          ) {
            collected.push(part.output as StagedWorkspaceChange);
          }
        }
      }
    }
    if (collected.length > 0) {
      registerStagedChanges(collected);
    }
  }, [messages, registerStagedChanges]);

  // Trigger automatic post-save verification turn once user confirms Workspace Review
  React.useEffect(() => {
    if (pendingVerificationPrompt && !isBusy) {
      const prompt = pendingVerificationPrompt;
      clearVerificationPrompt();
      void handleSubmitText(prompt);
    }
  }, [
    clearVerificationPrompt,
    handleSubmitText,
    isBusy,
    pendingVerificationPrompt,
  ]);

  const handleUploadFile = async (file: File) => {
    if (!file || uploading) return;
    setUploadError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      if (chatId) form.append("chatId", chatId);
      const res = await fetch("/api/assistant/attachments", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        attachment?: { id: string; fileName: string; mimeType: string };
      };
      if (!res.ok || !json.ok || !json.attachment) {
        setUploadError(json.error ?? "Failed to upload file.");
        return;
      }
      const previewUrl = json.attachment.mimeType.startsWith("image/")
        ? URL.createObjectURL(file)
        : undefined;
      setPendingFiles((prev) => [
        ...prev,
        {
          id: json.attachment!.id,
          fileName: json.attachment!.fileName,
          mimeType: json.attachment!.mimeType,
          previewUrl,
        },
      ]);
    } catch {
      setUploadError("Could not upload attachment.");
    } finally {
      setUploading(false);
    }
  };

  const handleAudioTranscribe = React.useCallback(
    async (blob: Blob, interimHint?: string): Promise<string> => {
      const form = new FormData();
      if (blob.size > 0) {
        form.append("audio", blob, "recording.webm");
      }
      if (interimHint?.trim()) {
        form.append("interimHint", interimHint.trim());
      }
      form.append("scriptPreference", voiceScriptPref);
      form.append(
        "language",
        voiceScriptPref === "devanagari" ? "hi-IN" : "en-IN",
      );
      if (pageContext.pageTitle) {
        form.append("pageContextTitle", pageContext.pageTitle);
      }
      const res = await fetch("/api/assistant/transcribe", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as { ok?: boolean; transcript?: string };
      return json.ok && json.transcript ? json.transcript : "";
    },
    [pageContext.pageTitle, voiceScriptPref],
  );

  const toggleLiveVoice = React.useCallback(async () => {
    if (voiceState !== "idle") return;
    setVoiceError(null);
    setVoiceInterim("");
    setVoiceWaveform(createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT));
    dictationActionRef.current = null;

    const el = textareaRef.current;
    const cursor = el?.selectionStart ?? input.length;
    dictationSessionRef.current = createDictationSession(input, cursor);

    setVoiceState(transitionDictationState("idle", "start"));
    try {
      voiceHandleRef.current = await startNoiseResilientVoiceCapture({
        language: voiceScriptPref === "devanagari" ? "hi-IN" : "en-IN",
        scriptPreference: voiceScriptPref,
        autoSendOnSilence: false,
        onTranscribeAudio: handleAudioTranscribe,
        callbacks: {
          onWaveform: setVoiceWaveform,
          onInterimText: (text) => {
            setVoiceInterim(text);
            const session = dictationSessionRef.current;
            if (!session) return;
            const next = mergeDictationInterim(session, text, voiceScriptPref);
            dictationSessionRef.current = next;
            setInput(readDictationText(next));
          },
          onStateChange: (state) => {
            setVoiceState(state);
          },
          onError: (message) => {
            setVoiceError(message);
          },
          onFinalText: (text) => {
            const session = dictationSessionRef.current;
            setVoiceInterim("");
            setVoiceWaveform(createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT));
            const committed = session
              ? commitDictationText(session, text, voiceScriptPref)
              : text;
            setInput(committed);
            voiceHandleRef.current = null;
            setVoiceState("idle");
            dictationSessionRef.current = null;
            if (dictationActionRef.current === "send") {
              dictationActionRef.current = null;
              void handleSubmitText(committed);
            } else {
              dictationActionRef.current = null;
            }
          },
        },
      });
    } catch (err) {
      setVoiceState(transitionDictationState("idle", "error"));
      setVoiceError(
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone permission denied. Allow access and try again."
          : err instanceof Error
            ? err.message
            : "Microphone access unavailable.",
      );
    }
  }, [
    handleAudioTranscribe,
    handleSubmitText,
    input,
    voiceScriptPref,
    voiceState,
  ]);

  const discardLiveVoice = React.useCallback(() => {
    const session = dictationSessionRef.current;
    if (session) setInput(discardDictationText(session));
    dictationSessionRef.current = null;
    dictationActionRef.current = null;
    setVoiceInterim("");
    setVoiceError(null);
    setVoiceWaveform(createEmptyWaveform(ROLLING_WAVEFORM_BAR_COUNT));
    voiceHandleRef.current?.cancel();
    voiceHandleRef.current = null;
    setVoiceState("idle");
  }, []);

  const confirmLiveVoice = React.useCallback(async () => {
    dictationActionRef.current = "commit";
    setVoiceState("processing");
    if (voiceHandleRef.current) {
      await voiceHandleRef.current.stop();
      voiceHandleRef.current = null;
    } else {
      setVoiceState("idle");
    }
  }, []);

  const sendLiveVoice = React.useCallback(async () => {
    dictationActionRef.current = "send";
    setVoiceState("processing");
    if (voiceHandleRef.current) {
      await voiceHandleRef.current.stop();
      voiceHandleRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      voiceHandleRef.current?.cancel();
      voiceHandleRef.current = null;
    };
  }, []);

  const loadHistoryList = React.useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await fetch("/api/assistant/chat");
      if (!res.ok) {
        setHistoryError("Could not load chat history.");
        return;
      }
      const json = (await res.json()) as {
        ok?: boolean;
        history?: ScoutHistoryItem[];
      };
      if (json.ok && json.history) {
        setHistoryList(json.history);
      } else {
        setHistoryError("Could not load chat history.");
      }
    } catch {
      setHistoryError("Could not load chat history.");
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // Populate recent chats cleanly on mount when panel opens with no preloaded history
  React.useEffect(() => {
    if (variant === "panel" && initialHistory.length === 0) {
      void loadHistoryList();
    }
  }, [initialHistory.length, loadHistoryList, variant]);

  const openThread = React.useCallback(
    async (id: string) => {
      setLoadingHistory(true);
      setReportReader(null);
      try {
        const res = await fetch(
          `/api/assistant/chat?chatId=${encodeURIComponent(id)}`,
        );
        const json = (await res.json()) as {
          ok?: boolean;
          chat?: { id: string; title: string; scope: "company" | "all" };
          messages?: Array<{
            id: string;
            role: "user" | "assistant";
            content: string;
            parts?: UIMessage["parts"];
          }>;
        };
        if (json.ok && json.chat) {
          setChatId(json.chat.id);
          setChatSessionId(json.chat.id);
          setChatTitle(formatThreadTitleForDisplay(json.chat.title));
          setMessages(
            (json.messages ?? []).map((m) => ({
              id: m.id,
              role: m.role,
              parts:
                Array.isArray(m.parts) && m.parts.length > 0
                  ? m.parts
                  : [{ type: "text", text: m.content }],
            })),
          );
          setShowHistory(false);
        }
      } finally {
        setLoadingHistory(false);
      }
    },
    [setMessages],
  );

  // Hydrate handed-off chat thread when switching between Side Panel <-> Full-Screen
  React.useEffect(() => {
    if (handoffChatId && handoffChatId !== chatId && !isBusy) {
      const targetId = handoffChatId;
      setHandoffChatId?.(null);
      void openThread(targetId);
    }
  }, [chatId, handoffChatId, isBusy, openThread, setHandoffChatId]);

  const startNewChat = React.useCallback(() => {
    setChatId(null);
    setChatSessionId(crypto.randomUUID());
    setChatTitle(null);
    setMessages([]);
    setInput("");
    setPendingFiles([]);
    setMentions([]);
    setReportReader(null);
    lastScrolledUserIdRef.current = null;
    clearFinishedChanges();
    clearError();
    setShowHistory(false);
  }, [clearError, clearFinishedChanges, setMessages]);

  const loadDevTodoResponse = React.useCallback(() => {
    if (process.env.NODE_ENV === "production") return;

    const plan: CopilotTodoPlanPayload = {
      kind: "todo_plan",
      title: "Month-end close",
      awaitingConfirmation: true,
      items: [
        {
          id: "dev-todo-gst",
          label: "Verify GST and HSN coverage",
          status: "done",
          subagent: "GST",
          subtasks: [
            {
              id: "dev-todo-gst-sub-1",
              label: "Match GSTR-2B ITC",
              status: "done",
            },
            {
              id: "dev-todo-gst-sub-2",
              label: "Review HSN exceptions",
              status: "done",
            },
          ],
        },
        {
          id: "dev-todo-ledger",
          label: "Review unreconciled ledgers",
          status: "in_progress",
          subagent: "Books",
        },
        {
          id: "dev-todo-invoices",
          label: "Prepare and review draft invoices",
          status: "pending",
          subagent: "Drafting",
        },
        {
          id: "dev-todo-reports",
          label: "Generate the month-end report pack",
          status: "pending",
          subagent: "Reports",
          subtasks: [
            {
              id: "dev-todo-reports-sub-1",
              label: "Profit and loss",
              status: "pending",
            },
            {
              id: "dev-todo-reports-sub-2",
              label: "Balance sheet",
              status: "pending",
            },
          ],
        },
      ],
      confirmActions: [
        {
          label: "Sounds good",
          promptValue: "Sounds good, proceed with this month-end close plan.",
        },
        {
          label: "Adjust plan",
          promptValue: "I would like to adjust this month-end close plan.",
        },
      ],
    };

    const now = Date.now();
    const userMessage = {
      id: crypto.randomUUID(),
      role: "user",
      parts: [
        {
          type: "text",
          text: "Prepare a month-end close checklist.",
        },
      ],
      metadata: { createdAt: now },
    } as UIMessage<ScoutMessageMetadata>;
    const assistantMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      parts: [
        {
          type: "text",
          text: "I’ve prepared the month-end close plan. Review the tasks below and confirm when you’re ready.",
        },
        {
          type: "data-scout-todo",
          data: plan,
        },
      ] as unknown as UIMessage<ScoutMessageMetadata>["parts"],
      metadata: { createdAt: now },
    } as UIMessage<ScoutMessageMetadata>;

    setMessages([userMessage, assistantMessage]);
    setChatTitle("Month-end close");
    setChatId(null);
    setInput("");
    setPendingFiles([]);
    setMentions([]);
    setReportReader(null);
    setShowHistory(false);
  }, [setMessages]);

  const handleExpandToFullScreen = React.useCallback(() => {
    if (input.trim()) {
      setDraftInput?.(input);
    }
    if (chatId) {
      setHandoffChatId?.(chatId);
    }
    setAiPanelOpen(false);
    const targetUrl = chatId
      ? `${assistantBaseHref}/${encodeURIComponent(chatId)}`
      : assistantBaseHref;
    router.push(targetUrl);
  }, [
    assistantBaseHref,
    chatId,
    input,
    router,
    setAiPanelOpen,
    setDraftInput,
    setHandoffChatId,
  ]);

  const handleDockToSidePanel = React.useCallback(() => {
    if (input.trim()) {
      setDraftInput?.(input);
    }
    if (chatId) {
      setHandoffChatId?.(chatId);
    }
    setAiPanelOpen(true);
    router.push(buildCompanyHref(lastNonAssistantRoute || "/"));
  }, [
    buildCompanyHref,
    chatId,
    input,
    lastNonAssistantRoute,
    router,
    setAiPanelOpen,
    setDraftInput,
    setHandoffChatId,
  ]);

  const saveRename = async (id: string) => {
    const title = renameDraft.trim();
    if (!title) {
      setRenamingId(null);
      return;
    }
    await fetch("/api/assistant/chat", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId: id, title }),
    });
    setHistoryList((prev) =>
      prev.map((h) => (h.id === id ? { ...h, title } : h)),
    );
    if (chatId === id) setChatTitle(title);
    setRenamingId(null);
  };

  const confirmDeleteThread = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(
        `/api/assistant/chat?chatId=${encodeURIComponent(deleteTarget.id)}`,
        {
          method: "DELETE",
        },
      );
      setHistoryList((prev) => prev.filter((h) => h.id !== deleteTarget.id));
      if (chatId === deleteTarget.id) {
        startNewChat();
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const _starterSuggestions = React.useMemo(
    () =>
      getStarterSuggestionsForRoute(
        pageContext.pathname,
        pageContext.query,
      ).slice(0, 4),
    [pageContext.pathname, pageContext.query],
  );

  const lastMessage = messages[messages.length - 1];
  const followUpSuggestions =
    !isBusy &&
    lastMessage?.role === "assistant" &&
    Array.isArray(lastMessage.metadata?.suggestions)
      ? lastMessage.metadata.suggestions
      : [];

  const lastUserMessageText = React.useMemo(() => {
    const rev = [...messages].reverse().find((m) => m.role === "user");
    return (
      rev?.parts
        ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("\n") ?? ""
    );
  }, [messages]);

  const availablePages = React.useMemo<MentionCandidate[]>(
    () =>
      APP_ROUTE_ATLAS.map((entry) => ({
        kind: "page" as const,
        id: `page:${entry.route}`,
        label: entry.title,
        meta: entry.module,
        href: entry.route,
      })),
    [],
  );

  const stageStatus = React.useMemo<{
    label: string;
    showBottomShimmer: boolean;
    mode: "thinking" | "processing" | "responding";
  }>(() => {
    if (!isBusy) {
      return { label: "", showBottomShimmer: false, mode: "thinking" };
    }

    if (lastMessage?.role === "assistant") {
      const parts = lastMessage.parts ?? [];
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i] as {
          type?: string;
          toolName?: string;
          state?: string;
        };
        if (
          (p.type === "dynamic-tool" || p.type?.startsWith("tool-")) &&
          (p.state === "input-streaming" || p.state === "input-available")
        ) {
          const tName =
            p.type === "dynamic-tool"
              ? (p.toolName ?? "")
              : (p.type ?? "").replace(/^tool-/, "");
          const workingCardHandled = new Set([
            "render_chart",
            "generate_financial_report",
            "get_business_snapshot",
            "get_sales",
            "get_expenses",
            "get_receivables",
            "get_payables",
            "get_gst_summary",
            "delegate_subagent",
          ]).has(tName);
          if (workingCardHandled) {
            return { label: "", showBottomShimmer: false, mode: "processing" };
          }
          const labels: Record<string, string> = {
            get_stock_position: "Checking inventory & stock…",
            search_stock_groups: "Checking stock groups & units…",
            get_party_statement: "Reading party ledger…",
            search_accounting_records: "Searching accounting records…",
            suggest_hsn_sac: "Validating GST/HSN…",
            lookup_barcode: "Looking up barcode in global catalog…",
            lookup_gstin: "Verifying GSTIN…",
            lookup_ifsc: "Looking up bank IFSC…",
            lookup_pincode: "Looking up PIN code…",
            navigate_to_page: "Finding screen…",
            stage_draft_item: "Staging item proposal…",
            stage_draft_stock_group: "Staging stock group…",
            stage_draft_party: "Staging party proposal…",
            stage_draft_invoice: "Staging draft voucher…",
            stage_ledger_allocation: "Staging P&L allocation…",
            update_staged_change: "Updating staged proposal…",
            create_item_draft: "Preparing draft item…",
            create_invoice_draft: "Preparing draft voucher…",
            record_receipt_draft: "Preparing draft receipt…",
          };
          return {
            label: labels[tName] ?? "Reading books…",
            showBottomShimmer: true,
            mode: "processing",
          };
        }
        if (p.type === "reasoning" && i === parts.length - 1) {
          return { label: "", showBottomShimmer: false, mode: "thinking" };
        }
      }
      if (lastMessage.parts?.some((p) => p.type === "text" && p.text.trim())) {
        return { label: "", showBottomShimmer: false, mode: "responding" };
      }
      if (
        lastMessage.parts?.some((p) => p.type === "data-scout-ack") &&
        lastMessage.parts?.some((p) => p.type === "data-scout-progress")
      ) {
        return { label: "", showBottomShimmer: false, mode: "thinking" };
      }
    }

    const q = lastUserMessageText.toLowerCase();
    if (/\b(chart|graph|bar|line|area|plot|visual|trend)\b/i.test(q)) {
      return {
        label: "Preparing interactive chart…",
        showBottomShimmer: true,
        mode: "processing",
      };
    }
    if (/\b(report|p&l|profit|loss|balance\s*sheet|trial)\b/i.test(q)) {
      return {
        label: "Generating financial report…",
        showBottomShimmer: true,
        mode: "processing",
      };
    }
    if (/\b(gst|gstr|tax|itc|hsn|sac)\b/i.test(q)) {
      return {
        label: "Checking GST & tax records…",
        showBottomShimmer: true,
        mode: "processing",
      };
    }
    if (
      /\b(sales|invoice|revenue|receivable|owe|payable|stock|inventory)\b/i.test(
        q,
      )
    ) {
      return {
        label: "Checking live books…",
        showBottomShimmer: true,
        mode: "processing",
      };
    }
    return {
      label: "Working on it",
      showBottomShimmer: true,
      mode: "thinking",
    };
  }, [isBusy, lastMessage, lastUserMessageText]);

  const filteredHistory = historyList.filter((h) =>
    h.title.toLowerCase().includes(historySearch.trim().toLowerCase()),
  );

  const isPanelHome =
    variant === "panel" &&
    messages.length === 0 &&
    !isBusy &&
    !showHistory &&
    !reportReader;
  const isHeroEmpty =
    variant === "page" && messages.length === 0 && !isBusy && !reportReader;
  const inPanelThread =
    variant === "panel" && (messages.length > 0 || isBusy || Boolean(chatId));

  const cycleEffortLevel = React.useCallback(() => {
    setEffortLevel((prev) =>
      prev === "auto" ? "fast" : prev === "fast" ? "smart" : "auto",
    );
  }, []);

  const handleCapabilityChipClick = React.useCallback((prompt: string) => {
    setInput(prompt);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, []);

  const renderComposerBlock = (composerVariant: "compact" | "hero") => (
    <div className="flex w-full flex-col gap-2">
      {stagedChanges.length > 0 && (
        <StagedChangesCard
          changes={stagedChanges}
          onStartReview={startReview}
          onDiscardAll={discardAll}
        />
      )}

      {activeClarification && (
        <ClarificationDock
          clarification={activeClarification.payload}
          disabled={isBusy}
          onSelect={(naturalText) => void handleSubmitText(naturalText)}
          onDismiss={() =>
            setDismissedClarificationMsgId(activeClarification.messageId)
          }
        />
      )}

      {followUpSuggestions.length > 0 && !activeClarification && (
        <Suggestions>
          {followUpSuggestions.map((s) => (
            <Suggestion
              key={s}
              suggestion={s}
              onClick={(val) => void handleSubmitText(val)}
            />
          ))}
        </Suggestions>
      )}

      {voiceState === "idle" && voiceError && (
        <div
          role="alert"
          data-testid="copilot-voice-error"
          className="text-xs text-danger"
        >
          {voiceError}
        </div>
      )}

      {voiceState !== "idle" && (
        <div
          data-testid="copilot-voice-bar"
          className="flex w-full flex-col gap-2 rounded-card bg-card px-3 py-2.5 shadow-container"
        >
          <div
            className="max-h-30 min-h-10 w-full overflow-y-auto whitespace-pre-wrap wrap-break-word text-sm leading-5 text-foreground"
            aria-live="polite"
          >
            {voiceState === "connecting" || voiceState === "processing" ? (
              <div className="flex min-h-10 items-center gap-2 text-muted-foreground">
                <Spinner />
                <span className="text-xs">
                  {voiceState === "processing"
                    ? "Finalizing transcript…"
                    : "Connecting microphone…"}
                </span>
              </div>
            ) : (
              <>
                {dictationSessionRef.current && (
                  <>
                    {dictationSessionRef.current.prefix && (
                      <span>{dictationSessionRef.current.prefix} </span>
                    )}
                    {dictationSessionRef.current.committedSegments.length >
                      0 && (
                      <span>
                        {dictationSessionRef.current.committedSegments.join(
                          " ",
                        )}
                        {voiceInterim ? " " : ""}
                      </span>
                    )}
                    {voiceInterim && (
                      <span className="underline decoration-muted-foreground/50 underline-offset-4">
                        {dictationSessionRef.current.activeInterim ||
                          voiceInterim}
                      </span>
                    )}
                  </>
                )}
                {!dictationSessionRef.current?.prefix &&
                  !dictationSessionRef.current?.committedSegments.length &&
                  !voiceInterim && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Listening…</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        data-testid="copilot-dictation-script-toggle"
                        onClick={() => {
                          const nextPref: VoiceScriptPreference =
                            voiceScriptPref === "hinglish"
                              ? "auto"
                              : voiceScriptPref === "auto"
                                ? "devanagari"
                                : "hinglish";
                          setVoiceScriptPref(nextPref);
                          saveVoiceScriptPreference(nextPref);
                        }}
                        className="h-auto px-1.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {voiceScriptPref === "hinglish"
                          ? "Auto · Hinglish"
                          : voiceScriptPref === "devanagari"
                            ? "Hindi (Devanagari)"
                            : "English (India)"}
                      </Button>
                    </div>
                  )}
              </>
            )}
          </div>

          <div className="flex min-h-9 w-full items-center gap-2">
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label="Discard dictation"
              data-testid="copilot-dictation-discard"
              onClick={discardLiveVoice}
              className="size-control-sm rounded-full bg-fill-secondary text-foreground"
            >
              <XIcon aria-hidden="true" />
            </Button>

            <div
              data-testid="copilot-dictation-waveform"
              className="flex h-7 flex-1 items-center gap-0.5 overflow-hidden"
              aria-hidden="true"
            >
              {voiceWaveform.map((level, idx) => {
                const isSilent = level < 0.04;
                const scaleY = isSilent
                  ? 0.1
                  : Math.max(0.16, Math.min(1, level * 1.15));
                return (
                  <span
                    key={idx}
                    className="h-6 w-0.5 origin-center rounded-full bg-muted-foreground/70 transition-transform duration-100 motion-reduce:transition-none"
                    style={{
                      transform: `scaleY(${scaleY.toFixed(3)})`,
                    }}
                  />
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {voiceState === "listening" && (
                <>
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    aria-label="Confirm dictation"
                    data-testid="copilot-dictation-confirm"
                    onClick={() => void confirmLiveVoice()}
                    className="size-control-sm"
                  >
                    <CheckIcon aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="primary"
                    aria-label="Send dictation"
                    data-testid="copilot-dictation-send"
                    onClick={() => void sendLiveVoice()}
                    className="size-control-sm"
                  >
                    <ArrowDownIcon className="-rotate-90" aria-hidden="true" />
                  </Button>
                </>
              )}
              {voiceState !== "listening" && (
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  disabled
                  aria-label="Send unavailable while dictation is connecting"
                  className="size-control-sm"
                >
                  <Spinner />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {voiceState === "idle" && (
        <PromptInput
          variant={composerVariant}
          prismaticFocus={messages.length === 0}
          value={input}
          onChange={setInput}
          onSearchMentions={async (q) => {
            const res = await fetch(
              `/api/assistant/mentions?q=${encodeURIComponent(q)}`,
            );
            if (!res.ok) return [];
            const json = (await res.json()) as {
              ok?: boolean;
              items?: Array<{
                kind:
                  | "page"
                  | "table_row"
                  | "item"
                  | "party"
                  | "voucher"
                  | "report";
                id: string;
                label: string;
                meta?: string;
                href?: string;
              }>;
            };
            return json.ok && Array.isArray(json.items) ? json.items : [];
          }}
          onSubmit={(val) => void handleSubmitText(val)}
          onStop={stop}
          onAttachClick={() => fileInputRef.current?.click()}
          onAudioRecorded={handleAudioTranscribe}
          effortLevel={effortLevel}
          onEffortLevelChange={setEffortLevel}
          availablePages={availablePages}
          onOpenContextPicker={collectLiveDomTableRecords}
          activePageTitle={pageContext.pageTitle}
          mentions={mentions}
          onAddMention={(m) =>
            setMentions((prev) =>
              prev.some((x) => x.id === m.id) ? prev : [...prev, m],
            )
          }
          onRemoveMention={(id) =>
            setMentions((prev) => prev.filter((m) => m.id !== id))
          }
          attachmentSlot={
            pendingFiles.length > 0 ? (
              <Attachments variant="inline">
                {pendingFiles.map((f) => (
                  <Attachment
                    key={f.id}
                    data={{
                      id: f.id,
                      type: "file",
                      mediaType: f.mimeType,
                      filename: f.fileName,
                      url: f.previewUrl ?? "",
                    }}
                    onRemove={() =>
                      setPendingFiles((prev) =>
                        prev.filter((x) => x.id !== f.id),
                      )
                    }
                  >
                    <AttachmentPreview />
                    <AttachmentInfo />
                    <AttachmentRemove />
                  </Attachment>
                ))}
              </Attachments>
            ) : null
          }
          voiceSlot={
            <div className="flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon"
                      variant={voiceState !== "idle" ? "primary" : "tertiary"}
                      aria-label={
                        voiceState !== "idle"
                          ? "Stop Live Voice Mode"
                          : "Start Live Voice Mode"
                      }
                      data-testid="copilot-live-voice-btn"
                      onClick={() => void toggleLiveVoice()}
                      className="size-control-sm"
                    />
                  }
                >
                  <MicIcon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent side="top">
                  Dictate prompt (Hinglish &amp; English)
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon"
                      variant={voiceCallOpen ? "primary" : "tertiary"}
                      aria-label="Start Scout Voice Call"
                      data-testid="copilot-voice-call-btn"
                      onClick={() => {
                        if (voiceState !== "idle") discardLiveVoice();
                        setVoiceCallOpen(true);
                      }}
                      className="size-control-sm"
                    />
                  }
                >
                  <AudioWaveIcon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent side="top">
                  Start Scout Voice Call
                </TooltipContent>
              </Tooltip>
            </div>
          }
          lastUserMessage={lastUserMessageText}
          pending={isBusy || uploading}
          textareaRef={textareaRef}
        />
      )}
    </div>
  );

  return (
    <TooltipProvider>
      <div
        className={cn(
          "relative flex h-full min-h-0 flex-1 overflow-hidden bg-page-bg text-frame-text",
          variant === "page" ? "flex-row" : "flex-col",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleUploadFile(f);
        }}
      >
        <Input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.csv,.xlsx,.xls,image/*"
          className="hidden"
          aria-label="Attach document"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUploadFile(f);
            e.currentTarget.value = "";
          }}
        />

        {isDragging && (
          <div className="absolute inset-3 z-40 flex flex-col items-center justify-center rounded-frame bg-card/95 p-6 text-center shadow-popover">
            <UploadIcon
              className="mb-2 size-7 text-primary"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-foreground">
              Drop file to attach
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, PNG, JPG, CSV, or Excel up to 10 MB
            </p>
          </div>
        )}

        {/* Full-screen left collapsible Chat History sidebar (Sheet drawer below lg, docked rail on lg+) */}
        {variant === "page" && sidebarOpen && !isNarrowViewport && (
          <ScoutHistorySidebar
            items={historyList}
            activeChatId={chatId}
            isStreaming={isBusy}
            loading={loadingHistory}
            error={historyError}
            search={historySearch}
            onSearchChange={setHistorySearch}
            renamingId={renamingId}
            renameDraft={renameDraft}
            onRenameDraftChange={setRenameDraft}
            onStartRename={(item) => {
              setRenamingId(item.id);
              setRenameDraft(item.title);
            }}
            onSaveRename={(id) => void saveRename(id)}
            onCancelRename={() => setRenamingId(null)}
            onDeleteRequest={(item) => setDeleteTarget(item)}
            onSelectThread={(id) => void openThread(id)}
            onNewChat={startNewChat}
            onRetryLoad={() => void loadHistoryList()}
            onOpenMemory={() => setMemoryOpen(true)}
            effortLevel={effortLevel}
            onCycleEffortLevel={cycleEffortLevel}
            initialNowMs={initialNowMs}
            className="hidden lg:flex"
          />
        )}

        {variant === "page" && isNarrowViewport && (
          <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
            <SheetPopup
              side="left"
              showCloseButton={false}
              className="w-64 p-0 lg:hidden"
            >
              <ScoutHistorySidebar
                items={historyList}
                activeChatId={chatId}
                isStreaming={isBusy}
                loading={loadingHistory}
                error={historyError}
                search={historySearch}
                onSearchChange={setHistorySearch}
                renamingId={renamingId}
                renameDraft={renameDraft}
                onRenameDraftChange={setRenameDraft}
                onStartRename={(item) => {
                  setRenamingId(item.id);
                  setRenameDraft(item.title);
                }}
                onSaveRename={(id) => void saveRename(id)}
                onCancelRename={() => setRenamingId(null)}
                onDeleteRequest={(item) => setDeleteTarget(item)}
                onSelectThread={(id) => {
                  void openThread(id);
                  setSidebarOpen(false);
                }}
                onNewChat={() => {
                  startNewChat();
                  setSidebarOpen(false);
                }}
                onRetryLoad={() => void loadHistoryList()}
                onOpenMemory={() => setMemoryOpen(true)}
                effortLevel={effortLevel}
                onCycleEffortLevel={cycleEffortLevel}
                initialNowMs={initialNowMs}
                className="w-full border-e-0"
              />
            </SheetPopup>
          </Sheet>
        )}

        {/* Main Workspace Column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Header Bar (Panel vs Page) */}
          {!reportReader && !voiceCallOpen && (
            <div className="flex shrink-0 flex-col">
              <div
                className={cn(
                  "flex h-12 items-center justify-between gap-2",
                  variant === "page" ? "px-4 sm:px-6" : "px-2",
                )}
              >
                {variant === "panel" ? (
                  <>
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                      {showHistory ? (
                        <>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label="Back to home"
                                  onClick={() => setShowHistory(false)}
                                  className="size-control-sm shrink-0"
                                />
                              }
                            >
                              <ChevronLeftIcon
                                className="size-4"
                                aria-hidden="true"
                              />
                            </TooltipTrigger>
                            <TooltipContent side="bottom">Back</TooltipContent>
                          </Tooltip>
                          <span
                            data-testid="ai-panel-title"
                            className="truncate text-sm font-semibold text-foreground"
                          >
                            Recent chats
                          </span>
                        </>
                      ) : inPanelThread ? (
                        <>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label="Back to home"
                                  onClick={startNewChat}
                                  className="size-control-sm shrink-0"
                                />
                              }
                            >
                              <ChevronLeftIcon
                                className="size-4"
                                aria-hidden="true"
                              />
                            </TooltipTrigger>
                            <TooltipContent side="bottom">Back</TooltipContent>
                          </Tooltip>
                          <Popover
                            open={recentsOpen}
                            onOpenChange={(next) => {
                              setRecentsOpen(next);
                              if (next) void loadHistoryList();
                            }}
                          >
                            <PopoverTrigger
                              render={
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="tertiary"
                                  data-testid="ai-panel-title"
                                  className="min-w-0 max-w-full justify-start gap-1 px-2 font-semibold text-foreground"
                                />
                              }
                            >
                              <span className="min-w-0 truncate">
                                {chatTitle
                                  ? formatThreadTitleForDisplay(chatTitle)
                                  : "New chat"}
                              </span>
                              <ChevronDownIcon
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </PopoverTrigger>
                            <PopoverContent
                              align="start"
                              className="w-72 p-2.5"
                            >
                              <div className="flex flex-col gap-2">
                                <div className="flex items-center justify-between gap-2 px-1">
                                  <span className="text-xs font-semibold text-foreground">
                                    Switch conversation
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="tertiary"
                                    onClick={() => {
                                      setRecentsOpen(false);
                                      setShowHistory(true);
                                      void loadHistoryList();
                                    }}
                                  >
                                    View all
                                  </Button>
                                </div>
                                <Input
                                  value={historySearch}
                                  onChange={(e) =>
                                    setHistorySearch(e.target.value)
                                  }
                                  placeholder="Filter chats…"
                                  size="sm"
                                  aria-label="Filter recent chats"
                                />
                                <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
                                  {loadingHistory ? (
                                    <div className="flex flex-col gap-1.5 py-2">
                                      <Skeleton className="h-7 w-full" />
                                      <Skeleton className="h-7 w-full" />
                                    </div>
                                  ) : filteredHistory.length === 0 ? (
                                    <p className="py-4 text-center text-xs text-muted-foreground">
                                      No conversations yet.
                                    </p>
                                  ) : (
                                    filteredHistory.slice(0, 8).map((item) => (
                                      <Button
                                        key={item.id}
                                        type="button"
                                        size="sm"
                                        variant="tertiary"
                                        onClick={() => {
                                          setRecentsOpen(false);
                                          void openThread(item.id);
                                        }}
                                        className="w-full justify-between text-left"
                                      >
                                        <span className="truncate font-medium text-foreground">
                                          {formatThreadTitleForDisplay(
                                            item.title,
                                          )}
                                        </span>
                                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                          {formatRelativeAge(
                                            item.updatedAt,
                                            nowMs,
                                          )}
                                        </span>
                                      </Button>
                                    ))
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="tertiary"
                                    onClick={() => {
                                      setRecentsOpen(false);
                                      setMemoryOpen(true);
                                    }}
                                  >
                                    <BookOpenIcon
                                      className="size-4"
                                      aria-hidden="true"
                                    />
                                    <span>AI Memory</span>
                                  </Button>
                                  {onToggleExpand && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="tertiary"
                                      onClick={() => {
                                        setRecentsOpen(false);
                                        onToggleExpand();
                                      }}
                                    >
                                      <span>
                                        {isExpanded
                                          ? "Standard width"
                                          : "Widen panel"}
                                      </span>
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </PopoverContent>
                          </Popover>
                        </>
                      ) : (
                        <div className="flex min-w-0 items-center gap-2 px-1">
                          <span className="flex size-control-sm shrink-0 items-center justify-center rounded-control bg-ai/10 text-ai">
                            <SparklesIcon
                              className="size-4.5"
                              weight="fill"
                              aria-hidden="true"
                            />
                          </span>
                          <span
                            data-testid="ai-panel-title"
                            className="truncate text-sm font-semibold text-foreground"
                          >
                            Coridawn Scout
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Side Panel Right Controls: uniform size-control-sm icon buttons with tooltips */}
                    <div className="flex shrink-0 items-center gap-1">
                      {process.env.NODE_ENV !== "production" && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon"
                                variant="tertiary"
                                aria-label="Load dev to-do response"
                                data-testid="scout-dev-todo-btn"
                                onClick={loadDevTodoResponse}
                                className="size-control-sm shrink-0"
                              />
                            }
                          >
                            <ListTreeIcon
                              className="size-4"
                              aria-hidden="true"
                            />
                          </TooltipTrigger>
                          <TooltipContent side="bottom">
                            Load dev to-do response
                          </TooltipContent>
                        </Tooltip>
                      )}

                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="button"
                              size="icon"
                              variant="tertiary"
                              aria-label="New chat"
                              data-testid="ai-new-chat-btn"
                              onClick={startNewChat}
                              className="size-control-sm shrink-0"
                            />
                          }
                        >
                          <EditIcon className="size-4" aria-hidden="true" />
                        </TooltipTrigger>
                        <TooltipContent side="bottom">New chat</TooltipContent>
                      </Tooltip>

                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="button"
                              size="icon"
                              variant="tertiary"
                              aria-label="Expand to full screen"
                              data-testid="ai-expand-fullscreen-btn"
                              onClick={handleExpandToFullScreen}
                              className="size-control-sm shrink-0"
                            />
                          }
                        >
                          <ArrowExpandIcon
                            className="size-4"
                            aria-hidden="true"
                          />
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                          Expand to full screen
                        </TooltipContent>
                      </Tooltip>

                      {onClosePanel && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon"
                                variant="tertiary"
                                aria-label="Close panel"
                                onClick={onClosePanel}
                                className="size-control-sm shrink-0"
                              />
                            }
                          >
                            <XIcon className="size-4" aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent side="bottom">
                            Close panel
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </>
                ) : (
                  /* Full-Screen Top Bar */
                  <>
                    <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                      <Button
                        type="button"
                        size="icon"
                        variant="tertiary"
                        aria-label={
                          sidebarOpen
                            ? "Collapse chat history"
                            : "Open chat history"
                        }
                        onClick={() => setSidebarOpen((prev) => !prev)}
                        className="size-control-sm shrink-0"
                      >
                        <PanelLeftIcon aria-hidden="true" />
                      </Button>
                      <span
                        data-testid="ai-panel-title"
                        className="truncate text-sm font-semibold text-foreground"
                      >
                        {chatTitle
                          ? formatThreadTitleForDisplay(chatTitle)
                          : messages.length > 0
                            ? "New conversation"
                            : "Coridawn Scout"}
                      </span>
                      {isBusy && <Badge variant="secondary">Working…</Badge>}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {process.env.NODE_ENV !== "production" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          data-testid="scout-dev-todo-btn"
                          onClick={loadDevTodoResponse}
                        >
                          <ListTreeIcon aria-hidden="true" />
                          <span>Dev to-dos</span>
                        </Button>
                      )}

                      {!sidebarOpen && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon"
                                variant="tertiary"
                                aria-label="AI Memory"
                                data-testid="scout-topbar-memory-btn"
                                onClick={() => setMemoryOpen(true)}
                                className="size-control-sm"
                              />
                            }
                          >
                            <BookOpenIcon aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent side="bottom">
                            AI Memory
                          </TooltipContent>
                        </Tooltip>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() => {
                          const shareUrl = chatId
                            ? `${window.location.origin}${assistantBaseHref}/${encodeURIComponent(chatId)}`
                            : window.location.href;
                          void navigator.clipboard
                            .writeText(shareUrl)
                            .then(() => {
                              setCopiedThreadLink(true);
                              setTimeout(
                                () => setCopiedThreadLink(false),
                                1800,
                              );
                            })
                            .catch(() => {});
                        }}
                      >
                        {copiedThreadLink ? (
                          <CheckIcon
                            className="size-4 text-success"
                            aria-hidden="true"
                          />
                        ) : (
                          <CopyIcon className="size-4" aria-hidden="true" />
                        )}
                        <span>{copiedThreadLink ? "Copied" : "Copy link"}</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        data-testid="scout-dock-side-panel-btn"
                        onClick={handleDockToSidePanel}
                      >
                        <PanelLeftIcon className="size-4" aria-hidden="true" />
                        <span>Open in side panel</span>
                      </Button>
                    </div>
                  </>
                )}
              </div>

              {variant === "panel" && !showHistory && activeTodoPlan && (
                <div className="shrink-0 border-b border-border-subdued bg-page-bg px-3 pb-2 pt-2">
                  <TodoPlanCard
                    plan={activeTodoPlan}
                    disabled={isBusy}
                    onQuickConfirm={(promptVal) =>
                      void handleSubmitText(promptVal)
                    }
                  />
                </div>
              )}
            </div>
          )}

          {/* Hidden Ctrl+Shift+D Debug Overlay */}
          {showDebug && (
            <div
              data-testid="scout-debug-overlay"
              className="flex flex-wrap items-center gap-3 border-b border-border bg-surface-secondary px-3 py-1.5 text-xs tabular-nums text-foreground"
            >
              <span>Client TTFT: {lastMetrics.clientTtftMs ?? "—"} ms</span>
              <span>Total: {lastMetrics.clientTotalMs ?? "—"} ms</span>
              <span>Server TTFT: {lastMetrics.serverTtftMs ?? "—"} ms</span>
              <span>Model: {lastMetrics.modelId ?? "—"}</span>
              <span>Provider: {lastMetrics.provider ?? "—"}</span>
              <span>Tokens: {lastMetrics.totalTokens ?? 0}</span>
            </div>
          )}

          {/* Voice Call Mode or Report Reader or History or Chat */}
          {voiceCallOpen ? (
            <ScoutVoiceCall
              chatId={chatId}
              pageContext={pageContext}
              billingHref={buildCompanyHref("/billing")}
              onNavigate={(href) => {
                closeReview();
                router.push(buildCompanyHref(href));
              }}
              onCommitVoiceTurn={(role, text) => {
                setMessages((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    role,
                    parts: [{ type: "text", text }],
                    metadata: { createdAt: Date.now() },
                  },
                ]);
              }}
              onStagedChangeFromVoice={(payload) => {
                const change = payload as unknown as StagedWorkspaceChange;
                const prodRoute =
                  change?.entityType &&
                  change.entityType !== "ledger_allocation" &&
                  change.entityType !== "stock_group"
                    ? (() => {
                        const stashed = stashScoutDraft({
                          id: change.stagedId,
                          entityType: change.entityType,
                          fields: (change.fields ?? {}) as Record<
                            string,
                            unknown
                          >,
                        });
                        return resolveProductionDraftRoute(
                          change.entityType,
                          stashed.id,
                          stashed.fields,
                        );
                      })()
                    : null;

                if (prodRoute) {
                  closeReview();
                  router.push(buildCompanyHref(prodRoute));
                  return;
                }
                registerStagedChanges([change]);
                if (change?.stagedId) {
                  selectReviewItem(change.stagedId);
                }
              }}
              onExpandToFullScreen={
                variant === "panel" ? handleExpandToFullScreen : undefined
              }
              onClose={() => setVoiceCallOpen(false)}
              onFallbackToDictation={() => {
                setVoiceCallOpen(false);
                void toggleLiveVoice();
              }}
              onCallEnded={(result: ScoutVoiceCallResult) => {
                setVoiceCallOpen(false);
                if (result.chatId) {
                  setChatId(result.chatId);
                }
                if (result.title) {
                  setChatTitle(result.title);
                }
                setMessages((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    role: "assistant",
                    parts: [
                      result.summaryPart as unknown as UIMessage["parts"][number],
                    ],
                    metadata: { createdAt: Date.now() },
                  },
                ]);
                void loadHistoryList();
              }}
            />
          ) : reportReader ? (
            <ScoutReportReader
              artifact={reportReader}
              onBackToChat={() => setReportReader(null)}
              onOpenReportRoute={(href) => router.push(href)}
              onDockToSidePanel={
                variant === "page" ? handleDockToSidePanel : undefined
              }
            />
          ) : showHistory ? (
            /* Side Panel All Conversations List */
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
              <Input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search conversations…"
                size="sm"
                aria-label="Search conversations"
              />

              {historyError ? (
                <Alert variant="error">
                  <AlertDescription>{historyError}</AlertDescription>
                  <AlertAction>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void loadHistoryList()}
                    >
                      Retry
                    </Button>
                  </AlertAction>
                </Alert>
              ) : loadingHistory ? (
                <div className="flex flex-col gap-2 pt-1">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <p className="text-xs text-muted-foreground">
                    No past conversations yet.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowHistory(false)}
                  >
                    Start a new chat
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {filteredHistory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-1 rounded-control px-2 py-1.5 transition-colors hover:bg-surface-secondary"
                    >
                      {renamingId === item.id ? (
                        <div className="flex flex-1 items-center gap-1">
                          <Input
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void saveRename(item.id);
                              if (e.key === "Escape") setRenamingId(null);
                            }}
                            size="sm"
                            className="flex-1"
                            aria-label="Rename conversation"
                          />
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            aria-label="Save title"
                            onClick={() => void saveRename(item.id)}
                          >
                            <CheckIcon aria-hidden="true" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onClick={() => void openThread(item.id)}
                            className="min-w-0 flex-1 justify-start truncate text-left font-medium"
                          >
                            <span className="truncate">
                              {formatThreadTitleForDisplay(item.title)}
                            </span>
                          </Button>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {formatRelativeAge(item.updatedAt, nowMs)}
                          </span>
                        </div>
                      )}

                      {renamingId !== item.id && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            aria-label={`Rename ${item.title}`}
                            onClick={() => {
                              setRenamingId(item.id);
                              setRenameDraft(item.title);
                            }}
                          >
                            <EditIcon aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => setDeleteTarget(item)}
                          >
                            <TrashIcon aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : isPanelHome ? (
            /* PART 1.2: Calm Side Panel Home / Empty State */
            <div
              data-testid="scout-empty-state"
              className="flex min-h-0 flex-1 flex-col justify-between gap-6 overflow-y-auto px-4 pt-6 pb-8"
            >
              <div className="my-auto flex flex-col gap-6">
                <div className="flex flex-col items-center gap-2 text-center">
                  <Illustration
                    name="ai-scout-welcome"
                    size="sm"
                    fallback={
                      <span className="flex size-control-sm items-center justify-center rounded-frame bg-ai/10 text-ai">
                        <SparklesIcon
                          className="size-4.5"
                          weight="fill"
                          aria-hidden="true"
                        />
                      </span>
                    }
                  />
                  <h2 className="text-xl font-medium tracking-tight text-foreground">
                    What would you like to work on?
                  </h2>
                </div>

                <div className="flex flex-col">
                  {renderComposerBlock("compact")}
                  <ScoutToolsStrip />
                </div>

                <div className="flex flex-col gap-2">
                  <span className="px-1 text-caption font-medium text-muted-foreground">
                    Ask Scout about…
                  </span>
                  <div className="flex flex-col gap-1">
                    {PANEL_CAPABILITY_CHIPS.map((chip) => {
                      const ChipIcon = chip.Icon;
                      return (
                        <Button
                          key={chip.id}
                          type="button"
                          variant="tertiary"
                          inlineSize="fill"
                          onClick={() => handleCapabilityChipClick(chip.prompt)}
                          className="group h-auto rounded-xl bg-card px-3 py-2 text-left hover:bg-surface-hover [&>span]:w-full [&>span]:justify-between [&>span]:gap-3"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted-foreground transition-colors group-hover:text-foreground">
                              <ChipIcon className="size-4" aria-hidden="true" />
                            </span>
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-sm font-medium text-foreground">
                                {chip.label}
                              </span>
                              <span className="truncate text-caption text-muted-foreground">
                                {chip.intent}
                              </span>
                            </span>
                          </span>
                          <ArrowRightIcon
                            className="size-4 shrink-0 -translate-x-0.5 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none"
                            aria-hidden="true"
                          />
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Recent Chats Footer Section */}
              <div className="flex shrink-0 flex-col gap-2 border-t border-border-subdued pt-3 pb-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-label font-semibold text-foreground">
                    Recent chats
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      setShowHistory(true);
                      void loadHistoryList();
                    }}
                  >
                    View all
                  </Button>
                </div>

                {historyError ? (
                  <Alert variant="error">
                    <AlertDescription className="text-xs">
                      {historyError}
                    </AlertDescription>
                    <AlertAction>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void loadHistoryList()}
                      >
                        Retry
                      </Button>
                    </AlertAction>
                  </Alert>
                ) : loadingHistory ? (
                  <div className="flex flex-col gap-1.5">
                    <Skeleton className="h-7 w-full" />
                    <Skeleton className="h-7 w-full" />
                    <Skeleton className="h-7 w-4/5" />
                  </div>
                ) : historyList.length === 0 ? (
                  <div className="flex items-center justify-between gap-2 py-1 text-xs text-muted-foreground">
                    <span>No previous chats yet.</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() =>
                        handleCapabilityChipClick(
                          PANEL_CAPABILITY_CHIPS[0]!.prompt,
                        )
                      }
                    >
                      Try GST check
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {historyList.slice(0, 4).map((item) => (
                      <Button
                        key={item.id}
                        type="button"
                        variant="tertiary"
                        size="sm"
                        onClick={() => void openThread(item.id)}
                        className="[&>span]:justify-between [&>span]:w-full rounded-lg"
                      >
                        <span className="truncate font-medium text-foreground">
                          {formatThreadTitleForDisplay(item.title)}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {formatRelativeAge(item.updatedAt, nowMs)}
                        </span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : isHeroEmpty ? (
            /* PART 2.2: Full-Screen Welcome / Landing Hero */
            <div
              data-testid="scout-empty-state"
              className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10 sm:px-8"
            >
              <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6">
                <div className="flex flex-col items-center gap-3 text-center">
                  <Illustration
                    name="ai-scout-welcome"
                    size="lg"
                    fallback={
                      <span className="flex size-12 items-center justify-center rounded-frame bg-ai/10 text-ai">
                        <SparklesIcon
                          className="size-6"
                          weight="fill"
                          aria-hidden="true"
                        />
                      </span>
                    }
                  />
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                    What would you like to analyze or draft?
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Audited against your live books. Every write stays a draft
                    until you approve.
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2">
                  {renderComposerBlock("hero")}
                  <ScoutToolsStrip />
                </div>

                <div className="flex w-full flex-col gap-2.5">
                  <span className="text-center text-caption font-medium text-muted-foreground">
                    Try Coridawn Scout for…
                  </span>
                  <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                    {HERO_CAPABILITY_CHIPS.map((chip) => {
                      const ChipIcon = chip.Icon;
                      return (
                        <Button
                          key={chip.id}
                          type="button"
                          variant="tertiary"
                          inlineSize="fill"
                          onClick={() => handleCapabilityChipClick(chip.prompt)}
                          className="group h-auto rounded-2xl bg-card px-3.5 py-2.5 text-left shadow-container hover:bg-surface-hover [&>span]:w-full [&>span]:justify-between [&>span]:gap-3"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted-foreground transition-colors group-hover:text-foreground">
                              <ChipIcon className="size-4" aria-hidden="true" />
                            </span>
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-sm font-medium text-foreground">
                                {chip.label}
                              </span>
                              <span className="truncate text-caption text-muted-foreground">
                                {chip.intent}
                              </span>
                            </span>
                          </span>
                          <ArrowRightIcon
                            className="size-4 shrink-0 -translate-x-0.5 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none"
                            aria-hidden="true"
                          />
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Active Conversation Thread */
            <>
              {variant === "page" && activeTodoPlan && (
                <div className="shrink-0 px-4 pt-3 pb-1 sm:px-8">
                  <div className="mx-auto w-full max-w-3xl">
                    <TodoPlanCard
                      plan={activeTodoPlan}
                      disabled={isBusy}
                      onQuickConfirm={(promptVal) =>
                        void handleSubmitText(promptVal)
                      }
                    />
                  </div>
                </div>
              )}

              <div className="relative flex min-h-0 flex-1 flex-col">
                <div
                  ref={scrollViewportRef}
                  data-testid="copilot-chat-viewport"
                  role="log"
                  aria-label="Conversation with Coridawn Scout"
                  aria-live="polite"
                  onScroll={() => {
                    const el = scrollViewportRef.current;
                    if (!el) return;
                    const overflow = el.scrollHeight - el.clientHeight;
                    if (overflow <= 40) {
                      setUserScrolledUp(false);
                      return;
                    }
                    const distFromBottom =
                      el.scrollHeight - el.scrollTop - el.clientHeight;
                    setUserScrolledUp((prev) =>
                      distFromBottom > 120
                        ? true
                        : distFromBottom <= 40
                          ? false
                          : prev,
                    );
                  }}
                  className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3 pb-6"
                >
                  <div
                    className={cn(
                      "flex w-full flex-col gap-5",
                      variant === "page" && "mx-auto max-w-3xl",
                    )}
                  >
                    {messages.map((msg, idx) => {
                      const prevUser =
                        msg.role === "assistant" &&
                        idx > 0 &&
                        messages[idx - 1]?.role === "user"
                          ? messages[idx - 1]?.parts
                              ?.filter(
                                (p): p is { type: "text"; text: string } =>
                                  p.type === "text",
                              )
                              .map((p) => p.text)
                              .join("\n")
                          : undefined;

                      const isLatestUserTurn = msg.id === lastUserMessageId;
                      return (
                        <div
                          key={msg.id}
                          ref={isLatestUserTurn ? activeUserMsgRef : undefined}
                          data-turn-role={msg.role}
                          className="flex flex-col"
                        >
                          <ScoutMessageItem
                            message={msg}
                            conversationId={chatId}
                            questionForFeedback={prevUser}
                            isStreaming={
                              isBusy &&
                              idx === messages.length - 1 &&
                              msg.role === "assistant"
                            }
                            hideInlineClarification={Boolean(
                              activeClarification &&
                              activeClarification.messageId === msg.id,
                            )}
                            onRegenerate={
                              msg.role === "assistant" &&
                              idx === messages.length - 1
                                ? () => void regenerate()
                                : undefined
                            }
                            onRetryWithCorrection={
                              msg.role === "assistant"
                                ? (correction) => {
                                    const baseQ = prevUser
                                      ? `${prevUser}\nCorrection from user: ${correction}`
                                      : correction;
                                    void handleSubmitText(baseQ);
                                  }
                                : undefined
                            }
                            onToolApproval={(approvalId, approved) =>
                              void addToolApprovalResponse({
                                id: approvalId,
                                approved,
                              })
                            }
                            onSelectQuestionOption={(val) =>
                              void handleSubmitText(val)
                            }
                            onOpenReportReader={(artifact) =>
                              setReportReader(artifact)
                            }
                          />
                        </div>
                      );
                    })}

                    {stageStatus.showBottomShimmer && (
                      <div
                        data-testid="assistant-working-state"
                        role="status"
                        aria-live="polite"
                        className="py-1"
                      >
                        <WorkingPulse
                          label={stageStatus.label}
                          mode={stageStatus.mode}
                        />
                      </div>
                    )}

                    {(error || uploadError) && (
                      <Alert
                        variant="error"
                        emphasis="soft"
                        dismissible
                        onDismiss={() => {
                          clearError();
                          setUploadError(null);
                        }}
                      >
                        <AlertTitle>
                          {uploadError
                            ? "Couldn’t attach that file"
                            : (parsedChatError?.title ??
                              "Scout ran into a snag")}
                        </AlertTitle>
                        <AlertDescription>
                          {uploadError ??
                            parsedChatError?.message ??
                            "Something went wrong while preparing your reply. Nothing in your books was changed—please try again."}
                        </AlertDescription>
                        {!uploadError && (
                          <AlertAction>
                            {parsedChatError?.action?.kind === "retry" &&
                              error && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void regenerate()}
                                >
                                  Try again
                                </Button>
                              )}
                            {parsedChatError?.action?.kind === "settings" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  router.push(
                                    buildCompanyHref("/settings/assistant"),
                                  )
                                }
                              >
                                Open settings
                              </Button>
                            )}
                            {parsedChatError?.action?.kind === "refresh" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => window.location.reload()}
                              >
                                Refresh page
                              </Button>
                            )}
                            {parsedChatError?.action?.kind === "new_chat" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={startNewChat}
                              >
                                Start new chat
                              </Button>
                            )}
                            {parsedChatError?.requestId && (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="tertiary"
                                      onClick={() => {
                                        const rid = parsedChatError.requestId;
                                        if (
                                          rid &&
                                          typeof navigator !== "undefined" &&
                                          navigator.clipboard
                                        ) {
                                          void navigator.clipboard.writeText(
                                            rid,
                                          );
                                          setCopiedErrorRef(true);
                                        }
                                      }}
                                    >
                                      {copiedErrorRef ? (
                                        <CheckIcon
                                          className="size-3.5 text-success"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <CopyIcon
                                          className="size-3.5"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span>
                                        {copiedErrorRef
                                          ? "Copied ref"
                                          : "Copy ref"}
                                      </span>
                                    </Button>
                                  }
                                />
                                <TooltipContent>
                                  Error ID: {parsedChatError.requestId}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </AlertAction>
                        )}
                      </Alert>
                    )}
                  </div>
                </div>

                {userScrolledUp && (
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    data-testid="copilot-jump-latest"
                    aria-label="Jump to latest"
                    title="Jump to latest"
                    onClick={() => {
                      const el = scrollViewportRef.current;
                      if (!el) return;
                      setUserScrolledUp(false);
                      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
                    }}
                    className="absolute bottom-2.5 left-1/2 z-20 size-8 -translate-x-1/2 rounded-full bg-card shadow-popover hover:bg-surface-hover"
                  >
                    <ArrowDownIcon className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {/* Bottom-anchored Active Thread Composer */}
              <div
                className={cn(
                  "relative z-30 shrink-0 bg-page-bg px-4 pt-2 pb-safe-bottom",
                  variant === "page" && "pb-4 sm:px-8",
                )}
              >
                <div
                  className={cn(
                    "flex w-full flex-col gap-1.5",
                    variant === "page" && "mx-auto max-w-3xl",
                  )}
                >
                  {renderComposerBlock("compact")}
                  <p className="text-center text-xs text-muted-foreground">
                    Coridawn Scout creates drafts only, always verify figures
                    before posting.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        <AiMemoryDialog open={memoryOpen} onOpenChange={setMemoryOpen} />

        {/* Destructive Thread Delete Confirmation */}
        <AlertDialog
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => {
            if (!open && !deleting) setDeleteTarget(null);
          }}
        >
          <AlertDialogBackdrop />
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently removes “
                {formatThreadTitleForDisplay(deleteTarget?.title ?? "")}” and
                its message history.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose
                render={
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={deleting}
                  />
                }
              >
                Cancel
              </AlertDialogClose>
              <Button
                type="button"
                variant="primary"
                tone="critical"
                loading={deleting}
                onClick={() => void confirmDeleteThread()}
              >
                Delete
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
