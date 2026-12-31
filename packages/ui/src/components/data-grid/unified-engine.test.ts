import assert from "node:assert/strict";
import test from "node:test";
import Decimal from "decimal.js";
import type { Column } from "@tanstack/react-table";
import type { UnifiedTableFeatures } from "./features";
import {
  computeColumnAggregate,
  formatIndianDecimal,
} from "./components/AggregateFooter";
import { stripTrailingZeros } from "./cell-types";
import {
  invalidateGridResource,
  prefetchGridQuery,
} from "./hooks/useGridQueryCache";
import { getPinnedColumnStyles } from "../ui/data-grid";
import type { GridQuery, GridResult } from "./types";

function makeMockColumn(opts: {
  id: string;
  pinned?: false | "left" | "right" | "start" | "end";
  startOffset?: number;
  afterOffset?: number;
  isLastStart?: boolean;
  isFirstEnd?: boolean;
}): Column<UnifiedTableFeatures, Record<string, unknown>, unknown> {
  const {
    id,
    pinned = false,
    startOffset = 0,
    afterOffset = 0,
    isLastStart = false,
    isFirstEnd = false,
  } = opts;
  return {
    id,
    getIsPinned: () => pinned,
    getStart: () => startOffset,
    getAfter: () => afterOffset,
    getIsLastColumn: (side?: string) =>
      side === "left" || side === "start" ? isLastStart : false,
    getIsFirstColumn: (side?: string) =>
      side === "right" || side === "end" ? isFirstEnd : false,
  } as unknown as Column<
    UnifiedTableFeatures,
    Record<string, unknown>,
    unknown
  >;
}

test("formatIndianDecimal formats crore/lakh grouping and negatives accurately", () => {
  assert.equal(
    formatIndianDecimal(new Decimal("1234567.89"), 2, "₹"),
    "₹12,34,567.89",
  );
  assert.equal(
    formatIndianDecimal(new Decimal("-125000.50"), 2, "₹"),
    "₹-1,25,000.50",
  );
  assert.equal(formatIndianDecimal(new Decimal("999.10"), 2), "999.10");
});

test("computeColumnAggregate uses Decimal precision without IEEE-754 drift", () => {
  assert.equal(
    computeColumnAggregate("sum", ["0.1", "0.2", "100000.05"], "₹"),
    "₹1,00,000.35",
  );
  assert.equal(computeColumnAggregate("average", ["10", "20", "30"]), "20.00");
  assert.equal(
    computeColumnAggregate("min", ["250.5", "40.25", "100"]),
    "40.25",
  );
  assert.equal(
    computeColumnAggregate("max", ["250.5", "40.25", "100"]),
    "250.50",
  );
  assert.equal(computeColumnAggregate("count", ["a", "", null, "b"]), "2");
  assert.equal(
    computeColumnAggregate("distinct", ["gst", "tds", "gst", ""]),
    "2",
  );
  assert.equal(
    computeColumnAggregate("unique", ["gst", "tds", "gst", ""]),
    "2",
  );
  assert.equal(computeColumnAggregate("empty", ["a", "", null, "  "]), "3");
  assert.equal(computeColumnAggregate("filled", ["a", "", null, "b"]), "50%");
  assert.equal(computeColumnAggregate("none", ["1", "2"]), "");
});

test("stripTrailingZeros removes raw Postgres numeric trailing zeros accurately", () => {
  assert.equal(stripTrailingZeros("72000.000000"), "72000");
  assert.equal(stripTrailingZeros("72000.500000"), "72000.50");
  assert.equal(stripTrailingZeros("72000.125000"), "72000.125");
  assert.equal(stripTrailingZeros("0.000000"), "0");
  assert.equal(stripTrailingZeros("₹1,250.00"), "1250");
  assert.equal(stripTrailingZeros(""), "");
  assert.equal(stripTrailingZeros(null), "");
  assert.equal(stripTrailingZeros(undefined), "");
});

test("getPinnedColumnStyles calculates multi-column sticky offsets and scroll-gated shadows", () => {
  const colLeft1 = makeMockColumn({
    id: "voucherNumber",
    pinned: "start",
    startOffset: 44,
    isLastStart: false,
  });
  const left1 = getPinnedColumnStyles(colLeft1, true, true);
  assert.equal(left1.style.position, "sticky");
  assert.equal(left1.style.left, "44px");
  assert.equal(left1.edgeClass, undefined);

  const colLeftEdge = makeMockColumn({
    id: "date",
    pinned: "start",
    startOffset: 192,
    isLastStart: true,
  });
  assert.equal(
    getPinnedColumnStyles(colLeftEdge, false, true).edgeClass,
    undefined,
  );
  assert.equal(
    getPinnedColumnStyles(colLeftEdge, true, true).edgeClass,
    "cd-grid-pinned-left-edge",
  );

  const colRightEdge = makeMockColumn({
    id: "amount",
    pinned: "end",
    afterOffset: 56,
    isFirstEnd: true,
  });
  const rightScrolled = getPinnedColumnStyles(colRightEdge, true, true);
  assert.equal(rightScrolled.style.right, "56px");
  assert.equal(rightScrolled.edgeClass, "cd-grid-pinned-right-edge");

  const unpinned = makeMockColumn({ id: "party", pinned: false });
  const unpinnedRes = getPinnedColumnStyles(unpinned, true, true);
  assert.equal(unpinnedRes.style.position, undefined);
  assert.equal(unpinnedRes.style.width, "calc(var(--col-party-size) * 1px)");
});

test("prefetchGridQuery caches results per tenant and invalidateGridResource forces revalidation", async () => {
  let fetches = 0;
  const query: GridQuery = {
    entity: "items",
    filters: [],
    sort: [],
    group: [],
    search: "",
    columns: ["name"],
    cursor: null,
    limit: 50,
  };
  const fetcher = async (): Promise<GridResult<{ id: string }>> => {
    fetches += 1;
    return {
      rows: [{ id: `row-${fetches}` }],
      nextCursor: null,
      total: 1,
      totalEstimated: false,
      aggregates: {},
      groups: [],
    };
  };

  await prefetchGridQuery("tenant-a", "items", query, fetcher, 60_000);
  await prefetchGridQuery("tenant-a", "items", query, fetcher, 60_000);
  assert.equal(fetches, 1, "should serve cached entry within staleTimeMs");

  // Different tenant isolation
  await prefetchGridQuery("tenant-b", "items", query, fetcher, 60_000);
  assert.equal(fetches, 2, "tenant-b must not reuse tenant-a cache");

  // Invalidate tenant-a only
  invalidateGridResource("items", "tenant-a");
  await prefetchGridQuery("tenant-a", "items", query, fetcher, 60_000);
  await prefetchGridQuery("tenant-b", "items", query, fetcher, 60_000);
  assert.equal(
    fetches,
    3,
    "only tenant-a should refetch after scoped invalidation",
  );
});
