"use client";

import * as React from "react";
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  autoLayoutBlueprintGraph,
  synthesizeDefaultGraphForFields,
  type AutoWirePreset,
  type CompiledBlueprintResult,
  type StudioEdge,
  type StudioFieldDef,
  type StudioNode,
  type StudioNodeData,
  type StudioNodeType,
} from "@coridawn/kernel/document-type-compiler";
import type { FlowAccount } from "@coridawn/services/transactions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { EntityCombobox } from "@/components/patterns/entity-combobox";

const NODE_KIND_META: Record<
  StudioNodeType,
  {
    badge: string;
    variant:
      | "info-light"
      | "success-light"
      | "warning-light"
      | "destructive-light"
      | "outline";
    layer: string;
  }
> = {
  source_field: { badge: "Source", variant: "outline", layer: "Form Field" },
  source_table: { badge: "Table", variant: "outline", layer: "Line Items" },
  formula: { badge: "Formula", variant: "info-light", layer: "Decimal AST" },
  gst_split: { badge: "GST", variant: "info-light", layer: "Tax Engine" },
  tds_calc: { badge: "TDS", variant: "warning-light", layer: "Withholding" },
  condition_gate: {
    badge: "If / Else",
    variant: "warning-light",
    layer: "Condition",
  },
  debit_leg: {
    badge: "Dr Leg",
    variant: "success-light",
    layer: "Debit Posting",
  },
  credit_leg: {
    badge: "Cr Leg",
    variant: "info-light",
    layer: "Credit Posting",
  },
  inventory_move: { badge: "Stock", variant: "outline", layer: "Inventory" },
  approval_rule: {
    badge: "Approval",
    variant: "warning-light",
    layer: "Workflow",
  },
};

const ADDABLE_NODE_TYPES: StudioNodeType[] = [
  "formula",
  "gst_split",
  "tds_calc",
  "condition_gate",
  "debit_leg",
  "credit_leg",
  "inventory_move",
  "approval_rule",
];

type FlowStudioNode = Node<
  StudioNodeData & {
    studioType: StudioNodeType;
    liveAmount?: string | null;
  }
>;

function StudioNodeCard({ data, selected }: NodeProps<FlowStudioNode>) {
  const meta = NODE_KIND_META[data.studioType] ?? NODE_KIND_META.source_field;
  const isSource =
    data.studioType === "source_field" || data.studioType === "source_table";
  const isDest =
    data.studioType === "debit_leg" ||
    data.studioType === "credit_leg" ||
    data.studioType === "inventory_move" ||
    data.studioType === "approval_rule";

  return (
    <div
      className={cn(
        "flex w-52 flex-col gap-1.5 rounded-lg border bg-surface p-3 text-left text-foreground transition-colors",
        selected ? "border-primary" : "border-border",
      )}
    >
      {!isSource && (
        <Handle
          type="target"
          position={Position.Left}
          id={
            data.studioType === "gst_split"
              ? "taxable"
              : data.studioType === "tds_calc"
                ? "base"
                : data.studioType === "debit_leg" ||
                    data.studioType === "credit_leg"
                  ? "amount"
                  : "in"
          }
          className="bg-primary"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <Badge variant={meta.variant}>{meta.badge}</Badge>
        <span className="truncate text-xs text-muted-foreground">
          {meta.layer}
        </span>
      </div>

      <span
        title={data.label}
        className="truncate text-xs font-semibold leading-snug text-foreground"
      >
        {data.label}
      </span>

      {data.liveAmount && (
        <div className="flex items-center justify-between rounded bg-surface-secondary px-1.5 py-0.5 text-xs tabular-nums">
          <span className="text-muted-foreground">Live</span>
          <span className="font-semibold text-foreground">{data.liveAmount}</span>
        </div>
      )}

      {data.expression && (
        <code className="truncate rounded bg-surface-secondary px-1.5 py-0.5 text-xs text-muted-foreground">
          {data.expression}
        </code>
      )}
      {data.conditionExpr && (
        <code className="truncate rounded bg-surface-secondary px-1.5 py-0.5 text-xs text-muted-foreground">
          {data.conditionExpr}
        </code>
      )}
      {data.studioType === "gst_split" && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {data.gstRatePercent ?? "18"}% · {data.supplyType ?? "auto"}
        </span>
      )}
      {data.studioType === "tds_calc" && (
        <span className="text-xs text-muted-foreground tabular-nums">
          Sec {data.tdsSection ?? "194J"} · {data.tdsRatePercent ?? "10"}%
        </span>
      )}
      {(data.studioType === "debit_leg" ||
        data.studioType === "credit_leg") && (
        <span className="truncate text-xs text-muted-foreground">
          {data.accountBinding?.accountNameHint ??
            (data.accountBinding?.source === "party_control"
              ? "Party Control A/c"
              : "Map ledger")}
        </span>
      )}

      {data.studioType === "source_table" && (
        <Handle type="source" position={Position.Right} id="taxable_sum" />
      )}
      {data.studioType === "gst_split" && (
        <>
          <Handle
            type="source"
            position={Position.Right}
            id="gross"
            style={{ top: "24%" }}
          />
          <Handle
            type="source"
            position={Position.Right}
            id="cgst"
            style={{ top: "44%" }}
          />
          <Handle
            type="source"
            position={Position.Right}
            id="sgst"
            style={{ top: "64%" }}
          />
          <Handle
            type="source"
            position={Position.Right}
            id="igst"
            style={{ top: "84%" }}
          />
        </>
      )}
      {data.studioType === "tds_calc" && (
        <>
          <Handle
            type="source"
            position={Position.Right}
            id="tds_deducted"
            style={{ top: "35%" }}
          />
          <Handle
            type="source"
            position={Position.Right}
            id="net_payable"
            style={{ top: "70%" }}
          />
        </>
      )}
      {data.studioType === "condition_gate" && (
        <>
          <Handle
            type="source"
            position={Position.Right}
            id="true"
            style={{ top: "35%" }}
          />
          <Handle
            type="source"
            position={Position.Right}
            id="false"
            style={{ top: "70%" }}
          />
        </>
      )}
      {!isDest &&
        data.studioType !== "source_table" &&
        data.studioType !== "gst_split" &&
        data.studioType !== "tds_calc" &&
        data.studioType !== "condition_gate" && (
          <Handle type="source" position={Position.Right} id="out" />
        )}
    </div>
  );
}

const NODE_TYPES: NodeTypes = {
  studioNode: StudioNodeCard,
};

const AUTO_WIRE_PRESETS: Array<{
  id: AutoWirePreset;
  label: string;
  desc: string;
}> = [
  {
    id: "expense_cash",
    label: "Expense Paid",
    desc: "Dr Expense → Cr Cash / Bank",
  },
  {
    id: "sales_gst",
    label: "Sales + GST",
    desc: "Dr Customer → Cr Sales / CGST / SGST",
  },
  {
    id: "purchase_gst_tds",
    label: "Purchase + GST + TDS",
    desc: "Multi-leg bill with TDS 194J",
  },
  {
    id: "approval_threshold",
    label: "Approval > ₹5,000",
    desc: "Adds manager sign-off gate",
  },
  {
    id: "stock_transfer",
    label: "Stock Transfer",
    desc: "Outward → Inward movement",
  },
];

function FitViewSync({ trigger }: { trigger: number }) {
  const { fitView } = useReactFlow();
  React.useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.2, duration: 200 });
    });
    return () => window.cancelAnimationFrame(id);
  }, [fitView, trigger]);
  return null;
}

function getLiveBadgeForNode(
  node: StudioNode,
  compiled?: CompiledBlueprintResult,
): string | null {
  if (!compiled) return null;
  if (node.type === "debit_leg" || node.type === "credit_leg") {
    const line = compiled.journalLines.find((l) => l.nodeId === node.id);
    return line ? `₹${line.amount}` : null;
  }
  if (node.type === "formula" && compiled.computedValues[node.id]) {
    return `₹${compiled.computedValues[node.id]}`;
  }
  if (node.type === "gst_split") {
    return `₹${compiled.taxSummary.cgst} / ₹${compiled.taxSummary.sgst}`;
  }
  if (node.type === "tds_calc") {
    return `₹${compiled.taxSummary.tdsTotal}`;
  }
  if (node.type === "approval_rule") {
    const ap = compiled.approvals.find((a) => a.nodeId === node.id);
    return ap ? (ap.active ? "Triggered" : "Idle") : null;
  }
  return null;
}

function AccountingNodeBoardInner({
  fields,
  nodes,
  edges,
  compiled,
  accounts,
  costCentres,
  selectedNodeId,
  onSelectNode,
  onGraphChange,
  defaultMode = "ca_pro",
}: {
  fields: StudioFieldDef[];
  nodes: StudioNode[];
  edges: StudioEdge[];
  compiled?: CompiledBlueprintResult;
  accounts: FlowAccount[];
  costCentres: Array<{ id: string; name: string }>;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onGraphChange: (nodes: StudioNode[], edges: StudioEdge[]) => void;
  defaultMode?: "founder" | "ca_pro";
}) {
  const [boardMode, setBoardMode] = React.useState<"founder" | "ca_pro">(
    defaultMode,
  );
  const [fitTrigger, setFitTrigger] = React.useState(0);

  const toFlowNodes = React.useCallback(
    (
      srcNodes: StudioNode[],
      prevMeasured?: Map<string, Node["measured"]>,
    ): FlowStudioNode[] =>
      srcNodes.map((n) => ({
        id: n.id,
        type: "studioNode",
        position: n.position,
        selected: n.id === selectedNodeId,
        measured: prevMeasured?.get(n.id),
        data: {
          ...n.data,
          studioType: n.type,
          liveAmount: getLiveBadgeForNode(n, compiled),
        },
      })),
    [compiled, selectedNodeId],
  );

  const toFlowEdges = React.useCallback(
    (srcEdges: StudioEdge[]): Edge[] =>
      srcEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? undefined,
        targetHandle: e.targetHandle ?? undefined,
        label: e.label,
        animated: e.dataType === "money",
      })),
    [],
  );

  // CRITICAL: Keep local React Flow state via useNodesState/useEdgesState so
  // internal `measured` dimensions from ResizeObserver are NEVER stripped.
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<FlowStudioNode>(
    toFlowNodes(nodes),
  );
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>(
    toFlowEdges(edges),
  );

  React.useEffect(() => {
    setRfNodes((prev) => {
      const measuredMap = new Map(prev.map((n) => [n.id, n.measured]));
      return toFlowNodes(nodes, measuredMap);
    });
  }, [nodes, setRfNodes, toFlowNodes]);

  React.useEffect(() => {
    setRfEdges(toFlowEdges(edges));
  }, [edges, setRfEdges, toFlowEdges]);

  React.useEffect(() => {
    if (boardMode === "ca_pro") {
      setFitTrigger((t) => t + 1);
    }
  }, [boardMode]);

  const accountOptions = React.useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        label: a.name,
        subtitle: a.groupName ?? a.nature,
      })),
    [accounts],
  );
  const cpcOptions = React.useMemo(
    () => costCentres.map((c) => ({ id: c.id, label: c.name })),
    [costCentres],
  );

  const handleNodeDragStop = (
    _evt: MouseEvent | TouchEvent,
    dragged: FlowStudioNode,
  ) => {
    onGraphChange(
      nodes.map((n) =>
        n.id === dragged.id ? { ...n, position: dragged.position } : n,
      ),
      edges,
    );
  };

  const handleNodesDelete = (deleted: FlowStudioNode[]) => {
    const delSet = new Set(deleted.map((d) => d.id));
    onGraphChange(
      nodes.filter((n) => !delSet.has(n.id)),
      edges.filter((e) => !delSet.has(e.source) && !delSet.has(e.target)),
    );
    if (selectedNodeId && delSet.has(selectedNodeId)) {
      onSelectNode(null);
    }
  };

  const handleEdgesDelete = (deleted: Edge[]) => {
    const delSet = new Set(deleted.map((d) => d.id));
    onGraphChange(
      nodes,
      edges.filter((e) => !delSet.has(e.id)),
    );
  };

  const handleConnect = (connection: Connection) => {
    const nextFlowEdges = addEdge(
      {
        ...connection,
        id: `e_${Date.now()}`,
        animated: true,
      },
      rfEdges,
    );
    const updated: StudioEdge[] = nextFlowEdges.map((fe) => ({
      id: fe.id,
      source: fe.source,
      target: fe.target,
      sourceHandle: fe.sourceHandle ?? null,
      targetHandle: fe.targetHandle ?? null,
      label: typeof fe.label === "string" ? fe.label : undefined,
      dataType: "money",
    }));
    onGraphChange(nodes, updated);
  };

  const addNode = (type: StudioNodeType) => {
    const meta = NODE_KIND_META[type];
    const newNode: StudioNode = {
      id: `${type}_${Date.now()}`,
      type,
      position: { x: 400, y: 120 + (nodes.length % 4) * 140 },
      data: {
        label: meta.layer,
        ...(type === "gst_split"
          ? { gstRatePercent: "18", supplyType: "auto", itcEligible: true }
          : {}),
        ...(type === "tds_calc"
          ? {
              tdsSection: "194J",
              tdsRatePercent: "10",
              tdsThresholdAmount: "0",
            }
          : {}),
        ...(type === "formula" ? { expression: "amount" } : {}),
        ...(type === "condition_gate"
          ? { conditionExpr: "amount > 5000" }
          : {}),
        ...(type === "debit_leg" || type === "credit_leg"
          ? {
              accountBinding: {
                source: "fixed",
                accountId: null,
                accountNameHint: meta.layer,
              },
            }
          : {}),
        ...(type === "approval_rule"
          ? {
              approverRole: "manager",
              requireAttachment: true,
              approvalMessage: "Requires manager approval.",
            }
          : {}),
        ...(type === "inventory_move"
          ? { direction: "outward", tableFieldKey: "items" }
          : {}),
      },
    };
    const nextNodes = autoLayoutBlueprintGraph([...nodes, newNode], edges);
    onGraphChange(nextNodes, edges);
    onSelectNode(newNode.id);
    setFitTrigger((t) => t + 1);
  };

  const syncFormSources = () => {
    const existingKeys = new Set(
      nodes
        .filter((n) => n.type === "source_field" || n.type === "source_table")
        .map((n) => n.data.fieldKey),
    );
    const additions: StudioNode[] = [];
    for (const f of fields) {
      if (
        f.type === "divider" ||
        f.type === "textarea" ||
        f.type === "file_upload" ||
        existingKeys.has(f.key)
      ) {
        continue;
      }
      additions.push({
        id: `src_${f.key}`,
        type: f.type === "item_table" ? "source_table" : "source_field",
        position: { x: 40, y: 40 },
        data: {
          label: f.label,
          fieldKey: f.key,
          dataType:
            f.type === "item_table"
              ? "table"
              : f.type === "currency" || f.type === "computed"
                ? "money"
                : f.type === "party_picker"
                  ? "party"
                  : f.type === "account_picker"
                    ? "ledger"
                    : f.type === "checkbox"
                      ? "boolean"
                      : "number",
        },
      });
    }
    if (additions.length === 0) return;
    onGraphChange(
      autoLayoutBlueprintGraph([...nodes, ...additions], edges),
      edges,
    );
    setFitTrigger((t) => t + 1);
  };

  const applyPreset = (preset: AutoWirePreset) => {
    const synth = synthesizeDefaultGraphForFields(fields, { preset });
    onGraphChange(synth.nodes, synth.edges);
    onSelectNode(null);
    setFitTrigger((t) => t + 1);
  };

  const selectedNode = React.useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  const updateSelectedNode = (patch: Partial<StudioNodeData>) => {
    if (!selectedNode) return;
    onGraphChange(
      nodes.map((n) =>
        n.id === selectedNode.id ? { ...n, data: { ...n.data, ...patch } } : n,
      ),
      edges,
    );
  };

  const deleteSelectedNode = () => {
    if (!selectedNode) return;
    onGraphChange(
      nodes.filter((n) => n.id !== selectedNode.id),
      edges.filter(
        (e) => e.source !== selectedNode.id && e.target !== selectedNode.id,
      ),
    );
    onSelectNode(null);
    setFitTrigger((t) => t + 1);
  };

  const debitLegs = nodes.filter((n) => n.type === "debit_leg");
  const creditLegs = nodes.filter((n) => n.type === "credit_leg");

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-page-bg">
      {/* Board Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={boardMode === "founder" ? "primary" : "tertiary"}
            onClick={() => setBoardMode("founder")}
          >
            Founder Mode
          </Button>
          <Button
            type="button"
            size="sm"
            variant={boardMode === "ca_pro" ? "primary" : "tertiary"}
            onClick={() => setBoardMode("ca_pro")}
          >
            CA Pro Board
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {boardMode === "ca_pro" && (
            <>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={syncFormSources}
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                <span>Sync fields</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={() => {
                  onGraphChange(autoLayoutBlueprintGraph(nodes, edges), edges);
                  setFitTrigger((t) => t + 1);
                }}
              >
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                <span>Auto-arrange</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {boardMode === "founder" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <SparklesIcon
                aria-hidden="true"
                className="size-4 text-primary"
              />
              <span className="text-sm font-semibold text-foreground">
                One-Click Auto-Wire Accounting
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Pick a plain-English accounting pattern and Coridawn wires a
              balanced posting graph automatically.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {AUTO_WIRE_PRESETS.map((p) => (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => applyPreset(p.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    applyPreset(p.id);
                  }
                }}
                className="flex cursor-pointer flex-col gap-0.5 rounded-lg border border-border bg-surface p-3 text-left transition-colors outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-xs font-semibold text-foreground">
                  {p.label}
                </span>
                <span className="text-xs text-muted-foreground">{p.desc}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-lg bg-surface-secondary p-4">
              <Badge variant="success-light">Debit Legs (Dr)</Badge>
              {debitLegs.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  No debit legs configured yet.
                </span>
              ) : (
                debitLegs.map((leg) => (
                  <div key={leg.id} className="flex flex-col gap-1">
                    <Label className="text-xs">{leg.data.label}</Label>
                    <EntityCombobox
                      ariaLabel={leg.data.label}
                      options={accountOptions}
                      value={leg.data.accountBinding?.accountId ?? ""}
                      onValueChange={(nextId) => {
                        const acc = accounts.find((a) => a.id === nextId);
                        onGraphChange(
                          nodes.map((n) =>
                            n.id === leg.id
                              ? {
                                  ...n,
                                  data: {
                                    ...n.data,
                                    accountBinding: {
                                      ...(n.data.accountBinding ?? {
                                        source: "fixed",
                                      }),
                                      source: "fixed",
                                      accountId: nextId || null,
                                      accountNameHint:
                                        acc?.name ?? leg.data.label,
                                    },
                                  },
                                }
                              : n,
                          ),
                          edges,
                        );
                      }}
                      placeholder="Select ledger"
                      entityNoun="ledger"
                      entityPlural="ledgers"
                    />
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col gap-2 rounded-lg bg-surface-secondary p-4">
              <Badge variant="info-light">Credit Legs (Cr)</Badge>
              {creditLegs.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  No credit legs configured yet.
                </span>
              ) : (
                creditLegs.map((leg) => (
                  <div key={leg.id} className="flex flex-col gap-1">
                    <Label className="text-xs">{leg.data.label}</Label>
                    <EntityCombobox
                      ariaLabel={leg.data.label}
                      options={accountOptions}
                      value={leg.data.accountBinding?.accountId ?? ""}
                      onValueChange={(nextId) => {
                        const acc = accounts.find((a) => a.id === nextId);
                        onGraphChange(
                          nodes.map((n) =>
                            n.id === leg.id
                              ? {
                                  ...n,
                                  data: {
                                    ...n.data,
                                    accountBinding: {
                                      ...(n.data.accountBinding ?? {
                                        source: "fixed",
                                      }),
                                      source: "fixed",
                                      accountId: nextId || null,
                                      accountNameHint:
                                        acc?.name ?? leg.data.label,
                                    },
                                  },
                                }
                              : n,
                          ),
                          edges,
                        );
                      }}
                      placeholder="Select ledger"
                      entityNoun="ledger"
                      entityPlural="ledgers"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Add Node Strip */}
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-surface-secondary px-3 py-1.5">
            {ADDABLE_NODE_TYPES.map((nt) => (
              <Button
                key={nt}
                type="button"
                size="sm"
                variant="tertiary"
                onClick={() => addNode(nt)}
              >
                <PlusIcon aria-hidden="true" className="size-3" />
                <span>{NODE_KIND_META[nt].badge}</span>
              </Button>
            ))}
          </div>

          {/* Full-Width @xyflow/react Canvas with Floating Inspector Overlay */}
          <div className="relative h-full min-h-0 w-full flex-1 bg-surface-secondary">
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={NODE_TYPES}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeDragStop={handleNodeDragStop}
              onNodesDelete={handleNodesDelete}
              onEdgesDelete={handleEdgesDelete}
              onConnect={handleConnect}
              onNodeClick={(_evt, node) => onSelectNode(node.id)}
              onPaneClick={() => onSelectNode(null)}
              forceColorMode="light"
              className="coridawn-flow"
              fitView
              fitViewOptions={{ padding: 0.2 }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={18}
                size={1.5}
              />
              <Controls />
              <FitViewSync trigger={fitTrigger} />
            </ReactFlow>

            {/* Floating Overlay Node Inspector (zero canvas squeeze when closed; shadow only, no border) */}
            {selectedNode && (
              <div className="absolute top-3 right-3 bottom-3 z-20 flex w-64 flex-col gap-3 overflow-y-auto rounded-lg bg-surface p-4 shadow-popover">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                  <Badge variant={NODE_KIND_META[selectedNode.type].variant}>
                    {NODE_KIND_META[selectedNode.type].badge}
                  </Badge>
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    aria-label="Close node inspector"
                    onClick={() => onSelectNode(null)}
                  >
                    <XIcon aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>

                <div className="flex flex-col gap-1">
                  <Label htmlFor="ni-label" className="text-xs">
                    Node title
                  </Label>
                  <Input
                    id="ni-label"
                    size="sm"
                    value={selectedNode.data.label}
                    onChange={(e) =>
                      updateSelectedNode({ label: e.target.value })
                    }
                  />
                </div>

                {selectedNode.type === "formula" && (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="ni-expr" className="text-xs">
                      Decimal.js expression
                    </Label>
                    <Textarea
                      id="ni-expr"
                      size="sm"
                      rows={3}
                      className="font-mono"
                      value={selectedNode.data.expression ?? ""}
                      onChange={(e) =>
                        updateSelectedNode({ expression: e.target.value })
                      }
                    />
                  </div>
                )}

                {selectedNode.type === "gst_split" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="ni-gst-rate" className="text-xs">
                        GST rate %
                      </Label>
                      <Input
                        id="ni-gst-rate"
                        size="sm"
                        value={selectedNode.data.gstRatePercent ?? "18"}
                        onChange={(e) =>
                          updateSelectedNode({ gstRatePercent: e.target.value })
                        }
                      />
                      <span className="text-xs text-muted-foreground">
                        Check applicability for your HSN/SAC with your
                        accountant.
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Supply type</Label>
                      <Select
                        value={selectedNode.data.supplyType ?? "auto"}
                        onValueChange={(v) => {
                          if (v) {
                            updateSelectedNode({
                              supplyType: v as "auto" | "intra" | "inter",
                            });
                          }
                        }}
                      >
                        <SelectTrigger size="sm" aria-label="GST supply type">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value="auto">
                            Auto (Place of Supply)
                          </SelectItem>
                          <SelectItem value="intra">
                            Intra-state (CGST + SGST)
                          </SelectItem>
                          <SelectItem value="inter">
                            Inter-state (IGST)
                          </SelectItem>
                        </SelectPopup>
                      </Select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="ni-itc" className="text-xs">
                        ITC eligible
                      </Label>
                      <Switch
                        id="ni-itc"
                        checked={selectedNode.data.itcEligible !== false}
                        onCheckedChange={(v) =>
                          updateSelectedNode({ itcEligible: v })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="ni-rcm" className="text-xs">
                        Reverse charge (RCM)
                      </Label>
                      <Switch
                        id="ni-rcm"
                        checked={Boolean(selectedNode.data.isReverseCharge)}
                        onCheckedChange={(v) =>
                          updateSelectedNode({ isReverseCharge: v })
                        }
                      />
                    </div>
                  </>
                )}

                {selectedNode.type === "tds_calc" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="ni-tds-sec" className="text-xs">
                        TDS section
                      </Label>
                      <Input
                        id="ni-tds-sec"
                        size="sm"
                        value={selectedNode.data.tdsSection ?? "194J"}
                        onChange={(e) =>
                          updateSelectedNode({ tdsSection: e.target.value })
                        }
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="ni-tds-rate" className="text-xs">
                        TDS rate %
                      </Label>
                      <Input
                        id="ni-tds-rate"
                        size="sm"
                        value={selectedNode.data.tdsRatePercent ?? "10"}
                        onChange={(e) =>
                          updateSelectedNode({ tdsRatePercent: e.target.value })
                        }
                      />
                      <span className="text-xs text-muted-foreground">
                        Check applicable section &amp; threshold with your
                        accountant.
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="ni-tds-thr" className="text-xs">
                        Threshold amount (₹)
                      </Label>
                      <Input
                        id="ni-tds-thr"
                        size="sm"
                        value={selectedNode.data.tdsThresholdAmount ?? "0"}
                        onChange={(e) =>
                          updateSelectedNode({
                            tdsThresholdAmount: e.target.value,
                          })
                        }
                      />
                    </div>
                  </>
                )}

                {selectedNode.type === "condition_gate" && (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="ni-cond" className="text-xs">
                      Condition expression
                    </Label>
                    <Input
                      id="ni-cond"
                      size="sm"
                      className="font-mono"
                      value={selectedNode.data.conditionExpr ?? ""}
                      onChange={(e) =>
                        updateSelectedNode({ conditionExpr: e.target.value })
                      }
                    />
                  </div>
                )}

                {(selectedNode.type === "debit_leg" ||
                  selectedNode.type === "credit_leg") && (
                  <>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Account source</Label>
                      <Select
                        value={
                          selectedNode.data.accountBinding?.source ?? "fixed"
                        }
                        onValueChange={(v) => {
                          if (v) {
                            updateSelectedNode({
                              accountBinding: {
                                ...(selectedNode.data.accountBinding ?? {}),
                                source: v as
                                  | "fixed"
                                  | "field"
                                  | "party_control",
                              },
                            });
                          }
                        }}
                      >
                        <SelectTrigger size="sm" aria-label="Account source">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value="fixed">Fixed Ledger</SelectItem>
                          <SelectItem value="field">
                            Field-Mapped Ledger
                          </SelectItem>
                          <SelectItem value="party_control">
                            Party Control Account
                          </SelectItem>
                        </SelectPopup>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Default ledger</Label>
                      <EntityCombobox
                        ariaLabel="Posting leg ledger"
                        options={accountOptions}
                        value={
                          selectedNode.data.accountBinding?.accountId ?? ""
                        }
                        onValueChange={(nextId) => {
                          const acc = accounts.find((a) => a.id === nextId);
                          updateSelectedNode({
                            accountBinding: {
                              ...(selectedNode.data.accountBinding ?? {
                                source: "fixed",
                              }),
                              accountId: nextId || null,
                              accountNameHint:
                                acc?.name ??
                                selectedNode.data.accountBinding
                                  ?.accountNameHint ??
                                selectedNode.data.label,
                            },
                          });
                        }}
                        placeholder="Select ledger"
                        entityNoun="ledger"
                        entityPlural="ledgers"
                      />
                    </div>
                    {cpcOptions.length > 0 && (
                      <div className="flex flex-col gap-1">
                        <Label className="text-xs">CPC Cost Centre</Label>
                        <EntityCombobox
                          ariaLabel="Cost centre"
                          options={cpcOptions}
                          value={selectedNode.data.accountBinding?.cpcId ?? ""}
                          onValueChange={(nextId) =>
                            updateSelectedNode({
                              accountBinding: {
                                ...(selectedNode.data.accountBinding ?? {
                                  source: "fixed",
                                }),
                                cpcId: nextId || null,
                              },
                            })
                          }
                          placeholder="Optional CPC"
                          entityNoun="cost centre"
                          entityPlural="cost centres"
                        />
                      </div>
                    )}
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="ni-narr" className="text-xs">
                        Narration template
                      </Label>
                      <Input
                        id="ni-narr"
                        size="sm"
                        placeholder="e.g. {{payee_name}} payment"
                        value={selectedNode.data.narrationTemplate ?? ""}
                        onChange={(e) =>
                          updateSelectedNode({
                            narrationTemplate: e.target.value,
                          })
                        }
                      />
                    </div>
                  </>
                )}

                {selectedNode.type === "approval_rule" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="ni-role" className="text-xs">
                        Approver role
                      </Label>
                      <Input
                        id="ni-role"
                        size="sm"
                        value={selectedNode.data.approverRole ?? "manager"}
                        onChange={(e) =>
                          updateSelectedNode({ approverRole: e.target.value })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="ni-att" className="text-xs">
                        Require attachment
                      </Label>
                      <Switch
                        id="ni-att"
                        checked={Boolean(selectedNode.data.requireAttachment)}
                        onCheckedChange={(v) =>
                          updateSelectedNode({ requireAttachment: v })
                        }
                      />
                    </div>
                  </>
                )}

                <div className="mt-auto border-t border-border pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    tone="critical"
                    className="w-full"
                    onClick={deleteSelectedNode}
                  >
                    <TrashIcon aria-hidden="true" className="size-3.5" />
                    <span>Delete node</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AccountingNodeBoard(
  props: React.ComponentProps<typeof AccountingNodeBoardInner>,
) {
  return (
    <ReactFlowProvider>
      <AccountingNodeBoardInner {...props} />
    </ReactFlowProvider>
  );
}
