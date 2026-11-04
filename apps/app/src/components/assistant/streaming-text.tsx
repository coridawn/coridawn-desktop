"use client";

import * as React from "react";
import { useEffect, useState, useMemo, useRef } from "react";
import { ChevronRightIcon, LightbulbIcon } from "@indisoftpro/ui/components/ui/icons";

export interface StreamingTextProps {
  text: string;
  isStreaming?: boolean;
  thought?: string;
  thoughtElapsedSeconds?: number;
  className?: string;
}

/**
 * Blur-to-sharp word-by-word streaming text renderer.
 * Replaces typewriter effects with the hypnotic, fluid blur-to-sharp fade-in
 * used by Shopify Sidekick, Gemini, and Claude.
 */
export function StreamingText({
  text,
  isStreaming = false,
  thought,
  thoughtElapsedSeconds = 1,
  className = "",
}: StreamingTextProps) {
  const [expandedThought, setExpandedThought] = useState(false);
  const [completedIndices, setCompletedIndices] = useState<Set<number>>(new Set());
  const prefersReducedMotion = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      prefersReducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
  }, []);

  // Split text into words while preserving whitespace and punctuation
  const words = useMemo(() => {
    if (!text) return [];
    return text.split(/(\s+)/).filter((w) => w.length > 0);
  }, [text]);

  const handleAnimationEnd = (index: number) => {
    setCompletedIndices((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  };

  return (
    <div className={`space-y-3 ${className}`}>
      {/* "Thought for N sec" Collapsible Row (Shopify Sidekick Law) */}
      {thought && (
        <div className="rounded-lg border border-border/40 bg-surface-secondary/40 text-xs">
          <button
            type="button"
            onClick={() => setExpandedThought((prev) => !prev)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <LightbulbIcon className="size-3.5 text-amber-500" />
            <span className="font-medium">
              Thought for {thoughtElapsedSeconds} sec
            </span>
            <ChevronRightIcon
              className={`size-3.5 ml-auto transition-transform duration-200 ${
                expandedThought ? "rotate-90" : ""
              }`}
            />
          </button>
          {expandedThought && (
            <div className="border-t border-border/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
              {thought}
            </div>
          )}
        </div>
      )}

      {/* Fluid Blur-to-Sharp Text Container */}
      <div className="text-sm leading-relaxed text-foreground antialiased selection:bg-primary/20">
        {words.map((word, idx) => {
          const isWhitespace = /^\s+$/.test(word);
          if (isWhitespace) {
            return <React.Fragment key={`space-${idx}`}>{word}</React.Fragment>;
          }

          const isCompleted = completedIndices.has(idx) || prefersReducedMotion.current;

          return (
            <span
              key={`w-${idx}`}
              onAnimationEnd={() => handleAnimationEnd(idx)}
              className={
                isCompleted
                  ? "inline"
                  : "inline-block animate-[wordFadeIn_280ms_ease-out_forwards]"
              }
              style={
                !isCompleted
                  ? {
                      animationDelay: `${Math.min(idx * 14, 350)}ms`,
                      opacity: 0,
                      filter: "blur(6px)",
                      transform: "translateY(2px)",
                    }
                  : undefined
              }
            >
              {word}
            </span>
          );
        })}
      </div>
    </div>
  );
}
