import { describe, expect, it, beforeAll } from "vitest";
import {
  isWithinQuietHoursIST,
  normalizeIndianPhone,
  formatWhatsAppReminderText,
  getWhatsAppShareUrl,
  scheduleVoucherRemindersInTx,
  processDueVoucherReminders,
  cancelVoucherRemindersInTx,
} from "../reminders";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@indisoftpro/contracts";
import type { NotificationSink, Clock } from "../automation/contracts";

const pgSql = createSql();

describe("Voucher Reminders Engine (Phase V6)", () => {
  describe("Quiet Hours & Phone Normalisation", () => {
    it("correctly identifies Indian quiet hours (20:00 to 09:00 IST)", () => {
      // 03:00 UTC = 08:30 IST -> Quiet
      const earlyMorning = new Date("2026-11-13T03:00:00Z");
      expect(isWithinQuietHoursIST(earlyMorning)).toBe(true);

      // 04:30 UTC = 10:00 IST -> Working hours (active)
      const businessMorning = new Date("2026-11-13T04:30:00Z");
      expect(isWithinQuietHoursIST(businessMorning)).toBe(false);

      // 10:00 UTC = 15:30 IST -> Working hours (active)
      const businessAfternoon = new Date("2026-11-13T10:00:00Z");
      expect(isWithinQuietHoursIST(businessAfternoon)).toBe(false);

      // 14:15 UTC = 19:45 IST -> Working hours (active)
      const businessEvening = new Date("2026-11-13T14:15:00Z");
      expect(isWithinQuietHoursIST(businessEvening)).toBe(false);

      // 15:00 UTC = 20:30 IST -> Quiet hours
      const nightTime = new Date("2026-11-13T15:00:00Z");
      expect(isWithinQuietHoursIST(nightTime)).toBe(true);
    });

    it("normalises Indian mobile numbers to 12-digit E.164 with 91 prefix", () => {
      expect(normalizeIndianPhone("9876543210")).toBe("919876543210");
      expect(normalizeIndianPhone("+91 98765 43210")).toBe("919876543210");
      expect(normalizeIndianPhone("09876543210")).toBe("919876543210");
      expect(normalizeIndianPhone("919876543210")).toBe("919876543210");
    });

    it("formats WhatsApp reminder and deep link correctly", () => {
      const text = formatWhatsAppReminderText({
        customerName: "Acme Enterprises",
        companyName: "Indisoft Technologies",
        voucherNumber: "INV/26-27/0042",
        amountDue: "14,500.00",
        dueDate: "2026-11-20",
        paymentUrl: "https://pay.indisoftpro.com/pay/abc-123",
      });

      expect(text).toContain("Dear Acme Enterprises");
      expect(text).toContain("Invoice INV/26-27/0042");
      expect(text).toContain("₹14,500.00");
      expect(text).toContain("https://pay.indisoftpro.com/pay/abc-123");

      const shareUrl = getWhatsAppShareUrl("9876543210", text);
      expect(shareUrl.startsWith("https://wa.me/919876543210?text=")).toBe(
        true,
      );
    });
  });

  describe("Database Scheduling & Concurrency Execution", () => {
    let companyId: string;
    let userId: string;
    let scope: ReportScope;

    beforeAll(async () => {
      const companies = await pgSql<{ id: string }[]>`
        SELECT id::text FROM company LIMIT 1
      `;
      companyId = companies[0]?.id ?? "00000000-0000-0000-0000-000000000001";
      userId = "test-user-reminder";
      scope = {
        companyId,
        userId,
        period: { from: "2026-04-01", to: "2027-03-31" },
      };
    });

    it("schedules reminder jobs and processes them during active hours", async () => {
      const voucherRows = await pgSql<{ id: string; voucher_number: string }[]>`
        SELECT id::text, voucher_number FROM voucher
        WHERE company_id = ${companyId}::uuid
          AND status = 'posted'
          AND is_cancelled = false
        LIMIT 1
      `;
      if (!voucherRows[0]) {
        // If no voucher exists, skip DB integration part
        return;
      }
      const testVoucher = voucherRows[0];

      // Schedule reminders for this voucher (clear prior test runs first)
      await withTenantTx(pgSql, companyId, userId, async (tx) => {
        await tx.execute(
          sql`DELETE FROM voucher_reminder_job WHERE voucher_id = ${testVoucher.id}::uuid`,
        );
        const result = await scheduleVoucherRemindersInTx(tx, scope, {
          voucherId: testVoucher.id,
          voucherNumber: testVoucher.voucher_number,
          dueDate: "2026-11-13",
          enabled: true,
          recipientEmail: "billing@client.com",
          recipientPhone: "9876543210",
          rules: [
            {
              id: "r1",
              label: "Before due",
              offsetDays: -2,
              enabled: true,
              channel: "email",
            },
            {
              id: "r2",
              label: "On due",
              offsetDays: 0,
              enabled: true,
              channel: "whatsapp",
            },
          ],
        });
        expect(result.scheduledJobs).toBe(2);
      });

      // Verify quiet hours prevents execution
      const mockNightClock: Clock = {
        now: () => new Date("2026-11-13T17:00:00Z"), // 22:30 IST
        today: () => "2026-11-13",
      };
      const nightResult = await processDueVoucherReminders({
        clock: mockNightClock,
        pgSql,
      });
      expect(nightResult.reason).toBe("quiet_hours_active");

      // Verify active hours processes jobs
      // Force job to be due before mockDayClock.now() ("2026-11-13T06:00:00Z")
      await withTenantTx(pgSql, companyId, userId, async (tx) => {
        await tx.execute(
          sql`UPDATE voucher_reminder_job SET scheduled_for = '2026-11-13T05:00:00Z'::timestamptz WHERE voucher_id = ${testVoucher.id}::uuid`,
        );
      });

      const sentEmails: string[] = [];
      const mockEmailSink: NotificationSink = {
        async sendEmail(msg) {
          sentEmails.push(msg.to);
          return { transport: "console", id: "mock-1" };
        },
      };

      const mockDayClock: Clock = {
        now: () => new Date("2026-11-13T06:00:00Z"), // 11:30 IST
        today: () => "2026-11-13",
      };

      const dayResult = await processDueVoucherReminders({
        clock: mockDayClock,
        emailSink: mockEmailSink,
        pgSql,
        companyId,
      });

      expect(dayResult.processed).toBeGreaterThanOrEqual(1);

      // Verify kill-switch cancels remaining jobs
      await withTenantTx(pgSql, companyId, userId, async (tx) => {
        await cancelVoucherRemindersInTx(tx, companyId, testVoucher.id);
      });

      const remainingQueued = await pgSql<{ count: string }[]>`
        SELECT COUNT(*)::text as count FROM voucher_reminder_job
        WHERE voucher_id = ${testVoucher.id}::uuid AND status = 'queued'
      `;
      expect(Number(remainingQueued[0]?.count ?? "0")).toBe(0);
    });
  });
});
