"use client";

import * as React from "react";
import {
  canRedoSql,
  canUndoSql,
  createSqlHistory,
  INITIAL_SQL_STATUS_STATE,
  pushSqlDiscrete,
  pushSqlEdit,
  redoSqlHistory,
  type ReportingSchemaPayload,
  runTier1Lint,
  type SqlCostClass,
  type SqlDiagnostic,
  type SqlHistoryState,
  sqlStatusReducer,
  undoSqlHistory,
} from "@indisoftpro/services/reports/sql-engine";
import type {
  SavedReportRow,
  StudioQueryResult,
} from "@indisoftpro/services/reports/studio-types";
import { Button } from "@indisoftpro/ui/components/ui/button";
import type { CodeEditorHandle } from "@indisoftpro/ui/components/ui/code-editor";
import { ColumnsIcon } from "@indisoftpro/ui/components/ui/icons";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  refineReportSqlAction,
  saveStudioReportAction,
  validateReportSqlAction,
} from "@/app/(shell)/reports/studio/actions";
import type { SqlDiffProposal } from "./indi-refiner-bar";
import { SchemaExplorerPanel } from "./schema-explorer-panel";
import { SqlEditorCard } from "./sql-editor-card";
import { SqlResultsPanel } from "./sql-results-panel";
import { SaveSqlReportDialog, UnsavedDraftBar } from "./unsaved-draft-bar";

const AUTO_PREVIEW_STORAGE_KEY = "indisoftpro:rs:autopreview";

export interface SqlStudioWorkbenchProps {
  companyId: string;
  canEdit: boolean;
  initialSchema: ReportingSchemaPayload;
  starterExamples: Array<{ id: string; title: string; sql: string }>;
  initialSql: string;
  activeReport: SavedReportRow | null;
  onReportSaved: (row: SavedReportRow) => void;
}

export function SqlStudioWorkbench({
  companyId,
  canEdit,
  initialSchema,
  starterExamples,
  initialSql,
  activeReport,
  onReportSaved,
}: SqlStudioWorkbenchProps) {
  const editorRef = React.useRef<CodeEditorHandle | null>(null);
  const [schema] = React.useState<ReportingSchemaPayload>(initialSchema);

  const [history, setHistory] = React.useState<SqlHistoryState>(() =>
    createSqlHistory(initialSql),
  );
  const currentEntry = history.entries[history.index];
  const sqlText = currentEntry?.value ?? initialSql;

  const [baselineSql, setBaselineSql] = React.useState(initialSql);
  const [statusState, dispatchStatus] = React.useReducer(
    sqlStatusReducer,
    INITIAL_SQL_STATUS_STATE,
  );
  const [tier1Diags, setTier1Diags] = React.useState<SqlDiagnostic[]>(() =>
    runTier1Lint(initialSql, initialSchema.views),
  );
  const [tier2Diags, setTier2Diags] = React.useState<SqlDiagnostic[]>([]);
  const [costClass, setCostClass] = React.useState<SqlCostClass | null>(null);

  const [running, setRunning] = React.useState(false);
  const [isPreview, setIsPreview] = React.useState(false);
  const [result, setResult] = React.useState<StudioQueryResult | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);
  const activeRunRef = React.useRef<{
    controller: AbortController;
    requestId: string;
  } | null>(null);

  const [autoPreview, setAutoPreview] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(AUTO_PREVIEW_STORAGE_KEY) === "1";
  });

  const [schemaOpen, setSchemaOpen] = React.useState(true);

  // Indi refiner state
  const [refining, setRefining] = React.useState(false);
  const [proposal, setProposal] = React.useState<SqlDiffProposal | null>(null);
  const [lastRefineReq, setLastRefineReq] = React.useState<{
    instruction: string;
    mode: "refine" | "write" | "explain" | "fix";
  } | null>(null);
  const [refineHistory, setRefineHistory] = React.useState<string[]>([]);

  // Draft restore & Save dialog
  const draftKey = `indisoftpro:rs:draft:${companyId}:${activeReport?.id ?? "new"}`;
  const [draftPendingRestore, setDraftPendingRestore] = React.useState<
    string | null
  >(null);

  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saveName, setSaveName] = React.useState(activeReport?.name ?? "");
  const [saveDesc, setSaveDesc] = React.useState(
    activeReport?.description ?? "",
  );
  const [saveShared, setSaveShared] = React.useState(
    activeReport?.isShared ?? true,
  );
  const [addToHome, setAddToHome] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Sync when switching saved report
  const prevReportIdRef = React.useRef<string | null>(activeReport?.id ?? null);
  React.useEffect(() => {
    const nextId = activeReport?.id ?? null;
    if (nextId !== prevReportIdRef.current) {
      prevReportIdRef.current = nextId;
      const nextSql = activeReport?.sqlQuery ?? initialSql;
      setHistory(createSqlHistory(nextSql));
      setBaselineSql(nextSql);
      setSaveName(activeReport?.name ?? "");
      setSaveDesc(activeReport?.description ?? "");
      setSaveShared(activeReport?.isShared ?? true);
      setProposal(null);
      setRunError(null);
    }
  }, [activeReport, initialSql]);

  // Check localStorage draft on mount / report switch
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const savedDraft = window.localStorage.getItem(draftKey);
    if (savedDraft && savedDraft.trim() && savedDraft !== baselineSql) {
      setDraftPendingRestore(savedDraft);
    } else {
      setDraftPendingRestore(null);
    }
  }, [baselineSql, draftKey]);

  // Persist dirty draft debounced
  const isDirty = sqlText !== baselineSql;
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const t = window.setTimeout(() => {
      if (sqlText !== baselineSql && sqlText.trim()) {
        window.localStorage.setItem(draftKey, sqlText);
      } else {
        window.localStorage.removeItem(draftKey);
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [baselineSql, draftKey, sqlText]);

  const handleAutoPreviewChange = React.useCallback((next: boolean) => {
    setAutoPreview(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(AUTO_PREVIEW_STORAGE_KEY, next ? "1" : "0");
    }
  }, []);

  // Merged diagnostics (deduped by message/offset)
  const diagnostics = React.useMemo<SqlDiagnostic[]>(() => {
    const map = new Map<string, SqlDiagnostic>();
    for (const d of tier2Diags) {
      map.set(`${d.from}:${d.code}:${d.message}`, d);
    }
    for (const d of tier1Diags) {
      const k = `${d.from}:${d.code}:${d.message}`;
      if (!map.has(k)) map.set(k, d);
    }
    return Array.from(map.values()).sort((a, b) => a.from - b.from);
  }, [tier1Diags, tier2Diags]);

  // Tier 1 immediate + Tier 2 debounced validation
  React.useEffect(() => {
    const t1 = runTier1Lint(sqlText, schema.views);
    setTier1Diags(t1);
    dispatchStatus({ type: "INPUT_CHANGED" });

    if (!sqlText.trim()) {
      setTier2Diags([]);
      setCostClass(null);
      dispatchStatus({
        type: "VALIDATION_COMPLETED",
        requestId: statusState.latestRequestId + 1,
        status: "error",
        diagnostics: t1,
        costClass: null,
        effectiveLimit: schema.limits.maxRows,
        referencedViews: [],
        normalizedSql: "",
      });
      return;
    }

    const reqId = statusState.latestRequestId + 1;
    const timer = window.setTimeout(async () => {
      dispatchStatus({ type: "VALIDATION_STARTED", requestId: reqId });
      const res = await validateReportSqlAction({ sql: sqlText });
      if (!res.ok) {
        dispatchStatus({
          type: "VALIDATION_COMPLETED",
          requestId: reqId,
          status: "error",
          diagnostics: t1,
          costClass: null,
          effectiveLimit: schema.limits.maxRows,
          referencedViews: [],
          normalizedSql: sqlText,
        });
        return;
      }
      setTier2Diags(res.data.diagnostics);
      setCostClass(res.data.costClass);
      dispatchStatus({
        type: "VALIDATION_COMPLETED",
        requestId: reqId,
        status: res.data.status,
        diagnostics: res.data.diagnostics,
        costClass: res.data.costClass,
        effectiveLimit: res.data.effectiveLimit,
        referencedViews: res.data.referencedViews,
        normalizedSql: res.data.normalizedSql,
        blockedReason: res.data.blockedReason,
      });
    }, 380);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sqlText, schema.views]);

  const executeQuery = React.useCallback(
    async (mode: "run" | "preview") => {
      if (!sqlText.trim()) return;
      if (activeRunRef.current) {
        activeRunRef.current.controller.abort();
      }
      const controller = new AbortController();
      const requestId = crypto.randomUUID();
      activeRunRef.current = { controller, requestId };

      setRunning(true);
      setRunError(null);
      try {
        const resp = await fetch("/api/reports/studio/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sqlText,
            mode,
            limit: schema.limits.maxRows,
            requestId,
          }),
          signal: controller.signal,
        });
        const json = (await resp.json()) as {
          ok: boolean;
          data?: StudioQueryResult;
          error?: string;
        };
        if (!resp.ok || !json.ok || !json.data) {
          setRunError(json.error ?? "SQL execution failed.");
          return;
        }
        setResult(json.data);
        setIsPreview(mode === "preview");
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          setRunError("Query cancelled.");
        } else {
          setRunError(
            err instanceof Error ? err.message : "SQL execution failed.",
          );
        }
      } finally {
        if (activeRunRef.current?.requestId === requestId) {
          activeRunRef.current = null;
        }
        setRunning(false);
      }
    },
    [schema.limits.maxRows, sqlText],
  );

  const handleCancelRun = React.useCallback(async () => {
    const active = activeRunRef.current;
    if (!active) return;
    active.controller.abort();
    await fetch(
      `/api/reports/studio/run?requestId=${encodeURIComponent(active.requestId)}`,
      { method: "DELETE" },
    ).catch(() => undefined);
  }, []);

  // Auto-preview ~800ms after valid Light/Moderate query
  React.useEffect(() => {
    if (!autoPreview) return;
    if (statusState.status !== "valid") return;
    if (costClass === "Heavy") return;
    const timer = window.setTimeout(() => {
      void executeQuery("preview");
    }, 800);
    return () => window.clearTimeout(timer);
  }, [autoPreview, costClass, executeQuery, sqlText, statusState.status]);

  const handleSqlChange = React.useCallback(
    (nextSql: string, selectionStart?: number, isDiscrete = false) => {
      const sel = selectionStart ?? nextSql.length;
      setHistory((prev) =>
        isDiscrete
          ? pushSqlDiscrete(prev, nextSql, sel, sel)
          : pushSqlEdit(prev, nextSql, sel, sel),
      );
    },
    [],
  );

  const handleUndo = React.useCallback(() => {
    setHistory((prev) => {
      const { state, entry } = undoSqlHistory(prev);
      if (entry) {
        window.requestAnimationFrame(() => {
          editorRef.current?.setSelection(
            entry.selectionStart,
            entry.selectionEnd,
          );
        });
      }
      return state;
    });
  }, []);

  const handleRedo = React.useCallback(() => {
    setHistory((prev) => {
      const { state, entry } = redoSqlHistory(prev);
      if (entry) {
        window.requestAnimationFrame(() => {
          editorRef.current?.setSelection(
            entry.selectionStart,
            entry.selectionEnd,
          );
        });
      }
      return state;
    });
  }, []);

  const handleInsertText = React.useCallback((snippet: string) => {
    editorRef.current?.insertText(snippet);
    editorRef.current?.focus();
  }, []);

  const handleSelectStarter = React.useCallback(
    (starterSql: string) => {
      handleSqlChange(starterSql, starterSql.length, true);
      setProposal(null);
      setRunError(null);
    },
    [handleSqlChange],
  );

  const handleRefineSubmit = React.useCallback(
    async (
      instruction: string,
      mode: "refine" | "write" | "explain" | "fix" = "refine",
    ) => {
      setRefining(true);
      setLastRefineReq({ instruction, mode });
      setRefineHistory((prev) =>
        [instruction, ...prev.filter((x) => x !== instruction)].slice(0, 5),
      );
      try {
        const res = await refineReportSqlAction({
          sql: sqlText,
          instruction,
          mode,
          diagnostics,
          history: refineHistory.map((h) => ({ instruction: h })),
        });
        if (!res.ok) {
          toastManager.add({
            title: "Indi SQL assistant",
            description: res.error,
            type: "error",
          });
          return;
        }
        if (!res.data.ok) {
          toastManager.add({
            title: res.data.blockedBySecurityGate
              ? "Blocked by security gate"
              : "Could not refine query",
            description: res.data.error ?? "Try rephrasing your instruction.",
            type: "warning",
          });
          return;
        }
        setProposal({
          mode: res.data.mode,
          originalSql: sqlText,
          proposedSql: res.data.proposedSql,
          explanation: res.data.explanation,
          attempts: res.data.attempts,
        });
      } finally {
        setRefining(false);
      }
    },
    [diagnostics, refineHistory, sqlText],
  );

  const handleAcceptProposal = React.useCallback(() => {
    if (!proposal?.proposedSql) return;
    handleSqlChange(proposal.proposedSql, proposal.proposedSql.length, true);
    setProposal(null);
    toastManager.add({
      title: "Query updated",
      description: "Indi's suggestion was applied (Ctrl+Z to undo).",
      type: "success",
    });
  }, [handleSqlChange, proposal]);

  const handleConfirmSave = React.useCallback(async () => {
    if (!saveName.trim()) return;
    setSaving(true);
    try {
      const res = await saveStudioReportAction({
        name: saveName.trim(),
        description: saveDesc.trim() || null,
        mode: "sql",
        sqlQuery: sqlText,
        isShared: saveShared,
        specJson: addToHome ? { pinnedToHome: true } : {},
      });
      if (!res.ok) {
        toastManager.add({
          title: "Save failed",
          description: res.error,
          type: "error",
        });
        return;
      }
      setBaselineSql(sqlText);
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(draftKey);
      }
      setSaveOpen(false);
      onReportSaved(res.data);
      toastManager.add({
        title: "Report saved",
        description: addToHome
          ? `"${res.data.name}" saved and marked for Home.`
          : `"${res.data.name}" saved to Report Studio.`,
        type: "success",
      });
    } finally {
      setSaving(false);
    }
  }, [
    addToHome,
    draftKey,
    onReportSaved,
    saveDesc,
    saveName,
    saveShared,
    sqlText,
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          RLS tenant-isolated via <code className="tabular-nums">app</code> role
          · {schema.limits.timeoutMs / 1000}s timeout · max{" "}
          {schema.limits.maxRows} rows
        </span>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="toggle-schema-explorer"
          onClick={() => setSchemaOpen((prev) => !prev)}
        >
          <ColumnsIcon className="size-3.5" aria-hidden="true" />
          {schemaOpen ? "Hide schema" : "Show schema"}
        </Button>
      </div>

      <UnsavedDraftBar
        isDirty={isDirty}
        canEdit={canEdit}
        onDiscard={() => {
          handleSqlChange(baselineSql, baselineSql.length, true);
          if (typeof window !== "undefined") {
            window.localStorage.removeItem(draftKey);
          }
        }}
        onOpenSave={() => setSaveOpen(true)}
        draftPendingRestore={draftPendingRestore}
        onRestoreDraft={() => {
          if (draftPendingRestore) {
            handleSqlChange(
              draftPendingRestore,
              draftPendingRestore.length,
              true,
            );
            setDraftPendingRestore(null);
          }
        }}
        onDismissDraft={() => {
          setDraftPendingRestore(null);
          if (typeof window !== "undefined") {
            window.localStorage.removeItem(draftKey);
          }
        }}
      />

      <div
        className={
          schemaOpen
            ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]"
            : "flex flex-col gap-4"
        }
      >
        <div className="flex min-w-0 flex-col gap-4">
          <SqlEditorCard
            editorRef={editorRef}
            sqlText={sqlText}
            onSqlChange={handleSqlChange}
            status={statusState.status}
            diagnostics={diagnostics}
            costClass={costClass}
            schema={schema}
            canUndo={canUndoSql(history)}
            canRedo={canRedoSql(history)}
            onUndo={handleUndo}
            onRedo={handleRedo}
            running={running}
            onRun={() => void executeQuery("run")}
            onCancelRun={() => void handleCancelRun()}
            canEdit={canEdit}
            refining={refining}
            proposal={proposal}
            refineHistory={refineHistory}
            onRefineSubmit={(inst, mode) => void handleRefineSubmit(inst, mode)}
            onAcceptProposal={handleAcceptProposal}
            onRejectProposal={() => setProposal(null)}
            onRetryProposal={() => {
              if (lastRefineReq) {
                void handleRefineSubmit(
                  lastRefineReq.instruction,
                  lastRefineReq.mode,
                );
              }
            }}
            onClearRefineHistory={() => setRefineHistory([])}
            starterExamples={starterExamples}
            onSelectStarter={handleSelectStarter}
          />

          <SqlResultsPanel
            result={result}
            isPreview={isPreview}
            loading={running}
            errorMsg={runError}
            autoPreview={autoPreview}
            onAutoPreviewChange={handleAutoPreviewChange}
            onRetry={() => void executeQuery("run")}
            onLoadStarter={() => {
              if (starterExamples[0]) {
                handleSelectStarter(starterExamples[0].sql);
              }
            }}
          />
        </div>

        {schemaOpen && (
          <SchemaExplorerPanel
            schema={schema}
            starterExamples={starterExamples}
            onInsertText={handleInsertText}
            onSelectStarter={handleSelectStarter}
          />
        )}
      </div>

      <SaveSqlReportDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        name={saveName}
        onNameChange={setSaveName}
        description={saveDesc}
        onDescriptionChange={setSaveDesc}
        isShared={saveShared}
        onIsSharedChange={setSaveShared}
        addToHome={addToHome}
        onAddToHomeChange={setAddToHome}
        saving={saving}
        onConfirm={() => void handleConfirmSave()}
      />
    </div>
  );
}
