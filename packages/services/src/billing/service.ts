import crypto from "node:crypto";
import Decimal from "decimal.js";
import { createSql } from "@coridawn/db";
import {
  FREE_SETUP_DAYS,
  PLAN_BY_ID,
  TRIAL_DAYS,
  normalizePlanId,
} from "@coridawn/config/plans";
import type {
  BillingInterval,
  BillingInvoiceRecord,
  CheckoutSessionInput,
  CheckoutSessionOutput,
  SubscriptionRecord,
  SubscriptionStatus,
} from "./types";
import { getBillingProvider } from "./provider";
import { evaluateDunningState } from "./dunning";
import {
  generatePlatformSubscriptionGstInvoice,
  type PlatformGstInvoice,
} from "./gst-invoice";

const sql = createSql();

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function normalizeUpiHash(upiId?: string): string | null {
  const cleaned = upiId?.trim().toLowerCase();
  if (!cleaned) return null;
  return sha256Hex(`upi:${cleaned}`);
}

function computeMethodFingerprint(input: CheckoutSessionInput): string | null {
  if (input.paymentFingerprint?.trim()) {
    return sha256Hex(`fp:${input.paymentFingerprint.trim().toLowerCase()}`);
  }
  if (input.paymentMethod === "card" && input.cardLast4?.trim()) {
    const brand = (input.cardBrand ?? "card").trim().toLowerCase();
    const last4 = input.cardLast4.replace(/\D/g, "").slice(-4);
    if (last4.length === 4) {
      return sha256Hex(`card:${brand}:${last4}`);
    }
  }
  return null;
}

export function computePromoInvoiceAmounts(grossPromoInr: number): {
  baseAmount: string;
  taxAmount: string;
  totalAmount: string;
} {
  const gross = new Decimal(grossPromoInr).toDecimalPlaces(2);
  const base = gross
    .dividedBy("1.18")
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const tax = gross.minus(base).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    baseAmount: base.toFixed(2),
    taxAmount: tax.toFixed(2),
    totalAmount: gross.toFixed(2),
  };
}

export async function checkPromoEligibility(_params: {
  companyId: string;
  userId?: string;
  gstin?: string | null;
  upiId?: string;
  cardLast4?: string;
  cardBrand?: string;
  paymentFingerprint?: string;
}): Promise<{ eligible: boolean; reason: string | null }> {
  // Promo pricing tiers were replaced by transparent annual billing (₹99/mo – ₹999/mo).
  return { eligible: false, reason: null };
}

export function createBillingService() {
  const getProvider = () => getBillingProvider();

  /**
   * Retrieves active subscription for a company.
   * Automatically provisions a 3-day setup + 14-day Pro evaluation trial when missing.
   */
  async function getSubscription(
    companyId: string,
  ): Promise<SubscriptionRecord> {
    return sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;

      const demoRows = (await tx`
        SELECT is_demo FROM company WHERE id = ${companyId}::uuid LIMIT 1
      `) as Array<{ is_demo: boolean }>;

      if (demoRows[0]?.is_demo) {
        const scaleRows = (await tx`
          SELECT id::text AS id, name, display_name FROM plan WHERE name = 'scale' LIMIT 1
        `) as Array<{ id: string; name: string; display_name: string }>;
        return {
          id: `demo_${companyId}`,
          companyId,
          planId: scaleRows[0]?.id ?? "scale",
          planName: "scale",
          planDisplayName: scaleRows[0]?.display_name ?? "Scale",
          interval: "yearly",
          status: "active",
          setupEndsAt: null,
          setupDaysLeft: 0,
          trialEndsAt: null,
          currentPeriodStart: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          lockedAt: null,
          promoApplied: false,
          promoPlanName: null,
          cashfreeSubscriptionId: null,
          cashfreeCustomerId: null,
          graceEndsAt: null,
          trialDaysLeft: 0,
          isDemo: true,
          hasMandate: false,
        };
      }

      const rows = (await tx`
        SELECT s.id::text AS id, s.company_id::text AS company_id,
               s.plan_id::text AS plan_id, s.interval, s.status,
               s.setup_ends_at, s.trial_ends_at, s.current_period_start,
               s.current_period_end, s.cancel_at_period_end,
               s.cancelled_at, s.locked_at, s.promo_applied, s.promo_plan_name,
               s.cashfree_subscription_id, s.cashfree_customer_id,
               s.payment_method_fingerprint, s.upi_vpa_hash,
               s.grace_ends_at,
               p.name AS plan_name, p.display_name AS plan_display_name
        FROM subscription s
        JOIN plan p ON p.id = s.plan_id
        WHERE s.company_id = ${companyId}::uuid
        ORDER BY s.created_at DESC
        LIMIT 1
      `) as Array<{
        id: string;
        company_id: string;
        plan_id: string;
        interval: BillingInterval;
        status: SubscriptionStatus;
        setup_ends_at: string | null;
        trial_ends_at: string | null;
        current_period_start: string | null;
        current_period_end: string | null;
        cancel_at_period_end: boolean;
        cancelled_at: string | null;
        locked_at: string | null;
        promo_applied: boolean | null;
        promo_plan_name: string | null;
        cashfree_subscription_id: string | null;
        cashfree_customer_id: string | null;
        payment_method_fingerprint: string | null;
        upi_vpa_hash: string | null;
        grace_ends_at: string | null;
        plan_name: string;
        plan_display_name: string;
      }>;

      const row = rows[0];
      if (row) {
        const now = Date.now();
        const trialEnd = row.trial_ends_at
          ? new Date(row.trial_ends_at).getTime()
          : 0;
        const setupEnd = row.setup_ends_at
          ? new Date(row.setup_ends_at).getTime()
          : 0;
        const trialDaysLeft = Math.max(
          0,
          Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24)),
        );
        const setupDaysLeft = Math.max(
          0,
          Math.ceil((setupEnd - now) / (1000 * 60 * 60 * 24)),
        );

        const dunning = evaluateDunningState({
          status: row.status,
          setupEndsAt: row.setup_ends_at
            ? new Date(row.setup_ends_at).toISOString()
            : null,
          trialEndsAt: row.trial_ends_at
            ? new Date(row.trial_ends_at).toISOString()
            : null,
          graceEndsAt: row.grace_ends_at
            ? new Date(row.grace_ends_at).toISOString()
            : null,
        });

        const hasPaidInvoiceRows = (await tx`
          SELECT 1
          FROM billing_invoice
          WHERE company_id = ${companyId}::uuid
            AND status = 'paid'
          LIMIT 1
        `) as Array<{ "?column?": number }>;

        const hasVerifiedMandate =
          dunning.status === "active" ||
          dunning.status === "paused" ||
          Boolean(row.payment_method_fingerprint) ||
          Boolean(row.upi_vpa_hash) ||
          hasPaidInvoiceRows.length > 0;

        return {
          id: row.id,
          companyId: row.company_id,
          planId: row.plan_id,
          planName: normalizePlanId(row.plan_name),
          planDisplayName: row.plan_display_name,
          interval: row.interval as BillingInterval,
          status: dunning.status,
          setupEndsAt: row.setup_ends_at
            ? new Date(row.setup_ends_at).toISOString()
            : null,
          setupDaysLeft,
          trialEndsAt: row.trial_ends_at
            ? new Date(row.trial_ends_at).toISOString()
            : null,
          currentPeriodStart: row.current_period_start
            ? new Date(row.current_period_start).toISOString()
            : null,
          currentPeriodEnd: row.current_period_end
            ? new Date(row.current_period_end).toISOString()
            : null,
          cancelAtPeriodEnd: row.cancel_at_period_end,
          cancelledAt: row.cancelled_at
            ? new Date(row.cancelled_at).toISOString()
            : null,
          lockedAt: row.locked_at
            ? new Date(row.locked_at).toISOString()
            : null,
          promoApplied: Boolean(row.promo_applied),
          promoPlanName: row.promo_plan_name ?? null,
          cashfreeSubscriptionId: row.cashfree_subscription_id,
          cashfreeCustomerId: row.cashfree_customer_id,
          graceEndsAt: dunning.graceEndsAt,
          trialDaysLeft,
          isDemo: false,
          hasMandate: hasVerifiedMandate,
        };
      }

      // Provision 3-day free setup + 14-day Pro evaluation trial
      const proPlan = (await tx`
        SELECT id::text AS id, name, display_name
        FROM plan
        WHERE name IN ('pro', 'growth', 'starter')
        ORDER BY CASE WHEN name = 'pro' THEN 1 WHEN name = 'growth' THEN 2 ELSE 3 END
        LIMIT 1
      `) as Array<{ id: string; name: string; display_name: string }>;

      const planRow = proPlan[0] ?? {
        id: "5d6c7faf-e983-44e2-8b92-5ad2549ab0aa",
        name: "pro",
        display_name: "Pro",
      };

      const setupEnd = new Date(
        Date.now() + FREE_SETUP_DAYS * 24 * 60 * 60 * 1000,
      );
      const trialEnd = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
      const setupEndIso = setupEnd.toISOString();
      const trialEndIso = trialEnd.toISOString();

      const created = (await tx`
        INSERT INTO subscription (
          company_id, plan_id, interval, status,
          setup_ends_at, trial_ends_at, current_period_start, current_period_end
        )
        VALUES (
          ${companyId}::uuid, ${planRow.id}::uuid, 'yearly', 'trialing',
          ${setupEndIso}::timestamptz, ${trialEndIso}::timestamptz, NOW(), ${trialEndIso}::timestamptz
        )
        RETURNING id::text AS id, created_at
      `) as Array<{ id: string; created_at: string }>;

      return {
        id: created[0]!.id,
        companyId,
        planId: planRow.id,
        planName: normalizePlanId(planRow.name),
        planDisplayName: planRow.display_name,
        interval: "yearly",
        status: "trialing",
        setupEndsAt: setupEndIso,
        setupDaysLeft: FREE_SETUP_DAYS,
        trialEndsAt: trialEndIso,
        currentPeriodStart: new Date().toISOString(),
        currentPeriodEnd: trialEndIso,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        lockedAt: null,
        promoApplied: false,
        promoPlanName: null,
        cashfreeSubscriptionId: null,
        cashfreeCustomerId: null,
        graceEndsAt: null,
        trialDaysLeft: TRIAL_DAYS,
        isDemo: false,
        hasMandate: false,
      };
    });
  }

  async function startCheckout(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput> {
    const planId = normalizePlanId(input.planName);
    const catalogPlan = PLAN_BY_ID[planId];

    // Load company GSTIN for promo deduplication if not supplied directly
    const companyGstin = await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${input.companyId}, true)`;
      const rows = (await tx`
        SELECT gstin FROM company WHERE id = ${input.companyId}::uuid LIMIT 1
      `) as Array<{ gstin: string | null }>;
      return input.gstin ?? rows[0]?.gstin ?? null;
    });

    const upiHash = normalizeUpiHash(input.upiId);
    const cardFp = computeMethodFingerprint(input);

    const promoApplied = false;
    const promoRejectedReason: string | undefined = undefined;

    const planRows = (await sql`
      SELECT id::text AS id, name, display_name
      FROM plan
      WHERE name = ${planId}
      LIMIT 1
    `) as Array<{ id: string; name: string; display_name: string }>;
    const planRow = planRows[0];
    if (!planRow) {
      throw new Error(`Plan ${input.planName} not found.`);
    }

    const result = await getProvider().createSubscription({
      ...input,
      usePromo: false,
    });
    const periodDays = input.interval === "yearly" ? 365 : 30;
    const periodEnd = new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000);
    const periodStartDate = new Date().toISOString().slice(0, 10);
    const periodEndDate = periodEnd.toISOString().slice(0, 10);

    const amountPair = (() => {
      const baseNum =
        input.interval === "yearly"
          ? catalogPlan.yearlyPrice
          : catalogPlan.monthlyPrice;
      const base = new Decimal(baseNum).toDecimalPlaces(2);
      const tax = base
        .times("0.18")
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      return {
        baseAmount: base.toFixed(2),
        taxAmount: tax.toFixed(2),
        totalAmount: base.plus(tax).toFixed(2),
      };
    })();

    const invoiceNumber = `INV-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${input.companyId}, true)`;

      const existingSub = (await tx`
        SELECT id::text AS id
        FROM subscription
        WHERE company_id = ${input.companyId}::uuid
        ORDER BY created_at DESC
        LIMIT 1
      `) as Array<{ id: string }>;

      if (existingSub[0]) {
        await tx`
          UPDATE subscription
          SET plan_id = ${planRow.id}::uuid,
              interval = ${input.interval},
              status = ${result.status},
              current_period_start = NOW(),
              current_period_end = ${periodEnd.toISOString()}::timestamptz,
              grace_ends_at = NULL,
              locked_at = NULL,
              cancel_at_period_end = false,
              cancelled_at = NULL,
              promo_applied = ${promoApplied},
              promo_plan_name = ${promoApplied ? planId : null},
              payment_method_fingerprint = ${cardFp},
              upi_vpa_hash = ${upiHash},
              cashfree_subscription_id = ${result.subscriptionId},
              cashfree_customer_id = ${input.userId},
              updated_at = NOW()
          WHERE id = ${existingSub[0].id}::uuid
        `;
      } else {
        await tx`
          INSERT INTO subscription (
            company_id, plan_id, interval, status,
            current_period_start, current_period_end,
            promo_applied, promo_plan_name,
            payment_method_fingerprint, upi_vpa_hash,
            cashfree_subscription_id, cashfree_customer_id
          )
          VALUES (
            ${input.companyId}::uuid, ${planRow.id}::uuid, ${input.interval}, ${result.status},
            NOW(), ${periodEnd.toISOString()}::timestamptz,
            ${promoApplied}, ${promoApplied ? planId : null},
            ${cardFp}, ${upiHash},
            ${result.subscriptionId}, ${input.userId}
          )
        `;
      }

      if (result.status === "active") {
        await tx`
          INSERT INTO billing_invoice (
            company_id, invoice_number, amount, tax_amount, status,
            paid_at, period_start, period_end,
            promo_applied, gstin, plan_name, payment_method
          )
          VALUES (
            ${input.companyId}::uuid, ${invoiceNumber}, ${amountPair.baseAmount},
            ${amountPair.taxAmount}, 'paid', NOW(), ${periodStartDate}, ${periodEndDate},
            ${promoApplied}, ${companyGstin}, ${planId}, ${input.paymentMethod}
          )
        `;
      }
    });

    return {
      ...result,
      promoApplied,
      promoRejectedReason,
      chargedAmount: amountPair.totalAmount,
      invoiceNumber: result.status === "active" ? invoiceNumber : undefined,
      message: result.message,
    };
  }

  async function cancelSubscription(
    companyId: string,
    immediateLock = false,
  ): Promise<boolean> {
    let cfSubId: string | null = null;
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      const existing = (await tx`
        SELECT cashfree_subscription_id
        FROM subscription
        WHERE company_id = ${companyId}::uuid
        ORDER BY created_at DESC
        LIMIT 1
      `) as Array<{ cashfree_subscription_id: string | null }>;
      cfSubId = existing[0]?.cashfree_subscription_id ?? null;

      if (immediateLock) {
        await tx`
          UPDATE subscription
          SET status = 'cancelled',
              cancel_at_period_end = TRUE,
              cancelled_at = NOW(),
              locked_at = NOW(),
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
        `;
      } else {
        await tx`
          UPDATE subscription
          SET cancel_at_period_end = TRUE, updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
        `;
      }
    });
    const provider = getProvider();
    if (cfSubId && provider.mode === "cashfree") {
      await provider.cancelSubscription(cfSubId).catch(() => false);
    }
    return true;
  }

  async function manageSubscription(
    companyId: string,
    action: "PAUSE" | "ACTIVATE" | "CANCEL",
  ): Promise<{ ok: boolean; manageUrl?: string; status?: string }> {
    const rows = await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      return (await tx`
        SELECT cashfree_subscription_id, status
        FROM subscription
        WHERE company_id = ${companyId}::uuid
        ORDER BY created_at DESC
        LIMIT 1
      `) as Array<{ cashfree_subscription_id: string | null; status: string }>;
    });
    const cfSubId = rows[0]?.cashfree_subscription_id;
    const provider = getProvider();

    let providerResult: { ok: boolean; manageUrl?: string; status?: string } = {
      ok: true,
      status: action,
    };

    if (provider.mode === "cashfree") {
      if (!cfSubId || !provider.manageSubscription) {
        return { ok: false };
      }
      providerResult = await provider.manageSubscription(cfSubId, action);
      if (!providerResult.ok) {
        return providerResult;
      }
    }

    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      if (action === "PAUSE") {
        await tx`
          UPDATE subscription
          SET status = 'paused',
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
        `;
      } else if (action === "ACTIVATE") {
        await tx`
          UPDATE subscription
          SET status = 'active',
              cancel_at_period_end = FALSE,
              cancelled_at = NULL,
              locked_at = NULL,
              grace_ends_at = NULL,
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
        `;
      } else if (action === "CANCEL") {
        await tx`
          UPDATE subscription
          SET cancel_at_period_end = TRUE,
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
        `;
      }
    });

    return providerResult;
  }

  async function syncSubscriptionStatus(
    companyId: string,
    subscriptionId?: string,
  ): Promise<{
    subscription: SubscriptionRecord;
    latestInvoice: BillingInvoiceRecord | null;
  }> {
    const existing = await getSubscription(companyId);
    const targetSubId = subscriptionId || existing.cashfreeSubscriptionId;

    if (targetSubId && !targetSubId.startsWith("sub_mock_")) {
      const provider = getProvider();
      if (provider.mode === "cashfree") {
        const remote = await provider.getSubscription(targetSubId);
        if (remote?.status) {
          const normalized = remote.status.toUpperCase();
          const nextStatus: SubscriptionStatus | null =
            normalized === "ACTIVE"
              ? "active"
              : normalized === "PAUSED" || normalized === "ON_HOLD"
                ? "paused"
                : normalized === "CANCELLED" ||
                    normalized === "CUSTOMER_CANCELLED"
                  ? "cancelled"
                  : normalized === "EXPIRED" || normalized === "COMPLETED"
                    ? "expired"
                    : null;

          if (nextStatus) {
            await sql.begin(async (tx) => {
              await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
              await tx`
                UPDATE subscription
                SET status = ${nextStatus},
                    current_period_end = COALESCE(${remote.currentPeriodEnd ?? null}::timestamptz, current_period_end),
                    grace_ends_at = CASE WHEN ${nextStatus} = 'active' THEN NULL ELSE grace_ends_at END,
                    locked_at = CASE WHEN ${nextStatus} = 'active' THEN NULL ELSE locked_at END,
                    updated_at = NOW()
                WHERE company_id = ${companyId}::uuid
              `;
            });
          }
        }
      }
    }

    const [subscription, invoices] = await Promise.all([
      getSubscription(companyId),
      listInvoices(companyId),
    ]);
    return {
      subscription,
      latestInvoice: invoices[0] ?? null,
    };
  }

  async function getGstInvoicePreview(
    companyId: string,
    invoiceId: string,
  ): Promise<PlatformGstInvoice | null> {
    return sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      const invRows = (await tx`
        SELECT i.id::text AS id, i.invoice_number, i.amount, i.tax_amount,
               i.period_start, i.period_end, i.plan_name, i.gstin,
               c.legal_name, c.gstin AS company_gstin, c.state_code
        FROM billing_invoice i
        JOIN company c ON c.id = i.company_id
        WHERE i.company_id = ${companyId}::uuid
          AND i.id = ${invoiceId}::uuid
        LIMIT 1
      `) as Array<{
        id: string;
        invoice_number: string;
        amount: string;
        tax_amount: string;
        period_start: string | null;
        period_end: string | null;
        plan_name: string | null;
        gstin: string | null;
        legal_name: string;
        company_gstin: string | null;
        state_code: string | null;
      }>;
      const row = invRows[0];
      if (!row) return null;

      const generated = generatePlatformSubscriptionGstInvoice({
        companyId,
        customerName: row.legal_name,
        customerGstin: row.gstin || row.company_gstin || null,
        customerStateCode: row.state_code || "27",
        planName: row.plan_name || "starter",
        interval: "monthly",
        baseAmount: row.amount,
        invoiceSequence: 1,
      });

      return {
        ...generated,
        invoiceNumber: row.invoice_number,
        date: row.period_start || generated.date,
      };
    });
  }

  async function setSubscriptionLifecycleState(params: {
    companyId: string;
    status: SubscriptionStatus;
    graceDays?: number;
  }): Promise<void> {
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${params.companyId}, true)`;
      if (params.status === "past_due") {
        const graceDays = params.graceDays ?? 7;
        await tx`
          UPDATE subscription
          SET status = 'past_due',
              grace_ends_at = NOW() + (${graceDays}::text || ' days')::interval,
              locked_at = NULL,
              updated_at = NOW()
          WHERE company_id = ${params.companyId}::uuid
        `;
      } else if (params.status === "locked" || params.status === "expired") {
        await tx`
          UPDATE subscription
          SET status = ${params.status},
              locked_at = COALESCE(locked_at, NOW()),
              updated_at = NOW()
          WHERE company_id = ${params.companyId}::uuid
        `;
      } else if (params.status === "active") {
        await tx`
          UPDATE subscription
          SET status = 'active',
              grace_ends_at = NULL,
              locked_at = NULL,
              cancelled_at = NULL,
              cancel_at_period_end = FALSE,
              current_period_start = COALESCE(current_period_start, NOW()),
              current_period_end = COALESCE(current_period_end, NOW() + INTERVAL '30 days'),
              updated_at = NOW()
          WHERE company_id = ${params.companyId}::uuid
        `;
      } else {
        await tx`
          UPDATE subscription
          SET status = ${params.status},
              updated_at = NOW()
          WHERE company_id = ${params.companyId}::uuid
        `;
      }
    });
  }

  async function listInvoices(
    companyId: string,
  ): Promise<BillingInvoiceRecord[]> {
    return sql.begin(async (tx) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      const rows = (await tx`
        SELECT id::text AS id, company_id::text AS company_id,
               invoice_number, amount, tax_amount, status,
               paid_at, period_start, period_end,
               promo_applied, plan_name, payment_method, created_at
        FROM billing_invoice
        WHERE company_id = ${companyId}::uuid
        ORDER BY created_at DESC
        LIMIT 50
      `) as Array<{
        id: string;
        company_id: string;
        invoice_number: string;
        amount: string;
        tax_amount: string;
        status: string;
        paid_at: string | null;
        period_start: string | null;
        period_end: string | null;
        promo_applied: boolean | null;
        plan_name: string | null;
        payment_method: string | null;
        created_at: string;
      }>;

      return rows.map((r) => ({
        id: r.id,
        companyId: r.company_id,
        invoiceNumber: r.invoice_number,
        amount: r.amount,
        taxAmount: r.tax_amount,
        status: r.status as "open" | "paid" | "void",
        paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        promoApplied: Boolean(r.promo_applied),
        planName: r.plan_name,
        paymentMethod: r.payment_method,
        createdAt: new Date(r.created_at).toISOString(),
      }));
    });
  }

  return {
    getSubscription,
    startCheckout,
    cancelSubscription,
    manageSubscription,
    syncSubscriptionStatus,
    setSubscriptionLifecycleState,
    listInvoices,
    getGstInvoicePreview,
    checkPromoEligibility,
  };
}
