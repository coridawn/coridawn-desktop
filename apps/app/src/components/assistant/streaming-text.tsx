"use client";

import * as React from "react";
import { useState, useMemo, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import type { Fact } from "@indisoftpro/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChevronRightIcon,
  LightbulbIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface StreamingTextProps {
  text: string;
  facts?: Fact[];
  isStreaming?: boolean;
  thought?: string;
  thoughtElapsedSeconds?: number;
  className?: string;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  if (typeof window === "undefined") return () => {};

  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  return typeof window !== "undefined"
    ? window.matchMedia(REDUCED_MOTION_QUERY).matches
    : false;
}

interface MarkdownBlock {
  type: "heading" | "blockquote" | "bullet_list" | "ordered_list" | "code_block" | "paragraph";
  level?: number;
  language?: string;
  items?: string[];
  text?: string;
  code?: string;
}

/**
 * Normalizes raw LLM markdown text, splitting collapsed inline dash lists
 * (e.g. "For example: - **A** - **B**" or ") - **") into clean newline-separated markdown.
 */
function normalizeMarkdown(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\r\n/g, "\n")
    // Expand any inline dash list item " - " preceded by non-newline into a new line bullet
    .replace(/([^\n])\s+-\s+/g, "$1\n- ")
    // Expand any inline star list item " * " preceded by non-newline into a new line bullet
    .replace(/([^\n])\s+\*\s+/g, "$1\n* ")
    // Break out common closing conversational sentences into their own paragraph
    .replace(
      /([^\n])\s+(Just let me know|Let me know|How can I help|Feel free to ask)/gi,
      "$1\n\n$2",
    );
}

/**
 * Parses markdown text into structural blocks (headings, lists, code blocks, blockquotes, paragraphs).
 */
function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const normalized = normalizeMarkdown(text);
  const lines = normalized.split("\n");
  const blocks: MarkdownBlock[] = [];
  let currentList: { type: "bullet_list" | "ordered_list"; items: string[] } | null = null;
  let inCodeBlock = false;
  let codeBuffer: string[] = [];
  let codeLang = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    // Code fence
    if (trimmed.startsWith("```")) {
      if (inCodeBlock) {
        blocks.push({ type: "code_block", language: codeLang, code: codeBuffer.join("\n") });
        codeBuffer = [];
        codeLang = "";
        inCodeBlock = false;
      } else {
        if (currentList) {
          blocks.push(currentList);
          currentList = null;
        }
        inCodeBlock = true;
        codeLang = trimmed.slice(3).trim();
        codeBuffer = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    // Blank line
    if (!trimmed) {
      if (currentList) {
        blocks.push(currentList);
        currentList = null;
      }
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      if (currentList) {
        blocks.push(currentList);
        currentList = null;
      }
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      if (currentList) {
        blocks.push(currentList);
        currentList = null;
      }
      blocks.push({
        type: "blockquote",
        text: trimmed.slice(2).trim(),
      });
      continue;
    }

    // Unordered bullet
    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (bulletMatch && bulletMatch[1]) {
      if (currentList && currentList.type === "bullet_list") {
        currentList.items.push(bulletMatch[1]);
      } else {
        if (currentList) blocks.push(currentList);
        currentList = { type: "bullet_list", items: [bulletMatch[1]] };
      }
      continue;
    }

    // Ordered list item
    const orderedMatch = /^(\d+)[.)]\s+(.+)$/.exec(trimmed);
    if (orderedMatch && orderedMatch[2]) {
      if (currentList && currentList.type === "ordered_list") {
        currentList.items.push(orderedMatch[2]);
      } else {
        if (currentList) blocks.push(currentList);
        currentList = { type: "ordered_list", items: [orderedMatch[2]] };
      }
      continue;
    }

    // If we were in a list and this line doesn't match a list marker, close list
    if (currentList) {
      blocks.push(currentList);
      currentList = null;
    }

    // Regular paragraph
    blocks.push({
      type: "paragraph",
      text: trimmed,
    });
  }

  if (inCodeBlock && codeBuffer.length > 0) {
    blocks.push({ type: "code_block", language: codeLang, code: codeBuffer.join("\n") });
  }
  if (currentList) {
    blocks.push(currentList);
  }

  return blocks;
}

/**
 * Renders inline markdown tokens (bold, italics, inline code, links, entity links)
 * with per-word blur-to-sharp streaming animation.
 */
function renderInlineContent({
  text,
  entityLinks,
  isStreaming,
  prefersReducedMotion,
  completedIndices,
  onAnimationEnd,
  wordCounterRef,
}: {
  text: string;
  entityLinks: Map<string, string>;
  isStreaming: boolean;
  prefersReducedMotion: boolean;
  completedIndices: Set<number>;
  onAnimationEnd: (index: number) => void;
  wordCounterRef: { current: number };
}): React.ReactNode[] {
  // Matches bold (** or __), inline code (`), markdown links ([...](...)), italics (* or _)
  const tokenRegex = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*|_[^_]+_)/g;
  const parts = text.split(tokenRegex);

  const renderAnimatedWords = (str: string, keyPrefix: string): React.ReactNode[] => {
    const wordPieces = str.split(/(\s+)/);
    return wordPieces.map((piece, pIdx) => {
      if (!piece) return null;
      if (/^\s+$/.test(piece)) {
        return <React.Fragment key={`${keyPrefix}-sp-${pIdx}`}>{piece}</React.Fragment>;
      }

      const wordIdx = wordCounterRef.current++;
      const isCompleted = completedIndices.has(wordIdx) || prefersReducedMotion || !isStreaming;

      return (
        <span
          key={`${keyPrefix}-w-${wordIdx}`}
          onAnimationEnd={() => onAnimationEnd(wordIdx)}
          className={
            isCompleted
              ? "inline"
              : "inline-block animate-[wordFadeIn_280ms_ease-out_forwards]"
          }
          style={
            !isCompleted
              ? {
                  animationDelay: `${Math.min(wordIdx * 14, 350)}ms`,
                  opacity: 0,
                  filter: "blur(6px)",
                  transform: "translateY(2px)",
                }
              : undefined
          }
        >
          {piece}
        </span>
      );
    });
  };

  return parts.map((part, idx) => {
    if (!part) return null;

    // Bold (**text** or __text__)
    if (
      (part.startsWith("**") && part.endsWith("**") && part.length >= 4) ||
      (part.startsWith("__") && part.endsWith("__") && part.length >= 4)
    ) {
      const inner = part.slice(2, -2);
      const matchedHref = entityLinks.get(inner.trim().toLowerCase());
      if (matchedHref) {
        return (
          <Link
            key={`bold-link-${idx}`}
            href={matchedHref}
            className="font-semibold text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
          >
            {renderAnimatedWords(inner, `bold-link-${idx}`)}
          </Link>
        );
      }
      return (
        <strong key={`bold-${idx}`} className="font-semibold text-foreground">
          {renderAnimatedWords(inner, `bold-${idx}`)}
        </strong>
      );
    }

    // Inline code (`code`)
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      const inner = part.slice(1, -1);
      return (
        <code
          key={`code-${idx}`}
          className="rounded-md bg-surface-secondary px-1.5 py-0.5 font-mono text-xs text-foreground font-medium"
        >
          {renderAnimatedWords(inner, `code-${idx}`)}
        </code>
      );
    }

    // Markdown Link [text](url)
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (linkMatch && linkMatch[1] && linkMatch[2]) {
      const label = linkMatch[1];
      const href = linkMatch[2];
      const safeHref =
        href.startsWith("/") || href.startsWith("https://") ? href : "#";
      return (
        <Link
          key={`link-${idx}`}
          href={safeHref}
          className="font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        >
          {renderAnimatedWords(label, `link-${idx}`)}
        </Link>
      );
    }

    // Italics (*text* or _text_)
    if (
      (part.startsWith("*") && part.endsWith("*") && part.length >= 2) ||
      (part.startsWith("_") && part.endsWith("_") && part.length >= 2)
    ) {
      const inner = part.slice(1, -1);
      return (
        <em key={`em-${idx}`} className="italic text-foreground">
          {renderAnimatedWords(inner, `em-${idx}`)}
        </em>
      );
    }

    // Plain text
    return (
      <React.Fragment key={`plain-${idx}`}>
        {renderAnimatedWords(part, `plain-${idx}`)}
      </React.Fragment>
    );
  });
}

/**
 * Blur-to-sharp word-by-word streaming text & markdown renderer.
 * Formats headings, bullet lists, bold text, links, code, and paragraphs with fluid blur-to-sharp fade-in,
 * following Shopify Sidekick and Gemini standards.
 */
export function StreamingText({
  text,
  facts = [],
  isStreaming = false,
  thought,
  thoughtElapsedSeconds = 1,
  className = "",
}: StreamingTextProps) {
  const [expandedThought, setExpandedThought] = useState(false);
  const [completedIndices, setCompletedIndices] = useState<Set<number>>(
    new Set(),
  );
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );

  const entityLinks = useMemo(() => {
    const map = new Map<string, string>();
    if (!facts) return map;
    for (const f of facts) {
      if (f.href && f.value && f.value.length >= 3) {
        map.set(f.value.trim().toLowerCase(), f.href);
      }
    }
    return map;
  }, [facts]);

  const blocks = useMemo(() => {
    return parseMarkdownBlocks(text);
  }, [text]);

  const handleAnimationEnd = (index: number) => {
    setCompletedIndices((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  };

  const wordCounterRef = useRef({ current: 0 });
  wordCounterRef.current.current = 0;

  return (
    <div className={`space-y-3 ${className}`}>
      {/* "Thought for N sec" Collapsible Row (Shopify Sidekick Law) */}
      {thought && (
        <div className="rounded-lg border border-border/40 bg-surface-secondary/40 text-xs">
          <Button
            type="button"
            onClick={() => setExpandedThought((prev) => !prev)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <LightbulbIcon className="size-3.5 text-warning" />
            <span className="font-medium">
              Thought for {thoughtElapsedSeconds} sec
            </span>
            <ChevronRightIcon
              className={`size-3.5 ml-auto transition-transform duration-200 ${
                expandedThought ? "rotate-90" : ""
              }`}
            />
          </Button>
          {expandedThought && (
            <div className="border-t border-border/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
              {thought}
            </div>
          )}
        </div>
      )}

      {/* Structured Rich Markdown Content with Blur-to-Sharp Fade-in */}
      <div className="space-y-2.5 text-sm leading-relaxed text-foreground antialiased selection:bg-primary/20">
        {blocks.map((block, bIdx) => {
          if (block.type === "heading") {
            const HeadingTag =
              block.level === 1
                ? "h1"
                : block.level === 2
                  ? "h2"
                  : block.level === 4
                    ? "h4"
                    : "h3";
            const headingClasses =
              block.level === 1
                ? "text-lg font-bold text-foreground mt-3 mb-1.5"
                : block.level === 2
                  ? "text-base font-bold text-foreground mt-2.5 mb-1"
                  : "text-sm font-semibold text-foreground mt-2 mb-0.5";

            return (
              <HeadingTag key={`h-${bIdx}`} className={headingClasses}>
                {renderInlineContent({
                  text: block.text ?? "",
                  entityLinks,
                  isStreaming,
                  prefersReducedMotion,
                  completedIndices,
                  onAnimationEnd: handleAnimationEnd,
                  wordCounterRef: wordCounterRef.current,
                })}
              </HeadingTag>
            );
          }

          if (block.type === "blockquote") {
            return (
              <blockquote
                key={`quote-${bIdx}`}
                className="border-l-2 border-border-strong pl-3 italic text-muted-foreground my-1.5 text-sm"
              >
                {renderInlineContent({
                  text: block.text ?? "",
                  entityLinks,
                  isStreaming,
                  prefersReducedMotion,
                  completedIndices,
                  onAnimationEnd: handleAnimationEnd,
                  wordCounterRef: wordCounterRef.current,
                })}
              </blockquote>
            );
          }

          if (block.type === "bullet_list") {
            return (
              <ul key={`ul-${bIdx}`} className="space-y-1.5 my-2 pl-0.5">
                {block.items?.map((item, iIdx) => (
                  <li
                    key={`li-${bIdx}-${iIdx}`}
                    className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground"
                  >
                    <span
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground/60"
                      aria-hidden="true"
                    />
                    <span className="flex-1">
                      {renderInlineContent({
                        text: item,
                        entityLinks,
                        isStreaming,
                        prefersReducedMotion,
                        completedIndices,
                        onAnimationEnd: handleAnimationEnd,
                        wordCounterRef: wordCounterRef.current,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            );
          }

          if (block.type === "ordered_list") {
            return (
              <ol key={`ol-${bIdx}`} className="space-y-1.5 my-2 pl-0.5">
                {block.items?.map((item, iIdx) => (
                  <li
                    key={`oli-${bIdx}-${iIdx}`}
                    className="flex items-start gap-2 text-sm leading-relaxed text-foreground"
                  >
                    <span className="text-xs font-semibold text-muted-foreground shrink-0 tabular-nums w-4 text-right pt-0.5">
                      {iIdx + 1}.
                    </span>
                    <span className="flex-1">
                      {renderInlineContent({
                        text: item,
                        entityLinks,
                        isStreaming,
                        prefersReducedMotion,
                        completedIndices,
                        onAnimationEnd: handleAnimationEnd,
                        wordCounterRef: wordCounterRef.current,
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            );
          }

          if (block.type === "code_block") {
            return (
              <pre
                key={`codeblock-${bIdx}`}
                className="overflow-x-auto rounded-xl border border-border bg-surface-secondary/70 p-3 font-mono text-xs text-foreground my-2"
              >
                <code>{block.code}</code>
              </pre>
            );
          }

          // Paragraph
          return (
            <p key={`p-${bIdx}`} className="text-sm leading-relaxed text-foreground">
              {renderInlineContent({
                text: block.text ?? "",
                entityLinks,
                isStreaming,
                prefersReducedMotion,
                completedIndices,
                onAnimationEnd: handleAnimationEnd,
                wordCounterRef: wordCounterRef.current,
              })}
            </p>
          );
        })}
      </div>
    </div>
  );
}
