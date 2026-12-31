import { sql } from "drizzle-orm";
import { z } from "zod";
import { createDb, createSql } from "@coridawn/db";
import {
  getPlanCatalogEntry,
  isBillingFlagEnabled,
  normalizePlanId,
  type PlanId,
} from "@coridawn/config/plans";
import { validateGstin, GST_STATE_MAP } from "@coridawn/tax";
import type {
  BillingInvoiceRecord,
  SubscriptionRecord,
} from "../billing/types";

const db = createDb();
const pgClient = createSql();

export interface AccountPersonalProfile {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  phone: string | null;
  preferredLanguage: string;
  timezone: string;
  accountPersona: "founder" | "accountant" | null;
  defaultMode: "founder" | "ca_pro" | null;
}

export interface AccountBillingProfileData {
  legalName: string | null;
  gstin: string | null;
  stateCode: string | null;
  billingEmail: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
}

export interface AccountUsageMetrics {
  ownedCompanies: number;
  demoCompanies: number;
  maxCompanies: number;
  teamMembers: number;
  maxUsers: number;
  externalCaSeats: number;
  freeCaSeats: number;
  vouchersThisMonth: number;
}

export interface AccountBillingOverview {
  profile: AccountPersonalProfile;
  billingProfile: AccountBillingProfileData;
  usage: AccountUsageMetrics;
  planId: PlanId;
  planDisplayName: string;
  subscription: SubscriptionRecord | null;
  invoices: BillingInvoiceRecord[];
  billingEnabled: boolean;
}

export const updatePersonalProfileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120).optional(),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  accountPersona: z.enum(["founder", "accountant"]).optional(),
  defaultMode: z.enum(["founder", "ca_pro"]).optional(),
});

export const updateBillingProfileSchema = z.object({
  legalName: z.string().trim().max(200).optional().or(z.literal("")),
  gstin: z.string().trim().toUpperCase().max(15).optional().or(z.literal("")),
  stateCode: z.string().trim().max(2).optional().or(z.literal("")),
  billingEmail: z
    .string()
    .trim()
    .email("Enter a valid billing email")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  pincode: z.string().trim().max(10).optional().or(z.literal("")),
});

export async function getAccountPersonalProfile(
  userId: string,
): Promise<AccountPersonalProfile | null> {
  const rows = (await pgClient`
    SELECT
      id,
      name,
      email,
      image,
      phone,
      preferred_language,
      timezone,
      account_persona,
      default_mode
    FROM "user"
    WHERE id = ${userId}
    LIMIT 1
  `) as Array<{
    id: string;
    name: string | null;
    email: string;
    image: string | null;
    phone: string | null;
    preferred_language: string;
    timezone: string;
    account_persona: string | null;
    default_mode: string | null;
  }>;

  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    image: r.image,
    phone: r.phone,
    preferredLanguage: r.preferred_language,
    timezone: r.timezone,
    accountPersona:
      r.account_persona === "founder" || r.account_persona === "accountant"
        ? r.account_persona
        : null,
    defaultMode:
      r.default_mode === "founder" || r.default_mode === "ca_pro"
        ? r.default_mode
        : null,
  };
}

export async function updateAccountPersonalProfile(
  userId: string,
  raw: z.input<typeof updatePersonalProfileSchema>,
): Promise<AccountPersonalProfile> {
  const parsed = updatePersonalProfileSchema.parse(raw);
  const current = await getAccountPersonalProfile(userId);
  if (!current) throw new Error("User account not found.");

  await pgClient`
    UPDATE "user"
    SET
      name = ${parsed.name ?? current.name},
      phone = ${parsed.phone === undefined ? current.phone : parsed.phone || null},
      account_persona = ${parsed.accountPersona ?? current.accountPersona},
      default_mode = ${parsed.defaultMode ?? current.defaultMode},
      updated_at = NOW()
    WHERE id = ${userId}
  `;

  const updated = await getAccountPersonalProfile(userId);
  if (!updated) throw new Error("Failed to reload updated profile.");
  return updated;
}

export async function getAccountBillingProfile(
  userId: string,
): Promise<AccountBillingProfileData> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
    const rows = (await tx.execute(sql`
      SELECT legal_name, gstin, state_code, billing_email, address, city, pincode
      FROM account_billing_profile
      WHERE user_id = ${userId}
      LIMIT 1
    `)) as unknown as Array<{
      legal_name: string | null;
      gstin: string | null;
      state_code: string | null;
      billing_email: string | null;
      address: string | null;
      city: string | null;
      pincode: string | null;
    }>;
    const r = rows[0];
    return {
      legalName: r?.legal_name ?? null,
      gstin: r?.gstin ?? null,
      stateCode: r?.state_code ?? null,
      billingEmail: r?.billing_email ?? null,
      address: r?.address ?? null,
      city: r?.city ?? null,
      pincode: r?.pincode ?? null,
    };
  });
}

export async function upsertAccountBillingProfile(
  userId: string,
  raw: z.input<typeof updateBillingProfileSchema>,
): Promise<AccountBillingProfileData> {
  const parsed = updateBillingProfileSchema.parse(raw);

  let gstin = parsed.gstin?.trim().toUpperCase() || null;
  let stateCode = parsed.stateCode?.trim() || null;

  if (gstin) {
    const check = validateGstin(gstin);
    if (!check.valid) {
      throw new Error(check.reason ?? "Enter a valid 15-character GSTIN.");
    }
    stateCode = check.stateCode ?? stateCode;
  }
  if (stateCode && !GST_STATE_MAP.has(stateCode)) {
    throw new Error(`Unsupported Indian state code "${stateCode}".`);
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
    await tx.execute(sql`
      INSERT INTO account_billing_profile (
        user_id, legal_name, gstin, state_code, billing_email, address, city, pincode, updated_at
      ) VALUES (
        ${userId},
        ${parsed.legalName || null},
        ${gstin},
        ${stateCode},
        ${parsed.billingEmail || null},
        ${parsed.address || null},
        ${parsed.city || null},
        ${parsed.pincode || null},
        NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        legal_name = EXCLUDED.legal_name,
        gstin = EXCLUDED.gstin,
        state_code = EXCLUDED.state_code,
        billing_email = EXCLUDED.billing_email,
        address = EXCLUDED.address,
        city = EXCLUDED.city,
        pincode = EXCLUDED.pincode,
        updated_at = NOW()
    `);
    return {
      legalName: parsed.legalName || null,
      gstin,
      stateCode,
      billingEmail: parsed.billingEmail || null,
      address: parsed.address || null,
      city: parsed.city || null,
      pincode: parsed.pincode || null,
    };
  });
}

export async function getAccountUsageMetrics(
  userId: string,
  companyIdsOverride?: string[],
): Promise<{
  usage: AccountUsageMetrics;
  planId: PlanId;
  planDisplayName: string;
  invoices: BillingInvoiceRecord[];
}> {
  return pgClient.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    const companies = (await tx`
      SELECT id::text AS id, COALESCE(is_demo, false) AS is_demo, onboarding_completed_at
      FROM company
      WHERE owner_user_id = ${userId}
        AND deleted_at IS NULL
    `) as Array<{
      id: string;
      is_demo: boolean;
      onboarding_completed_at: Date | string | null;
    }>;

    const demoCompanies = companies.filter((c) => c.is_demo).length;
    const realCompleted = companies.filter((c) => !c.is_demo);
    const targetIds = companyIdsOverride
      ? realCompleted
          .filter((c) => companyIdsOverride.includes(c.id))
          .map((c) => c.id)
      : realCompleted.map((c) => c.id);

    let bestPlanId: PlanId = "starter";
    let bestPlanDisplayName = "Starter";
    let maxCompanies = realCompleted.length === 0 ? 1 : 0;
    let maxUsers = 0;
    let freeCaSeats = 0;
    let teamMembers = 0;
    let externalCaSeats = 0;
    let vouchersThisMonth = 0;
    const invoices: BillingInvoiceRecord[] = [];
    const seenUsers = new Set<string>();
    const seenCaUsers = new Set<string>();

    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const monthStartIso = monthStart.toISOString().slice(0, 10);

    for (const c of realCompleted) {
      await tx`SELECT set_config('app.company_id', ${c.id}, true)`;
      const subs = (await tx`
        SELECT s.status, p.name AS plan_name
        FROM subscription s
        JOIN plan p ON p.id = s.plan_id
        WHERE s.company_id = ${c.id}::uuid
        ORDER BY s.created_at DESC
        LIMIT 1
      `) as Array<{ status: string; plan_name: string }>;
      const sub = subs[0];
      if (sub) {
        const pid = normalizePlanId(sub.plan_name);
        const entry = getPlanCatalogEntry(pid);
        if (
          sub.status === "active" ||
          sub.status === "past_due" ||
          sub.status === "trialing" ||
          sub.status === "setup"
        ) {
          if (entry.limits.maxCompanies > maxCompanies) {
            maxCompanies = entry.limits.maxCompanies;
            bestPlanId = pid;
            bestPlanDisplayName = entry.displayName;
          }
          maxUsers = Math.max(maxUsers, entry.limits.maxUsers);
          freeCaSeats = Math.max(freeCaSeats, entry.limits.freeCaSeats);
        }
      } else {
        const pro = getPlanCatalogEntry("pro");
        if (maxCompanies < 1) {
          maxCompanies = 1;
          bestPlanId = "pro";
          bestPlanDisplayName = "Pro";
        }
        maxUsers = Math.max(maxUsers, pro.limits.maxUsers);
        freeCaSeats = Math.max(freeCaSeats, pro.limits.freeCaSeats);
      }

      if (targetIds.includes(c.id)) {
        const members = (await tx`
          SELECT user_id, role
          FROM membership
          WHERE company_id = ${c.id}::uuid
            AND is_active = true
        `) as Array<{ user_id: string; role: string }>;
        for (const m of members) {
          if (m.role === "ca_auditor" || m.role === "accountant") {
            seenCaUsers.add(m.user_id);
          } else {
            seenUsers.add(m.user_id);
          }
        }

        const vCountRows = (await tx`
          SELECT COUNT(*)::int AS cnt
          FROM voucher
          WHERE company_id = ${c.id}::uuid
            AND date >= ${monthStartIso}::date
        `) as Array<{ cnt: number }>;
        vouchersThisMonth += vCountRows[0]?.cnt ?? 0;

        const invRows = (await tx`
          SELECT
            id::text,
            company_id::text AS company_id,
            invoice_number,
            amount,
            tax_amount,
            status,
            paid_at,
            period_start,
            period_end,
            promo_applied,
            plan_name,
            payment_method,
            created_at
          FROM billing_invoice
          WHERE company_id = ${c.id}::uuid
          ORDER BY created_at DESC
          LIMIT 50
        `) as Array<{
          id: string;
          company_id: string;
          invoice_number: string;
          amount: string;
          tax_amount: string;
          status: "paid" | "open" | "void";
          paid_at: string | Date | null;
          period_start: string | null;
          period_end: string | null;
          promo_applied: boolean;
          plan_name: string | null;
          payment_method: string | null;
          created_at: string | Date;
        }>;
        for (const r of invRows) {
          invoices.push({
            id: r.id,
            companyId: r.company_id,
            invoiceNumber: r.invoice_number,
            amount: String(r.amount),
            taxAmount: String(r.tax_amount),
            status: r.status,
            paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
            periodStart: r.period_start,
            periodEnd: r.period_end,
            promoApplied: Boolean(r.promo_applied),
            planName: r.plan_name,
            paymentMethod: r.payment_method,
            createdAt: new Date(r.created_at).toISOString(),
          });
        }
      }
    }

    teamMembers = seenUsers.size;
    externalCaSeats = seenCaUsers.size;
    const fallback = getPlanCatalogEntry(bestPlanId);

    invoices.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      usage: {
        ownedCompanies: realCompleted.length,
        demoCompanies,
        maxCompanies: Math.max(1, maxCompanies),
        teamMembers,
        maxUsers: maxUsers || fallback.limits.maxUsers,
        externalCaSeats,
        freeCaSeats: freeCaSeats || fallback.limits.freeCaSeats,
        vouchersThisMonth,
      },
      planId: bestPlanId,
      planDisplayName: bestPlanDisplayName,
      invoices,
    };
  });
}

export async function getAccountBillingEnabled(): Promise<boolean> {
  return isBillingFlagEnabled();
}
