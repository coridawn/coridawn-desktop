"use client";

import * as React from "react";
import {
  ArrowRightIcon,
  MicIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { MunshiAvatar } from "@/components/assistant/munshi-avatar";

export interface PromptInputProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function PromptInput({
  children,
  className = "",
  ...props
}: PromptInputProps) {
  return (
    <div
      className={`relative rounded-2xl sm:rounded-3xl border border-border/80 bg-card p-3 shadow-xs transition-shadow focus-within:ring-1 focus-within:ring-ring/25 focus-within:border-ring/40 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface PromptInputTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
  onValueChange?: (val: string) => void;
  onSubmit?: () => void;
  minRows?: number;
  maxRows?: number;
}

export const PromptInputTextarea = React.forwardRef<
  HTMLTextAreaElement,
  PromptInputTextareaProps
>(function PromptInputTextarea(
  {
    value,
    onValueChange,
    onSubmit,
    placeholder = "Ask Munshi…",
    className = "",
    ...props
  },
  forwardedRef,
) {
  const internalRef = React.useRef<HTMLTextAreaElement | null>(null);

  React.useImperativeHandle(forwardedRef, () => internalRef.current!);

  // Auto-resize textarea up to max 160px
  React.useEffect(() => {
    const el = internalRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 160);
    el.style.height = `${Math.max(nextHeight, 36)}px`;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (value.trim()) {
        onSubmit?.();
      }
    }
  };

  return (
    <textarea
      ref={internalRef}
      value={value}
      onChange={(e) => onValueChange?.(e.target.value)}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      rows={1}
      className={`w-full resize-none bg-transparent px-1 pt-0.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-hidden disabled:opacity-50 leading-relaxed ${className}`}
      {...props}
    />
  );
});

export interface PromptInputToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function PromptInputToolbar({
  children,
  className = "",
  ...props
}: PromptInputToolbarProps) {
  return (
    <div
      className={`flex items-center justify-between gap-2 pt-2 border-t border-border/30 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface PromptInputActionProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  label: string;
}

export function PromptInputAction({
  icon,
  label,
  className = "",
  ...props
}: PromptInputActionProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-secondary hover:text-foreground transition-colors active:scale-95 disabled:opacity-40 ${className}`}
      {...props}
    >
      {icon}
    </button>
  );
}

export interface PromptInputSubmitProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isStreaming?: boolean;
  onStop?: () => void;
  disabled?: boolean;
}

export function PromptInputSubmit({
  isStreaming = false,
  onStop,
  disabled = false,
  className = "",
  ...props
}: PromptInputSubmitProps) {
  if (isStreaming) {
    return (
      <button
        type="button"
        onClick={onStop}
        aria-label="Stop generating"
        className={`flex size-7 items-center justify-center rounded-full bg-foreground text-background hover:opacity-90 transition-all active:scale-95 ${className}`}
      >
        <span className="size-2.5 rounded-2xs bg-background" />
      </button>
    );
  }

  return (
    <button
      type="submit"
      disabled={disabled}
      aria-label="Send message"
      className={`flex size-7 items-center justify-center rounded-full bg-foreground text-background transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none hover:opacity-90 ${className}`}
      {...props}
    >
      <ArrowRightIcon className="size-3.5" />
    </button>
  );
}
