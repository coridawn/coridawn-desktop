import { createSql } from "@indisoftpro/db";
import type {
  BillingInterval,
  BillingInvoiceRecord,
  CheckoutSessionInput,
  CheckoutSessionOutput,
  SubscriptionRecord,
  SubscriptionStatus,
} from "./types";
import { getBillingProvider } from "./provider";

const sql = createSql();

export function createBillingService() {
  const provider = getBillingProvider();

  /**
   * Retrieves active subscription for a company.
   * If none exists yet, automatically provisions a 14-day full Pro tier trial (Phase 8.3 rule).
   */
  async function getSubscription(
    companyId: string,
  ): Promise<SubscriptionRecord> {
    const rows = (await sql`
      SELECT s.id, s.company_id, s.plan_id, s.interval, s.status,
             s.trial_ends_at, s.current_period_start, s.current_period_end,
             s.cancel_at_period_end, s.cashfree_subscription_id,
             s.cashfree_customer_id, s.grace_ends_at,
             p.name as plan_name, p.display_name as plan_display_name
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
      trial_ends_at: string | null;
      current_period_start: string;
      current_period_end: string;
      cancel_at_period_end: boolean;
      cashfree_subscription_id: string | null;
      cashfree_customer_id: string | null;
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
      const trialDaysLeft = Math.max(
        0,
        Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24)),
      );

      return {
        id: row.id,
        companyId: row.company_id,
        planId: row.plan_id,
        planName: row.plan_name,
        planDisplayName: row.plan_display_name,
        interval: row.interval as BillingInterval,
        status: row.status as SubscriptionStatus,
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
        cashfreeSubscriptionId: row.cashfree_subscription_id,
        cashfreeCustomerId: row.cashfree_customer_id,
        graceEndsAt: row.grace_ends_at
          ? new Date(row.grace_ends_at).toISOString()
          : null,
        trialDaysLeft,
      };
    }

    // Provision 14-day trial on "growth" or "pro"
    const proPlan = (await sql`
      SELECT id, name, display_name FROM plan WHERE name IN ('pro', 'growth', 'starter') ORDER BY CASE WHEN name = 'pro' THEN 1 WHEN name = 'growth' THEN 2 ELSE 3 END LIMIT 1
    `) as Array<{ id: string; name: string; display_name: string }>;

    const planRow = proPlan[0] ?? {
      id: "5d6c7faf-e983-44e2-8b92-5ad2549ab0aa",
      name: "pro",
      display_name: "Business Pro Plan",
    };

    const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const trialEndIso = trialEnd.toISOString();
    const created = (await sql`
      INSERT INTO subscription (
        company_id, plan_id, interval, status, trial_ends_at, current_period_start, current_period_end
      )
      VALUES (
        ${companyId}::uuid, ${planRow.id}::uuid, 'monthly', 'trialing', ${trialEndIso}::timestamptz, NOW(), ${trialEndIso}::timestamptz
      )
      RETURNING id, created_at
    `) as Array<{ id: string; created_at: string }>;

    return {
      id: created[0]!.id,
      companyId,
      planId: planRow.id,
      planName: planRow.name,
      planDisplayName: planRow.display_name,
      interval: "monthly",
      status: "trialing",
      trialEndsAt: trialEnd.toISOString(),
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: trialEnd.toISOString(),
      cancelAtPeriodEnd: false,
      cashfreeSubscriptionId: null,
      cashfreeCustomerId: null,
      graceEndsAt: null,
      trialDaysLeft: 14,
    };
  }

  async function startCheckout(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput> {
    const planRows = (await sql`
      SELECT id, name, display_name FROM plan WHERE name = ${input.planName.toLowerCase()} LIMIT 1
    `) as Array<{ id: string; name: string; display_name: string }>;
    const planRow = planRows[0];
    if (!planRow) {
      throw new Error(`Plan ${input.planName} not found.`);
    }

    const result = await provider.createSubscription(input);

    const periodEnd = new Date(
      Date.now() +
        (input.interval === "yearly" ? 365 : 30) * 24 * 60 * 60 * 1000,
    );

    // Save or update subscription
    await sql`
      INSERT INTO subscription (
        company_id, plan_id, interval, status,
        current_period_start, current_period_end, cashfree_subscription_id, cashfree_customer_id
      )
      VALUES (
        ${input.companyId}::uuid, ${planRow.id}::uuid, ${input.interval}, ${result.status},
        NOW(), ${periodEnd}, ${result.subscriptionId}, ${input.userId}
      )
      ON CONFLICT DO NOTHING
    `;

    // Also record a paid billing invoice for active subscription
    if (result.status === "active") {
      const invoiceNumber = `INV-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const amount =
        input.planName === "pro"
          ? input.interval === "yearly"
            ? "38388.00"
            : "3999.00"
          : "1999.00";
      const taxAmount = (Number(amount) * 0.18).toFixed(2);
      await sql`
        INSERT INTO billing_invoice (
          company_id, invoice_number, amount, tax_amount, status, paid_at, period_start, period_end
        )
        VALUES (
          ${input.companyId}::uuid, ${invoiceNumber}, ${amount}, ${taxAmount}, 'paid', NOW(),
          ${new Date().toISOString().slice(0, 10)}, ${periodEnd.toISOString().slice(0, 10)}
        )
      `;
    }

    return result;
  }

  async function cancelSubscription(companyId: string): Promise<boolean> {
    await sql`
      UPDATE subscription
      SET cancel_at_period_end = TRUE, updated_at = NOW()
      WHERE company_id = ${companyId}::uuid
    `;
    return true;
  }

  async function listInvoices(
    companyId: string,
  ): Promise<BillingInvoiceRecord[]> {
    const rows = (await sql`
      SELECT id, company_id, invoice_number, amount, tax_amount, status, paid_at, period_start, period_end, created_at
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
      period_start: string;
      period_end: string;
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
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  return {
    getSubscription,
    startCheckout,
    cancelSubscription,
    listInvoices,
  };
}
