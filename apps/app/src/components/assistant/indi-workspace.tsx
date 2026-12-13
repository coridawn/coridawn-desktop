"use client";

import * as React from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai";
import {
  APP_ROUTE_ATLAS,
  getStarterSuggestionsForRoute,
  parseUserFacingAiError,
  type CopilotClarificationPayload,
  type CopilotTodoPlanPayload,
  type IndiEffortLevel,
  type StagedWorkspaceChange,
} from "@coridawn/ai";
import {
  collectLiveDomPageContext,
  collectLiveDomTableRecords,
} from "./live-dom-context";
import { AiMemoryDialog } from "./ai-memory-dialog";
import { ClarificationDock } from "./clarification-dock";
import { StagedChangesCard } from "./staged-changes-card";
import { TodoPlanCard } from "./todo-plan-card";
import {
  startNoiseResilientVoiceCapture,
  type VoiceCaptureHandle,
} from "./voice-engine";
import { useWorkspaceReview } from "./workspace-review-context";
import {
  commitDictationText,
  createDictationSession,
  discardDictationText,
  mergeDictationInterim,
  readDictationText,
  transitionDictationState,
  type DictationSession,
  type DictationState,
} from "./dictation-session";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
  ConversationEmptyState,
  PromptInput,
  Shimmer,
  Suggestion,
  Suggestions,
  type MentionCandidate,
} from "@coridawn/ui/components/ai-elements";
import {
  Alert,
  AlertAction,
  AlertDescription,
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
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import {
  ArrowDownIcon,
  ArrowExpandIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  EditIcon,
  MicIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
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
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onClosePanel?: () => void;
}

export function IndiWorkspace({
  variant,
  initialChatId = null,
  initialMessages = [],
  initialHistory = [],
  isExpanded = false,
  onToggleExpand,
  onClosePanel,
}: IndiWorkspaceProps) {
  const { pageContext, preset, clearPreset, draftInput, setDraftInput } =
    useAiPanel();
  const {
    stagedChanges,
    pendingVerificationPrompt,
    registerStagedChanges,
    updateStagedFields,
    startReview,
    discardAll,
    clearFinishedChanges,
    clearVerificationPrompt,
  } = useWorkspaceReview();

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
  const [topSpacerPx, setTopSpacerPx] = React.useState(0);
  const [userScrolledUp, setUserScrolledUp] = React.useState(false);

  // Realtime Noise-Resilient Voice Mode state
  const [voiceState, setVoiceState] = React.useState<
    DictationState | "processing"
  >("idle");
  const [voiceLevel, setVoiceLevel] = React.useState(0);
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
          const headerChatId = res.headers.get("X-Indi-Chat-Id");
          const headerChatTitle = res.headers.get("X-Indi-Chat-Title");
          if (headerChatId) setChatId(headerChatId);
          if (headerChatTitle) setChatTitle(headerChatTitle);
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
    onData: (part) => {
      if (
        part &&
        typeof part === "object" &&
        part.type === "data-indi-title" &&
        part.data &&
        typeof part.data === "object" &&
        typeof (part.data as { title?: unknown }).title === "string"
      ) {
        const nextTitle = (part.data as { title: string }).title.trim();
        if (nextTitle) setChatTitle(nextTitle);
      }
      if (
        part &&
        typeof part === "object" &&
        part.type === "data-indi-staged-update" &&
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
  React.useLayoutEffect(() => {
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

    const vpHeight = viewport.clientHeight;
    const bubbleHeight = userNode.offsetHeight;
    const nextSpacer = Math.max(0, vpHeight - bubbleHeight - 36);
    setTopSpacerPx(nextSpacer);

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
        if (part?.type === "data-indi-todo" && part.data) {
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
      if (part?.type === "data-indi-clarification" && part.data) {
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

  // Hydrate composer draft carried over when docking from CopilotFloatingDock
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
        if (part.type === "data-indi-staged-change" && part.data) {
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
    async (blob: Blob): Promise<string> => {
      const form = new FormData();
      form.append("audio", blob, "recording.webm");
      const res = await fetch("/api/assistant/transcribe", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as { ok?: boolean; transcript?: string };
      return json.ok && json.transcript ? json.transcript : "";
    },
    [],
  );

  const toggleLiveVoice = React.useCallback(async () => {
    if (voiceState !== "idle") return;
    setVoiceError(null);
    setVoiceInterim("");
    dictationActionRef.current = null;

    const el = textareaRef.current;
    const cursor = el?.selectionStart ?? input.length;
    dictationSessionRef.current = createDictationSession(input, cursor);

    setVoiceState(transitionDictationState("idle", "start"));
    try {
      voiceHandleRef.current = await startNoiseResilientVoiceCapture({
        language: "en-IN",
        autoSendOnSilence: false,
        onTranscribeAudio: handleAudioTranscribe,
        callbacks: {
          onLevel: setVoiceLevel,
          onInterimText: (text) => {
            setVoiceInterim(text);
            const session = dictationSessionRef.current;
            if (!session) return;
            const next = mergeDictationInterim(session, text);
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
            const committed = session
              ? commitDictationText(session, text)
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
  }, [handleAudioTranscribe, handleSubmitText, input, voiceState]);

  const discardLiveVoice = React.useCallback(() => {
    const session = dictationSessionRef.current;
    if (session) setInput(discardDictationText(session));
    dictationSessionRef.current = null;
    dictationActionRef.current = null;
    setVoiceInterim("");
    setVoiceError(null);
    setVoiceLevel(0);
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
            search_stock_groups: "Checking stock groups & units…",
            get_party_statement: "Reading party ledger…",
            search_accounting_records: "Searching accounting records…",
            suggest_hsn_sac: "Validating GST/HSN…",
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
          };
        }
        if (p.type === "reasoning" && i === parts.length - 1) {
          return { label: "", showBottomShimmer: false };
        }
      }
      if (lastMessage.parts?.some((p) => p.type === "text" && p.text.trim())) {
        return { label: "", showBottomShimmer: false };
      }
      if (
        lastMessage.parts?.some((p) => p.type === "data-indi-ack") &&
        lastMessage.parts?.some((p) => p.type === "data-indi-progress")
      ) {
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
      className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-page-bg text-frame-text"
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
      <div className="flex shrink-0 flex-col border-b border-border/60">
        <div className="flex h-12 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            {showHistory ? (
              <>
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label="Back to chat"
                  onClick={() => setShowHistory(false)}
                >
                  <ChevronLeftIcon className="size-4" aria-hidden="true" />
                </Button>
                <span
                  data-testid="ai-panel-title"
                  className="truncate text-sm font-semibold text-foreground"
                >
                  Conversations
                </span>
              </>
            ) : (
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
                      className="min-w-0 max-w-full justify-start gap-1.5 px-2 font-semibold text-foreground"
                    />
                  }
                >
                  <span className="min-w-0 truncate">
                    {chatTitle || "Indi Copilot"}
                  </span>
                  <ChevronDownIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 p-2">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="text-xs font-semibold text-foreground">
                        Recent conversations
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
                        Manage all
                      </Button>
                    </div>
                    <Input
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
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
                        filteredHistory.slice(0, 10).map((item) => (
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
                              {item.title}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {new Date(item.updatedAt).toLocaleDateString(
                                "en-IN",
                              )}
                            </span>
                          </Button>
                        ))
                      )}
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="tertiary"
              aria-label="New chat"
              data-testid="ai-new-chat-btn"
            onClick={() => {
                setChatId(null);
                setChatSessionId(crypto.randomUUID());
                setChatTitle(null);
                setMessages([]);
                setInput("");
                setPendingFiles([]);
                setMentions([]);
                setTopSpacerPx(0);
                lastScrolledUserIdRef.current = null;
                clearFinishedChanges();
                clearError();
                setShowHistory(false);
              }}
              className="shadow-100"
            >
              <EditIcon className="size-4" aria-hidden="true" />
            </Button>

            {variant === "panel" && onToggleExpand && (
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={
                  isExpanded ? "Collapse panel width" : "Expand panel width"
                }
                data-testid="ai-panel-width-toggle"
                onClick={onToggleExpand}
                className="shadow-100"
              >
                <ArrowExpandIcon className="size-4" aria-hidden="true" />
              </Button>
            )}

            {variant === "panel" && onClosePanel && (
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label="Close assistant"
                onClick={onClosePanel}
                className="shadow-100"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>

        {!showHistory && activeTodoPlan && (
          <div className="px-3 pb-2.5 pt-1">
            <TodoPlanCard
              plan={activeTodoPlan}
              disabled={isBusy}
              onQuickConfirm={(promptVal) => void handleSubmitText(promptVal)}
            />
          </div>
        )}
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
                        variant="tertiary"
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
                        variant="tertiary"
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
                        variant="tertiary"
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
                        variant="tertiary"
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
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scrollViewportRef}
            data-testid="copilot-chat-viewport"
            role="log"
            onScroll={() => {
              const el = scrollViewportRef.current;
              if (!el) return;
              const distFromBottom =
                el.scrollHeight - el.scrollTop - el.clientHeight;
              setUserScrolledUp(distFromBottom > 120);
            }}
            className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3 sm:p-4"
          >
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
                    className="size-10 text-ai"
                    weight="fill"
                    aria-hidden="true"
                  />
                  <h3 className="text-2xl font-medium text-foreground">
                    Where should we begin?
                  </h3>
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

              const isLatestUserTurn = msg.id === lastUserMessageId;
              return (
                <div
                  key={msg.id}
                  ref={isLatestUserTurn ? activeUserMsgRef : undefined}
                  data-turn-role={msg.role}
                  className="flex flex-col"
                >
                  <IndiMessageItem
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
                      msg.role === "assistant" && idx === messages.length - 1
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
                      void addToolApprovalResponse({ id: approvalId, approved })
                    }
                    onSelectQuestionOption={(val) => void handleSubmitText(val)}
                  />
                </div>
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
                <AlertDescription className="text-xs">
                  {uploadError ?? parsedChatError?.message}
                  {!uploadError && parsedChatError?.requestId ? (
                    <span className="ml-1.5 text-muted-foreground">
                      Ref: {parsedChatError.requestId}
                    </span>
                  ) : null}
                </AlertDescription>
                {(error || parsedChatError?.requestId) && (
                  <AlertAction>
                    {!uploadError && parsedChatError?.requestId && (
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
                            void navigator.clipboard.writeText(rid);
                            setCopiedErrorRef(true);
                          }
                        }}
                      >
                        {copiedErrorRef ? "Copied" : "Copy ID"}
                      </Button>
                    )}
                    {error && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void regenerate()}
                      >
                        Retry
                      </Button>
                    )}
                  </AlertAction>
                )}
              </Alert>
            )}

            {messages.length > 0 && topSpacerPx > 0 && (
              <div
                aria-hidden="true"
                data-testid="copilot-top-anchor-spacer"
                style={{ minHeight: `${topSpacerPx}px` }}
              />
            )}
          </div>

          {userScrolledUp && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="copilot-jump-latest"
              onClick={() => {
                const el = scrollViewportRef.current;
                if (!el) return;
                setUserScrolledUp(false);
                el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
              }}
              className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-popover"
            >
              <ArrowDownIcon className="size-3.5" aria-hidden="true" />
              <span>Jump to latest</span>
            </Button>
          )}
        </div>
      )}

      {/* Docked Staged Changes, Clarification Card & Collision-Free Composer */}
      {!showHistory && (
        <div className="relative z-30 flex shrink-0 flex-col gap-2 bg-page-bg px-3 pb-3.5 pt-2.5 pe-4 pb-safe-bottom">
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
              className="flex w-full flex-col gap-2 rounded-card bg-card px-3 py-2.5 shadow-sm"
            >
              <div
                className="max-h-30 min-h-10 w-full overflow-y-auto whitespace-pre-wrap break-words text-sm leading-5 text-foreground"
                aria-live="polite"
              >
                {voiceState === "connecting" || voiceState === "processing" ? (
                  <div className="flex min-h-10 items-center gap-2 text-muted-foreground">
                    <Spinner className="size-4" />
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
                          <span className="underline underline-offset-4 decoration-muted-foreground/50">
                            {dictationSessionRef.current.activeInterim ||
                              voiceInterim}
                          </span>
                        )}
                      </>
                    )}
                    {!dictationSessionRef.current?.prefix &&
                      !dictationSessionRef.current?.committedSegments.length &&
                      !voiceInterim && (
                        <span className="text-muted-foreground">
                          Listening…
                        </span>
                      )}
                  </>
                )}
              </div>

              <div className="flex min-h-11 w-full items-center gap-2">
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label="Discard dictation"
                  data-testid="copilot-dictation-discard"
                  onClick={discardLiveVoice}
                  className="size-10 shrink-0 rounded-full bg-fill-secondary text-foreground"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </Button>

                <div
                  className="flex h-7 flex-1 items-center gap-0.5 overflow-hidden"
                  aria-hidden="true"
                >
                  {Array.from({ length: 56 }, (_, idx) => {
                    const mult = 0.35 + ((idx * 37) % 100) / 145;
                    const height =
                      2 + Math.round(Math.max(0.05, voiceLevel * mult) * 22);
                    return (
                      <span
                        key={idx}
                        className="h-6 w-0.5 origin-bottom rounded-full bg-muted-foreground/60 transition-transform duration-100 motion-reduce:transition-none"
                        style={{
                          transform: `scaleY(${Math.max(0.08, Math.min(1, height / 24))})`,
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
                        className="size-10 rounded-full bg-fill-secondary text-foreground"
                      >
                        <CheckIcon className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="primary"
                        aria-label="Send dictation"
                        data-testid="copilot-dictation-send"
                        onClick={() => void sendLiveVoice()}
                        className="size-10 rounded-full"
                      >
                        <ArrowDownIcon
                          className="size-4 -rotate-90"
                          aria-hidden="true"
                        />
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
                    >
                      <Spinner className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {voiceState === "idle" && (
            <PromptInput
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
                  className="shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                >
                  <MicIcon className="size-4" aria-hidden="true" />
                </Button>
              }
              lastUserMessage={lastUserMessageText}
              pending={isBusy || uploading}
              textareaRef={textareaRef}
            />
          )}
        </div>
      )}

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
              This permanently removes “{deleteTarget?.title}” and its message
              history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button type="button" variant="secondary" disabled={deleting} />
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
  );
}
