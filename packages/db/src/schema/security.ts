import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const userTotp = pgTable("user_totp", {
  userId: text("user_id").primaryKey(),
  secretBase32: text("secret_base32").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  backupCodesHash: jsonb("backup_codes_hash").notNull().default([]),
  verifiedAt: timestamp("verified_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const companySecurityPolicy = pgTable("company_security_policy", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => company.id, { onDelete: "cascade" }),
  makerCheckerEnabled: boolean("maker_checker_enabled")
    .notNull()
    .default(false),
  approvalThreshold: numeric("approval_threshold", {
    precision: 18,
    scale: 2,
  })
    .notNull()
    .default("100000.00"),
  roleOverrides: jsonb("role_overrides").notNull().default({}),
  recommendSecureAuthentication: boolean("recommend_secure_authentication")
    .notNull()
    .default(true),
  aiShareLinksEnabled: boolean("ai_share_links_enabled")
    .notNull()
    .default(true),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const apiRateLimitBucket = pgTable(
  "api_rate_limit_bucket",
  {
    bucketKey: text("bucket_key").primaryKey(),
    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
    }).notNull(),
    attempts: integer("attempts").notNull(),
  },
  (table) => [
    index("api_rate_limit_bucket_window_idx").on(table.windowStartedAt),
  ],
);

export const sandboxTokenCache = pgTable("sandbox_token_cache", {
  cacheKey: text("cache_key").primaryKey(),
  accessToken: text("access_token").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
