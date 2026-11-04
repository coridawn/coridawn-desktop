"use client";

import * as React from "react";
import {
  BoldIcon,
  ItalicIcon,
  UnderlineIcon,
  ChevronDownIcon,
  ListTreeIcon,
  LinkIcon,
  TableIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CodeBlock,
  CodeBlockFooter,
} from "@indisoftpro/ui/components/ui/code-block";
import { useHighlightedCode } from "@indisoftpro/ui/hooks/use-highlighted-code";
import { cn } from "@indisoftpro/ui/lib/utils";

const CodeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
);
const AlignLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <line x1="21" y1="6" x2="3" y2="6" />
    <line x1="15" y1="12" x2="3" y2="12" />
    <line x1="17" y1="18" x2="3" y2="18" />
  </svg>
);
const AlignCenterIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <line x1="21" y1="6" x2="3" y2="6" />
    <line x1="19" y1="12" x2="5" y2="12" />
    <line x1="21" y1="18" x2="3" y2="18" />
  </svg>
);
const AlignRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <line x1="21" y1="6" x2="3" y2="6" />
    <line x1="21" y1="12" x2="9" y2="12" />
    <line x1="21" y1="18" x2="7" y2="18" />
  </svg>
);
const EraserIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
    <path d="M22 21H7" />
    <path d="m5 11 9 9" />
  </svg>
);

async function formatHtml(value: string) {
  const [prettier, htmlPlugin] = await Promise.all([
    import("prettier/standalone"),
    import("prettier/plugins/html"),
  ]);

  return prettier.format(value, {
    parser: "html",
    plugins: [htmlPlugin],
  });
}

function getHtmlErrorMessage(error: unknown) {
  const message =
    error instanceof Error ? error.message.split("\n", 1)[0] : "Unknown error";
  return `HTML could not be parsed: ${message}`;
}

function HtmlSourceEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const highlightRef = React.useRef<HTMLPreElement | null>(null);
  const valueRef = React.useRef(value);
  const statusId = React.useId();
  const highlightedLines = useHighlightedCode(value, "html");
  const [validation, setValidation] = React.useState<
    "checking" | "valid" | "invalid"
  >("checking");
  const [syntaxError, setSyntaxError] = React.useState<string | null>(null);

  React.useEffect(() => {
    valueRef.current = value;
  }, [value]);

  React.useEffect(() => {
    let cancelled = false;

    const timeout = window.setTimeout(() => {
      void formatHtml(value)
        .then(() => {
          if (!cancelled) {
            setValidation("valid");
          }
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setValidation("invalid");
            setSyntaxError(getHtmlErrorMessage(error));
          }
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [value]);

  const handleFormat = async () => {
    try {
      const source = value;
      const formatted = await formatHtml(source);
      if (valueRef.current !== source) {
        return;
      }

      onChange(formatted);
      setValidation("valid");
      setSyntaxError(null);
    } catch (error) {
      setValidation("invalid");
      setSyntaxError(getHtmlErrorMessage(error));
    }
  };

  const handleChange = (nextValue: string) => {
    valueRef.current = nextValue;
    setValidation("checking");
    setSyntaxError(null);
    onChange(nextValue);
  };

  return (
    <CodeBlock
      size="sm"
      className="has-focus-visible:ring-2 has-focus-visible:ring-primary/20 rounded-none border-t border-border bg-muted/20 ring-0"
    >
      <div className="relative min-h-35">
        <pre
          ref={highlightRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre px-4 py-4 font-mono text-xs leading-relaxed select-none"
        >
          {highlightedLines.map((line, index) => (
            <React.Fragment key={index}>
              {line}
              {index < highlightedLines.length - 1 ? "\n" : ""}
            </React.Fragment>
          ))}
        </pre>
        <textarea
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          onScroll={(event) => {
            if (highlightRef.current) {
              highlightRef.current.scrollTop = event.currentTarget.scrollTop;
              highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }
          }}
          onKeyDown={(event) => {
            if (
              (event.metaKey || event.ctrlKey) &&
              event.shiftKey &&
              event.key.toLowerCase() === "f"
            ) {
              event.preventDefault();
              void handleFormat();
              return;
            }

            if (event.key === "Tab") {
              event.preventDefault();
              const textarea = event.currentTarget;
              textarea.setRangeText(
                "  ",
                textarea.selectionStart,
                textarea.selectionEnd,
                "end",
              );
              handleChange(textarea.value);
            }
          }}
          aria-label="HTML description source"
          aria-invalid={validation === "invalid"}
          aria-describedby={statusId}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="Type or paste HTML description..."
          className="relative block min-h-35 w-full resize-y overflow-auto whitespace-pre bg-transparent px-4 py-4 font-mono text-xs leading-relaxed text-transparent caret-foreground selection:bg-primary/20 focus:outline-hidden placeholder:text-muted-foreground/60"
        />
      </div>
      <CodeBlockFooter className="min-h-8 border-t border-border px-3 py-1.5 text-xs">
        <span
          id={statusId}
          role={validation === "invalid" ? "alert" : "status"}
          className={cn(
            "min-w-0 flex-1 truncate",
            validation === "invalid" && "text-destructive",
          )}
        >
          {syntaxError ??
            (validation === "checking"
              ? "Checking HTML..."
              : "HTML syntax looks good.")}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void handleFormat()}
          className="shrink-0"
          title="Format HTML (Ctrl+Shift+F)"
        >
          Format
        </Button>
      </CodeBlockFooter>
    </CodeBlock>
  );
}

interface RichDescriptionEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  compact?: boolean;
}

export function RichDescriptionEditor({
  value,
  onChange,
  placeholder = "Add an item description...",
  className,
  compact = false,
}: RichDescriptionEditorProps) {
  const [isHtmlMode, setIsHtmlMode] = React.useState(false);
  const editorRef = React.useRef<HTMLDivElement | null>(null);
  const [formatBlock, setFormatBlock] = React.useState("Paragraph");
  const [isFocused, setIsFocused] = React.useState(false);

  // Sync value to editable area when prop changes externally
  React.useEffect(() => {
    if (editorRef.current && !isHtmlMode) {
      if (editorRef.current.innerHTML !== value) {
        editorRef.current.innerHTML = value || "";
      }
    }
  }, [value, isHtmlMode]);

  const exec = (command: string, val: string | undefined = undefined) => {
    if (typeof window !== "undefined") {
      document.execCommand(command, false, val);
      if (editorRef.current) {
        onChange(editorRef.current.innerHTML);
      }
    }
  };

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const handleInsertTable = () => {
    const tableHtml = `
      <table class="w-full border-collapse my-2 text-xs">
        <thead>
          <tr>
            <th class="border border-border p-1.5 bg-muted">Feature</th>
            <th class="border border-border p-1.5 bg-muted">Specification</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="border border-border p-1.5">Material</td>
            <td class="border border-border p-1.5">Standard Grade</td>
          </tr>
        </tbody>
      </table>
    `;
    exec("insertHTML", tableHtml);
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card shadow-xs transition-all overflow-hidden",
        isFocused && "border-primary/60 ring-2 ring-primary/10",
        className,
      )}
    >
      {/* Rich Toolbar Header (Shopify-Authentic visual strip) */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 text-xs text-foreground",
          // resting depth
          "transition-[box-shadow,border-color,background-color]",
          "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)]",
          "not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
          // focus (Shopify): 2px blue border (1px border + 1px inset ring) + flat 3px light-blue ring
          "has-focus-visible:border-blue-600 has-focus-visible:inset-ring-[0.25px] has-focus-visible:inset-ring-blue-600",
          "has-focus-visible:ring-2 has-focus-visible:ring-blue-500/20",
          // invalid
          "has-aria-invalid:border-destructive/36",
          "has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:inset-ring-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16",
          // misc states
          "has-autofill:bg-foreground/4 has-disabled:opacity-64",
          "has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none",
        )}
      >
        {/* Left Toolbar Items */}
        <div className="flex flex-wrap items-center gap-0.5">
          {/* Format style dropdown */}
          <div className="relative inline-flex items-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const next =
                  formatBlock === "Paragraph" ? "Heading 2" : "Paragraph";
                setFormatBlock(next);
                exec("formatBlock", next === "Heading 2" ? "<h2>" : "<p>");
              }}
              className="h-7 px-2 text-2xs font-semibold gap-1 text-foreground"
            >
              <span>{formatBlock}</span>
              <ChevronDownIcon className="size-3 opacity-60" />
            </Button>
          </div>

          <span className="h-4 w-px bg-border/80 mx-1" />

          {/* Inline Formats */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("bold")}
            className="size-7 text-foreground"
            title="Bold (Ctrl+B)"
          >
            <BoldIcon className="size-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("italic")}
            className="size-7 text-foreground"
            title="Italic (Ctrl+I)"
          >
            <ItalicIcon className="size-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("underline")}
            className="size-7 text-foreground"
            title="Underline (Ctrl+U)"
          >
            <UnderlineIcon className="size-3.5" />
          </Button>

          <span className="h-4 w-px bg-border/80 mx-1" />

          {/* Alignments */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("justifyLeft")}
            className="size-7 text-foreground"
            title="Align Left"
          >
            <AlignLeftIcon className="size-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("justifyCenter")}
            className="size-7 text-foreground"
            title="Align Center"
          >
            <AlignCenterIcon className="size-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("justifyRight")}
            className="size-7 text-foreground"
            title="Align Right"
          >
            <AlignRightIcon className="size-3.5" />
          </Button>

          <span className="h-4 w-px bg-border/80 mx-1" />

          {/* Lists */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("insertUnorderedList")}
            className="size-7 text-foreground"
            title="Bulleted List"
          >
            <ListTreeIcon className="size-3.5" />
          </Button>

          {/* Link & Table */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("createLink", "https://example.com")}
            className="size-7 text-foreground"
            title="Insert Link"
          >
            <LinkIcon className="size-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleInsertTable}
            className="size-7 text-foreground"
            title="Insert Table"
          >
            <TableIcon className="size-3.5" />
          </Button>

          {/* Clear formatting */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => exec("removeFormat")}
            className="size-7 text-foreground"
            title="Clear Formatting"
          >
            <EraserIcon className="size-3.5" />
          </Button>
        </div>

        {/* Right: HTML Source toggle */}
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsHtmlMode(!isHtmlMode)}
            className={cn(
              "h-7 px-2 text-2xs font-mono gap-1 text-foreground",
              isHtmlMode && "bg-primary/10 text-primary font-bold",
            )}
            title="Toggle HTML code source mode"
          >
            <CodeIcon className="size-3" />
          </Button>
        </div>
      </div>

      {/* Editor Body */}
      {isHtmlMode ? (
        <HtmlSourceEditor
          value={value}
          onChange={onChange}
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          onInput={handleInput}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          data-placeholder={placeholder}
          className={cn(
            compact
              ? "min-h-16 max-h-24 p-2.5 text-xs text-foreground focus:outline-hidden overflow-y-auto"
              : "min-h-35 p-4 text-xs text-foreground focus:outline-hidden",
            "prose prose-sm dark:prose-invert max-w-none",
            "empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground/50 empty:before:pointer-events-none",
            // Shopify's subtle dashed focus outline
            isFocused &&
              "outline-1 outline-dashed outline-primary/40 -outline-offset-1",
          )}
        />
      )}
    </div>
  );
}
