import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { and, asc, eq, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { assertAuthorized } from "../security/rbac";
import { isBridgeWritebackEnabled } from "../tally/xml-export";
import type { AuthenticatedBridgeDevice } from "./auth";

type DbSql = ReturnType<typeof createSql>;

export const DEFAULT_INITIAL_IMPORT_MAX_MB = 50;
export const MAX_SINGLE_CHUNK_BYTES = 4 * 1024 * 1024;
export const DEFAULT_ARTIFACT_TTL_HOURS = 24;

export interface BridgeCompanySettingsView {
  companyId: string;
  approvalMode: "manual" | "auto_valid" | "auto_per_entity";
  autoApproveValueCap: string;
  entityRules: Record<string, unknown>;
  initialImportMaxMb: number;
  pollIntervalSeconds: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  writebackEnabled: boolean;
  entitlementBypass: boolean;
}

function toSettingsView(
  row: typeof schema.bridgeCompanySettings.$inferSelect,
): BridgeCompanySettingsView {
  return {
    companyId: row.companyId,
    approvalMode:
      row.approvalMode === "auto_valid" ||
      row.approvalMode === "auto_per_entity"
        ? row.approvalMode
        : "manual",
    autoApproveValueCap: row.autoApproveValueCap,
    entityRules: (row.entityRules as Record<string, unknown>) ?? {},
    initialImportMaxMb: row.initialImportMaxMb,
    pollIntervalSeconds: row.pollIntervalSeconds,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
    writebackEnabled: row.writebackEnabled,
    entitlementBypass: row.entitlementBypass,
  };
}

function resolveEncryptionKey(): Buffer | null {
  const raw = process.env.BRIDGE_PAYLOAD_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32) return b64;
  throw new Error(
    "BRIDGE_PAYLOAD_ENCRYPTION_KEY must be 32 bytes (64 hex chars or 32-byte base64)",
  );
}

function sealChunkPayload(rawUtf8Bytes: Buffer): {
  encoding: "gzip+utf8" | "gzip+aes-256-gcm";
  payloadBytes: Buffer;
} {
  const gz = gzipSync(rawUtf8Bytes);
  const key = resolveEncryptionKey();
  if (!key) {
    return { encoding: "gzip+utf8", payloadBytes: gz };
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(gz), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encoding: "gzip+aes-256-gcm",
    payloadBytes: Buffer.concat([iv, tag, encrypted]),
  };
}

function unsealChunkPayload(encoding: string, payloadBytes: Buffer): string {
  if (encoding === "utf8") {
    return payloadBytes.toString("utf8");
  }
  if (encoding === "gzip+utf8") {
    return gunzipSync(payloadBytes).toString("utf8");
  }
  if (encoding === "gzip+aes-256-gcm") {
    const key = resolveEncryptionKey();
    if (!key) {
      throw new Error(
        "BRIDGE_PAYLOAD_ENCRYPTION_KEY is required to decrypt bridge_sync_artifact",
      );
    }
    const iv = payloadBytes.subarray(0, 12);
    const tag = payloadBytes.subarray(12, 28);
    const ciphertext = payloadBytes.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const gz = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return gunzipSync(gz).toString("utf8");
  }
  throw new Error(`Unsupported bridge chunk encoding: ${encoding}`);
}

export async function getOrCreateBridgeSettings(
  companyId: string,
  userId: string,
  sqlInstance?: DbSql,
): Promise<BridgeCompanySettingsView> {
  const sql = sqlInstance ?? createSql();
  return withTenantTx(sql, companyId, userId, async (tx) => {
    await tx
      .insert(schema.bridgeCompanySettings)
      .values({ companyId })
      .onConflictDoNothing({ target: schema.bridgeCompanySettings.companyId });
    const [row] = await tx
      .select()
      .from(schema.bridgeCompanySettings)
      .where(eq(schema.bridgeCompanySettings.companyId, companyId))
      .limit(1);
    return toSettingsView(row!);
  });
}

export async function updateBridgeSettings(input: {
  companyId: string;
  userId: string;
  role: string;
  patch: Partial<{
    approvalMode: "manual" | "auto_valid" | "auto_per_entity";
    autoApproveValueCap: string;
    entityRules: Record<string, unknown>;
    initialImportMaxMb: number;
    pollIntervalSeconds: number;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
    writebackEnabled: boolean;
  }>;
  sql?: DbSql;
}): Promise<BridgeCompanySettingsView> {
  assertAuthorized(input.role, "settings:manage");
  if (input.patch.writebackEnabled === true && !isBridgeWritebackEnabled()) {
    throw new Error(
      "BRIDGE_WRITEBACK_DISABLED: Two-way write-back is disabled by platform configuration.",
    );
  }
  const sql = input.sql ?? createSql();
  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    await tx
      .insert(schema.bridgeCompanySettings)
      .values({ companyId: input.companyId })
      .onConflictDoNothing({ target: schema.bridgeCompanySettings.companyId });

    const [updated] = await tx
      .update(schema.bridgeCompanySettings)
      .set({
        ...(input.patch.approvalMode !== undefined
          ? { approvalMode: input.patch.approvalMode }
          : {}),
        ...(input.patch.autoApproveValueCap !== undefined
          ? { autoApproveValueCap: input.patch.autoApproveValueCap }
          : {}),
        ...(input.patch.entityRules !== undefined
          ? { entityRules: input.patch.entityRules }
          : {}),
        ...(input.patch.initialImportMaxMb !== undefined
          ? { initialImportMaxMb: input.patch.initialImportMaxMb }
          : {}),
        ...(input.patch.pollIntervalSeconds !== undefined
          ? {
              pollIntervalSeconds: Math.max(
                60,
                Math.min(3600, input.patch.pollIntervalSeconds),
              ),
            }
          : {}),
        ...(input.patch.quietHoursStart !== undefined
          ? { quietHoursStart: input.patch.quietHoursStart }
          : {}),
        ...(input.patch.quietHoursEnd !== undefined
          ? { quietHoursEnd: input.patch.quietHoursEnd }
          : {}),
        ...(input.patch.writebackEnabled !== undefined
          ? { writebackEnabled: input.patch.writebackEnabled }
          : {}),
        updatedBy: input.userId,
        updatedAt: new Date(),
      })
      .where(eq(schema.bridgeCompanySettings.companyId, input.companyId))
      .returning();

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_settings_updated",
      entityType: "bridge_company_settings",
      entityId: input.companyId,
      changes: input.patch,
    });

    return toSettingsView(updated!);
  });
}

export async function hasPostedBridgeBaselineInTx(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  companyId: string,
): Promise<boolean> {
  const rows = (await tx.execute(drizzleSql`
    SELECT 1 AS ok
    FROM bridge_sync_batch
    WHERE company_id = ${companyId}::uuid
      AND status = 'committed'
    LIMIT 1
  `)) as Array<{ ok: number }>;
  return rows.length > 0;
}

export async function enqueueBridgeSyncJob(input: {
  companyId: string;
  userId: string;
  role?: string;
  kind: "initial" | "incremental" | "file_upload" | "reconcile_deletes";
  fromDate?: string | null;
  toDate?: string | null;
  deviceId?: string | null;
  cursorBefore?: number | null;
  sql?: DbSql;
}): Promise<{ jobId: string; status: string }> {
  if (input.role) {
    assertAuthorized(input.role, "voucher:draft");
  }
  const sql = input.sql ?? createSql();
  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    let resolvedKind = input.kind;
    if (resolvedKind === "incremental") {
      const hasBaseline = await hasPostedBridgeBaselineInTx(
        tx,
        input.companyId,
      );
      if (!hasBaseline) {
        resolvedKind = "initial";
      }
    }
    const [job] = await tx
      .insert(schema.bridgeSyncJob)
      .values({
        companyId: input.companyId,
        deviceId: input.deviceId ?? null,
        kind: resolvedKind,
        status: "queued",
        fromDate: input.fromDate ?? null,
        toDate: input.toDate ?? null,
        cursorBefore: input.cursorBefore ?? null,
        requestedBy: input.userId,
      })
      .returning({
        id: schema.bridgeSyncJob.id,
        status: schema.bridgeSyncJob.status,
      });

    return { jobId: job!.id, status: job!.status };
  });
}

export interface ClaimedBridgeJob {
  jobId: string;
  kind: string;
  fromDate: string | null;
  toDate: string | null;
  cursorBefore: number | null;
  hasPostedBaseline: boolean;
  syncMode: "full" | "incremental";
}

/**
 * Claims the oldest queued sync job for this company/device atomically using
 * `FOR UPDATE SKIP LOCKED` inside the device's `FORCE RLS` transaction.
 */
export async function claimNextBridgeSyncJob(
  device: AuthenticatedBridgeDevice,
  sqlInstance?: DbSql,
): Promise<ClaimedBridgeJob | null> {
  const sql = sqlInstance ?? createSql();
  return withTenantTx(sql, device.companyId, device.userId, async (tx) => {
    const rows = (await tx.execute(drizzleSql`
      SELECT id::text AS id, kind, from_date::text AS "fromDate", to_date::text AS "toDate", cursor_before AS "cursorBefore"
      FROM bridge_sync_job
      WHERE company_id = ${device.companyId}::uuid
        AND status = 'queued'
        AND (device_id IS NULL OR device_id = ${device.deviceId}::uuid)
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    `)) as Array<{
      id: string;
      kind: string;
      fromDate: string | null;
      toDate: string | null;
      cursorBefore: number | null;
    }>;

    const picked = rows[0];
    if (!picked) return null;

    const hasPostedBaseline = await hasPostedBridgeBaselineInTx(
      tx,
      device.companyId,
    );
    const effectiveKind =
      !hasPostedBaseline && picked.kind === "incremental"
        ? "initial"
        : picked.kind;

    await tx
      .update(schema.bridgeSyncJob)
      .set({
        status: "claimed",
        deviceId: device.deviceId,
        kind: effectiveKind,
        claimedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.bridgeSyncJob.id, picked.id),
          eq(schema.bridgeSyncJob.companyId, device.companyId),
        ),
      );

    return {
      jobId: picked.id,
      kind: effectiveKind,
      fromDate: picked.fromDate,
      toDate: picked.toDate,
      cursorBefore:
        picked.cursorBefore !== null ? Number(picked.cursorBefore) : null,
      hasPostedBaseline,
      syncMode: hasPostedBaseline ? "incremental" : "full",
    };
  });
}

export type UploadChunkResult =
  | {
      ok: true;
      replayed: boolean;
      byteLength: number;
      totalJobBytes: number;
    }
  | { ok: false; status: number; code: string; error: string };

/** Uploads a raw XML chunk idempotently with configurable company import size cap enforcement. */
export async function uploadBridgeChunk(input: {
  companyId: string;
  userId: string;
  jobId: string;
  entity: string;
  chunkIndex: number;
  rawXmlText: string;
  sha256Hex?: string;
  sql?: DbSql;
}): Promise<UploadChunkResult> {
  const rawBytes = Buffer.from(input.rawXmlText, "utf8");
  if (rawBytes.length > MAX_SINGLE_CHUNK_BYTES) {
    return {
      ok: false,
      status: 413,
      code: "CHUNK_TOO_LARGE",
      error: `Chunk exceeds ${MAX_SINGLE_CHUNK_BYTES} byte limit.`,
    };
  }

  const computedHash = createHash("sha256").update(rawBytes).digest("hex");
  if (input.sha256Hex && input.sha256Hex.toLowerCase() !== computedHash) {
    return {
      ok: false,
      status: 400,
      code: "CHECKSUM_MISMATCH",
      error: "Uploaded chunk SHA-256 does not match content.",
    };
  }

  const sql = input.sql ?? createSql();
  const settings = await getOrCreateBridgeSettings(
    input.companyId,
    input.userId,
    sql,
  );
  const maxCompanyBytes = settings.initialImportMaxMb * 1024 * 1024;
  const sealed = sealChunkPayload(rawBytes);

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const [job] = await tx
      .select()
      .from(schema.bridgeSyncJob)
      .where(
        and(
          eq(schema.bridgeSyncJob.id, input.jobId),
          eq(schema.bridgeSyncJob.companyId, input.companyId),
        ),
      )
      .for("update");

    if (!job) {
      return {
        ok: false,
        status: 404,
        code: "JOB_NOT_FOUND",
        error: "Sync job not found.",
      };
    }

    const [existing] = await tx
      .select()
      .from(schema.bridgeSyncArtifact)
      .where(
        and(
          eq(schema.bridgeSyncArtifact.jobId, input.jobId),
          eq(schema.bridgeSyncArtifact.entity, input.entity),
          eq(schema.bridgeSyncArtifact.chunkIndex, input.chunkIndex),
        ),
      )
      .limit(1);

    if (existing) {
      if (existing.contentSha256 === computedHash) {
        return {
          ok: true,
          replayed: true,
          byteLength: existing.byteLength,
          totalJobBytes: Number(job.totalBytes),
        };
      }
      return {
        ok: false,
        status: 409,
        code: "CHUNK_HASH_CONFLICT",
        error: "Conflicting chunk content for existing chunk index.",
      };
    }

    const nextTotalBytes = Number(job.totalBytes) + rawBytes.length;
    if (
      (job.kind === "initial" || job.kind === "file_upload") &&
      nextTotalBytes > maxCompanyBytes
    ) {
      return {
        ok: false,
        status: 413,
        code: "IMPORT_SIZE_CAP_EXCEEDED",
        error: `Initial import exceeds configured ${settings.initialImportMaxMb} MB size cap.`,
      };
    }

    const expiresAt = new Date(
      Date.now() + DEFAULT_ARTIFACT_TTL_HOURS * 3600 * 1000,
    );
    await tx.insert(schema.bridgeSyncArtifact).values({
      companyId: input.companyId,
      jobId: input.jobId,
      entity: input.entity,
      chunkIndex: input.chunkIndex,
      contentSha256: computedHash,
      byteLength: rawBytes.length,
      encoding: sealed.encoding,
      payloadBytes: sealed.payloadBytes,
      expiresAt,
    });

    await tx
      .update(schema.bridgeSyncJob)
      .set({
        status: "uploading",
        totalBytes: nextTotalBytes,
        chunksReceived: job.chunksReceived + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.bridgeSyncJob.id, input.jobId));

    return {
      ok: true,
      replayed: false,
      byteLength: rawBytes.length,
      totalJobBytes: nextTotalBytes,
    };
  });
}

export async function readJobArtifactsInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  companyId: string,
  jobId: string,
): Promise<Array<{ entity: string; chunkIndex: number; content: string }>> {
  const rows = await tx
    .select()
    .from(schema.bridgeSyncArtifact)
    .where(
      and(
        eq(schema.bridgeSyncArtifact.companyId, companyId),
        eq(schema.bridgeSyncArtifact.jobId, jobId),
      ),
    )
    .orderBy(
      asc(schema.bridgeSyncArtifact.entity),
      asc(schema.bridgeSyncArtifact.chunkIndex),
    );

  return rows.map((r: typeof schema.bridgeSyncArtifact.$inferSelect) => ({
    entity: r.entity,
    chunkIndex: r.chunkIndex,
    content: unsealChunkPayload(r.encoding, r.payloadBytes),
  }));
}

/**
 * Tightening: Purge raw XML artifacts immediately after successful batch commit
 * so raw XML never persists past commit in Postgres.
 */
export async function purgeBridgeRawArtifactsInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  input: {
    companyId: string;
    jobId: string;
    importJobId?: string | null;
    batchId: string;
  },
): Promise<{ purgedBridgeArtifacts: number; purgedImportArtifacts: number }> {
  const deletedBridge = await tx
    .delete(schema.bridgeSyncArtifact)
    .where(
      and(
        eq(schema.bridgeSyncArtifact.companyId, input.companyId),
        eq(schema.bridgeSyncArtifact.jobId, input.jobId),
      ),
    )
    .returning({ id: schema.bridgeSyncArtifact.id });

  let purgedImportArtifacts = 0;
  if (input.importJobId) {
    const deletedImport = await tx
      .delete(schema.importArtifact)
      .where(eq(schema.importArtifact.jobId, input.importJobId))
      .returning({ id: schema.importArtifact.id });
    purgedImportArtifacts = deletedImport.length;
  }

  await tx
    .update(schema.bridgeSyncBatch)
    .set({ rawPurgedAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.bridgeSyncBatch.id, input.batchId));

  return {
    purgedBridgeArtifacts: deletedBridge.length,
    purgedImportArtifacts,
  };
}

/**
 * Records an explicit fail-fast abort from the desktop agent when TallyPrime drops
 * or errors mid-sync, purging any partial XML chunks uploaded for that failed job.
 */
export async function failBridgeSyncJob(input: {
  companyId: string;
  userId: string;
  deviceId: string;
  jobId: string;
  errorMessage: string;
  sql?: DbSql;
}): Promise<{ ok: true; jobId: string; purgedArtifacts: number }> {
  const sql = input.sql ?? createSql();
  const cleanError =
    input.errorMessage.trim().slice(0, 500) ||
    "Sync aborted due to a TallyPrime connection error.";
  const now = new Date();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const [job] = await tx
      .select()
      .from(schema.bridgeSyncJob)
      .where(
        and(
          eq(schema.bridgeSyncJob.id, input.jobId),
          eq(schema.bridgeSyncJob.companyId, input.companyId),
        ),
      )
      .for("update");

    if (!job) {
      throw new Error("Bridge sync job not found.");
    }

    const deleted = await tx
      .delete(schema.bridgeSyncArtifact)
      .where(
        and(
          eq(schema.bridgeSyncArtifact.companyId, input.companyId),
          eq(schema.bridgeSyncArtifact.jobId, input.jobId),
        ),
      )
      .returning({ id: schema.bridgeSyncArtifact.id });

    await tx
      .update(schema.bridgeSyncJob)
      .set({
        status: "failed",
        lastError: cleanError,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.bridgeSyncJob.id, input.jobId));

    await tx.insert(schema.bridgeEventLog).values({
      companyId: input.companyId,
      deviceId: input.deviceId,
      eventType: "job_failed",
      severity: "error",
      detail: {
        jobId: input.jobId,
        purgedArtifacts: deleted.length,
        error: cleanError,
      },
    });

    return {
      ok: true,
      jobId: input.jobId,
      purgedArtifacts: deleted.length,
    };
  });
}
