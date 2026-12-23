import { describe, expect, it } from "vitest";
import {
  enqueueOutboxItem,
  pruneSyncedOutboxItems,
  summarizeOutbox,
  updateOutboxItemStatus,
} from "../offline-outbox";

describe("offline-outbox (P8-04)", () => {
  it("enqueues idempotently without duplicating existing keys", () => {
    const initial = enqueueOutboxItem([], {
      idempotencyKey: "scan_001",
      entityType: "scan",
      payload: { code: "8901058000115", action: "add_to_bill" },
      nowIso: "2026-12-23T10:00:00.000Z",
    });
    expect(initial).toHaveLength(1);

    const duplicate = enqueueOutboxItem(initial, {
      idempotencyKey: "scan_001",
      entityType: "scan",
      payload: { code: "8901058000115", action: "add_to_bill" },
      nowIso: "2026-12-23T10:01:00.000Z",
    });
    expect(duplicate).toHaveLength(1);
    expect(duplicate[0]?.createdAt).toBe("2026-12-23T10:00:00.000Z");
  });

  it("tracks syncing, failed, and synced transitions and prunes synced rows", () => {
    let items = enqueueOutboxItem([], {
      idempotencyKey: "scan_a",
      entityType: "scan",
      payload: { code: "SKU-1" },
    });
    items = enqueueOutboxItem(items, {
      idempotencyKey: "scan_b",
      entityType: "scan",
      payload: { code: "SKU-2" },
    });

    items = updateOutboxItemStatus(items, "scan_a", "syncing");
    items = updateOutboxItemStatus(items, "scan_a", "synced");
    items = updateOutboxItemStatus(items, "scan_b", "syncing");
    items = updateOutboxItemStatus(items, "scan_b", "failed", "Timeout");

    expect(items[0]?.attempts).toBe(1);
    expect(items[1]?.lastError).toBe("Timeout");

    const summary = summarizeOutbox(items);
    expect(summary).toEqual({
      pendingCount: 0,
      syncingCount: 0,
      failedCount: 1,
      totalQueued: 1,
    });

    const pruned = pruneSyncedOutboxItems(items);
    expect(pruned).toHaveLength(1);
    expect(pruned[0]?.idempotencyKey).toBe("scan_b");
  });
});
