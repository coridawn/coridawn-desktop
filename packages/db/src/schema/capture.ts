import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const captureSessions = pgTable(
  "capture_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    bearerHash: text("bearer_hash").unique(),
    pinHash: text("pin_hash").notNull(),
    pinLookup: text("pin_lookup").notNull(),
    maskedCompanyLabel: text("masked_company_label").notNull(),
    targetContext: text("target_context").notNull().default("inbox"),
    status: text("status").notNull().default("pending"),
    pairedAt: timestamp("paired_at", { withTimezone: true }),
    pairedDeviceLabel: text("paired_device_label"),
    pairedUaHash: text("paired_ua_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    maxExpiresAt: timestamp("max_expires_at", { withTimezone: true }).notNull(),
    unclaimedExpiresAt: timestamp("unclaimed_expires_at", {
      withTimezone: true,
    }).notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    companyCreatedIdx: index("idx_capture_sessions_company_created").on(
      t.companyId,
      t.createdAt,
    ),
  }),
);

export const captureBlobs = pgTable(
  "capture_blobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => captureSessions.id, {
      onDelete: "set null",
    }),
    sha256: text("sha256").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    data: bytea("data").notNull(),
    exifStripped: boolean("exif_stripped").notNull().default(false),
    scanStatus: text("scan_status").notNull().default("clean"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    companyCreatedIdx: index("idx_capture_blobs_company_created").on(
      t.companyId,
      t.createdAt,
    ),
    bytesCapCheck: check(
      "capture_blobs_bytes_cap",
      sql`${t.bytes} > 0 AND ${t.bytes} <= 5242880`,
    ),
  }),
);

export const captureEvents = pgTable(
  "capture_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => captureSessions.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    type: text("type").notNull(),
    source: text("source").notNull(),
    payloadText: text("payload_text"),
    blobId: uuid("blob_id").references(() => captureBlobs.id, {
      onDelete: "set null",
    }),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    companyCreatedIdx: index("idx_capture_events_company_created").on(
      t.companyId,
      t.createdAt,
    ),
    sessionIdempotencyUnique: uniqueIndex(
      "capture_events_session_idempotency_key_key",
    ).on(t.sessionId, t.idempotencyKey),
  }),
);
