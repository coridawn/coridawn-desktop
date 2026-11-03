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
import { cn } from "@indisoftpro/ui/lib/utils";

const CodeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
);
const AlignLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <line x1="21" y1="6" x2="3" y2="6" /><line x1="15" y1="12" x2="3" y2="12" /><line x1="17" y1="18" x2="3" y2="18" />
  </svg>
);
const AlignCenterIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <line x1="21" y1="6" x2="3" y2="6" /><line x1="19" y1="12" x2="5" y2="12" /><line x1="21" y1="18" x2="3" y2="18" />
  </svg>
);
const AlignRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <line x1="21" y1="6" x2="3" y2="6" /><line x1="21" y1="12" x2="9" y2="12" /><line x1="21" y1="18" x2="7" y2="18" />
  </svg>
);
const EraserIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
    <path d="M22 21H7" /><path d="m5 11 9 9" />
  </svg>
);

interface RichDescriptionEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export function RichDescriptionEditor({
  value,
  onChange,
  placeholder = "Add an item description...",
  className,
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
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border/80 bg-surface-secondary/40 px-2 py-1.5 text-xs text-foreground">
        {/* Left Toolbar Items */}
        <div className="flex flex-wrap items-center gap-0.5">
          {/* Format style dropdown */}
          <div className="relative inline-flex items-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = formatBlock === "Paragraph" ? "Heading 2" : "Paragraph";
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
            <span>&lt;&gt;</span>
          </Button>
        </div>
      </div>

      {/* Editor Body */}
      {isHtmlMode ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type or paste HTML description..."
          className="w-full min-h-[140px] p-4 text-xs font-mono bg-muted/20 text-foreground resize-y focus:outline-hidden"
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
            "min-h-[140px] p-4 text-xs text-foreground focus:outline-hidden",
            "prose prose-sm dark:prose-invert max-w-none",
            "empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground/50 empty:before:pointer-events-none",
            // Shopify's subtle dashed focus outline
            isFocused && "outline-1 outline-dashed outline-primary/40 -outline-offset-1",
          )}
        />
      )}
    </div>
  );
}
