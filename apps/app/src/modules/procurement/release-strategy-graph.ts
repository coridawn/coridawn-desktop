import Decimal from "decimal.js";
import type { Edge, Node } from "@xyflow/react";
import type {
  ApproverRole,
  ReleaseStrategySlab,
} from "@indisoftpro/services/procurement";

export type TriggerNodeData = {
  kind: "trigger";
  slabCount: number;
  isActive: boolean;
  allowSelfApproval: boolean;
  simAmount: string;
};

export type SlabNodeData = {
  kind: "slab";
  slabIndex: number;
  slabId: string;
  label: string;
  minAmount: string;
  maxAmount: string | null;
  stepCount: number;
  isMatched: boolean;
  isSelected: boolean;
};

export type StepNodeData = {
  kind: "step";
  slabIndex: number;
  slabId: string;
  stepIndex: number;
  stepOrder: number;
  label: string;
  approverRole: ApproverRole;
  isMatched: boolean;
  isSelected: boolean;
};

export type OutcomeNodeData = {
  kind: "outcome";
  slabIndex: number;
  slabId: string;
  autoApproved: boolean;
  isMatched: boolean;
};

export type ReleaseStrategyNodeData =
  | TriggerNodeData
  | SlabNodeData
  | StepNodeData
  | OutcomeNodeData;

export type ReleaseStrategyNode = Node<ReleaseStrategyNodeData>;

export interface BuildReleaseStrategyGraphInput {
  slabs: ReadonlyArray<ReleaseStrategySlab>;
  isActive: boolean;
  allowSelfApproval: boolean;
  simAmount: string;
  selectedNodeId: string | null;
}

export interface BuildReleaseStrategyGraphResult {
  nodes: ReleaseStrategyNode[];
  edges: Edge[];
  matchedSlabId: string | null;
}

export function findMatchedSlabId(
  slabs: ReadonlyArray<ReleaseStrategySlab>,
  simAmount: string,
): string | null {
  let amt: Decimal;
  try {
    amt = new Decimal((simAmount ?? "").trim() || "0");
  } catch {
    return null;
  }
  const sorted = [...slabs].sort((a, b) =>
    new Decimal(a.minAmount || "0").comparedTo(new Decimal(b.minAmount || "0")),
  );
  for (const s of sorted) {
    const min = new Decimal(s.minAmount || "0");
    const max =
      s.maxAmount !== null && s.maxAmount !== ""
        ? new Decimal(s.maxAmount)
        : null;
    if (amt.gte(min) && (max === null || amt.lte(max))) {
      return s.id;
    }
  }
  return null;
}

const LANE_GAP_Y = 148;
const COL_TRIGGER_X = 0;
const COL_SLAB_X = 290;
const COL_STEP_START_X = 610;
const COL_STEP_GAP_X = 270;

/**
 * Pure deterministic layout builder mapping `ReleaseStrategySlab[]` into
 * `@xyflow/react` nodes & edges with active-route highlighting for the simulator.
 */
export function buildReleaseStrategyGraph(
  input: BuildReleaseStrategyGraphInput,
): BuildReleaseStrategyGraphResult {
  const { slabs, isActive, allowSelfApproval, simAmount, selectedNodeId } =
    input;
  const matchedSlabId = isActive ? findMatchedSlabId(slabs, simAmount) : null;

  const nodes: ReleaseStrategyNode[] = [];
  const edges: Edge[] = [];

  const totalHeight = Math.max(1, slabs.length) * LANE_GAP_Y;
  const triggerY = Math.max(0, (totalHeight - LANE_GAP_Y) / 2);

  const triggerId = "po-trigger";
  nodes.push({
    id: triggerId,
    type: "poTrigger",
    position: { x: COL_TRIGGER_X, y: triggerY },
    draggable: false,
    data: {
      kind: "trigger",
      slabCount: slabs.length,
      isActive,
      allowSelfApproval,
      simAmount,
    },
  });

  const maxStepsAcrossSlabs = slabs.reduce(
    (max, s) => Math.max(max, s.steps.length),
    0,
  );
  const outcomeColX =
    COL_STEP_START_X + Math.max(1, maxStepsAcrossSlabs) * COL_STEP_GAP_X;

  slabs.forEach((slab, slabIndex) => {
    const laneY = slabIndex * LANE_GAP_Y;
    const isMatched = matchedSlabId === slab.id;
    const slabNodeId = `slab:${slab.id}`;

    nodes.push({
      id: slabNodeId,
      type: "slabBranch",
      position: { x: COL_SLAB_X, y: laneY },
      draggable: false,
      data: {
        kind: "slab",
        slabIndex,
        slabId: slab.id,
        label: slab.label,
        minAmount: slab.minAmount,
        maxAmount: slab.maxAmount,
        stepCount: slab.steps.length,
        isMatched,
        isSelected: selectedNodeId === slabNodeId,
      },
    });

    edges.push({
      id: `e:${triggerId}->${slabNodeId}`,
      source: triggerId,
      target: slabNodeId,
      type: "smoothstep",
      animated: isMatched,
      className: isMatched
        ? "stroke-primary stroke-2"
        : "stroke-border stroke-1",
    });

    let prevNodeId = slabNodeId;

    slab.steps.forEach((step, stepIndex) => {
      const stepNodeId = `step:${slab.id}:${stepIndex}`;
      nodes.push({
        id: stepNodeId,
        type: "approverStep",
        position: {
          x: COL_STEP_START_X + stepIndex * COL_STEP_GAP_X,
          y: laneY,
        },
        draggable: false,
        data: {
          kind: "step",
          slabIndex,
          slabId: slab.id,
          stepIndex,
          stepOrder: step.stepOrder,
          label: step.label,
          approverRole: step.approverRole,
          isMatched,
          isSelected: selectedNodeId === stepNodeId,
        },
      });

      edges.push({
        id: `e:${prevNodeId}->${stepNodeId}`,
        source: prevNodeId,
        target: stepNodeId,
        type: "smoothstep",
        animated: isMatched,
        className: isMatched
          ? "stroke-primary stroke-2"
          : "stroke-border stroke-1",
      });

      prevNodeId = stepNodeId;
    });

    const outcomeNodeId = `outcome:${slab.id}`;
    nodes.push({
      id: outcomeNodeId,
      type: "approvedOutcome",
      position: { x: outcomeColX, y: laneY },
      draggable: false,
      data: {
        kind: "outcome",
        slabIndex,
        slabId: slab.id,
        autoApproved: slab.steps.length === 0,
        isMatched,
      },
    });

    edges.push({
      id: `e:${prevNodeId}->${outcomeNodeId}`,
      source: prevNodeId,
      target: outcomeNodeId,
      type: "smoothstep",
      animated: isMatched,
      className: isMatched
        ? "stroke-primary stroke-2"
        : "stroke-border stroke-1",
    });
  });

  return { nodes, edges, matchedSlabId };
}
