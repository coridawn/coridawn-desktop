import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  splitHighlightSegments,
  stripCommandPrefix,
} from "../highlight-match";

describe("CommandPalette HighlightMatch segment splitter", () => {
  it("strips leading > and / mode prefixes cleanly", () => {
    assert.equal(stripCommandPrefix("  > new sale "), "new sale");
    assert.equal(stripCommandPrefix("/reports"), "reports");
    assert.equal(stripCommandPrefix("  cost cent  "), "cost cent");
  });

  it("produces contiguous match across multi-word phrases without breaking word spacing", () => {
    const segs = splitHighlightSegments("Cost centres", "cost cent");
    assert.deepEqual(segs, [
      { text: "Cost cent", match: true },
      { text: "res", match: false },
    ]);
    assert.equal(segs.map((s) => s.text).join(""), "Cost centres");
  });

  it("preserves exact prefix, match, and suffix substrings when match is internal", () => {
    const segs = splitHighlightSegments(
      "Accounting › Cost centres",
      "/cost cent",
    );
    assert.deepEqual(segs, [
      { text: "Accounting › ", match: false },
      { text: "Cost cent", match: true },
      { text: "res", match: false },
    ]);
    assert.equal(segs.map((s) => s.text).join(""), "Accounting › Cost centres");
  });

  it("handles > action prefix queries and case-insensitive matches", () => {
    const segs = splitHighlightSegments("New Sale Invoice", ">sale");
    assert.deepEqual(segs, [
      { text: "New ", match: false },
      { text: "Sale", match: true },
      { text: " Invoice", match: false },
    ]);
  });

  it("returns single non-matching segment when query is empty or absent", () => {
    assert.deepEqual(splitHighlightSegments("Profit & Loss", ""), [
      { text: "Profit & Loss", match: false },
    ]);
    assert.deepEqual(splitHighlightSegments("Profit & Loss", "inventory"), [
      { text: "Profit & Loss", match: false },
    ]);
  });
});
