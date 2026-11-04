"use client";

import * as React from "react";
import { useState, useRef } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  MicIcon,
  PaperclipIcon,
  PlusIcon,
  SparklesIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "./ai-panel-context";

export function FloatingAiPill() {
  const { open, setOpen, ask } = useAiPanel();
  const pathname = usePathname();
  const [question, setQuestion] = useState("");
  const [plusOpen, setPlusOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // If the side panel is open or on the full-page assistant, do not show the floating pill
  if (open || pathname?.startsWith("/assistant")) return null;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = question.trim();
    if (!clean) {
      setOpen(true);
      return;
    }
    setQuestion("");
    ask(clean);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOpen(true);
    ask(`Upload and scan bill: ${file.name}`);
    setPlusOpen(false);
  };

  const handleVoiceToggle = () => {
    if (!("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
      ask("Who owes me the most?");
      return;
    }
    try {
      const SpeechRecognition =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = "en-IN";
      rec.onstart = () => setIsListening(true);
      rec.onend = () => setIsListening(false);
      rec.onerror = () => setIsListening(false);
      rec.onresult = (event: any) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          ask(transcript);
        }
      };
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  return (
    <div
      data-testid="floating-ai-pill"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) {
          setOpen(true);
          ask(`Upload and scan bill: ${file.name}`);
        }
      }}
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center shadow-2xl transition-all duration-200 animate-in fade-in slide-in-from-bottom-2 max-w-[calc(100vw-2rem)]"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={handleFileChange}
        aria-label="Upload document"
      />

      <div className="relative flex items-center h-11 rounded-full border border-border-strong/50 bg-card/95 backdrop-blur-md px-2 py-1 shadow-lg text-foreground hover:border-border-strong gap-1.5 min-w-[280px] sm:min-w-[340px] max-w-[480px] w-full">
        {/* Left AI avatar mark */}
        <div className="flex size-7.5 shrink-0 items-center justify-center rounded-full bg-surface-secondary border border-border text-foreground">
          <SparklesIcon className="size-3.5" aria-hidden="true" />
        </div>

        {/* Plus menu button */}
        <div className="relative">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => setPlusOpen((v) => !v)}
                  aria-label="Quick actions menu"
                  className="size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary"
                >
                  <PlusIcon className="size-4" />
                </Button>
              }
            />
            <TooltipPopup>Quick actions</TooltipPopup>
          </Tooltip>

          {plusOpen && (
            <div
              className="absolute bottom-10 left-0 z-50 w-52 rounded-xl border border-border bg-card p-1.5 shadow-xl text-xs space-y-0.5 animate-in fade-in zoom-in-95"
              role="menu"
            >
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-surface-secondary font-medium"
                onClick={() => {
                  fileInputRef.current?.click();
                  setPlusOpen(false);
                }}
              >
                <UploadIcon className="size-3.5 text-muted-foreground" />
                <span>Upload bill or invoice</span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-surface-secondary font-medium"
                onClick={() => {
                  ask("Show my sales for this FY");
                  setPlusOpen(false);
                }}
              >
                <FileTextIcon className="size-3.5 text-muted-foreground" />
                <span>Show sales for this FY</span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-surface-secondary font-medium"
                onClick={() => {
                  ask("Which items are low in stock?");
                  setPlusOpen(false);
                }}
              >
                <ClockIcon className="size-3.5 text-muted-foreground" />
                <span>Check low stock items</span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-surface-secondary font-medium"
                onClick={() => {
                  ask("Who owes me money?");
                  setPlusOpen(false);
                }}
              >
                <SparklesIcon className="size-3.5 text-muted-foreground" />
                <span>Who owes me money?</span>
              </button>
            </div>
          )}
        </div>

        {/* Text input field */}
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Assistant..."
          aria-label="Ask Assistant"
          className="flex-1 bg-transparent px-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
        />

        {/* Mic voice button */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={handleVoiceToggle}
                aria-label="Voice input"
                className={`size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary ${
                  isListening ? "text-primary animate-pulse" : ""
                }`}
              >
                <MicIcon className="size-3.5" />
              </Button>
            }
          />
          <TooltipPopup>{isListening ? "Listening…" : "Voice input"}</TooltipPopup>
        </Tooltip>

        {/* Send button */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={() => handleSubmit()}
                aria-label="Submit question"
                className="size-7 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 flex items-center justify-center shrink-0"
              >
                <ArrowRightIcon className="size-3.5" />
              </Button>
            }
          />
          <TooltipPopup>Ask</TooltipPopup>
        </Tooltip>

        {/* Open full panel toggle */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                onClick={() => setOpen(true)}
                aria-label="Open side assistant"
                className="size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-secondary shrink-0"
              >
                <ExternalLinkIcon className="size-3.5" />
              </Button>
            }
          />
          <TooltipPopup>Open Assistant (Ctrl+J)</TooltipPopup>
        </Tooltip>
      </div>
    </div>
  );
}
