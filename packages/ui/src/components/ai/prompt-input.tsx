"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Code } from "@indisoftpro/ui/components/ui/code";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@indisoftpro/ui/components/ui/input-group";
import {
  ArrowRightIcon,
  MicIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface PromptSlashCommand {
  cmd: string;
  label: string;
  description: string;
  fill: string;
}

export const DEFAULT_COPILOT_SLASH_COMMANDS: PromptSlashCommand[] = [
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
    fill: "Generate GST summary for this period",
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
  onVoiceClick?: () => void;
  scope: "company" | "all";
  onToggleScope?: () => void;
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
  onVoiceClick,
  scope,
  onToggleScope,
  pending = false,
  disabled = false,
  placeholder = "Ask Indi… (type / for commands)",
  ariaLabel = "Ask Indi",
  maxLength = 1000,
  slashCommands = DEFAULT_COPILOT_SLASH_COMMANDS,
  textareaRef: externalRef,
  className,
}: PromptInputProps) {
  const internalRef = React.useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalRef ?? internalRef;

  const trimmed = value.trimStart();
  const isSlashOpen = !pending && trimmed.startsWith("/");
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

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.target;
    onChange(el.value);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const applyCommand = (cmd: PromptSlashCommand) => {
    onChange(cmd.fill);
    if (!cmd.fill.endsWith(" ")) {
      onSubmit(cmd.fill);
    } else {
      textareaRef.current?.focus();
    }
  };

  return (
    <div className={cn("relative w-full", className)}>
      {isSlashOpen && filteredCommands.length > 0 && (
        <div
          data-testid="assistant-slash-menu"
          role="listbox"
          aria-label="Slash commands"
          className="absolute inset-x-0 bottom-full z-30 mb-2 flex flex-col gap-0.5 rounded-popover bg-popover p-1.5 shadow-popover"
        >
          {filteredCommands.map((cmd) => (
            <Button
              key={cmd.cmd}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => applyCommand(cmd)}
              className="flex h-auto w-full items-center justify-between gap-3 rounded-option px-2.5 py-1.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Code className="text-xs font-semibold text-foreground">
                    {cmd.cmd}
                  </Code>
                  <span className="text-xs font-medium text-foreground">
                    {cmd.label}
                  </span>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {cmd.description}
                </p>
              </div>
            </Button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim() && !pending && !disabled) {
            onSubmit(value);
          }
        }}
      >
        <InputGroup>
          <InputGroupTextarea
            ref={textareaRef}
            value={value}
            onChange={handleTextareaChange}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (value.trim() && !pending && !disabled) {
                  onSubmit(value);
                }
              }
            }}
            placeholder={placeholder}
            disabled={pending || disabled}
            maxLength={maxLength}
            aria-label={ariaLabel}
            className="min-h-9 max-h-40 px-1 pt-0.5"
          />

          <InputGroupAddon
            align="block-end"
            className="flex w-full items-center justify-between gap-2 border-t border-border/60 px-2.5 py-1.5"
          >
            <div className="flex items-center gap-1.5">
              {onToggleScope && (
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  data-testid="assistant-scope-toggle"
                  onClick={onToggleScope}
                  aria-label="Toggle business scope"
                  className="rounded-full text-xs font-medium"
                >
                  {scope === "all" ? "All my businesses" : "This business"}
                </Button>
              )}
            </div>

            <div className="flex items-center gap-1">
              {onAttachClick && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Attach bill or file"
                  onClick={onAttachClick}
                  className="rounded-full text-muted-foreground hover:text-foreground"
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                </Button>
              )}

              {onVoiceClick && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Voice input"
                  onClick={onVoiceClick}
                  className="rounded-full text-muted-foreground hover:text-foreground"
                >
                  <MicIcon className="size-3.5" aria-hidden="true" />
                </Button>
              )}

              {pending ? (
                <Button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  size="icon-xs"
                  variant="secondary"
                  className="rounded-full"
                >
                  <span className="size-2.5 rounded-xs bg-foreground" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={value.trim() === "" || disabled}
                  aria-label="Send message"
                  size="icon-xs"
                  variant="primary"
                  className="rounded-full"
                >
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  );
}
