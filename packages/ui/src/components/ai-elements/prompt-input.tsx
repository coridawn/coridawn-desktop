"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Code } from "@coridawn/ui/components/ui/code";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  InputGroupAddon,
  InputGroupTextarea,
} from "@coridawn/ui/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  ArrowRightIcon,
  CheckIcon,
  PlusIcon,
  SparklesIcon,
  XIcon,
  ZapIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { SpeechInput } from "./speech-input";

const UI_UUID_RE = /\b[0-9a-f]{8}(?:[-\s][0-9a-f]{4}){3}[-\s][0-9a-f]{12}\b/gi;

function scrubUiText(value: string): string {
  return value
    .replace(UI_UUID_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export interface PromptSlashCommand {
  cmd: string;
  label: string;
  description: string;
  fill: string;
}

export interface MentionCandidate {
  kind: "page" | "table_row" | "item" | "party" | "voucher" | "report";
  id: string;
  label: string;
  meta?: string;
  href?: string;
}

export type PromptEffortLevel = "auto" | "fast" | "smart";

export const DEFAULT_SCOUT_SLASH_COMMANDS: PromptSlashCommand[] = [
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
    description: "Jump straight to any Coridawn screen",
    fill: "Open ",
  },
];

export interface PromptInputProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (value: string) => void;
  onStop?: () => void;
  onAttachClick?: () => void;
  onAudioRecorded?: (blob: Blob) => Promise<string>;
  autoSendVoice?: boolean;
  effortLevel?: PromptEffortLevel;
  onEffortLevelChange?: (level: PromptEffortLevel) => void;
  availablePages?: MentionCandidate[];
  onOpenContextPicker?: () => MentionCandidate[];
  activePageTitle?: string;
  mentions?: MentionCandidate[];
  onAddMention?: (m: MentionCandidate) => void;
  onRemoveMention?: (id: string) => void;
  onSearchMentions?: (query: string) => Promise<MentionCandidate[]>;
  attachmentSlot?: React.ReactNode;
  voiceSlot?: React.ReactNode;
  lastUserMessage?: string;
  pending?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  maxLength?: number;
  slashCommands?: PromptSlashCommand[];
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  variant?: "compact" | "hero";
  prismaticFocus?: boolean;
  className?: string;
}

const EFFORT_OPTIONS: Array<{
  value: PromptEffortLevel;
  label: string;
  description: string;
}> = [
  {
    value: "auto",
    label: "Auto",
    description: "Balances speed, accuracy & cost automatically",
  },
  {
    value: "fast",
    label: "Fast",
    description: "Quick answers & direct lookups (lowest cost)",
  },
  {
    value: "smart",
    label: "Deep",
    description: "Deeper reasoning, audits, charts & sub-agents",
  },
];

export function PromptInput({
  value,
  onChange,
  onSubmit,
  onStop,
  onAttachClick,
  onAudioRecorded,
  autoSendVoice = false,
  effortLevel = "auto",
  onEffortLevelChange,
  availablePages = [],
  onOpenContextPicker,
  activePageTitle,
  mentions = [],
  onAddMention,
  onRemoveMention,
  onSearchMentions,
  attachmentSlot,
  voiceSlot,
  lastUserMessage,
  pending = false,
  disabled = false,
  placeholder = "Ask anything, type @ to link records...",
  ariaLabel = "Ask Scout",
  maxLength = 1500,
  slashCommands = DEFAULT_SCOUT_SLASH_COMMANDS,
  textareaRef: externalRef,
  variant = "compact",
  prismaticFocus = false,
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

  const [effortOpen, setEffortOpen] = React.useState(false);
  const [contextOpen, setContextOpen] = React.useState(false);
  const [contextSearch, setContextSearch] = React.useState("");
  const [tableRecords, setTableRecords] = React.useState<MentionCandidate[]>(
    [],
  );
  const [contextSearchItems, setContextSearchItems] = React.useState<
    MentionCandidate[]
  >([]);
  const [loadingContextSearch, setLoadingContextSearch] = React.useState(false);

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
    if (!match || !onAddMention || !onSearchMentions) {
      setMentionQuery(null);
      return;
    }
    const q = match[1] ?? "";
    setMentionQuery(q);
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingMentions(true);
      try {
        const items = await onSearchMentions(q);
        if (!cancelled && Array.isArray(items)) {
          setMentionOptions(items);
        }
      } finally {
        if (!cancelled) setLoadingMentions(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, onAddMention, onSearchMentions]);

  // Fetch matching books/records when the @ Add context popover is open
  React.useEffect(() => {
    if (!contextOpen || !onSearchMentions) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingContextSearch(true);
      try {
        const items = await onSearchMentions(contextSearch.trim());
        if (!cancelled && Array.isArray(items)) {
          setContextSearchItems(items.filter((i) => i.kind !== "page"));
        }
      } finally {
        if (!cancelled) setLoadingContextSearch(false);
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [contextOpen, contextSearch, onSearchMentions]);

  const filteredTableRecords = React.useMemo(() => {
    const q = contextSearch.trim().toLowerCase();
    if (!q) return tableRecords;
    return tableRecords.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        (r.meta && r.meta.toLowerCase().includes(q)),
    );
  }, [contextSearch, tableRecords]);

  const filteredPages = React.useMemo(() => {
    const q = contextSearch.trim().toLowerCase();
    if (!q) return availablePages;
    return availablePages.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        (p.meta && p.meta.toLowerCase().includes(q)),
    );
  }, [availablePages, contextSearch]);

  const currentEffortMeta =
    EFFORT_OPTIONS.find((e) => e.value === effortLevel) ?? EFFORT_OPTIONS[0]!;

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
    const maxPx = variant === "hero" ? 180 : 120;
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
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
          data-testid="scout-mention-menu"
          className="absolute bottom-full left-0 z-30 mb-1.5 max-h-52 w-full overflow-y-auto rounded-card bg-card p-1 shadow-popover"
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
                variant="tertiary"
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
          data-testid="scout-slash-menu"
          className="absolute bottom-full left-0 z-30 mb-1.5 w-full rounded-card bg-card p-1 shadow-popover"
        >
          {filteredCommands.map((cmd) => (
            <Button
              key={cmd.cmd}
              type="button"
              variant="tertiary"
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

      <div
        data-disabled={disabled ? "true" : undefined}
        className={cn(prismaticFocus && "scout-prism-shell")}
      >
        {prismaticFocus && (
          <>
            <span aria-hidden="true" className="scout-prism-halo" />
            <span aria-hidden="true" className="scout-prism-rim" />
          </>
        )}

        <div
          className={cn(
            "w-full min-w-0 flex-col items-stretch overflow-hidden rounded-frame bg-card shadow-container",
            prismaticFocus
              ? "scout-prism-card"
              : "focus-within:ring-2 focus-within:ring-ai/30",
            variant === "hero" && "p-1",
          )}
        >
          {(attachmentSlot || mentions.length > 0 || interimVoice) && (
            <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5">
              {attachmentSlot}
              {mentions.map((m) => (
                <Badge key={m.id} variant="outline" className="gap-1">
                  <span>@{scrubUiText(m.label) || "Record"}</span>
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
            size="sm"
            className={cn(
              "[&>textarea]:resize-none [&>textarea]:p-3",
              variant === "hero" ? "min-h-32 max-h-44" : "min-h-16 max-h-30",
            )}
          />

          <InputGroupAddon
            align="block-end"
            className="min-w-0 flex-wrap justify-between gap-1 p-1"
          >
            <div className="flex min-w-0 flex-wrap items-center">
              {onEffortLevelChange && (
                <Popover open={effortOpen} onOpenChange={setEffortOpen}>
                  <PopoverTrigger
                    render={
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        data-testid="ai-effort-selector"
                        aria-label="Select AI effort level"
                      />
                    }
                  >
                    {effortLevel === "smart" ? (
                      <SparklesIcon
                        className="size-3.5 text-ai"
                        aria-hidden="true"
                      />
                    ) : effortLevel === "fast" ? (
                      <ZapIcon
                        className="size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : null}

                    {currentEffortMeta.label}
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    side="top"
                    className="w-64 p-1.5"
                  >
                    <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                      Model effort &amp; cost
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {EFFORT_OPTIONS.map((opt) => {
                        const active = effortLevel === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              onEffortLevelChange(opt.value);
                              setEffortOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-start justify-between gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-surface-secondary",
                              active && "bg-surface-secondary",
                            )}
                          >
                            <div className="flex flex-col gap-0.5">
                              <span className="text-xs font-medium text-foreground">
                                {opt.label}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {opt.description}
                              </span>
                            </div>
                            {active && (
                              <CheckIcon
                                className="mt-0.5 size-3.5 shrink-0 text-primary"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              )}

              {onAddMention && (
                <Popover
                  open={contextOpen}
                  onOpenChange={(next) => {
                    setContextOpen(next);
                    if (next) {
                      setContextSearch("");
                      setTableRecords(onOpenContextPicker?.() ?? []);
                    }
                  }}
                >
                  <PopoverTrigger
                    render={
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        data-testid="ai-context-selector"
                        aria-label="Add software page or table record context"
                      />
                    }
                  >
                    {mentions.length > 0
                      ? `@ Context (${mentions.length})`
                      : "@ Add context"}
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    side="top"
                    className="w-72 max-w-popover-viewport p-2"
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-xs font-medium text-foreground">
                          Add context
                        </span>
                        {activePageTitle && (
                          <Badge variant="success-light">
                            Active:{" "}
                            {scrubUiText(activePageTitle) || "Coridawn Scout"}
                          </Badge>
                        )}
                      </div>

                      <Input
                        value={contextSearch}
                        onChange={(e) => setContextSearch(e.target.value)}
                        placeholder="Filter pages or table records…"
                        size="sm"
                        aria-label="Filter context items"
                      />

                      <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
                        {filteredTableRecords.length > 0 && (
                          <div className="flex flex-col gap-0.5">
                            <span className="px-1 text-xs font-medium text-muted-foreground">
                              Records on this screen
                            </span>
                            {filteredTableRecords.map((rec) => {
                              const selected = mentions.some(
                                (m) => m.id === rec.id,
                              );
                              return (
                                <button
                                  key={rec.id}
                                  type="button"
                                  onClick={() => {
                                    if (selected) {
                                      onRemoveMention?.(rec.id);
                                    } else {
                                      onAddMention(rec);
                                    }
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface-secondary"
                                >
                                  <span className="truncate font-medium text-foreground">
                                    {rec.label}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    {rec.meta && (
                                      <span className="max-w-24 truncate text-xs text-muted-foreground">
                                        {rec.meta}
                                      </span>
                                    )}
                                    {selected && (
                                      <CheckIcon
                                        className="size-3.5 text-primary"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {filteredPages.length > 0 && (
                          <div className="flex flex-col gap-0.5">
                            <span className="px-1 text-xs font-medium text-muted-foreground">
                              Software pages
                            </span>
                            {filteredPages.slice(0, 12).map((pg) => {
                              const selected = mentions.some(
                                (m) => m.id === pg.id,
                              );
                              return (
                                <button
                                  key={pg.id}
                                  type="button"
                                  onClick={() => {
                                    if (selected) {
                                      onRemoveMention?.(pg.id);
                                    } else {
                                      onAddMention(pg);
                                    }
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface-secondary"
                                >
                                  <span className="truncate font-medium text-foreground">
                                    {pg.label}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    <Badge variant="outline">Page</Badge>
                                    {selected && (
                                      <CheckIcon
                                        className="size-3.5 text-primary"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {(loadingContextSearch ||
                          contextSearchItems.length > 0) && (
                          <div className="flex flex-col gap-0.5">
                            <span className="px-1 text-xs font-medium text-muted-foreground">
                              {loadingContextSearch
                                ? "Searching books…"
                                : "Books & records"}
                            </span>
                            {contextSearchItems.map((item) => {
                              const selected = mentions.some(
                                (m) => m.id === item.id,
                              );
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    if (selected) {
                                      onRemoveMention?.(item.id);
                                    } else {
                                      onAddMention(item);
                                    }
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface-secondary"
                                >
                                  <span className="truncate font-medium text-foreground">
                                    {scrubUiText(item.label) || "Record"}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    <Badge variant="outline">
                                      {scrubUiText(item.meta || item.kind) ||
                                        item.kind}
                                    </Badge>
                                    {selected && (
                                      <CheckIcon
                                        className="size-3.5 text-primary"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>

            <div className="flex items-center h-control-sm">
              {onAttachClick && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  onClick={onAttachClick}
                  disabled={pending}
                  aria-label="Attach PDF, image, CSV, or Excel"
                  data-testid="ai-attach-btn"
                  className="size-control-sm"
                >
                  <PlusIcon aria-hidden="true" />
                </Button>
              )}

              {voiceSlot ?? (
                <SpeechInput
                  onInterimTranscript={(text) => setInterimVoice(text)}
                  onFinalTranscript={(text) => {
                    setInterimVoice("");
                    const next = value.trim()
                      ? `${value.trim()} ${text}`
                      : text;
                    if (autoSendVoice) {
                      onChange("");
                      onSubmit(next);
                    } else {
                      onChange(next);
                    }
                  }}
                  onAudioRecorded={onAudioRecorded}
                  data-testid="ai-voice-dictate-btn"
                  className="size-control-sm"
                />
              )}

              {pending ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={onStop}
                  disabled={!onStop}
                  aria-label="Stop generating"
                  data-testid="ai-stop-btn"
                  className="size-control-sm ms-1"
                >
                  <span
                    aria-hidden="true"
                    className="size-3 rounded-sm bg-foreground"
                  />
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant={hasContent ? "primary" : "secondary"}
                  size="icon"
                  disabled={!hasContent || disabled}
                  aria-label="Send message"
                  data-testid="ai-send-btn"
                  className="size-control-sm ms-1"
                >
                  <ArrowRightIcon aria-hidden="true" />
                </Button>
              )}
            </div>
          </InputGroupAddon>
        </div>
      </div>
    </form>
  );
}
