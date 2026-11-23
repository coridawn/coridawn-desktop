"use client";

import * as React from "react";
import type {
  ReportingSchemaPayload,
  SqlCompletionItem,
  SqlCostClass,
  SqlDiagnostic,
} from "@indisoftpro/services/reports/sql-engine";
import {
  formatReportSql,
  getSqlCompletions,
  toCodeHighlightSegments,
} from "@indisoftpro/services/reports/sql-engine";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CodeEditor,
  CodeEditorContent,
  type CodeCaretRect,
  type CodeDecoration,
  type CodeEditorHandle,
} from "@indisoftpro/ui/components/ui/code-editor";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Frame,
  FrameHeader,
  FramePanel,
} from "@indisoftpro/ui/components/ui/frame";
import { HighlightMatch } from "@indisoftpro/ui/components/ui/highlight-match";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  HelpCircleIcon,
  KeyboardIcon,
  LoaderIcon,
  RedoIcon,
  SlidersIcon,
  TerminalIcon,
  UndoIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { cn } from "@indisoftpro/ui/lib/utils";
import { IndiRefinerBar, type SqlDiffProposal } from "./indi-refiner-bar";

export type EditorValidationStatus =
  "idle" | "valid" | "warning" | "error" | "blocked" | "editing" | "checking";

export interface SqlEditorCardProps {
  editorRef: React.RefObject<CodeEditorHandle | null>;
  sqlText: string;
  onSqlChange: (
    nextSql: string,
    selectionStart?: number,
    isDiscrete?: boolean,
  ) => void;
  onCursorChange?: (offset: number) => void;
  status: EditorValidationStatus;
  diagnostics: SqlDiagnostic[];
  costClass: SqlCostClass | null;
  schema: ReportingSchemaPayload;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  running: boolean;
  onRun: () => void;
  onCancelRun: () => void;
  canEdit: boolean;
  refining: boolean;
  proposal: SqlDiffProposal | null;
  refineHistory: string[];
  onRefineSubmit: (
    instruction: string,
    mode?: "refine" | "write" | "explain" | "fix",
  ) => void;
  onAcceptProposal: () => void;
  onRejectProposal: () => void;
  onRetryProposal: () => void;
  onClearRefineHistory: () => void;
  starterExamples: Array<{ id: string; title: string; sql: string }>;
  onSelectStarter: (sql: string) => void;
}

const KEYBOARD_SHORTCUTS = [
  { keys: "Ctrl / ⌘ + Enter", desc: "Run guarded SQL query" },
  { keys: "Ctrl / ⌘ + I", desc: "Focus Indi SQL refiner" },
  { keys: "Ctrl / ⌘ + Shift + F", desc: "Format SQL query" },
  { keys: "Ctrl / ⌘ + Z", desc: "Undo edit" },
  { keys: "Ctrl / ⌘ + Shift + Z", desc: "Redo edit" },
  { keys: "Ctrl + Space", desc: "Open SQL autocomplete" },
  { keys: "Tab", desc: "Accept ghost suggestion or completion" },
  { keys: "Esc", desc: "Dismiss autocomplete popover" },
];

export function SqlEditorCard({
  editorRef,
  sqlText,
  onSqlChange,
  onCursorChange,
  status,
  diagnostics,
  costClass,
  schema,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  running,
  onRun,
  onCancelRun,
  canEdit,
  refining,
  proposal,
  refineHistory,
  onRefineSubmit,
  onAcceptProposal,
  onRejectProposal,
  onRetryProposal,
  onClearRefineHistory,
  starterExamples,
  onSelectStarter,
}: SqlEditorCardProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [diagPopoverOpen, setDiagPopoverOpen] = React.useState(false);
  const [caretOffset, setCaretOffset] = React.useState(0);
  const [completionsOpen, setCompletionsOpen] = React.useState(false);
  const [activeCompletionIdx, setActiveCompletionIdx] = React.useState(0);
  const [caretRect, setCaretRect] = React.useState<CodeCaretRect | null>(null);
  const refineInputRef = React.useRef<HTMLInputElement | null>(null);

  const tokenizeForEditor = React.useCallback(
    (code: string) => toCodeHighlightSegments(code),
    [],
  );

  const decorations = React.useMemo<CodeDecoration[]>(
    () =>
      diagnostics.map((d) => ({
        from: d.from,
        to: d.to,
        severity: d.severity,
        title: d.message,
      })),
    [diagnostics],
  );

  const completionResult = React.useMemo(
    () =>
      getSqlCompletions({
        sql: sqlText,
        caret: caretOffset,
        viewsCatalog: schema.views,
      }),
    [sqlText, caretOffset, schema.views],
  );

  const visibleCompletions = React.useMemo(
    () => completionResult.items.slice(0, 8),
    [completionResult.items],
  );

  const applyCompletion = React.useCallback(
    (item: SqlCompletionItem) => {
      const { replaceFrom, replaceTo } = completionResult;
      const next =
        sqlText.slice(0, replaceFrom) +
        item.insertText +
        sqlText.slice(replaceTo);
      const nextCaret = replaceFrom + item.insertText.length;
      onSqlChange(next, nextCaret, true);
      setCaretOffset(nextCaret);
      setCompletionsOpen(false);
      window.requestAnimationFrame(() => {
        editorRef.current?.setSelection(nextCaret, nextCaret);
        editorRef.current?.focus();
      });
    },
    [completionResult, editorRef, onSqlChange, sqlText],
  );

  const applyQuickFix = React.useCallback(
    (diag: SqlDiagnostic) => {
      if (!diag.quickFix) return;
      const { from, to, replacement } = diag.quickFix;
      const next = sqlText.slice(0, from) + replacement + sqlText.slice(to);
      const nextCaret = from + replacement.length;
      onSqlChange(next, nextCaret, true);
      setCaretOffset(nextCaret);
      window.requestAnimationFrame(() => {
        editorRef.current?.setSelection(nextCaret, nextCaret);
        editorRef.current?.focus();
      });
    },
    [editorRef, onSqlChange, sqlText],
  );

  const handleFormat = React.useCallback(() => {
    const formatted = formatReportSql(sqlText);
    if (formatted !== sqlText) {
      onSqlChange(formatted, formatted.length, true);
    }
  }, [onSqlChange, sqlText]);

  const handleSelectDiagnostic = React.useCallback(
    (diag: SqlDiagnostic) => {
      setDiagPopoverOpen(false);
      editorRef.current?.setSelection(diag.from, diag.to);
      editorRef.current?.focus();
    },
    [editorRef],
  );

  const handleEditorChange = React.useCallback(
    (nextValue: string, selectionStart: number) => {
      setCaretOffset(selectionStart);
      onCursorChange?.(selectionStart);
      onSqlChange(nextValue, selectionStart, false);

      const nextCompletions = getSqlCompletions({
        sql: nextValue,
        caret: selectionStart,
        viewsCatalog: schema.views,
      });
      if (
        nextCompletions.items.length > 0 &&
        (nextCompletions.typedPrefix.length > 0 ||
          nextCompletions.positionClass === "alias_dot" ||
          nextCompletions.positionClass === "from")
      ) {
        setCompletionsOpen(true);
        setActiveCompletionIdx(0);
        window.requestAnimationFrame(() => {
          setCaretRect(editorRef.current?.getCaretRect() ?? null);
        });
      } else {
        setCompletionsOpen(false);
      }
    },
    [editorRef, onCursorChange, onSqlChange, schema.views],
  );

  const handleEditorKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key === "Enter") {
        e.preventDefault();
        if (!running && sqlText.trim()) onRun();
        return;
      }

      if (mod && e.key.toLowerCase() === "i") {
        e.preventDefault();
        refineInputRef.current?.focus();
        return;
      }

      if (mod && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        handleFormat();
        return;
      }

      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        if (canUndo) onUndo();
        return;
      }

      if (
        (mod && e.shiftKey && e.key.toLowerCase() === "z") ||
        (mod && e.key.toLowerCase() === "y")
      ) {
        e.preventDefault();
        if (canRedo) onRedo();
        return;
      }

      if (e.ctrlKey && e.code === "Space") {
        e.preventDefault();
        setCaretRect(editorRef.current?.getCaretRect() ?? null);
        setCompletionsOpen(visibleCompletions.length > 0);
        setActiveCompletionIdx(0);
        return;
      }

      if (completionsOpen && visibleCompletions.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setActiveCompletionIdx(
            (prev) => (prev + 1) % visibleCompletions.length,
          );
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setActiveCompletionIdx(
            (prev) =>
              (prev - 1 + visibleCompletions.length) %
              visibleCompletions.length,
          );
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          const chosen = visibleCompletions[activeCompletionIdx];
          if (chosen) applyCompletion(chosen);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setCompletionsOpen(false);
          return;
        }
      } else if (e.key === "Tab" && completionResult.ghostText) {
        e.preventDefault();
        const next =
          sqlText.slice(0, caretOffset) +
          completionResult.ghostText +
          sqlText.slice(caretOffset);
        const nextCaret = caretOffset + completionResult.ghostText.length;
        onSqlChange(next, nextCaret, true);
        setCaretOffset(nextCaret);
        window.requestAnimationFrame(() => {
          editorRef.current?.setSelection(nextCaret, nextCaret);
        });
      }
    },
    [
      activeCompletionIdx,
      applyCompletion,
      canRedo,
      canUndo,
      caretOffset,
      completionResult.ghostText,
      completionsOpen,
      editorRef,
      handleFormat,
      onRedo,
      onRun,
      onSqlChange,
      onUndo,
      running,
      sqlText,
      visibleCompletions,
    ],
  );

  const primaryDiag =
    diagnostics.find((d) => d.severity === "error") ?? diagnostics[0] ?? null;
  const extraCount = Math.max(0, diagnostics.length - 1);

  const statusDotClass =
    status === "valid"
      ? "bg-success"
      : status === "warning"
        ? "bg-warning"
        : status === "error" || status === "blocked"
          ? "bg-destructive"
          : status === "checking"
            ? "bg-muted-foreground animate-pulse"
            : "bg-muted-foreground";

  const statusText =
    status === "valid"
      ? "Valid query"
      : status === "editing" || status === "idle"
        ? "Editing query..."
        : status === "checking"
          ? "Checking query..."
          : status === "blocked"
            ? "Plan upgrade required"
            : (primaryDiag?.message ?? "Query needs attention");

  const costBadgeVariant =
    costClass === "Light"
      ? "success-light"
      : costClass === "Moderate"
        ? "warning-light"
        : "destructive-light";

  return (
    <Frame data-testid="sql-editor-card">
      <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className={cn("size-2 shrink-0 rounded-full", statusDotClass)}
          />

          <div
            data-testid="sql-status-label"
            className="flex min-w-0 flex-wrap items-center gap-1 text-xs font-medium text-foreground"
          >
            {primaryDiag?.quickFix ? (
              <>
                <span>Line {primaryDiag.line}: Try</span>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  data-testid="sql-quickfix-btn"
                  onClick={() => applyQuickFix(primaryDiag)}
                  className="h-auto p-0 text-xs font-semibold text-primary"
                >
                  {primaryDiag.quickFix.label}?
                </Button>
              </>
            ) : (
              <span className="truncate">{statusText}</span>
            )}
          </div>

          {extraCount > 0 && (
            <Popover open={diagPopoverOpen} onOpenChange={setDiagPopoverOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-testid="sql-more-diags-btn"
                  />
                }
              >
                +{extraCount} more
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">
                    Query diagnostics ({diagnostics.length})
                  </span>
                  {diagnostics.map((d) => (
                    <Button
                      key={d.id}
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => handleSelectDiagnostic(d)}
                      className="h-auto justify-start whitespace-normal py-1.5 text-left text-xs"
                    >
                      <span
                        className={cn(
                          "mr-1.5 inline-block size-1.5 shrink-0 rounded-full",
                          d.severity === "error"
                            ? "bg-destructive"
                            : d.severity === "warning"
                              ? "bg-warning"
                              : "bg-primary",
                        )}
                      />
                      <span>{d.message}</span>
                    </Button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          )}

          {primaryDiag && primaryDiag.severity === "error" && canEdit && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="sql-fix-with-indi"
              disabled={refining}
              onClick={() =>
                onRefineSubmit(
                  `Fix this SQL error: ${primaryDiag.message}`,
                  "fix",
                )
              }
            >
              Fix with Indi
            </Button>
          )}

          {costClass && status !== "error" && (
            <Badge variant={costBadgeVariant} data-testid="sql-cost-badge">
              {costClass} · max {schema.limits.maxRows} rows
            </Badge>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
          >
            <KeyboardIcon className="size-3.5" aria-hidden="true" />
          </Button>

          <Popover open={helpOpen} onOpenChange={setHelpOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label="SQL editor help and limits"
                  data-testid="sql-help-btn"
                />
              }
            >
              <HelpCircleIcon className="size-3.5" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <div className="flex flex-col gap-2.5 text-xs">
                <div>
                  <div className="font-semibold">Guarded SQL limits</div>
                  <p className="text-muted-foreground">
                    Read-only SELECT/CTE · max {schema.limits.maxRows} rows ·{" "}
                    {schema.limits.timeoutMs / 1000}s timeout · max{" "}
                    {schema.limits.maxQueryLength.toLocaleString()} chars
                  </p>
                </div>
                <div>
                  <div className="mb-1 font-semibold">Starter examples</div>
                  <div className="flex flex-col gap-1">
                    {starterExamples.slice(0, 6).map((ex) => (
                      <Button
                        key={ex.id}
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onSelectStarter(ex.sql);
                          setHelpOpen(false);
                        }}
                        className="justify-between"
                      >
                        <span className="truncate">{ex.title}</span>
                        <CopyIcon
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Format SQL"
            onClick={handleFormat}
            disabled={!sqlText.trim()}
          >
            <SlidersIcon className="size-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Undo"
            data-testid="sql-undo-btn"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <UndoIcon className="size-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label="Redo"
            data-testid="sql-redo-btn"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <RedoIcon className="size-3.5" aria-hidden="true" />
          </Button>

          {running ? (
            <Button
              type="button"
              size="sm"
              variant="primary" tone="critical"
              data-testid="sql-cancel-run"
              onClick={onCancelRun}
            >
              <LoaderIcon
                className="size-3.5 animate-spin"
                aria-hidden="true"
              />
              Cancel
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="primary"
              data-testid="studio-sql-run"
              disabled={!sqlText.trim() || status === "blocked"}
              onClick={onRun}
            >
              <TerminalIcon className="size-3.5" aria-hidden="true" />
              Run
            </Button>
          )}

          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label={collapsed ? "Expand editor" : "Collapse editor"}
            data-testid="sql-collapse-btn"
            onClick={() => setCollapsed((prev) => !prev)}
          >
            {collapsed ? (
              <ChevronDownIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronUpIcon className="size-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </FrameHeader>

      {!collapsed && (
        <FramePanel className="relative flex flex-col gap-0 p-0">
          <div className="relative">
            <CodeEditor className="rounded-none border-0">
              <CodeEditorContent
                ref={editorRef}
                value={sqlText}
                onValueChange={(nextValue, meta) =>
                  handleEditorChange(nextValue, meta?.start ?? nextValue.length)
                }
                onKeyDown={handleEditorKeyDown}
                onCaretChange={(offset) => {
                  setCaretOffset(offset);
                  onCursorChange?.(offset);
                }}
                onBlur={() => {
                  window.setTimeout(() => setCompletionsOpen(false), 150);
                }}
                tokenize={tokenizeForEditor}
                decorations={decorations}
                activeLine={true}
                ghostText={completionResult.ghostText}
                ghostAtIndex={caretOffset}
                placeholder="SELECT party_name, SUM(total_amount) AS sales_total FROM reporting.rpt_invoices GROUP BY party_name ORDER BY sales_total DESC LIMIT 20"
                data-testid="studio-sql-editor"
                minHeightClass="min-h-40"
                ariaProps={{
                  role: "combobox",
                  "aria-label": "SQL query editor",
                  "aria-autocomplete": "list",
                  "aria-expanded":
                    completionsOpen && visibleCompletions.length > 0,
                  "aria-controls": "sql-autocomplete-listbox",
                  "aria-activedescendant":
                    completionsOpen && visibleCompletions[activeCompletionIdx]
                      ? `sql-opt-${visibleCompletions[activeCompletionIdx]!.id}`
                      : undefined,
                }}
              />
            </CodeEditor>

            {completionsOpen && visibleCompletions.length > 0 && caretRect && (
              <div
                id="sql-autocomplete-listbox"
                role="listbox"
                aria-label="SQL suggestions"
                data-testid="sql-autocomplete-popover"
                style={{
                  top: `${caretRect.top + caretRect.lineHeight + 6}px`,
                  left: `${Math.min(caretRect.left, 360)}px`,
                }}
                className="absolute z-40 flex w-80 max-w-full flex-col gap-0.5 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
              >
                {visibleCompletions.map((item, idx) => {
                  const selected = idx === activeCompletionIdx;
                  return (
                    <Button
                      key={item.id}
                      id={`sql-opt-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      size="sm"
                      variant={selected ? "secondary" : "tertiary"}
                      data-testid={`sql-completion-${item.label}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyCompletion(item);
                      }}
                      className="h-auto w-full flex-col items-start gap-0.5 px-2 py-1.5 text-left"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="tabular-nums text-xs font-semibold">
                          <HighlightMatch
                            text={item.label}
                            query={completionResult.typedPrefix}
                          />
                        </span>
                        <Badge variant="outline">
                          {item.detail ?? item.kind}
                        </Badge>
                      </div>
                      <span className="line-clamp-1 text-xs text-muted-foreground">
                        {item.description}
                      </span>
                    </Button>
                  );
                })}
              </div>
            )}
          </div>

          <IndiRefinerBar
            inputRef={refineInputRef}
            disabled={!canEdit || status === "blocked"}
            loading={refining}
            proposal={proposal}
            history={refineHistory}
            onSubmit={onRefineSubmit}
            onAcceptProposal={onAcceptProposal}
            onRejectProposal={onRejectProposal}
            onRetryProposal={onRetryProposal}
            onClearHistory={onClearRefineHistory}
          />

          <div className="sr-only" aria-live="polite">
            {statusText}
          </div>
        </FramePanel>
      )}

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>SQL Editor Shortcuts</DialogTitle>
            <DialogDescription>
              Keyboard shortcuts for fast authoring, validation, and Indi AI
              refinement.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 py-2">
            {KEYBOARD_SHORTCUTS.map((sc) => (
              <div
                key={sc.keys}
                className="flex items-center justify-between gap-3 border-b border-border/50 pb-1.5 text-xs last:border-0"
              >
                <span className="text-muted-foreground">{sc.desc}</span>
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 tabular-nums text-xs">
                  {sc.keys}
                </kbd>
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setShortcutsOpen(false)}
            >
              <XIcon className="size-3.5" aria-hidden="true" />
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Frame>
  );
}
