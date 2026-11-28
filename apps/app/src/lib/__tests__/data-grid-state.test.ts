import assert from "node:assert/strict";
import test from "node:test";
import type { RowSelectionState } from "@tanstack/react-table";
import {
  areSelectedIdsEqual,
  pruneSelectedIds,
  toRowSelectionState,
  updateSelectedIds,
} from "../data-grid-state";

test("updateSelectedIds deduplicates selection and never leaks or multiplies hidden IDs when filtered", () => {
  const allIds = Array.from({ length: 15 }, (_, idx) => `item-${idx + 1}`);
  const bearingsOnly = new Set(["item-1"]);

  // Bug reproduction: 15 items were selected, then table filtered to 1 item ("item-1").
  // Toggling header select-all or row checkbox repeatedly must never exceed filtered count (1).
  let selected = allIds;

  // Clicking row checkbox to deselect item-1 under active 1-row filter
  selected = updateSelectedIds(
    (prev) => {
      const next = { ...prev };
      delete next["item-1"];
      return next;
    },
    selected,
    bearingsOnly,
  );
  assert.deepEqual(selected, []);

  // Re-selecting item-1 and toggling repeatedly via header/row updaters keeps count <= 1
  for (let i = 0; i < 5; i += 1) {
    selected = updateSelectedIds({ "item-1": true }, selected, bearingsOnly);
    assert.deepEqual(selected, ["item-1"]);
  }

  // Unchecking all visible checkboxes drops count immediately back to 0
  selected = updateSelectedIds(
    { "item-1": false } as unknown as RowSelectionState,
    selected,
    bearingsOnly,
  );
  assert.deepEqual(selected, []);
  assert.deepEqual(toRowSelectionState(selected), {});
});

test("updateSelectedIds respects header select-all strictly on visible filtered rows", () => {
  const visiblePage = new Set(["item-2", "item-3"]);
  // Even if updater tries to pass truthy hidden keys or false keys, only visible truthy keys survive
  const next = updateSelectedIds(
    {
      "item-1": true,
      "item-2": true,
      "item-3": true,
      "item-4": false,
    } as unknown as RowSelectionState,
    ["item-2", "item-2"],
    visiblePage,
  );
  assert.deepEqual(next, ["item-2", "item-3"]);

  const cleared = updateSelectedIds({}, next, visiblePage);
  assert.deepEqual(cleared, []);
});

test("pruneSelectedIds removes hidden IDs across filter/search/tab changes", () => {
  const previousSelected = ["item-1", "item-2", "item-2", "item-3"];
  const afterFilterVisible = new Set(["item-2", "item-9"]);
  const pruned = pruneSelectedIds(previousSelected, afterFilterVisible);
  assert.deepEqual(pruned, ["item-2"]);
  assert.equal(areSelectedIdsEqual(pruned, ["item-2"]), true);
  assert.equal(areSelectedIdsEqual(pruned, previousSelected), false);
});
