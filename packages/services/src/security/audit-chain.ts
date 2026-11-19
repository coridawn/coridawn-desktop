import crypto from "node:crypto";

export interface AuditLogEntry {
  id: string;
  companyId: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
  changes: Record<string, unknown>;
  previousHash: string;
  currentHash: string;
}

/**
 * Calculates a cryptographic SHA-256 hash for an audit log entry chained to the previous entry's hash.
 */
export function computeAuditEntryHash(
  previousHash: string,
  entry: Omit<AuditLogEntry, "previousHash" | "currentHash">,
): string {
  const content = `${previousHash}|${entry.companyId}|${entry.userId}|${entry.action}|${entry.entityType}|${entry.entityId}|${entry.timestamp}|${JSON.stringify(entry.changes)}`;
  return crypto.createHash("sha256").update(content).digest("hex");
}

/**
 * Validates the cryptographic integrity of an append-only audit log chain.
 * Detects any tampering, alteration, or out-of-order reordering.
 */
export function verifyAuditChain(entries: AuditLogEntry[]): {
  valid: boolean;
  tamperedIndex?: number;
  reason?: string;
} {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;

    // 1. Verify previousHash matches previous entry's currentHash
    if (i === 0) {
      if (
        entry.previousHash !== "GENESIS_HASH_00000000000000000000000000000000"
      ) {
        return {
          valid: false,
          tamperedIndex: 0,
          reason: "Genesis block previous hash is invalid.",
        };
      }
    } else {
      const prev = entries[i - 1]!;
      if (entry.previousHash !== prev.currentHash) {
        return {
          valid: false,
          tamperedIndex: i,
          reason: `Hash pointer broken between entries #${i - 1} and #${i}.`,
        };
      }
    }

    // 2. Recompute current entry hash
    const expectedHash = computeAuditEntryHash(entry.previousHash, entry);
    if (entry.currentHash !== expectedHash) {
      return {
        valid: false,
        tamperedIndex: i,
        reason: `Entry #${i} content has been modified or forged (hash mismatch).`,
      };
    }
  }

  return { valid: true };
}
