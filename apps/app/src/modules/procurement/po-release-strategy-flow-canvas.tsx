"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type {
  ApproverRole,
  ReleaseStrategySlab,
} from "@indisoftpro/services/procurement";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  CheckCircle2Icon,
  FileTextIcon,
  PlusIcon,
  TrashIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  buildReleaseStrategyGraph,
  type OutcomeNodeData,
  type ReleaseStrategyNode,
  type SlabNodeData,
  type StepNodeData,
  type TriggerNodeData,
} from "./release-strategy-graph";

const ROLE_OPTIONS: Array<{ value: ApproverRole; label: string }> = [
  { value: "accountant", label: "Assistant Manager (Accountant)" },
  { value: "admin", label: "Senior Manager (Admin)" },
  { value: "owner", label: "Managing Director (Owner)" },
];

function roleDisplayName(role: ApproverRole): string {
  if (role === "accountant") return "Accountant";
  if (role === "admin") return "Admin";
  return "Owner";
}

function PoTriggerNode({ data }: NodeProps<ReleaseStrategyNode>) {
  const d = data as TriggerNodeData;
  return (
    <div className="flex w-56 flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <FileTextIcon
            className="size-3.5 text-primary"
            aria-hidden="true"
          />
          <span>PO Submitted</span>
        </div>
        <Badge variant={d.isActive ? "success-light" : "neutral"} size="xs">
          {d.isActive ? "Active" : "Off"}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span>{d.slabCount} slabs</span>
        <span>·</span>
        <span>{d.allowSelfApproval ? "Self-OK" : "Maker ≠ Checker"}</span>
      </div>
      <div className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1 text-xs">
        <span className="text-muted-foreground">Simulating</span>
        <span className="font-semibold tabular-nums text-foreground">
          <Money value={d.simAmount || "0"} tabular />
        </span>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2.5 !border-2 !border-card !bg-primary"
      />
    </div>
  );
}

function SlabBranchNode({ data }: NodeProps<ReleaseStrategyNode>) {
  const d = data as SlabNodeData;
  return (
    <div
      className={cn(
        "flex w-64 cursor-pointer flex-col gap-1.5 rounded-xl border bg-card p-3 transition-colors",
        d.isSelected
          ? "border-primary ring-2 ring-primary/25"
          : d.isMatched
            ? "border-primary"
            : "border-border hover:border-foreground/30",
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2.5 !border-2 !border-card !bg-primary"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold text-foreground">
          {d.label}
        </span>
        {d.isMatched && (
          <Badge variant="info-light" size="xs">
            Matched
          </Badge>
        )}
      </div>
      <div className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
        <Money value={d.minAmount || "0"} tabular />
        <span>–</span>
        {d.maxAmount !== null && d.maxAmount !== "" ? (
          <Money value={d.maxAmount} tabular />
        ) : (
          <span>No limit</span>
        )}
      </div>
      <div className="flex items-center justify-between pt-0.5 text-xs text-muted-foreground">
        <span>
          {d.stepCount === 0
            ? "Auto-approved"
            : `${d.stepCount} ${d.stepCount === 1 ? "approver" : "approvers"}`}
        </span>
        <span className="text-primary">Click to edit</span>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2.5 !border-2 !border-card !bg-primary"
      />
    </div>
  );
}

function ApproverStepNode({ data }: NodeProps<ReleaseStrategyNode>) {
  const d = data as StepNodeData;
  return (
    <div
      className={cn(
        "flex w-56 cursor-pointer flex-col gap-1.5 rounded-xl border bg-card p-3 transition-colors",
        d.isSelected
          ? "border-primary ring-2 ring-primary/25"
          : d.isMatched
            ? "border-primary"
            : "border-border hover:border-foreground/30",
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2.5 !border-2 !border-card !bg-primary"
      />
      <div className="flex items-center justify-between gap-2">
        <Badge variant={d.isMatched ? "info-light" : "neutral"} size="xs">
          Step L{d.stepOrder}
        </Badge>
        <Badge variant="neutral" size="xs">
          {roleDisplayName(d.approverRole)}
        </Badge>
      </div>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <UsersIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{d.label}</span>
      </div>
      <span className="text-xs text-muted-foreground">
        Click to change role or remove
      </span>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2.5 !border-2 !border-card !bg-primary"
      />
    </div>
  );
}

function ApprovedOutcomeNode({ data }: NodeProps<ReleaseStrategyNode>) {
  const d = data as OutcomeNodeData;
  return (
    <div
      className={cn(
        "flex w-48 flex-col gap-1.5 rounded-xl border bg-card p-3 transition-colors",
        d.isMatched ? "border-primary bg-primary/5" : "border-border",
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2.5 !border-2 !border-card !bg-primary"
      />
      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <CheckCircle2Icon
          className="size-3.5 text-primary"
          aria-hidden="true"
        />
        <span>{d.autoApproved ? "Auto-Approved" : "PO Approved"}</span>
      </div>
      <span className="text-xs text-muted-foreground">
        Ready for GRN &amp; Billing
      </span>
    </div>
  );
}

const NODE_TYPES: NodeTypes = {
  poTrigger: PoTriggerNode,
  slabBranch: SlabBranchNode,
  approverStep: ApproverStepNode,
  approvedOutcome: ApprovedOutcomeNode,
};

export interface PoReleaseStrategyFlowCanvasProps {
  slabs: ReleaseStrategySlab[];
  isActive: boolean;
  allowSelfApproval: boolean;
  simAmount: string;
  onAddSlab: () => void;
  onRemoveSlab: (slabIdx: number) => void;
  onUpdateSlab: (slabIdx: number, patch: Partial<ReleaseStrategySlab>) => void;
  onAddStepToSlab: (slabIdx: number) => void;
  onRemoveStepFromSlab: (slabIdx: number, stepIdx: number) => void;
  onUpdateStep: (
    slabIdx: number,
    stepIdx: number,
    patch: { label?: string; approverRole?: ApproverRole },
  ) => void;
}

function FlowCanvasInner({
  slabs,
  isActive,
  allowSelfApproval,
  simAmount,
  onAddSlab,
  onRemoveSlab,
  onUpdateSlab,
  onAddStepToSlab,
  onRemoveStepFromSlab,
  onUpdateStep,
}: PoReleaseStrategyFlowCanvasProps) {
  const { fitView } = useReactFlow();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const { nodes, edges } = useMemo(
    () =>
      buildReleaseStrategyGraph({
        slabs,
        isActive,
        allowSelfApproval,
        simAmount,
        selectedNodeId,
      }),
    [slabs, isActive, allowSelfApproval, simAmount, selectedNodeId],
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: ReleaseStrategyNode) => {
      if (node.data.kind === "slab" || node.data.kind === "step") {
        setSelectedNodeId(node.id);
      } else {
        setSelectedNodeId(null);
      }
    },
    [],
  );

  const handleFitView = useCallback(() => {
    void fitView({ padding: 0.2, duration: 200 });
  }, [fitView]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          Click any slab or approver node on the canvas to edit thresholds,
          change roles, or add/remove approval steps.
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={handleFitView}
          >
            Fit view
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={onAddSlab}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            Add slab
          </Button>
        </div>
      </div>

      <div
        className="h-128 w-full overflow-hidden rounded-xl border border-border bg-muted/20"
        data-testid="po-release-strategy-flow-canvas"
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodeClick={handleNodeClick}
          onPaneClick={() => setSelectedNodeId(null)}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.45}
          maxZoom={1.5}
          nodesConnectable={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </div>

      {/* Inline Selected Node Inspector */}
      {selectedNode?.data.kind === "slab" && (() => {
        const d = selectedNode.data;
        const slab = slabs[d.slabIndex];
        if (!slab) return null;
        return (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>Edit slab · {slab.label}</CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => onAddStepToSlab(d.slabIndex)}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  Add approver step
                </Button>
                {slabs.length > 1 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      onRemoveSlab(d.slabIndex);
                      setSelectedNodeId(null);
                    }}
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                    Remove slab
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="flow-slab-label" className="text-xs font-medium">
                  Slab label
                </Label>
                <Input
                  id="flow-slab-label"
                  size="sm"
                  value={slab.label}
                  onChange={(e) =>
                    onUpdateSlab(d.slabIndex, { label: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="flow-slab-min" className="text-xs font-medium">
                  Minimum amount (₹)
                </Label>
                <Input
                  id="flow-slab-min"
                  size="sm"
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  value={slab.minAmount}
                  onChange={(e) =>
                    onUpdateSlab(d.slabIndex, { minAmount: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="flow-slab-max" className="text-xs font-medium">
                  Maximum amount (₹, blank = unlimited)
                </Label>
                <Input
                  id="flow-slab-max"
                  size="sm"
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  placeholder="Unlimited"
                  value={slab.maxAmount ?? ""}
                  onChange={(e) =>
                    onUpdateSlab(d.slabIndex, {
                      maxAmount: e.target.value.trim() || null,
                    })
                  }
                />
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {selectedNode?.data.kind === "step" && (() => {
        const d = selectedNode.data;
        const slab = slabs[d.slabIndex];
        const step = slab?.steps[d.stepIndex];
        if (!slab || !step) return null;
        return (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>
                Edit Step L{step.stepOrder} · {slab.label}
              </CardTitle>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  onRemoveStepFromSlab(d.slabIndex, d.stepIndex);
                  setSelectedNodeId(null);
                }}
              >
                <TrashIcon className="size-3.5" aria-hidden="true" />
                Remove step
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="flow-step-label" className="text-xs font-medium">
                  Approver step label
                </Label>
                <Input
                  id="flow-step-label"
                  size="sm"
                  value={step.label}
                  onChange={(e) =>
                    onUpdateStep(d.slabIndex, d.stepIndex, {
                      label: e.target.value,
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="flow-step-role" className="text-xs font-medium">
                  Required role
                </Label>
                <Select
                  items={ROLE_OPTIONS}
                  value={step.approverRole}
                  onValueChange={(val) => {
                    if (!val) return;
                    const role = val as ApproverRole;
                    const defaultLabel =
                      role === "accountant"
                        ? "Assistant Manager"
                        : role === "admin"
                          ? "Senior Manager"
                          : "Managing Director";
                    onUpdateStep(d.slabIndex, d.stepIndex, {
                      approverRole: role,
                      label: defaultLabel,
                    });
                  }}
                >
                  <SelectTrigger id="flow-step-role" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        );
      })()}
    </div>
  );
}

export function PoReleaseStrategyFlowCanvas(
  props: PoReleaseStrategyFlowCanvasProps,
) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
