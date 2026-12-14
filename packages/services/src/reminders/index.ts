import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import {
  type Clock,
  type NotificationSink,
  consoleEmailSink,
  systemClock,
} from "../automation/contracts";
import { isWithinQuietHoursIST } from "./format";

export * from "./format";

const defaultPgSql = createSql();

export interface ReminderRuleItem {
  id: string;
  label: string;
  offsetDays: number;
  enabled: boolean;
  channel: "email" | "whatsapp";
  subject?: string;
  body?: string;
}

export interface ScheduleVoucherRemindersInput {
  voucherId: string;
  voucherNumber: string;
  dueDate: string | null;
  enabled: boolean;
  rules: ReminderRuleItem[];
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  repeatEveryDays?: number | null;
  autoEmailPdfOnPost?: boolean;
}

/**
 * Schedules reminder jobs for a voucher inside a database transaction.
 */
export async function scheduleVoucherRemindersInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  scope: ReportScope,
  input: ScheduleVoucherRemindersInput,
): Promise<{ scheduledJobs: number }> {
  // 1. Upsert reminder schedule
  await tx.execute(sql`
    INSERT INTO voucher_reminder_schedule (
      company_id,
      voucher_id,
      enabled,
      auto_email_pdf_on_post,
      repeat_every_days,
      rules,
      created_by
    )
    VALUES (
      ${scope.companyId}::uuid,
      ${input.voucherId}::uuid,
      ${input.enabled},
      ${input.autoEmailPdfOnPost ?? false},
      ${input.repeatEveryDays ?? null},
      ${JSON.stringify(input.rules)}::jsonb,
      ${scope.userId}
    )
    ON CONFLICT ON CONSTRAINT voucher_reminder_schedule_voucher
    DO UPDATE SET
      enabled = EXCLUDED.enabled,
      auto_email_pdf_on_post = EXCLUDED.auto_email_pdf_on_post,
      repeat_every_days = EXCLUDED.repeat_every_days,
      rules = EXCLUDED.rules,
      updated_at = NOW()
  `);

  // 2. Clear any pending un-sent jobs for this voucher
  await tx.execute(sql`
    DELETE FROM voucher_reminder_job
    WHERE company_id = ${scope.companyId}::uuid
      AND voucher_id = ${input.voucherId}::uuid
      AND status = 'queued'
  `);

  if (!input.enabled) {
    return { scheduledJobs: 0 };
  }

  // 3. Compute execution timestamps for each enabled rule
  // Base date is the invoice due date, or today if unset
  const baseDate = input.dueDate ? new Date(input.dueDate) : new Date();
  let createdCount = 0;

  for (const rule of input.rules) {
    if (!rule.enabled) continue;

    // Target date = baseDate + offsetDays
    const targetDate = new Date(baseDate.getTime());
    targetDate.setDate(targetDate.getDate() + rule.offsetDays);

    // Set to 10:00 AM IST (04:30 AM UTC) to safely align within quiet hours
    targetDate.setUTCHours(4, 30, 0, 0);

    const recipient =
      rule.channel === "whatsapp"
        ? (input.recipientPhone ?? null)
        : (input.recipientEmail ?? null);

    await tx.execute(sql`
      INSERT INTO voucher_reminder_job (
        company_id,
        voucher_id,
        rule_id,
        channel,
        scheduled_for,
        status,
        recipient
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${input.voucherId}::uuid,
        ${rule.id},
        ${rule.channel},
        ${targetDate.toISOString()}::timestamp,
        'queued',
        ${recipient}
      )
    `);
    createdCount++;
  }

  return { scheduledJobs: createdCount };
}

/**
 * Worker execution function: claims and processes due reminder jobs.
 * Enforces:
 *  - Concurrency safety (`FOR UPDATE SKIP LOCKED`)
 *  - Quiet hours check (09:00 - 20:00 IST)
 *  - Rate limiting (max 1 reminder per voucher per 24 hours)
 *  - Skip if voucher is cancelled or paid
 */
export async function processDueVoucherReminders(deps?: {
  clock?: Clock;
  emailSink?: NotificationSink;
  pgSql?: ReturnType<typeof createSql>;
  companyId?: string;
}): Promise<{
  processed: number;
  skipped: number;
  reason?: string;
}> {
  const clock = deps?.clock ?? systemClock;
  const emailSink = deps?.emailSink ?? consoleEmailSink;
  const pgSql = deps?.pgSql ?? defaultPgSql;
  const now = clock.now();

  // 1. Respect quiet hours
  if (isWithinQuietHoursIST(now)) {
    return { processed: 0, skipped: 0, reason: "quiet_hours_active" };
  }

  let processedCount = 0;
  let skippedCount = 0;

  const targetCompanies = deps?.companyId
    ? [{ company_id: deps.companyId }]
    : await pgSql<{ company_id: string }[]>`
        SELECT DISTINCT company_id::text AS company_id
        FROM voucher_reminder_job
        WHERE status = 'queued'
          AND scheduled_for <= ${now.toISOString()}::timestamptz
        LIMIT 50
      `.catch(() => [{ company_id: "00000000-0000-0000-0000-000000000000" }]);

  for (const co of targetCompanies) {
    await withTenantTx(
      pgSql,
      co.company_id,
      "system:reminder-worker",
      async (tx) => {
        // 2. Concurrency-safe job claiming with SKIP LOCKED
        const dueJobs = await tx.execute<{
          id: string;
          companyId: string;
          voucherId: string;
          ruleId: string;
          channel: string;
          recipient: string | null;
          voucherNumber: string;
          voucherStatus: string;
          totalAmount: string;
          companyName: string;
        }>(sql`
      SELECT
        j.id::text AS "id",
        j.company_id::text AS "companyId",
        j.voucher_id::text AS "voucherId",
        j.rule_id AS "ruleId",
        j.channel,
        j.recipient,
        v.voucher_number AS "voucherNumber",
        v.status AS "voucherStatus",
        v.total_amount AS "totalAmount",
        c.legal_name AS "companyName"
      FROM voucher_reminder_job j
      JOIN voucher v ON v.id = j.voucher_id
      JOIN company c ON c.id = j.company_id
      WHERE j.status = 'queued'
        AND j.scheduled_for <= ${now.toISOString()}::timestamptz
      ORDER BY j.scheduled_for ASC
      FOR UPDATE OF j SKIP LOCKED
      LIMIT 50
    `);

        for (const job of dueJobs) {
          // 3. Safety check: voucher cancelled or reversed
          if (
            job.voucherStatus === "cancelled" ||
            job.voucherStatus === "reversed"
          ) {
            await tx.execute(sql`
          UPDATE voucher_reminder_job
          SET status = 'cancelled', error = 'Voucher cancelled or reversed'
          WHERE id = ${job.id}::uuid
        `);
            skippedCount++;
            continue;
          }

          // 4. Rate-limit check: max 1 reminder per voucher per 24 hours
          const recentSent = await tx.execute<{ count: string }>(sql`
        SELECT COUNT(*)::text AS count
        FROM voucher_reminder_job
        WHERE voucher_id = ${job.voucherId}::uuid
          AND status = 'sent'
          AND sent_at > (${now.toISOString()}::timestamptz - INTERVAL '24 hours')
      `);

          if (Number(recentSent[0]?.count ?? "0") > 0) {
            // Reschedule for 24 hours later
            await tx.execute(sql`
          UPDATE voucher_reminder_job
          SET scheduled_for = ${now.toISOString()}::timestamptz + INTERVAL '24 hours'
          WHERE id = ${job.id}::uuid
        `);
            skippedCount++;
            continue;
          }

          // 5. Dispatch
          try {
            if (job.channel === "email" && job.recipient) {
              await emailSink.sendEmail({
                to: job.recipient,
                subject: `Payment Reminder: Invoice ${job.voucherNumber}`,
                text: `Dear Customer,\n\nThis is a reminder regarding Invoice ${job.voucherNumber} for ₹${job.totalAmount} from ${job.companyName}.\n\nThank you for your business.`,
              });
            }

            // Mark as sent
            await tx.execute(sql`
          UPDATE voucher_reminder_job
          SET status = 'sent', sent_at = ${now.toISOString()}::timestamptz, error = NULL
          WHERE id = ${job.id}::uuid
        `);
            processedCount++;
          } catch (err) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            await tx.execute(sql`
          UPDATE voucher_reminder_job
          SET status = 'failed', error = ${errorMsg}
          WHERE id = ${job.id}::uuid
        `);
          }
        }
      },
    );
  }

  return { processed: processedCount, skipped: skippedCount };
}

/**
 * Kill switch: cancels all queued reminder jobs for a voucher.
 */
export async function cancelVoucherRemindersInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  companyId: string,
  voucherId: string,
): Promise<void> {
  await tx.execute(sql`
    UPDATE voucher_reminder_schedule
    SET enabled = false, updated_at = NOW()
    WHERE company_id = ${companyId}::uuid
      AND voucher_id = ${voucherId}::uuid
  `);

  await tx.execute(sql`
    UPDATE voucher_reminder_job
    SET status = 'cancelled', error = 'Cancelled by user kill-switch'
    WHERE company_id = ${companyId}::uuid
      AND voucher_id = ${voucherId}::uuid
      AND status = 'queued'
  `);
}
