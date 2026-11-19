"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Code } from "@indisoftpro/ui/components/ui/code";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@indisoftpro/ui/components/ui/input-group";
import {
  ArrowRightIcon,
  PhoneIcon,
  PlusIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SpeechInput } from "./speech-input";

export interface PromptSlashCommand {
  cmd: string;
  label: string;
  description: string;
  fill: string;
}

export interface MentionCandidate {
  kind: "item" | "party" | "voucher" | "report";
  id: string;
  label: string;
  meta?: string;
  href?: string;
}

export const DEFAULT_INDI_SLASH_COMMANDS: PromptSlashCommand[] = [
  {
    cmd: "/snapshot",
    label: "Business snapshot",
    description: "Sales, profit, receivables, GST & stock KPIs",
    fill: "Give me a business snapshot for this FY",
  },
  {
    cmd: "/pnl",
    label: "Profit & Loss",
    description: "Generate P&L income vs expense statement",
    fill: "Generate Profit & Loss report",
  },
  {
    cmd: "/gst",
    label: "GST summary",
    description: "Outward tax, ITC & net GST payable",
    fill: "What is my net GST payable this month?",
  },
  {
    cmd: "/dues",
    label: "Receivables aging",
    description: "Who owes me money & overdue bills",
    fill: "Who owes me money right now?",
  },
  {
    cmd: "/stock",
    label: "Low stock alert",
    description: "Items at or below reorder threshold",
    fill: "Which items are low in stock?",
  },
  {
    cmd: "/open",
    label: "Navigate workspace",
    description: "Jump straight to any Indisoftpro screen",
    fill: "Open ",
  },
];

export interface PromptInputProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (value: string) => void;
  onStop?: () => void;
  onAttachClick?: () => void;
  onVoiceCallClick?: () => void;
  onAudioRecorded?: (blob: Blob) => Promise<string>;
  speechLang?: "en-IN" | "hi-IN";
  onToggleSpeechLang?: () => void;
  autoSendVoice?: boolean;
  scope?: "company" | "all";
  onToggleScope?: () => void;
  mentions?: MentionCandidate[];
  onAddMention?: (m: MentionCandidate) => void;
  onRemoveMention?: (id: string) => void;
  attachmentSlot?: React.ReactNode;
  lastUserMessage?: string;
  pending?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  maxLength?: number;
  slashCommands?: PromptSlashCommand[];
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  className?: string;
}

export function PromptInput({
  value,
  onChange,
  onSubmit,
  onStop,
  onAttachClick,
  onVoiceCallClick,
  onAudioRecorded,
  speechLang = "en-IN",
  onToggleSpeechLang,
  autoSendVoice = false,
  scope = "company",
  onToggleScope,
  mentions = [],
  onAddMention,
  onRemoveMention,
  attachmentSlot,
  lastUserMessage,
  pending = false,
  disabled = false,
  placeholder = "Ask Indi… (/ commands, @ mention)",
  ariaLabel = "Ask Indi",
  maxLength = 1500,
  slashCommands = DEFAULT_INDI_SLASH_COMMANDS,
  textareaRef: externalRef,
  className,
}: PromptInputProps) {
  const internalRef = React.useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalRef ?? internalRef;

  const [interimVoice, setInterimVoice] = React.useState("");
  const [mentionQuery, setMentionQuery] = React.useState<string | null>(null);
  const [mentionOptions, setMentionOptions] = React.useState<
    MentionCandidate[]
  >([]);
  const [loadingMentions, setLoadingMentions] = React.useState(false);

  const trimmed = value.trimStart();
  const isSlashOpen =
    !pending && trimmed.startsWith("/") && !trimmed.includes(" ");
  const slashFilter = isSlashOpen ? trimmed.slice(1).toLowerCase() : "";

  const filteredCommands = React.useMemo(() => {
    if (!isSlashOpen) return [];
    if (!slashFilter) return slashCommands;
    return slashCommands.filter(
      (c) =>
        c.cmd.toLowerCase().includes(slashFilter) ||
        c.label.toLowerCase().includes(slashFilter),
    );
  }, [isSlashOpen, slashCommands, slashFilter]);

  // Detect @mention token at end of text
  React.useEffect(() => {
    const match = /(?:^|\s)@([a-zA-Z0-9._-]*)$/.exec(value);
    if (!match || !onAddMention) {
      setMentionQuery(null);
      return;
    }
    const q = match[1] ?? "";
    setMentionQuery(q);
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingMentions(true);
      try {
        const res = await fetch(
          `/api/assistant/mentions?q=${encodeURIComponent(q)}`,
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          items?: MentionCandidate[];
        };
        if (!cancelled && json.ok && Array.isArray(json.items)) {
          setMentionOptions(json.items);
        }
      } finally {
        if (!cancelled) setLoadingMentions(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, onAddMention]);

  const selectMention = (candidate: MentionCandidate) => {
    onAddMention?.(candidate);
    const replaced = value.replace(/(?:^|\s)@[a-zA-Z0-9._-]*$/, (full) =>
      full.startsWith(" ") ? " " : "",
    );
    onChange(replaced);
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.target;
    onChange(el.value);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "ArrowUp" && !value.trim() && lastUserMessage) {
      e.preventDefault();
      onChange(lastUserMessage);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isSlashOpen && filteredCommands.length > 0) {
        const first = filteredCommands[0]!;
        onChange(first.fill);
        return;
      }
      if (mentionQuery !== null && mentionOptions.length > 0) {
        selectMention(mentionOptions[0]!);
        return;
      }
      const clean = value.trim();
      if (clean && !pending && !disabled) {
        onSubmit(clean);
      }
    }
  };

  const hasContent = value.trim().length > 0;

  return (
    <form
      className={cn("relative w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const clean = value.trim();
        if (clean && !pending && !disabled) {
          onSubmit(clean);
        }
      }}
    >
      {mentionQuery !== null && (
        <div
          data-testid="indi-mention-menu"
          className="absolute bottom-full left-0 z-30 mb-1.5 max-h-52 w-full overflow-y-auto rounded-card border border-border bg-card p-1 shadow-popover"
        >
          <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
            {loadingMentions
              ? "Searching records…"
              : "Mention a party, item, voucher, or report"}
          </div>
          {mentionOptions.length === 0 && !loadingMentions ? (
            <div className="px-2 py-2 text-xs text-muted-foreground">
              No matching records found.
            </div>
          ) : (
            mentionOptions.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => selectMention(opt)}
                className="flex h-auto w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-xs"
              >
                <span className="truncate font-medium text-foreground">
                  {opt.label}
                </span>
                <Badge variant="outline">{opt.meta || opt.kind}</Badge>
              </Button>
            ))
          )}
        </div>
      )}

      {isSlashOpen && filteredCommands.length > 0 && mentionQuery === null && (
        <div
          data-testid="indi-slash-menu"
          className="absolute bottom-full left-0 z-30 mb-1.5 w-full rounded-card border border-border bg-card p-1 shadow-popover"
        >
          {filteredCommands.map((cmd) => (
            <Button
              key={cmd.cmd}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(cmd.fill);
                textareaRef.current?.focus();
              }}
              className="flex h-auto w-full items-center justify-between gap-2 rounded-control px-2.5 py-1.5 text-left text-xs"
            >
              <span className="flex items-center gap-2 font-medium text-foreground">
                <Code>{cmd.cmd}</Code>
                <span>{cmd.label}</span>
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {cmd.description}
              </span>
            </Button>
          ))}
        </div>
      )}

      <InputGroup className="flex-col items-stretch overflow-hidden rounded-card bg-card shadow-sm">
        {(attachmentSlot || mentions.length > 0 || interimVoice) && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/50 px-2.5 py-1.5">
            {attachmentSlot}
            {mentions.map((m) => (
              <Badge key={m.id} variant="secondary" className="gap-1">
                <span>@{m.label}</span>
                {onRemoveMention && (
                  <button
                    type="button"
                    aria-label={`Remove ${m.label}`}
                    onClick={() => onRemoveMention(m.id)}
                    className="ms-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <XIcon className="size-3" aria-hidden="true" />
                  </button>
                )}
              </Badge>
            ))}
            {interimVoice && (
              <span className="text-xs italic text-muted-foreground">
                Hearing: “{interimVoice}”
              </span>
            )}
          </div>
        )}

        <InputGroupTextarea
          ref={textareaRef}
          aria-label={ariaLabel}
          data-testid="ai-panel-input"
          disabled={disabled}
          maxLength={maxLength}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          value={value}
          className="min-h-11 max-h-30 resize-none border-0 bg-transparent px-3 py-2 text-sm shadow-none focus-visible:ring-0"
        />

        <InputGroupAddon
          align="block-end"
          className="justify-between border-t border-border/40 px-2 py-1.5"
        >
          <div className="flex items-center gap-1">
            {onToggleScope && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onToggleScope}
                className="rounded-full"
              >
                {scope === "company" ? "This business" : "All businesses"}
              </Button>
            )}
            {onToggleSpeechLang && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={onToggleSpeechLang}
                aria-label="Toggle dictation language"
                className="rounded-full text-xs text-muted-foreground"
              >
                {speechLang === "hi-IN" ? "HI" : "EN-IN"}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {onAttachClick && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={onAttachClick}
                disabled={pending}
                aria-label="Attach PDF, image, CSV, or Excel"
                data-testid="ai-attach-btn"
                className="rounded-full text-muted-foreground hover:text-foreground"
              >
                <PlusIcon className="size-4" aria-hidden="true" />
              </Button>
            )}

            <SpeechInput
              lang={speechLang}
              onInterimTranscript={(text) => setInterimVoice(text)}
              onFinalTranscript={(text) => {
                setInterimVoice("");
                const next = value.trim() ? `${value.trim()} ${text}` : text;
                if (autoSendVoice) {
                  onChange("");
                  onSubmit(next);
                } else {
                  onChange(next);
                }
              }}
              onAudioRecorded={onAudioRecorded}
              data-testid="ai-voice-dictate-btn"
            />

            {onVoiceCallClick && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={onVoiceCallClick}
                aria-label="Voice conversation mode"
                data-testid="ai-voice-call-btn"
                className="rounded-full text-muted-foreground hover:text-foreground"
              >
                <PhoneIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}

            {pending ? (
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                onClick={onStop}
                aria-label="Stop generating"
                data-testid="ai-stop-btn"
                className="rounded-full"
              >
                <Spinner className="size-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="submit"
                variant={hasContent ? "solid" : "secondary"}
                size="icon-xs"
                disabled={!hasContent || disabled}
                aria-label="Send message"
                data-testid="ai-send-btn"
                className="rounded-full"
              >
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
