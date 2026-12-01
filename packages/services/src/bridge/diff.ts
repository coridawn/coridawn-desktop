import { and, eq, inArray } from "drizzle-orm";
import { schema } from "@indisoftpro/db";

export interface DualModifiedCheckInput {
  mapEntry:
    | {
        lastPayloadHash: string;
        lastSyncedAt: Date;
        lastCoridawnUpdatedAt: Date | null;
      }
    | undefined;
  incomingPayloadHash: string;
  coridawnUpdatedAt: Date | null;
}

/**
 * Returns true (`both_modified` conflict) when both Tally (hash changed) and
 * Coridawn (`updated_at > last_synced_at`) modified the mapped record since last sync.
 */
export function isDualModifiedConflict(input: DualModifiedCheckInput): boolean {
  const { mapEntry, incomingPayloadHash, coridawnUpdatedAt } = input;
  if (!mapEntry) return false;
  if (mapEntry.lastPayloadHash === incomingPayloadHash) return false;
  const effectiveUpdated = coridawnUpdatedAt ?? mapEntry.lastCoridawnUpdatedAt;
  if (!effectiveUpdated) return false;
  return effectiveUpdated.getTime() > mapEntry.lastSyncedAt.getTime() + 1000;
}

/** Batch-loads current `updated_at` timestamps from Coridawn tables for mapped records. */
export async function loadCoridawnUpdatedAtMapInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  companyId: string,
  mapRows: Array<{ entityType: string; coridawnId: string }>,
): Promise<Map<string, Date>> {
  const result = new Map<string, Date>();
  const voucherIds = mapRows
    .filter((m) => m.entityType === "voucher")
    .map((m) => m.coridawnId);
  const accountIds = mapRows
    .filter((m) => m.entityType === "account")
    .map((m) => m.coridawnId);
  const stockIds = mapRows
    .filter((m) => m.entityType === "stock_item")
    .map((m) => m.coridawnId);

  if (voucherIds.length > 0) {
    const rows = await tx
      .select({ id: schema.voucher.id, updatedAt: schema.voucher.updatedAt })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          inArray(schema.voucher.id, voucherIds),
        ),
      );
    for (const r of rows) {
      result.set(`voucher:${r.id}`, r.updatedAt);
    }
  }

  if (accountIds.length > 0) {
    const rows = await tx
      .select({ id: schema.account.id, updatedAt: schema.account.updatedAt })
      .from(schema.account)
      .where(
        and(
          eq(schema.account.companyId, companyId),
          inArray(schema.account.id, accountIds),
        ),
      );
    for (const r of rows) {
      result.set(`account:${r.id}`, r.updatedAt);
    }
  }

  if (stockIds.length > 0) {
    const rows = await tx
      .select({
        id: schema.stockItem.id,
        updatedAt: schema.stockItem.updatedAt,
      })
      .from(schema.stockItem)
      .where(
        and(
          eq(schema.stockItem.companyId, companyId),
          inArray(schema.stockItem.id, stockIds),
        ),
      );
    for (const r of rows) {
      result.set(`stock_item:${r.id}`, r.updatedAt);
    }
  }

  return result;
}
