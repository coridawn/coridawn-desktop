import { and, desc, eq, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { emitNotificationEventInTx } from "../notifications/events";
import { assertAuthorized } from "../security/rbac";
import { isBridgeWritebackEnabled } from "../tally/xml-export";
import type { AuthenticatedBridgeDevice } from "./auth";

type DbSql = ReturnType<typeof createSql>;

/** Tightening (OQ-10): Default idle polling interval locked to 60s to fit Vercel Hobby budget. */
export const DEFAULT_IDLE_POLL_INTERVAL_SECONDS = 60;
export const ACTIVE_SYNC_POLL_INTERVAL_SECONDS = 5;

export interface RecordHeartbeatInput {
  tallyReachable: boolean;
  tallyCompanyName?: string | null;
  tallyCompanyGuid?: string | null;
  tallyPort?: number;
  agentVersion?: string;
  lastError?: string | null;
  sql?: DbSql;
}

export interface RecordHeartbeatResult {
  ok: true;
  status: "online" | "tally_offline" | "wrong_company";
  pollIntervalSeconds: number;
  expectedTallyCompany: string | null;
  companyHandle: string | null;
  bridgeSettingsPath: string;
  writebackEnabled: boolean;
  hasPostedBaseline: boolean;
  syncMode: "full" | "incremental";
}

function normalizeCompanyName(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function sanitizeErrorSummary(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw
    .trim()
    .replace(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, "[GSTIN]")
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, "[PAN]")
    .slice(0, 240);
}

/** Updates device heartbeat status (`online`, `tally_offline`, or `wrong_company`) under `FORCE RLS`. */
export async function recordBridgeHeartbeat(
  device: AuthenticatedBridgeDevice,
  input: RecordHeartbeatInput,
): Promise<RecordHeartbeatResult> {
  const sql = input.sql ?? createSql();
  const activeCompany = input.tallyCompanyName?.trim() || null;

  let nextStatus: "online" | "tally_offline" | "wrong_company" = "online";
  if (!input.tallyReachable) {
    nextStatus = "tally_offline";
  } else if (
    device.expectedTallyCompany &&
    normalizeCompanyName(activeCompany) !==
      normalizeCompanyName(device.expectedTallyCompany)
  ) {
    nextStatus = "wrong_company";
  }

  const now = new Date();
  const sanitizedError = sanitizeErrorSummary(input.lastError);

  const meta = await withTenantTx(
    sql,
    device.companyId,
    device.userId,
    async (tx) => {
      await tx
        .update(schema.bridgeDevice)
        .set({
          status: nextStatus,
          activeTallyCompany: input.tallyReachable ? activeCompany : null,
          tallyPort:
            input.tallyPort && input.tallyPort >= 1 && input.tallyPort <= 65535
              ? input.tallyPort
              : undefined,
          agentVersion: input.agentVersion?.trim().slice(0, 32) || undefined,
          lastSeenAt: now,
          lastError: sanitizedError,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.bridgeDevice.id, device.deviceId),
            eq(schema.bridgeDevice.companyId, device.companyId),
          ),
        );

      if (nextStatus !== device.status) {
        await tx.insert(schema.bridgeEventLog).values({
          companyId: device.companyId,
          deviceId: device.deviceId,
          eventType: "status_changed",
          severity: nextStatus === "online" ? "info" : "warn",
          detail: { from: device.status, to: nextStatus },
        });

        if (nextStatus === "tally_offline" || nextStatus === "wrong_company") {
          await emitNotificationEventInTx(tx, {
            companyId: device.companyId,
            actorUserId: device.userId,
            eventType: `bridge.device.${nextStatus}`,
            category: "system",
            severity: "warning",
            title:
              nextStatus === "wrong_company"
                ? "Desktop Bridge company mismatch"
                : "Desktop Bridge connection offline",
            body:
              nextStatus === "wrong_company"
                ? "Open the linked company on your desktop machine to resume automatic sync."
                : "The desktop bridge agent cannot reach the local desktop port.",
            link: "/settings/bridge",
            entityType: "bridge_device",
            entityId: device.deviceId,
            targetMinRole: "admin",
          });
        }
      }

      const [settingsRow] = await tx
        .select({
          writebackEnabled: schema.bridgeCompanySettings.writebackEnabled,
        })
        .from(schema.bridgeCompanySettings)
        .where(eq(schema.bridgeCompanySettings.companyId, device.companyId))
        .limit(1);

      const baselineRows = (await tx.execute(drizzleSql`
        SELECT 1 AS ok
        FROM bridge_sync_batch
        WHERE company_id = ${device.companyId}::uuid
          AND status = 'committed'
        LIMIT 1
      `)) as Array<{ ok: number }>;

      const [companyRow] = await tx
        .select({ handle: schema.company.handle })
        .from(schema.company)
        .where(eq(schema.company.id, device.companyId))
        .limit(1);

      return {
        companyHandle: companyRow?.handle ?? null,
        writebackEnabled:
          isBridgeWritebackEnabled() && Boolean(settingsRow?.writebackEnabled),
        hasPostedBaseline: baselineRows.length > 0,
      };
    },
  );

  return {
    ok: true,
    status: nextStatus,
    pollIntervalSeconds: DEFAULT_IDLE_POLL_INTERVAL_SECONDS,
    expectedTallyCompany: device.expectedTallyCompany,
    companyHandle: meta.companyHandle,
    bridgeSettingsPath: meta.companyHandle
      ? `/c/${meta.companyHandle}/settings/bridge`
      : "/settings/bridge",
    writebackEnabled: meta.writebackEnabled,
    hasPostedBaseline: meta.hasPostedBaseline,
    syncMode: meta.hasPostedBaseline ? "incremental" : "full",
  };
}

export interface BridgeDeviceSummary {
  id: string;
  deviceName: string;
  os: string;
  arch: string;
  agentVersion: string;
  keyFingerprint: string;
  tallyPort: number;
  status: string;
  activeTallyCompany: string | null;
  expectedTallyCompany: string | null;
  lastSeenAt: string | null;
  lastError: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export async function listBridgeDevices(
  companyId: string,
  userId: string,
  sqlInstance?: DbSql,
): Promise<BridgeDeviceSummary[]> {
  const sql = sqlInstance ?? createSql();
  return withTenantTx(sql, companyId, userId, async (tx) => {
    const devices = await tx
      .select()
      .from(schema.bridgeDevice)
      .where(eq(schema.bridgeDevice.companyId, companyId))
      .orderBy(desc(schema.bridgeDevice.createdAt));

    const bindings = await tx
      .select()
      .from(schema.bridgeCompanyBinding)
      .where(
        and(
          eq(schema.bridgeCompanyBinding.companyId, companyId),
          eq(schema.bridgeCompanyBinding.isActive, true),
        ),
      );
    const bindingMap = new Map(
      bindings.map((b) => [b.deviceId, b.tallyCompanyName]),
    );

    return devices.map((d) => ({
      id: d.id,
      deviceName: d.deviceName,
      os: d.os,
      arch: d.arch,
      agentVersion: d.agentVersion,
      keyFingerprint: d.keyFingerprint,
      tallyPort: d.tallyPort,
      status: d.status,
      activeTallyCompany: d.activeTallyCompany,
      expectedTallyCompany: bindingMap.get(d.id) ?? null,
      lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
      lastError: d.lastError,
      revokedAt: d.revokedAt ? d.revokedAt.toISOString() : null,
      createdAt: d.createdAt.toISOString(),
    }));
  });
}

export async function revokeBridgeDevice(input: {
  companyId: string;
  userId: string;
  role: string;
  deviceId: string;
  sql?: DbSql;
}): Promise<boolean> {
  assertAuthorized(input.role, "settings:manage");
  const sql = input.sql ?? createSql();
  const now = new Date();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const updated = await tx
      .update(schema.bridgeDevice)
      .set({
        status: "revoked",
        revokedAt: now,
        revokedBy: input.userId,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.bridgeDevice.id, input.deviceId),
          eq(schema.bridgeDevice.companyId, input.companyId),
        ),
      )
      .returning({ id: schema.bridgeDevice.id });

    if (updated.length === 0) return false;

    await tx.insert(schema.bridgeEventLog).values({
      companyId: input.companyId,
      deviceId: input.deviceId,
      eventType: "revoked",
      severity: "warn",
      detail: { revokedBy: input.userId },
    });

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_device_revoked",
      entityType: "bridge_device",
      entityId: input.deviceId,
      changes: { status: "revoked" },
      createdAt: now,
    });

    return true;
  });
}

export async function bindBridgeDeviceCompany(input: {
  companyId: string;
  userId: string;
  role: string;
  deviceId: string;
  tallyCompanyName: string;
  tallyCompanyGuid?: string | null;
  tallyBooksFrom?: string | null;
  sql?: DbSql;
}): Promise<void> {
  assertAuthorized(input.role, "settings:manage");
  const sql = input.sql ?? createSql();
  const now = new Date();

  await withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    await tx
      .insert(schema.bridgeCompanyBinding)
      .values({
        companyId: input.companyId,
        deviceId: input.deviceId,
        tallyCompanyName: input.tallyCompanyName.trim(),
        tallyCompanyGuid: input.tallyCompanyGuid?.trim() || null,
        tallyBooksFrom: input.tallyBooksFrom || null,
        isActive: true,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.bridgeCompanyBinding.companyId,
          schema.bridgeCompanyBinding.deviceId,
        ],
        set: {
          tallyCompanyName: input.tallyCompanyName.trim(),
          tallyCompanyGuid: input.tallyCompanyGuid?.trim() || null,
          tallyBooksFrom: input.tallyBooksFrom || null,
          isActive: true,
          updatedAt: now,
        },
      });
  });
}
