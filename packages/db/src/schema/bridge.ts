import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { importJob } from "./import";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const bridgeDevice = pgTable(
  "bridge_device",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    deviceName: text("device_name").notNull(),
    os: text("os").notNull(),
    arch: text("arch").notNull().default("amd64"),
    agentVersion: text("agent_version").notNull().default("2.0.0"),
    publicKeySpki: text("public_key_spki").notNull().unique(),
    keyFingerprint: text("key_fingerprint").notNull(),
    tallyPort: integer("tally_port").notNull().default(9000),
    status: text("status").notNull().default("paired"),
    activeTallyCompany: text("active_tally_company"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    lastError: text("last_error"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_device_company_created").on(t.companyId, t.createdAt),
    index("idx_bridge_device_company_status").on(t.companyId, t.status),
  ],
);

export const bridgePairSession = pgTable(
  "bridge_pair_session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    codeLookup: text("code_lookup").notNull().unique(),
    codeHint: text("code_hint").notNull(),
    maskedCompanyLabel: text("masked_company_label").notNull(),
    status: text("status").notNull().default("pending"),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    claimedDeviceId: uuid("claimed_device_id").references(
      () => bridgeDevice.id,
      { onDelete: "set null" },
    ),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_pair_session_company_created").on(
      t.companyId,
      t.createdAt,
    ),
    index("idx_bridge_pair_session_claimed_device").on(t.claimedDeviceId),
  ],
);

export const bridgeCompanyBinding = pgTable(
  "bridge_company_binding",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => bridgeDevice.id, { onDelete: "cascade" }),
    tallyCompanyName: text("tally_company_name").notNull(),
    tallyCompanyGuid: text("tally_company_guid"),
    tallyBooksFrom: date("tally_books_from"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("bridge_company_binding_company_id_device_id_key").on(
      t.companyId,
      t.deviceId,
    ),
    index("idx_bridge_company_binding_device").on(t.deviceId),
  ],
);

export const bridgeRequestNonce = pgTable(
  "bridge_request_nonce",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => bridgeDevice.id, { onDelete: "cascade" }),
    nonce: text("nonce").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.deviceId, t.nonce] }),
    index("idx_bridge_request_nonce_company").on(t.companyId),
    index("idx_bridge_request_nonce_expires").on(t.expiresAt),
  ],
);

export const bridgeEventLog = pgTable(
  "bridge_event_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id").references(() => bridgeDevice.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type").notNull(),
    severity: text("severity").notNull().default("info"),
    detail: jsonb("detail").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_event_log_company_created").on(t.companyId, t.createdAt),
    index("idx_bridge_event_log_device_created").on(t.deviceId, t.createdAt),
  ],
);

export const bridgeCompanySettings = pgTable("bridge_company_settings", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => company.id, { onDelete: "cascade" }),
  approvalMode: text("approval_mode").notNull().default("manual"),
  autoApproveValueCap: numeric("auto_approve_value_cap", {
    precision: 18,
    scale: 2,
  })
    .notNull()
    .default("1000000.00"),
  entityRules: jsonb("entity_rules").notNull().default({}),
  initialImportMaxMb: integer("initial_import_max_mb").notNull().default(50),
  pollIntervalSeconds: integer("poll_interval_seconds").notNull().default(60),
  quietHoursStart: text("quiet_hours_start"),
  quietHoursEnd: text("quiet_hours_end"),
  writebackEnabled: boolean("writeback_enabled").notNull().default(false),
  entitlementBypass: boolean("entitlement_bypass").notNull().default(false),
  updatedBy: text("updated_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const bridgeSyncJob = pgTable(
  "bridge_sync_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id").references(() => bridgeDevice.id, {
      onDelete: "set null",
    }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("queued"),
    fromDate: date("from_date"),
    toDate: date("to_date"),
    cursorBefore: bigint("cursor_before", { mode: "number" }),
    cursorAfter: bigint("cursor_after", { mode: "number" }),
    totalBytes: bigint("total_bytes", { mode: "number" }).notNull().default(0),
    chunksReceived: integer("chunks_received").notNull().default(0),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastError: text("last_error"),
    requestedBy: text("requested_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_sync_job_company_status_created").on(
      t.companyId,
      t.status,
      t.createdAt,
    ),
    index("idx_bridge_sync_job_device_status").on(t.deviceId, t.status),
  ],
);

export const bridgeSyncBatch = pgTable(
  "bridge_sync_batch",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => bridgeSyncJob.id, { onDelete: "cascade" }),
    importJobId: uuid("import_job_id").references(() => importJob.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("validating"),
    approvalModeApplied: text("approval_mode_applied")
      .notNull()
      .default("manual"),
    totalItems: integer("total_items").notNull().default(0),
    validItems: integer("valid_items").notNull().default(0),
    quarantinedItems: integer("quarantined_items").notNull().default(0),
    noopItems: integer("noop_items").notNull().default(0),
    conflictItems: integer("conflict_items").notNull().default(0),
    totalVoucherValue: numeric("total_voucher_value", {
      precision: 18,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    openingDifference: numeric("opening_difference", {
      precision: 18,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    summary: jsonb("summary").notNull().default({}),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    undoneBy: text("undone_by"),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoReason: text("undo_reason"),
    rawPurgedAt: timestamp("raw_purged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_sync_batch_company_created").on(t.companyId, t.createdAt),
    index("idx_bridge_sync_batch_job").on(t.jobId),
    index("idx_bridge_sync_batch_import_job").on(t.importJobId),
  ],
);

export const bridgeSyncItem = pgTable(
  "bridge_sync_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => bridgeSyncBatch.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    tallyGuid: text("tally_guid").notNull(),
    tallyAlterId: bigint("tally_alter_id", { mode: "number" }),
    sourceName: text("source_name").notNull(),
    operation: text("operation").notNull(),
    validationStatus: text("validation_status").notNull().default("valid"),
    reasonCode: text("reason_code"),
    reasonDetail: text("reason_detail"),
    suggestedFix: jsonb("suggested_fix"),
    resolution: text("resolution").notNull().default("pending"),
    amount: numeric("amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    payloadHash: text("payload_hash").notNull(),
    stagedPayload: jsonb("staged_payload").notNull().default({}),
    diffSummary: jsonb("diff_summary").notNull().default({}),
    kernelEntityId: uuid("kernel_entity_id"),
    reversalVoucherId: uuid("reversal_voucher_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_sync_item_batch_status").on(
      t.batchId,
      t.validationStatus,
    ),
    index("idx_bridge_sync_item_company_guid").on(t.companyId, t.tallyGuid),
    index("idx_bridge_sync_item_company_created").on(t.companyId, t.createdAt),
  ],
);

export const bridgeEntityMap = pgTable(
  "bridge_entity_map",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    tallyGuid: text("tally_guid").notNull(),
    tallyAlterId: bigint("tally_alter_id", { mode: "number" })
      .notNull()
      .default(0),
    tallyRemoteId: text("tally_remote_id"),
    coridawnId: uuid("coridawn_id").notNull(),
    lastPayloadHash: text("last_payload_hash").notNull(),
    lastCoridawnUpdatedAt: timestamp("last_coridawn_updated_at", {
      withTimezone: true,
    }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    isDeletedInTally: boolean("is_deleted_in_tally").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("bridge_entity_map_company_id_entity_type_tally_guid_key").on(
      t.companyId,
      t.entityType,
      t.tallyGuid,
    ),
    index("idx_bridge_entity_map_company_coridawn").on(
      t.companyId,
      t.coridawnId,
    ),
  ],
);

export const bridgeSyncArtifact = pgTable(
  "bridge_sync_artifact",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => bridgeSyncJob.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    contentSha256: text("content_sha256").notNull(),
    byteLength: integer("byte_length").notNull(),
    encoding: text("encoding").notNull().default("utf8"),
    payloadBytes: bytea("payload_bytes").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("bridge_sync_artifact_job_id_entity_chunk_index_key").on(
      t.jobId,
      t.entity,
      t.chunkIndex,
    ),
    index("idx_bridge_sync_artifact_company_job").on(t.companyId, t.jobId),
    index("idx_bridge_sync_artifact_expires").on(t.expiresAt),
  ],
);

export const bridgeWritebackItem = pgTable(
  "bridge_writeback_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id").references(() => bridgeDevice.id, {
      onDelete: "set null",
    }),
    entityType: text("entity_type").notNull(),
    coridawnId: uuid("coridawn_id").notNull(),
    remoteId: text("remote_id").notNull(),
    action: text("action").notNull(),
    targetCompanyName: text("target_company_name").notNull(),
    payloadHash: text("payload_hash").notNull(),
    xmlPayload: text("xml_payload").notNull(),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    tallyGuid: text("tally_guid"),
    tallyAlterId: bigint("tally_alter_id", { mode: "number" }),
    lastError: text("last_error"),
    requestedBy: text("requested_by"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_bridge_writeback_item_company_status_created").on(
      t.companyId,
      t.status,
      t.createdAt,
    ),
    index("idx_bridge_writeback_item_device_status").on(t.deviceId, t.status),
    index("idx_bridge_writeback_item_company_remote").on(
      t.companyId,
      t.remoteId,
    ),
  ],
);
