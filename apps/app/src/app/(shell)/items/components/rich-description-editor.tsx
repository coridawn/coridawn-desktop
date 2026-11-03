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

  // Sync value into contentEditable when in rich mode
  React.useEffect(() => {
    if (editorRef.current && !isHtmlMode) {
      if (editorRef.current.innerHTML !== value) {
        editorRef.current.innerHTML = value || "";
      }
    }
  }, [value, isHtmlMode]);

  const exec = (command: string, arg: string | undefined = undefined) => {
    if (isHtmlMode) return;
    document.execCommand(command, false, arg);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const insertLink = () => {
    const url = window.prompt("Enter link URL:", "https://");
    if (url) {
      exec("createLink", url);
    }
  };

  const insertTable = () => {
    const tableHtml = `
      <table class="border-collapse border border-border w-full my-2 text-xs">
        <thead>
          <tr class="bg-surface-secondary">
            <th class="border border-border p-1.5 text-left">Header 1</th>
            <th class="border border-border p-1.5 text-left">Header 2</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="border border-border p-1.5">Value 1</td>
            <td class="border border-border p-1.5">Value 2</td>
          </tr>
        </tbody>
      </table>
    `;
    exec("insertHTML", tableHtml);
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card overflow-hidden shadow-2xs transition-all",
        isFocused && "border-dashed border-neutral-400 dark:border-neutral-500",
        className,
      )}
    >
      {/* Full Shopify-authentic Rich Text Toolbar */}
      <div className="flex flex-wrap items-center justify-between border-b border-border/80 px-2.5 py-1.5 bg-surface-secondary/40 text-text-secondary select-none">
        <div className="flex flex-wrap items-center gap-0.5">
          {/* Paragraph Style Dropdown */}
          <div className="relative inline-block mr-1">
            <select
              aria-label="Format style"
              disabled={isHtmlMode}
              value={formatBlock}
              onChange={(e) => {
                const val = e.target.value;
                setFormatBlock(val);
                if (val === "Paragraph") exec("formatBlock", "<p>");
                else if (val === "Heading 1") exec("formatBlock", "<h1>");
                else if (val === "Heading 2") exec("formatBlock", "<h2>");
                else if (val === "Heading 3") exec("formatBlock", "<h3>");
              }}
              className="h-7 text-xs font-medium bg-card border border-border rounded px-2 pr-6 appearance-none cursor-pointer focus:outline-none text-foreground"
            >
              <option value="Paragraph">Paragraph</option>
              <option value="Heading 1">Heading 1</option>
              <option value="Heading 2">Heading 2</option>
              <option value="Heading 3">Heading 3</option>
            </select>
            <ChevronDownIcon className="size-3 pointer-events-none absolute right-1.5 top-2 text-text-secondary" />
          </div>

          <span className="mx-1 h-3.5 w-px bg-border/80" />

          {/* Inline styles */}
          <button
            type="button"
            title="Bold (Ctrl+B)"
            disabled={isHtmlMode}
            onClick={() => exec("bold")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <BoldIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Italic (Ctrl+I)"
            disabled={isHtmlMode}
            onClick={() => exec("italic")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <ItalicIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Underline (Ctrl+U)"
            disabled={isHtmlMode}
            onClick={() => exec("underline")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <UnderlineIcon className="size-3.5" />
          </button>

          <span className="mx-1 h-3.5 w-px bg-border/80" />

          {/* Alignment */}
          <button
            type="button"
            title="Align left"
            disabled={isHtmlMode}
            onClick={() => exec("justifyLeft")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <AlignLeftIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Align center"
            disabled={isHtmlMode}
            onClick={() => exec("justifyCenter")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <AlignCenterIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Align right"
            disabled={isHtmlMode}
            onClick={() => exec("justifyRight")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <AlignRightIcon className="size-3.5" />
          </button>

          <span className="mx-1 h-3.5 w-px bg-border/80" />

          {/* Lists */}
          <button
            type="button"
            title="Bulleted list"
            disabled={isHtmlMode}
            onClick={() => exec("insertUnorderedList")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <ListTreeIcon className="size-3.5" />
          </button>

          {/* Link & Table */}
          <button
            type="button"
            title="Insert link"
            disabled={isHtmlMode}
            onClick={insertLink}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <LinkIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Insert table"
            disabled={isHtmlMode}
            onClick={insertTable}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <TableIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Clear formatting"
            disabled={isHtmlMode}
            onClick={() => exec("removeFormat")}
            className="flex size-7 items-center justify-center rounded hover:bg-card hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <EraserIcon className="size-3.5" />
          </button>
        </div>

        {/* HTML Source Toggle on far right */}
        <button
          type="button"
          title={isHtmlMode ? "Switch to Rich Editor" : "View HTML Source"}
          onClick={() => setIsHtmlMode(!isHtmlMode)}
          className={cn(
            "flex items-center gap-1 px-2 py-1 rounded text-2xs font-semibold cursor-pointer transition-colors",
            isHtmlMode
              ? "bg-primary text-primary-foreground"
              : "hover:bg-card text-text-secondary hover:text-foreground",
          )}
        >
          <CodeIcon className="size-3" />
          <span>{isHtmlMode ? "Rich" : "HTML"}</span>
        </button>
      </div>

      {/* Editable Area */}
      {isHtmlMode ? (
        <textarea
          aria-label="HTML description source"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={5}
          className="w-full p-3.5 text-xs font-mono bg-card text-foreground resize-none border-0 focus:outline-none"
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          role="textbox"
          aria-multiline="true"
          aria-label="Item description editor"
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            handleInput();
          }}
          onInput={handleInput}
          data-placeholder={placeholder}
          className={cn(
            "min-h-[120px] p-3.5 text-xs text-foreground focus:outline-none",
            "empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground/60 empty:before:pointer-events-none",
          )}
        />
      )}
    </div>
  );
}
