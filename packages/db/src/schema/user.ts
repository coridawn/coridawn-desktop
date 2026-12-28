import {
  bigint,
  boolean,
  customType,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const safeTimestamp = customType<{
  data: Date;
  driverData: string;
}>({
  dataType() {
    return "timestamp";
  },
  toDriver(value) {
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "number") return new Date(value).toISOString();
    if (typeof value === "string") {
      const d = new Date(value);
      return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
    }
    return new Date().toISOString();
  },
  fromDriver(value) {
    return value ? new Date(value as string) : new Date();
  },
});

const safeNullableTimestamp = customType<{
  data: Date | null;
  driverData: string | null;
}>({
  dataType() {
    return "timestamp";
  },
  toDriver(value) {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "number") return new Date(value).toISOString();
    if (typeof value === "string") {
      const d = new Date(value);
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
    return null;
  },
  fromDriver(value) {
    return value ? new Date(value as string) : null;
  },
});

export const user = pgTable("user", {
  id: text("id").primaryKey().notNull(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: safeNullableTimestamp("email_verified"),
  image: text("image"),
  phone: text("phone"),
  preferredLanguage: text("preferred_language").notNull().default("en"),
  numberFormat: text("number_format").notNull().default("indian"),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  defaultCompanyId: uuid("default_company_id"),
  recoveryEmail: text("recovery_email"),
  recoveryEmailVerifiedAt: safeNullableTimestamp("recovery_email_verified_at"),
  passkeyNudgeSnoozedUntil: safeNullableTimestamp(
    "passkey_nudge_snoozed_until",
  ),
  passwordHash: text("password_hash"),
  passwordChangedAt: safeNullableTimestamp("password_changed_at"),
  totpSecret: text("totp_secret"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  deletionRequestedAt: safeNullableTimestamp("deletion_requested_at"),
  deletionCoolingOffEndsAt: safeNullableTimestamp(
    "deletion_cooling_off_ends_at",
  ),
  termsAcceptedAt: safeNullableTimestamp("terms_accepted_at"),
  autoOpenSingleCompany: boolean("auto_open_single_company")
    .notNull()
    .default(true),
  accountPersona: text("account_persona"), // 'founder' | 'accountant'
  defaultMode: text("default_mode"), // 'founder' | 'ca_pro'
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: safeTimestamp("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id),
  token: text("token").notNull().unique(),
  expiresAt: safeTimestamp("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  activeCompanyId: text("active_company_id"), // Server-side active company
  lastActiveAt: safeTimestamp("last_active_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  rememberMe: boolean("remember_me").notNull().default(true),
  stepUpVerifiedAt: safeNullableTimestamp("step_up_verified_at"),
  deviceName: text("device_name"),
  locationHint: text("location_hint"),
  revokedAt: safeNullableTimestamp("revoked_at"),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: safeTimestamp("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const authAccount = pgTable("auth_account", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: safeNullableTimestamp("access_token_expires_at"),
  refreshTokenExpiresAt: safeNullableTimestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: safeTimestamp("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: safeTimestamp("expires_at").notNull(),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: safeTimestamp("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const rateLimit = pgTable("auth_rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const userPasskey = pgTable("user_passkey", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  credentialId: text("credential_id").notNull().unique(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  deviceType: text("device_type").notNull().default("singleDevice"),
  backedUp: boolean("backed_up").notNull().default(false),
  transports: jsonb("transports").$type<string[]>().notNull().default([]),
  name: text("name").notNull().default("Passkey"),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  lastUsedAt: safeNullableTimestamp("last_used_at"),
});

export const authEmailOtp = pgTable("auth_email_otp", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  purpose: text("purpose").notNull().default("login"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  expiresAt: safeTimestamp("expires_at").notNull(),
  resendAvailableAt: safeTimestamp("resend_available_at").notNull(),
  consumedAt: safeNullableTimestamp("consumed_at"),
  ipAddress: text("ip_address"),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const userSecurityEvent = pgTable("user_security_event", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id"),
  email: text("email"),
  eventType: text("event_type").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  metadata: jsonb("metadata")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const userOnboardingState = pgTable("user_onboarding_state", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  currentStep: integer("current_step").notNull().default(1),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: safeTimestamp("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const accountBillingProfile = pgTable("account_billing_profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  legalName: text("legal_name"),
  gstin: text("gstin"),
  stateCode: text("state_code"),
  billingEmail: text("billing_email"),
  address: text("address"),
  city: text("city"),
  pincode: text("pincode"),
  createdAt: safeTimestamp("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: safeTimestamp("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});
