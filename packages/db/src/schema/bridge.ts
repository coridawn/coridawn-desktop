import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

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
