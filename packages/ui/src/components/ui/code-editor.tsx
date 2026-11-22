"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { CheckIcon, CopyIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export type CodeTokenKind =
  | "keyword"
  | "view"
  | "function"
  | "identifier"
  | "string"
  | "number"
  | "comment"
  | "operator"
  | "punctuation"
  | "whitespace";

export interface CodeHighlightSegment {
  text: string;
  kind: CodeTokenKind;
  from: number;
  to: number;
}

export interface CodeDecoration {
  from: number;
  to: number;
  severity: "error" | "warning" | "info";
  className?: string;
  title?: string;
}

export interface CodeCaretRect {
  top: number;
  left: number;
  height: number;
  lineHeight: number;
}

export interface CodeEditorAriaProps {
  role?: string;
  "aria-label"?: string;
  "aria-expanded"?: boolean;
  "aria-controls"?: string;
  "aria-activedescendant"?: string;
  "aria-autocomplete"?: "none" | "inline" | "list" | "both";
  "aria-haspopup"?: "listbox" | "menu" | "dialog";
}

export interface CodeEditorHandle {
  focus: () => void;
  insertText: (text: string) => void;
  replaceRange: (from: number, to: number, replacement: string) => void;
  setSelection: (start: number, end?: number) => void;
  getCaretRect: (index?: number) => CodeCaretRect;
  getScrollContainer: () => HTMLDivElement | null;
}

const DEFAULT_HIGHLIGHT_CLASSES: Record<CodeTokenKind, string> = {
  keyword: "text-[var(--th-keyword)]",
  view: "text-[var(--th-view)]",
  function: "text-[var(--th-function)]",
  identifier: "text-[var(--th-identifier)]",
  string: "text-[var(--th-string)]",
  number: "text-[var(--th-number)]",
  comment: "text-[var(--th-comment)] italic",
  operator: "text-[var(--th-operator)]",
  punctuation: "text-[var(--th-punctuation)]",
  whitespace: "",
};

const DECORATION_CLASS: Record<CodeDecoration["severity"], string> = {
  error: "sql-deco-error",
  warning: "sql-deco-warning",
  info: "sql-deco-info",
};

function defaultPlainTokenizer(code: string): CodeHighlightSegment[] {
  if (!code) return [];
  return [{ text: code, kind: "identifier", from: 0, to: code.length }];
}

/**
 * Splits syntax segments at decoration boundaries so wavy/dotted squiggles
 * align precisely across token splits without altering character widths.
 */
export function splitSegmentsWithDecorations(
  segments: CodeHighlightSegment[],
  decorations: CodeDecoration[],
): Array<CodeHighlightSegment & { decoration?: CodeDecoration }> {
  if (decorations.length === 0 || segments.length === 0) return segments;
  const sortedDecs = [...decorations]
    .filter((d) => d.to > d.from)
    .sort((a, b) => a.from - b.from);
  if (sortedDecs.length === 0) return segments;

  const out: Array<CodeHighlightSegment & { decoration?: CodeDecoration }> = [];
  for (const seg of segments) {
    let cursor = seg.from;
    for (const dec of sortedDecs) {
      if (dec.to <= cursor || dec.from >= seg.to) continue;
      if (dec.from > cursor) {
        out.push({
          text: seg.text.slice(cursor - seg.from, dec.from - seg.from),
          kind: seg.kind,
          from: cursor,
          to: dec.from,
        });
      }
      const overlapStart = Math.max(cursor, dec.from);
      const overlapEnd = Math.min(seg.to, dec.to);
      if (overlapEnd > overlapStart) {
        out.push({
          text: seg.text.slice(overlapStart - seg.from, overlapEnd - seg.from),
          kind: seg.kind,
          from: overlapStart,
          to: overlapEnd,
          decoration: dec,
        });
        cursor = overlapEnd;
      }
    }
    if (cursor < seg.to) {
      out.push({
        text: seg.text.slice(cursor - seg.from),
        kind: seg.kind,
        from: cursor,
        to: seg.to,
      });
    }
  }
  return out;
}

export function CodeEditor({
  className,
  children,
  ...props
}: React.ComponentProps<"div">): React.ReactElement {
  return (
    <div
      data-slot="code-editor"
      className={cn(
        "relative flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-sm",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CodeEditorHeader({
  className,
  children,
  ...props
}: React.ComponentProps<"div">): React.ReactElement {
  return (
    <div
      data-slot="code-editor-header"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2 text-xs",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CodeEditorCopyButton({
  value,
  className,
}: {
  value: string;
  className?: string;
}): React.ReactElement {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      aria-label="Copy code"
      className={className}
      onClick={() => void handleCopy()}
    >
      {copied ? (
        <CheckIcon className="size-3.5 text-success" aria-hidden="true" />
      ) : (
        <CopyIcon className="size-3.5" aria-hidden="true" />
      )}
    </Button>
  );
}

export interface CodeEditorContentProps {
  value: string;
  onValueChange?: (next: string, meta?: { start: number; end: number }) => void;
  tokenize?: (code: string) => CodeHighlightSegment[];
  lineNumbers?: boolean;
  wrap?: boolean;
  readOnly?: boolean;
  decorations?: CodeDecoration[];
  activeLine?: boolean;
  ghostText?: string;
  ghostAtIndex?: number;
  ariaProps?: CodeEditorAriaProps;
  placeholder?: string;
  className?: string;
  minHeightClass?: string;
  onCaretChange?: (index: number, rect: CodeCaretRect) => void;
  onSelectionChange?: (start: number, end: number) => void;
  onBeforeInput?: (
    event: React.FormEvent<HTMLTextAreaElement> & {
      nativeEvent: InputEvent;
    },
  ) => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onFocus?: (event: React.FocusEvent<HTMLTextAreaElement>) => void;
  onBlur?: (event: React.FocusEvent<HTMLTextAreaElement>) => void;
  onCompositionStateChange?: (composing: boolean) => void;
  onDecorationHover?: (
    decoration: CodeDecoration | null,
    coords?: { x: number; y: number },
  ) => void;
  "data-testid"?: string;
}

export const CodeEditorContent = React.forwardRef<
  CodeEditorHandle,
  CodeEditorContentProps
>(function CodeEditorContent(
  {
    value,
    onValueChange,
    tokenize = defaultPlainTokenizer,
    lineNumbers = true,
    wrap = false,
    readOnly = false,
    decorations = [],
    activeLine = true,
    ghostText = "",
    ghostAtIndex,
    ariaProps,
    placeholder,
    className,
    minHeightClass = "min-h-40",
    onCaretChange,
    onSelectionChange,
    onBeforeInput,
    onKeyDown,
    onFocus,
    onBlur,
    onCompositionStateChange,
    onDecorationHover,
    "data-testid": testId,
  },
  ref,
) {
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const scrollerRef = React.useRef<HTMLDivElement | null>(null);
  const gutterRef = React.useRef<HTMLDivElement | null>(null);
  const [caretIndex, setCaretIndex] = React.useState(0);
  const [selectionRange, setSelectionRange] = React.useState<[number, number]>([
    0, 0,
  ]);
  const [composing, setComposing] = React.useState(false);

  const lines = React.useMemo(() => value.split("\n"), [value]);
  const activeLineNumber = React.useMemo(() => {
    const safeIdx = Math.min(caretIndex, value.length);
    return value.slice(0, safeIdx).split("\n").length;
  }, [value, caretIndex]);

  const segments = React.useMemo(() => {
    const raw = tokenize(value);
    return splitSegmentsWithDecorations(raw, decorations);
  }, [value, tokenize, decorations]);

  const computeCaretRect = React.useCallback(
    (indexOverride?: number): CodeCaretRect => {
      const ta = textareaRef.current;
      const scroller = scrollerRef.current;
      if (!ta) {
        return { top: 12, left: 48, height: 21, lineHeight: 21 };
      }

      const idx = Math.max(
        0,
        Math.min(indexOverride ?? ta.selectionStart ?? 0, value.length),
      );
      const computed = window.getComputedStyle(ta);
      const lineHeightPx =
        Number.parseFloat(computed.lineHeight) ||
        Number.parseFloat(computed.fontSize) * 1.5 ||
        21;

      const mirror = document.createElement("div");
      const propsToCopy = [
        "fontFamily",
        "fontSize",
        "fontWeight",
        "fontStyle",
        "letterSpacing",
        "wordSpacing",
        "lineHeight",
        "tabSize",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
        "boxSizing",
        "fontVariantLigatures",
        "fontFeatureSettings",
      ] as const;

      mirror.style.position = "absolute";
      mirror.style.visibility = "hidden";
      mirror.style.pointerEvents = "none";
      mirror.style.top = "0";
      mirror.style.left = "-9999px";
      mirror.style.whiteSpace = wrap ? "pre-wrap" : "pre";
      mirror.style.wordBreak = wrap ? "break-word" : "normal";
      mirror.style.width = `${ta.clientWidth}px`;
      for (const prop of propsToCopy) {
        mirror.style[prop] = computed[prop];
      }

      const before = document.createTextNode(value.slice(0, idx));
      const marker = document.createElement("span");
      marker.textContent = "\u200b";
      mirror.appendChild(before);
      mirror.appendChild(marker);
      document.body.appendChild(mirror);

      const gutterWidth = lineNumbers
        ? (gutterRef.current?.offsetWidth ?? 0)
        : 0;
      const scrollLeft = scroller?.scrollLeft ?? ta.scrollLeft ?? 0;
      const scrollTop = scroller?.scrollTop ?? ta.scrollTop ?? 0;

      const rect: CodeCaretRect = {
        top: marker.offsetTop - scrollTop,
        left: gutterWidth + marker.offsetLeft - scrollLeft,
        height: marker.offsetHeight || lineHeightPx,
        lineHeight: lineHeightPx,
      };
      document.body.removeChild(mirror);
      return rect;
    },
    [value, wrap, lineNumbers],
  );

  const syncSelectionState = React.useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? start;
    setCaretIndex(start);
    setSelectionRange([start, end]);
    onSelectionChange?.(start, end);
    if (!composing) {
      onCaretChange?.(start, computeCaretRect(start));
    }
  }, [composing, computeCaretRect, onCaretChange, onSelectionChange]);

  React.useImperativeHandle(
    ref,
    () => ({
      focus: () => textareaRef.current?.focus(),
      insertText: (text: string) => {
        const ta = textareaRef.current;
        const start = ta?.selectionStart ?? value.length;
        const end = ta?.selectionEnd ?? start;
        const next = value.slice(0, start) + text + value.slice(end);
        const nextPos = start + text.length;
        onValueChange?.(next, { start: nextPos, end: nextPos });
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = nextPos;
            textareaRef.current.selectionEnd = nextPos;
            syncSelectionState();
          }
        });
      },
      replaceRange: (from: number, to: number, replacement: string) => {
        const safeFrom = Math.max(0, Math.min(from, value.length));
        const safeTo = Math.max(safeFrom, Math.min(to, value.length));
        const next =
          value.slice(0, safeFrom) + replacement + value.slice(safeTo);
        const nextPos = safeFrom + replacement.length;
        onValueChange?.(next, { start: nextPos, end: nextPos });
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.focus();
            textareaRef.current.selectionStart = nextPos;
            textareaRef.current.selectionEnd = nextPos;
            syncSelectionState();
          }
        });
      },
      setSelection: (start: number, end?: number) => {
        const ta = textareaRef.current;
        if (!ta) return;
        const s = Math.max(0, Math.min(start, value.length));
        const e = Math.max(s, Math.min(end ?? s, value.length));
        ta.focus();
        ta.selectionStart = s;
        ta.selectionEnd = e;
        syncSelectionState();
      },
      getCaretRect: (index?: number) => computeCaretRect(index),
      getScrollContainer: () => scrollerRef.current,
    }),
    [value, onValueChange, computeCaretRect, syncSelectionState],
  );

  const effectiveGhostIdx =
    !composing &&
    selectionRange[0] === selectionRange[1] &&
    ghostText.length > 0
      ? Math.max(0, Math.min(ghostAtIndex ?? caretIndex, value.length))
      : null;

  const sharedTypographyClass =
    "font-sans text-sm leading-6 tracking-normal [font-variant-ligatures:none] tabular-nums";

  return (
    <div
      ref={scrollerRef}
      data-slot="code-editor-content"
      className={cn(
        "relative flex w-full overflow-auto bg-card",
        minHeightClass,
        className,
      )}
    >
      {lineNumbers && (
        <div
          ref={gutterRef}
          aria-hidden="true"
          className={cn(
            "sticky left-0 z-20 flex shrink-0 select-none flex-col bg-card py-3 ps-3 pe-3 text-right text-xs leading-6 text-muted-foreground/75 tabular-nums",
          )}
        >
          {lines.map((_, idx) => {
            const ln = idx + 1;
            const isCurrent = activeLine && ln === activeLineNumber;
            return (
              <span
                key={ln}
                className={cn(
                  "block h-6",
                  isCurrent && "font-medium text-foreground",
                )}
              >
                {ln}
              </span>
            );
          })}
        </div>
      )}

      <div className="relative min-w-0 flex-1">
        {activeLine && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 left-0 z-0 bg-[var(--th-active-line)] transition-transform duration-75 motion-reduce:transition-none"
            style={{
              top: `${12 + (activeLineNumber - 1) * 24}px`,
              height: "24px",
            }}
          />
        )}

        {/* Mirrored syntax-highlighted & decorated layer */}
        <pre
          aria-hidden="true"
          className={cn(
            "pointer-events-none relative z-10 m-0 min-h-full py-3 pe-4 ps-2",
            wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
            sharedTypographyClass,
          )}
          style={{ tabSize: 2 }}
        >
          {segments.map((seg, idx) => {
            const dec = seg.decoration;
            const showGhostInside =
              effectiveGhostIdx !== null &&
              effectiveGhostIdx >= seg.from &&
              effectiveGhostIdx <= seg.to;

            if (!showGhostInside) {
              return (
                <span
                  key={idx}
                  className={cn(
                    DEFAULT_HIGHLIGHT_CLASSES[seg.kind],
                    dec ? DECORATION_CLASS[dec.severity] : undefined,
                    dec?.className,
                  )}
                >
                  {seg.text}
                </span>
              );
            }

            const splitAt = effectiveGhostIdx - seg.from;
            const beforeGhost = seg.text.slice(0, splitAt);
            const afterGhost = seg.text.slice(splitAt);
            return (
              <React.Fragment key={idx}>
                {beforeGhost && (
                  <span
                    className={cn(
                      DEFAULT_HIGHLIGHT_CLASSES[seg.kind],
                      dec ? DECORATION_CLASS[dec.severity] : undefined,
                      dec?.className,
                    )}
                  >
                    {beforeGhost}
                  </span>
                )}
                <span
                  data-ghost-text=""
                  className="pointer-events-none text-[var(--th-ghost)]"
                >
                  {ghostText}
                </span>
                {afterGhost && (
                  <span
                    className={cn(
                      DEFAULT_HIGHLIGHT_CLASSES[seg.kind],
                      dec ? DECORATION_CLASS[dec.severity] : undefined,
                      dec?.className,
                    )}
                  >
                    {afterGhost}
                  </span>
                )}
              </React.Fragment>
            );
          })}
          {value.length === 0 && effectiveGhostIdx === 0 && (
            <span
              data-ghost-text=""
              className="pointer-events-none text-[var(--th-ghost)]"
            >
              {ghostText}
            </span>
          )}
          {value.length === 0 && !ghostText && placeholder && (
            <span className="text-muted-foreground/60">{placeholder}</span>
          )}
          {value.endsWith("\n") ? " " : ""}
        </pre>

        {/* Transparent native textarea for editing, selection, IME & a11y */}
        <textarea
          ref={textareaRef}
          data-testid={testId}
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          autoComplete="off"
          wrap={wrap ? "soft" : "off"}
          rows={Math.max(4, lines.length)}
          onBeforeInput={(e) => {
            onBeforeInput?.(
              e as React.FormEvent<HTMLTextAreaElement> & {
                nativeEvent: InputEvent;
              },
            );
          }}
          onChange={(e) => {
            const el = e.currentTarget;
            onValueChange?.(el.value, {
              start: el.selectionStart ?? el.value.length,
              end: el.selectionEnd ?? el.value.length,
            });
            requestAnimationFrame(syncSelectionState);
          }}
          onSelect={syncSelectionState}
          onKeyUp={syncSelectionState}
          onClick={syncSelectionState}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            syncSelectionState();
            onFocus?.(e);
          }}
          onBlur={onBlur}
          onCompositionStart={() => {
            setComposing(true);
            onCompositionStateChange?.(true);
          }}
          onCompositionEnd={() => {
            setComposing(false);
            onCompositionStateChange?.(false);
            requestAnimationFrame(syncSelectionState);
          }}
          onMouseMove={(e) => {
            if (!onDecorationHover || decorations.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const approxLine = Math.max(
              1,
              Math.floor((e.clientY - rect.top - 12) / 24) + 1,
            );
            let charPos = 0;
            for (let i = 0; i < approxLine - 1 && i < lines.length; i++) {
              charPos += (lines[i]?.length ?? 0) + 1;
            }
            const lineLen = lines[approxLine - 1]?.length ?? 0;
            const hit = decorations.find(
              (d) => d.from <= charPos + lineLen && d.to >= charPos,
            );
            onDecorationHover(hit ?? null, { x: e.clientX, y: e.clientY });
          }}
          onMouseLeave={() => onDecorationHover?.(null)}
          {...ariaProps}
          className={cn(
            "absolute inset-0 z-20 m-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent py-3 pe-4 ps-2 text-transparent caret-foreground outline-none selection:bg-primary/20 focus-visible:outline-none",
            wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
            sharedTypographyClass,
          )}
          style={{ tabSize: 2 }}
        />
      </div>
    </div>
  );
});
