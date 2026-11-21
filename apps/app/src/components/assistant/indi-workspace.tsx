"use client";

import * as React from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai";
import {
  APP_ROUTE_ATLAS,
  getStarterSuggestionsForRoute,
  type IndiEffortLevel,
} from "@indisoftpro/ai";
import {
  collectLiveDomPageContext,
  collectLiveDomTableRecords,
} from "./live-dom-context";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
  PromptInput,
  Shimmer,
  Suggestion,
  Suggestions,
  type MentionCandidate,
} from "@indisoftpro/ui/components/ai-elements";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@indisoftpro/ui/components/ui/alert-dialog";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  EditIcon,
  ExternalLinkIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "@/components/shell/ai-panel-context";
import {
  IndiMessageItem,
  type IndiMessageMetadata,
} from "./indi-message-parts";

interface HistoryItem {
  id: string;
  title: string;
  scope: "company" | "all";
  updatedAt: string;
}

interface PendingAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  previewUrl?: string;
}

export interface IndiWorkspaceProps {
  variant: "panel" | "page";
  initialChatId?: string | null;
  initialMessages?: UIMessage<IndiMessageMetadata>[];
  initialHistory?: HistoryItem[];
  onClosePanel?: () => void;
}

export function IndiWorkspace({
  variant,
  initialChatId = null,
  initialMessages = [],
  initialHistory = [],
  onClosePanel,
}: IndiWorkspaceProps) {
  const { pageContext, preset, clearPreset } = useAiPanel();

  const [chatSessionId, setChatSessionId] = React.useState<string>(
    () => initialChatId ?? crypto.randomUUID(),
  );
  const [chatId, setChatId] = React.useState<string | null>(initialChatId);
  const [chatTitle, setChatTitle] = React.useState<string | null>(null);
  const [effortLevel, setEffortLevel] = React.useState<IndiEffortLevel>("auto");
  const [input, setInput] = React.useState("");
  const [mentions, setMentions] = React.useState<MentionCandidate[]>([]);
  const [pendingFiles, setPendingFiles] = React.useState<PendingAttachment[]>(
    [],
  );
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  // History view & thread management
  const [showHistory, setShowHistory] = React.useState(false);
  const [historyList, setHistoryList] =
    React.useState<HistoryItem[]>(initialHistory);
  const [loadingHistory, setLoadingHistory] = React.useState(false);
  const [historySearch, setHistorySearch] = React.useState("");
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<HistoryItem | null>(
    null,
  );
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
  const sendClockRef = React.useRef<number | null>(null);
  const firstTokenClockRef = React.useRef<number | null>(null);
  const requestBodyRef = React.useRef<Record<string, unknown>>({});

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
          const headerChatId = res.headers.get("X-Indi-Chat-Id");
          if (headerChatId) setChatId(headerChatId);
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
  } = useChat<UIMessage<IndiMessageMetadata>>({
    id: chatSessionId,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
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

      if (process.env.NODE_ENV !== "production") {
        console.debug("[Indi telemetry]", {
          clientTtftMs: firstTokenClockRef.current,
          clientTotalMs,
          serverTtftMs: meta?.ttftMs,
          serverTotalMs: meta?.totalMs,
          modelId: meta?.modelId,
        });
      }
    },
  });

  const isBusy = status === "submitted" || status === "streaming";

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
      sendClockRef.current = performance.now();
      firstTokenClockRef.current = null;
      setInput("");
      await sendMessage({ text: clean });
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

  const handleAudioTranscribe = async (blob: Blob): Promise<string> => {
    const form = new FormData();
    form.append("audio", blob, "recording.webm");
    const res = await fetch("/api/assistant/transcribe", {
      method: "POST",
      body: form,
    });
    const json = (await res.json()) as { ok?: boolean; transcript?: string };
    return json.ok && json.transcript ? json.transcript : "";
  };

  const loadHistoryList = async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/assistant/chat");
      const json = (await res.json()) as {
        ok?: boolean;
        history?: HistoryItem[];
      };
      if (json.ok && json.history) setHistoryList(json.history);
    } finally {
      setLoadingHistory(false);
    }
  };

  const openThread = async (id: string) => {
    setLoadingHistory(true);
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
        setChatTitle(json.chat.title);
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
  };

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
        setChatId(null);
        setChatTitle(null);
        setMessages([]);
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const starterSuggestions = React.useMemo(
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
  }>(() => {
    if (!isBusy) return { label: "", showBottomShimmer: false };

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
            return { label: "", showBottomShimmer: false };
          }
          const labels: Record<string, string> = {
            get_stock_position: "Checking inventory & stock…",
            get_party_statement: "Reading party ledger…",
            search_accounting_records: "Searching accounting records…",
            suggest_hsn_sac: "Looking up CBIC HSN / SAC rates…",
            navigate_to_page: "Finding screen…",
            create_item_draft: "Preparing draft item…",
            create_invoice_draft: "Preparing draft voucher…",
            record_receipt_draft: "Preparing draft receipt…",
          };
          return {
            label: labels[tName] ?? "Reading books…",
            showBottomShimmer: true,
          };
        }
        if (p.type === "reasoning" && i === parts.length - 1) {
          return { label: "", showBottomShimmer: false };
        }
      }
      if (lastMessage.parts?.some((p) => p.type === "text" && p.text.trim())) {
        return { label: "", showBottomShimmer: false };
      }
    }

    const q = lastUserMessageText.toLowerCase();
    if (/\b(chart|graph|bar|line|area|plot|visual|trend)\b/i.test(q)) {
      return { label: "Preparing interactive chart…", showBottomShimmer: true };
    }
    if (/\b(report|p&l|profit|loss|balance\s*sheet|trial)\b/i.test(q)) {
      return { label: "Generating financial report…", showBottomShimmer: true };
    }
    if (/\b(gst|gstr|tax|itc|hsn|sac)\b/i.test(q)) {
      return { label: "Checking GST & tax records…", showBottomShimmer: true };
    }
    if (
      /\b(sales|invoice|revenue|receivable|owe|payable|stock|inventory)\b/i.test(
        q,
      )
    ) {
      return { label: "Checking live books…", showBottomShimmer: true };
    }
    return { label: "Thinking about it…", showBottomShimmer: true };
  }, [isBusy, lastMessage, lastUserMessageText]);

  const filteredHistory = historyList.filter((h) =>
    h.title.toLowerCase().includes(historySearch.trim().toLowerCase()),
  );

  return (
    <div
      className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white text-frame-text"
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
        <div className="absolute inset-3 z-40 flex flex-col items-center justify-center rounded-frame border border-primary/40 bg-card/95 p-6 text-center shadow-popover">
          <UploadIcon className="mb-2 size-7 text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold text-foreground">
            Drop file to attach
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            PDF, PNG, JPG, CSV, or Excel up to 10 MB
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex shrink-0 flex-col">
        <div className="flex h-12 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <Button
              type="button"
              size="icon"
              variant="ghost-outline"
              aria-label={
                showHistory ? "Back to chat" : "View conversation history"
              }
              onClick={() => {
                const next = !showHistory;
                setShowHistory(next);
                if (next) void loadHistoryList();
              }}
            >
              {showHistory ? (
                <ChevronLeftIcon className="size-4" aria-hidden="true" />
              ) : (
                <ClockIcon className="size-4" aria-hidden="true" />
              )}
            </Button>

            <SparklesIcon
              className="size-4 shrink-0 text-ai"
              weight="fill"
              aria-hidden="true"
            />
            <span
              data-testid="ai-panel-title"
              className="truncate text-sm font-semibold text-foreground"
            >
              {showHistory ? "Conversations" : chatTitle || "Indi"}
            </span>
            <Badge variant="secondary">Indi</Badge>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="icon"
              variant="ghost-outline"
              aria-label="New chat"
              onClick={() => {
                setChatId(null);
                setChatSessionId(crypto.randomUUID());
                setChatTitle(null);
                setMessages([]);
                setInput("");
                setPendingFiles([]);
                setMentions([]);
                clearError();
                setShowHistory(false);
              }}
            >
              <EditIcon className="size-4" aria-hidden="true" />
            </Button>

            {variant === "panel" && (
              <Button
                size="icon"
                variant="ghost-outline"
                aria-label="Open full assistant page"
                render={
                  <Link href={chatId ? `/assistant/${chatId}` : "/assistant"} />
                }
              >
                <ExternalLinkIcon className="size-4" aria-hidden="true" />
              </Button>
            )}

            {variant === "panel" && onClosePanel && (
              <Button
                type="button"
                size="icon"
                variant="ghost-outline"
                aria-label="Close assistant"
                onClick={onClosePanel}
              >
                <XIcon className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Hidden Ctrl+Shift+D Debug Overlay */}
      {showDebug && (
        <div
          data-testid="indi-debug-overlay"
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

      {/* Body */}
      {showHistory ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
          <Input
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search conversations…"
            size="sm"
            aria-label="Search conversations"
          />

          {loadingHistory ? (
            <div className="flex flex-col gap-2 pt-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No past conversations yet.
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
                        variant="ghost-outline"
                        aria-label="Save title"
                        onClick={() => void saveRename(item.id)}
                      >
                        <CheckIcon className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost-outline"
                        size="sm"
                        onClick={() => void openThread(item.id)}
                        className="min-w-0 flex-1 justify-start truncate text-left font-medium"
                      >
                        <span className="truncate">{item.title}</span>
                      </Button>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {new Date(item.updatedAt).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                  )}

                  {renamingId !== item.id && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost-outline"
                        aria-label={`Rename ${item.title}`}
                        onClick={() => {
                          setRenamingId(item.id);
                          setRenameDraft(item.title);
                        }}
                      >
                        <EditIcon className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost-outline"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => setDeleteTarget(item)}
                      >
                        <TrashIcon className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <Conversation>
          <ConversationContent className="h-full  ">
            {messages.length === 0 && !isBusy && (
              <ConversationEmptyState
                data-testid="indi-empty-state"
                icon={
                  <SparklesIcon
                    className="size-6 text-ai"
                    weight="fill"
                    aria-hidden="true"
                  />
                }
                title={`Where should we begin on ${pageContext.pageTitle}?`}
                description="Ask about sales, GST, overdue bills, stock, paste data to chart, or attach a file."
                className="h-full"
              >
                <div className="flex flex-col items-center gap-3">
                  <SparklesIcon
                    className="size-8 text-ai"
                    weight="fill"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col items-center gap-1">
                    <h3 className="text-lg font-medium text-foreground">
                      Where should we begin?
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Active screen: {pageContext.pageTitle}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                    {starterSuggestions.map((s) => (
                      <Suggestion
                        key={s}
                        suggestion={s}
                        onClick={(val) => void handleSubmitText(val)}
                      />
                    ))}
                  </div>
                </div>
              </ConversationEmptyState>
            )}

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

              return (
                <IndiMessageItem
                  key={msg.id}
                  message={msg}
                  questionForFeedback={prevUser}
                  isStreaming={
                    isBusy &&
                    idx === messages.length - 1 &&
                    msg.role === "assistant"
                  }
                  onRegenerate={
                    msg.role === "assistant" && idx === messages.length - 1
                      ? () => void regenerate()
                      : undefined
                  }
                  onToolApproval={(approvalId, approved) =>
                    void addToolApprovalResponse({ id: approvalId, approved })
                  }
                  onSelectQuestionOption={(val) => void handleSubmitText(val)}
                />
              );
            })}

            {stageStatus.showBottomShimmer && (
              <div
                data-testid="assistant-working-state"
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 py-1 text-xs"
              >
                <Spinner className="size-3.5 text-ai" aria-hidden="true" />
                <Shimmer>{stageStatus.label}</Shimmer>
              </div>
            )}

            {(error || uploadError) && (
              <Alert variant="error">
                <AlertDescription className="flex items-center justify-between gap-2 text-xs">
                  <span>
                    {uploadError ??
                      error?.message ??
                      "Request failed. Please retry."}
                  </span>
                  {error && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void regenerate()}
                    >
                      Retry
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      )}

      {/* Composer */}
      {!showHistory && (
        <div className="flex shrink-0 flex-col gap-2 border-t border-border/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {followUpSuggestions.length > 0 && (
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

          <PromptInput
            value={input}
            onChange={setInput}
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
            lastUserMessage={lastUserMessageText}
            pending={isBusy || uploading}
            textareaRef={textareaRef}
          />
        </div>
      )}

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
              This permanently removes “{deleteTarget?.title}” and its message
              history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button type="button" variant="outline" disabled={deleting} />
              }
            >
              Cancel
            </AlertDialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void confirmDeleteThread()}
            >
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
