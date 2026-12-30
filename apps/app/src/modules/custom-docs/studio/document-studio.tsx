"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  compileAndVerifyBlueprint,
  type DocumentTypeBlueprint,
  type StudioEdge,
  type StudioFieldDef,
  type StudioNode,
  type SuggestedLedger,
} from "@coridawn/kernel/document-type-compiler";
import type { CustomDocumentTypeRecord } from "@coridawn/services/custom-document-types/schema";
import type { FlowAccount } from "@coridawn/services/transactions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { SparklesIcon, UndoIcon } from "@coridawn/ui/components/ui/icons";
import { useOptionalShell } from "@/components/shell/shell-context";
import { AccountingNodeBoard } from "./accounting-node-board";
import { FormGridBuilder } from "./form-grid-builder";
import { LivePreviewPane } from "./live-preview-pane";
import { StudioTopBar } from "./studio-top-bar";

interface HistoryState {
  past: DocumentTypeBlueprint[];
  present: DocumentTypeBlueprint;
  future: DocumentTypeBlueprint[];
}

export function DocumentStudio({
  initialBlueprint,
  editingId = null,
  accounts,
  costCentres,
  companyStateCode,
  autoFocusAi = false,
  sourceTemplateCode = null,
}: {
  initialBlueprint: DocumentTypeBlueprint;
  editingId?: string | null;
  accounts: FlowAccount[];
  costCentres: Array<{ id: string; name: string }>;
  companyStateCode?: string;
  autoFocusAi?: boolean;
  sourceTemplateCode?: string | null;
}) {
  const router = useRouter();
  const shell = useOptionalShell();
  const hrefFor = shell?.hrefFor ?? ((p: string) => p);
  const aiInputRef = React.useRef<HTMLInputElement | null>(null);

  const [history, setHistory] = React.useState<HistoryState>({
    past: [],
    present: initialBlueprint,
    future: [],
  });
  const blueprint = history.present;

  const [leftTab, setLeftTab] = React.useState<"form" | "logic">("form");
  const [mobilePane, setMobilePane] = React.useState<"builder" | "preview">(
    "builder",
  );
  const [selectedFieldId, setSelectedFieldId] = React.useState<string | null>(
    initialBlueprint.fields[0]?.id ?? null,
  );
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(
    null,
  );
  const [previewValues, setPreviewValues] = React.useState<
    Record<string, unknown>
  >(() => ({ ...(initialBlueprint.sampleValues ?? {}) }));
  const [splitPercent, setSplitPercent] = React.useState(55);
  const [saving, setSaving] = React.useState(false);

  const [aiPrompt, setAiPrompt] = React.useState("");
  const [aiRunning, setAiRunning] = React.useState(false);
  const [aiSummary, setAiSummary] = React.useState<string | null>(null);
  const [aiGenerated, setAiGenerated] = React.useState(false);
  const [suggestedLedgers, setSuggestedLedgers] = React.useState<
    SuggestedLedger[]
  >(initialBlueprint.suggestedNewLedgers ?? []);

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = React.useRef(false);

  React.useEffect(() => {
    if (autoFocusAi && aiInputRef.current) {
      aiInputRef.current.focus();
    }
  }, [autoFocusAi]);

  const commitBlueprint = React.useCallback((next: DocumentTypeBlueprint) => {
    setHistory((prev) => ({
      past: [...prev.past.slice(-29), prev.present],
      present: next,
      future: [],
    }));
  }, []);

  const handleUndo = React.useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1]!;
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, []);

  const handleRedo = React.useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0]!;
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
  }, []);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRedo, handleUndo]);

  const accountNamesById = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of accounts) map[a.id] = a.name;
    return map;
  }, [accounts]);

  const compiled = React.useMemo(
    () =>
      compileAndVerifyBlueprint(blueprint, {
        sampleValues: previewValues,
        companyStateCode,
        accountNamesById,
        verifyAllBranches: true,
      }),
    [accountNamesById, blueprint, companyStateCode, previewValues],
  );

  const handleSplitPointerMove = React.useCallback((e: PointerEvent) => {
    if (!draggingSplitRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.min(72, Math.max(36, pct)));
  }, []);

  const handleSplitPointerUp = React.useCallback(() => {
    draggingSplitRef.current = false;
  }, []);

  React.useEffect(() => {
    window.addEventListener("pointermove", handleSplitPointerMove);
    window.addEventListener("pointerup", handleSplitPointerUp);
    return () => {
      window.removeEventListener("pointermove", handleSplitPointerMove);
      window.removeEventListener("pointerup", handleSplitPointerUp);
    };
  }, [handleSplitPointerMove, handleSplitPointerUp]);

  const handleRunAi = async () => {
    const prompt = aiPrompt.trim();
    if (prompt.length < 3 || aiRunning) return;
    setAiRunning(true);
    try {
      const mode =
        !editingId && blueprint.fields.length <= 2 ? "create" : "refine";
      const res = await fetch("/api/document-types/ai-generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode,
          currentBlueprint: mode === "refine" ? blueprint : undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        blueprint?: DocumentTypeBlueprint;
        summary?: string;
        suggestedNewLedgers?: SuggestedLedger[];
      };
      if (!res.ok || !json.blueprint) {
        toastManager.add({
          type: "error",
          title: "AI Architect failed",
          description: json.error ?? "Please rephrase and try again.",
        });
        return;
      }
      commitBlueprint(json.blueprint);
      setPreviewValues({ ...(json.blueprint.sampleValues ?? {}) });
      setSuggestedLedgers(json.suggestedNewLedgers ?? []);
      setAiSummary(json.summary ?? "Blueprint updated.");
      setAiGenerated(true);
      setAiPrompt("");
      toastManager.add({
        type: "success",
        title: "Blueprint updated by AI",
        description: json.summary,
      });
    } finally {
      setAiRunning(false);
    }
  };

  const handleSave = async (status: "draft" | "active") => {
    setSaving(true);
    try {
      const debitLeg = blueprint.nodes.find((n) => n.type === "debit_leg");
      const creditLeg = blueprint.nodes.find((n) => n.type === "credit_leg");
      const amountField =
        blueprint.fields.find((f) => f.type === "currency")?.key ??
        blueprint.fields.find((f) => f.type === "item_table")?.key ??
        "amount";

      const payload = {
        code: blueprint.code.trim().toLowerCase(),
        name: blueprint.name.trim(),
        description: blueprint.description ?? null,
        category: blueprint.category,
        baseVoucherType: blueprint.baseVoucherType,
        prefix: blueprint.prefix.trim().toUpperCase(),
        numberingFormat: blueprint.numbering.format,
        iconName: blueprint.iconName,
        layoutJson: {
          columns: 12 as const,
          fields: blueprint.fields.map((f, i) => ({
            id: f.id,
            key: f.key,
            label: f.label,
            type: f.type,
            colSpan: f.colSpan,
            required: f.required,
            placeholder: f.placeholder,
            helpText: f.helpText,
            defaultValue: f.defaultValue,
            options: f.options,
            order: i,
            formula: f.formula,
            visibilityExpr: f.visibilityExpr,
            audience: f.audience,
          })),
        },
        postingRulesJson: {
          mode:
            blueprint.category === "memo"
              ? ("memo" as const)
              : ("double_entry" as const),
          defaultDebitAccountId:
            debitLeg?.data.accountBinding?.accountId ?? null,
          defaultCreditAccountId:
            creditLeg?.data.accountBinding?.accountId ?? null,
          amountFieldKey: amountField,
          allowAccountOverride: true,
        },
        blueprintJson: blueprint,
        postingGraphJson: {
          nodes: blueprint.nodes,
          edges: blueprint.edges,
        },
        schemaVersion: 2,
        aiGenerated,
        sourceTemplateCode,
        status,
      };

      const url = editingId
        ? `/api/custom-document-types/${editingId}`
        : "/api/custom-document-types";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        item?: CustomDocumentTypeRecord;
      };
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Could not save document type",
          description: json.error ?? "Check all fields and try again.",
        });
        return;
      }
      toastManager.add({
        type: "success",
        title:
          status === "active"
            ? `Published "${blueprint.name}"`
            : `Saved draft "${blueprint.name}"`,
      });
      router.push(hrefFor("/settings/document-types"));
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-page-bg print:block print:h-auto print:overflow-visible print:bg-print-surface">
      <StudioTopBar
        blueprint={blueprint}
        compiled={compiled}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onPatchBlueprint={(patch) =>
          commitBlueprint({ ...blueprint, ...patch })
        }
        onJumpToIssue={({ fieldKey, nodeId }) => {
          if (fieldKey) {
            const field = blueprint.fields.find((f) => f.key === fieldKey);
            if (field) {
              setLeftTab("form");
              setSelectedFieldId(field.id);
              return;
            }
          }
          if (nodeId) {
            setLeftTab("logic");
            setSelectedNodeId(nodeId);
          }
        }}
        aiPrompt={aiPrompt}
        onAiPromptChange={setAiPrompt}
        onRunAi={() => void handleRunAi()}
        aiRunning={aiRunning}
        aiInputRef={aiInputRef}
        saving={saving}
        onSaveDraft={() => void handleSave("draft")}
        onPublish={() => void handleSave("active")}
      />

      {/* AI Hydration Banner + Suggested Ledgers */}
      {aiSummary && (
        <div
          data-print-hide
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subdued bg-surface-secondary px-4 py-1.5 text-xs print:hidden"
        >
          <div className="flex items-center gap-2 text-foreground">
            <SparklesIcon
              aria-hidden="true"
              className="size-3.5 text-primary"
            />
            <span>{aiSummary}</span>
            {suggestedLedgers.length > 0 && (
              <Badge variant="warning-light">
                {suggestedLedgers.length} suggested ledger
                {suggestedLedgers.length === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => {
                handleUndo();
                setAiSummary(null);
              }}
            >
              <UndoIcon aria-hidden="true" className="size-3" />
              <span>Undo AI</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setAiSummary(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Mobile Pane Switcher */}
      <div
        data-print-hide
        className="flex items-center justify-between border-b border-border-subdued bg-card px-3 py-1.5 lg:hidden print:hidden"
      >
        <Tabs
          value={mobilePane}
          onValueChange={(v) => setMobilePane(v as "builder" | "preview")}
        >
          <TabsList>
            <TabsTab value="builder">Builder</TabsTab>
            <TabsTab value="preview">Live Preview</TabsTab>
          </TabsList>
        </Tabs>
      </div>

      {/* Main Shopify Theme-Editor Workspace */}
      <div
        ref={containerRef}
        className="flex min-h-0 flex-1 overflow-hidden print:block print:h-auto print:overflow-visible"
      >
        {leftTab === "form" ? (
          <>
            {/* Left 280–340px Outline Tree / Selected Field Inspector Rail */}
            <section
              data-print-hide
              className={`flex w-full shrink-0 flex-col overflow-hidden border-r border-border-subdued bg-card lg:w-[296px] print:hidden ${
                mobilePane === "preview" ? "max-lg:hidden" : ""
              }`}
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subdued px-3 py-1.5">
                <Tabs
                  value={leftTab}
                  onValueChange={(v) => setLeftTab(v as "form" | "logic")}
                >
                  <TabsList>
                    <TabsTab value="form">Layout</TabsTab>
                    <TabsTab value="logic">Logic</TabsTab>
                  </TabsList>
                </Tabs>
                <Badge variant="outline" className="tabular-nums">
                  {blueprint.fields.length} fields
                </Badge>
              </div>
              <FormGridBuilder
                fields={blueprint.fields}
                selectedFieldId={selectedFieldId}
                onSelectField={(id) => {
                  setSelectedFieldId(id);
                  if (id) setSelectedNodeId(null);
                }}
                onFieldsChange={(fields: StudioFieldDef[]) =>
                  commitBlueprint({ ...blueprint, fields })
                }
              />
            </section>

            {/* Single Full-Width Direct-Manipulation Live Canvas (75%+ width) */}
            <section
              className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden print:block print:h-auto print:w-full! print:overflow-visible ${
                mobilePane === "builder" ? "max-lg:hidden" : ""
              }`}
            >
              <LivePreviewPane
                blueprint={blueprint}
                compiled={compiled}
                previewValues={previewValues}
                onPreviewValuesChange={setPreviewValues}
                onFillSample={() =>
                  setPreviewValues({ ...(blueprint.sampleValues ?? {}) })
                }
                selectedFieldId={selectedFieldId}
                onSelectField={(id) => {
                  setSelectedFieldId(id);
                  setLeftTab("form");
                }}
                onDuplicateField={(id) => {
                  const src = blueprint.fields.find((f) => f.id === id);
                  if (!src) return;
                  const n = blueprint.fields.length + 1;
                  const copy: StudioFieldDef = {
                    ...src,
                    id: `fld_${Date.now()}_${n}`,
                    key: `${src.key}_${n}`,
                    label: `${src.label} (${n})`,
                    order: n,
                  };
                  commitBlueprint({
                    ...blueprint,
                    fields: [...blueprint.fields, copy],
                  });
                  setSelectedFieldId(copy.id);
                }}
                onResizeField={(id, colSpan) => {
                  commitBlueprint({
                    ...blueprint,
                    fields: blueprint.fields.map((f) =>
                      f.id === id ? { ...f, colSpan } : f,
                    ),
                  });
                }}
                onToggleHideField={(id) => {
                  commitBlueprint({
                    ...blueprint,
                    fields: blueprint.fields.map((f) =>
                      f.id === id
                        ? {
                            ...f,
                            audience:
                              f.audience === "ca_pro" ? "both" : "ca_pro",
                          }
                        : f,
                    ),
                  });
                }}
                onDeleteField={(id) => {
                  const nextFields = blueprint.fields
                    .filter((f) => f.id !== id)
                    .map((f, idx) => ({ ...f, order: idx }));
                  commitBlueprint({ ...blueprint, fields: nextFields });
                  setSelectedFieldId(null);
                }}
                onAskAiForChanges={(field) => {
                  setAiPrompt(`Improve "${field.label}" field: `);
                  window.requestAnimationFrame(() =>
                    aiInputRef.current?.focus(),
                  );
                }}
                accounts={accounts}
                costCentres={costCentres}
              />
            </section>
          </>
        ) : (
          /* Full-Bleed Accounting & Logic Board + Collapsible Live Journal Preview */
          <>
            <section
              data-print-hide
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden print:hidden"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subdued bg-card px-3 py-1.5">
                <Tabs
                  value={leftTab}
                  onValueChange={(v) => setLeftTab(v as "form" | "logic")}
                >
                  <TabsList>
                    <TabsTab value="form">Layout</TabsTab>
                    <TabsTab value="logic">Logic</TabsTab>
                  </TabsList>
                </Tabs>
                <Badge variant="outline" className="tabular-nums">
                  {blueprint.nodes.length} nodes · {blueprint.edges.length}{" "}
                  wires
                </Badge>
              </div>
              <AccountingNodeBoard
                fields={blueprint.fields}
                nodes={blueprint.nodes}
                edges={blueprint.edges}
                compiled={compiled}
                accounts={accounts}
                costCentres={costCentres}
                selectedNodeId={selectedNodeId}
                onSelectNode={(id) => {
                  setSelectedNodeId(id);
                  if (id) setSelectedFieldId(null);
                }}
                onGraphChange={(nodes: StudioNode[], edges: StudioEdge[]) =>
                  commitBlueprint({ ...blueprint, nodes, edges })
                }
                defaultMode={
                  shell?.workspaceMode === "founder" ? "founder" : "ca_pro"
                }
              />
            </section>

            <section
              style={{ width: `${Math.min(40, 100 - splitPercent)}%` }}
              className="hidden min-h-0 shrink-0 flex-col overflow-hidden border-l border-border-subdued xl:flex print:block print:h-auto print:w-full! print:overflow-visible"
            >
              <LivePreviewPane
                blueprint={blueprint}
                compiled={compiled}
                previewValues={previewValues}
                onPreviewValuesChange={setPreviewValues}
                onFillSample={() =>
                  setPreviewValues({ ...(blueprint.sampleValues ?? {}) })
                }
                selectedFieldId={selectedFieldId}
                onSelectField={(id) => {
                  setSelectedFieldId(id);
                  setLeftTab("form");
                }}
                accounts={accounts}
                costCentres={costCentres}
              />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
