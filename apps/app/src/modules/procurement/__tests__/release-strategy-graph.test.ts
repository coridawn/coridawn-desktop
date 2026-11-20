import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PO_RELEASE_SLABS } from "@indisoftpro/services/procurement";
import { buildReleaseStrategyGraph } from "../release-strategy-graph";

describe("buildReleaseStrategyGraph (@xyflow/react canvas layout)", () => {
  it("builds trigger, slab, step, and outcome nodes with animated active route for ₹35,000", () => {
    const graph = buildReleaseStrategyGraph({
      slabs: DEFAULT_PO_RELEASE_SLABS,
      isActive: true,
      allowSelfApproval: false,
      simAmount: "35000.00",
      selectedNodeId: "slab:slab-l2",
    });

    // 1 trigger + 4 slabs + (0 + 1 + 2 + 3) steps + 4 outcomes = 15 nodes
    assert.equal(graph.nodes.length, 15);
    // 4 trigger->slab + 6 step edges + 4 final->outcome = 14 edges
    assert.equal(graph.edges.length, 14);
    assert.equal(graph.matchedSlabId, "slab-l2");

    // Active lane edges: trigger->slab-l2, slab-l2->step0, step0->step1, step1->outcome:slab-l2 (4 animated edges)
    const animatedEdges = graph.edges.filter((e) => e.animated);
    assert.equal(animatedEdges.length, 4);
    assert.deepEqual(
      animatedEdges.map((e) => e.target),
      [
        "slab:slab-l2",
        "step:slab-l2:0",
        "step:slab-l2:1",
        "outcome:slab-l2",
      ],
    );

    const selected = graph.nodes.find((n) => n.id === "slab:slab-l2");
    assert.equal(
      selected?.data.kind === "slab" && selected.data.isSelected,
      true,
    );
  });

  it("highlights direct 0-step auto-approval lane for ₹3,000 and disables highlights when inactive", () => {
    const autoGraph = buildReleaseStrategyGraph({
      slabs: DEFAULT_PO_RELEASE_SLABS,
      isActive: true,
      allowSelfApproval: false,
      simAmount: "3000.00",
      selectedNodeId: null,
    });
    assert.equal(autoGraph.matchedSlabId, "slab-auto");
    const animatedAuto = autoGraph.edges.filter((e) => e.animated);
    assert.deepEqual(
      animatedAuto.map((e) => e.target),
      ["slab:slab-auto", "outcome:slab-auto"],
    );

    const inactiveGraph = buildReleaseStrategyGraph({
      slabs: DEFAULT_PO_RELEASE_SLABS,
      isActive: false,
      allowSelfApproval: false,
      simAmount: "35000.00",
      selectedNodeId: null,
    });
    assert.equal(inactiveGraph.matchedSlabId, null);
    assert.equal(inactiveGraph.edges.filter((e) => e.animated).length, 0);
  });
});
