import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createDraftVoucher, postVoucher } from "@indisoftpro/kernel";
import {
  createAutomationService,
  nextRunAfter,
  type Clock,
  type NotificationSink,
} from "../automation/index";

const client = createSql();
const stamp = Date.now();
const userId = "automation_tester";
const period: Period = { key: "custom", from: "2026-01-01", to: "2026-12-31" };

let companyId: string;
let scope: ReportScope;
let id: Record<string, string>;

class FixedClock implements Clock {
  constructor(private value: string) {}
  now(): Date {
    return new Date(`${this.value}T09:00:00.000Z`);
  }
  today(): string {
    return this.value;
  }
  set(value: string): void {
    this.value = value;
  }
}

const sent: Array<{ to: string; subject: string; text: string }> = [];
const capture: NotificationSink = {
  async sendEmail(message) {
    sent.push(message);
    return { transport: "console", id: "captured" };
  },
};

const automation = createAutomationService({ email: capture });

async function newCompany(): Promise<string> {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Automation ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  const idValue = created[0]!.id;
  await withTenantTx(client, idValue, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId: idValue });
    await tx.execute(sql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date)
      VALUES (${idValue}::uuid, 'FY 2026-27', '2026-04-01', '2027-03-31')
    `);
  });
  return idValue;
}

async function postInvoice(
  number: string,
  type: "sales" | "purchase",
  amount: string,
  due: string,
) {
  return withTenantTx(client, companyId, userId, async (tx) => {
    const created = await createDraftVoucher(tx, {
      companyId,
      userId,
      voucherType: type,
      voucherNumber: number,
      date: "2026-04-01",
      partyName: type === "sales" ? "Acme Corp" : "Zenith Suppliers",
      lines:
        type === "sales"
          ? [
              {
                accountId: id["Acme Corp"]!,
                debit: amount,
                credit: "0.00",
                isParty: true,
                billAllocations: [
                  {
                    billType: "new_ref" as const,
                    billName: number,
                    amount,
                    dueDate: due,
                  },
                ],
              },
              {
                accountId: id["Sales Account"]!,
                debit: "0.00",
                credit: amount,
              },
            ]
          : [
              {
                accountId: id["Purchase Account"]!,
                debit: amount,
                credit: "0.00",
              },
              {
                accountId: id["Zenith Suppliers"]!,
                debit: "0.00",
                credit: amount,
                isParty: true,
                billAllocations: [
                  {
                    billType: "new_ref" as const,
                    billName: number,
                    amount,
                    dueDate: due,
                  },
                ],
              },
            ],
    });
    await postVoucher(tx, companyId, userId, created.voucher.id);
    return created.voucher.id;
  });
}

beforeAll(async () => {
  companyId = await newCompany();
  scope = { companyId, userId, period };
  const accounts = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ id: string; name: string }>(sql`
      SELECT id, name FROM account WHERE company_id = ${companyId}
    `),
  );
  id = Object.fromEntries(
    accounts.map((account) => [account.name, account.id]),
  );

  await withTenantTx(client, companyId, userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type,
                           email, phone)
      VALUES (${companyId},
              (SELECT id FROM account_group WHERE company_id = ${companyId}
                AND reserved_key = 'sundry_debtors'),
              'Acme Corp', true, 'debtor', 'acme@example.com', '9876543210'),
             (${companyId},
              (SELECT id FROM account_group WHERE company_id = ${companyId}
                AND reserved_key = 'sundry_creditors'),
              'Zenith Suppliers', true, 'creditor', 'zenith@example.com', '9876500000')
    `);
  });
  const again = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ id: string; name: string }>(sql`
      SELECT id, name FROM account WHERE company_id = ${companyId}
    `),
  );
  id = Object.fromEntries(again.map((account) => [account.name, account.id]));
});

afterAll(async () => {
  if (companyId)
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end();
});

describe("recurring jobs", () => {
  it("clamps a month-end schedule without skipping February", () => {
    const monthly = { frequency: "monthly" as const, dayOfMonth: 31 };
    expect(nextRunAfter(monthly, "2026-01-31")).toBe("2026-02-28");
    expect(nextRunAfter(monthly, "2024-01-31")).toBe("2024-02-29");
    expect(nextRunAfter(monthly, "2026-02-28")).toBe("2026-03-31");
    expect(
      nextRunAfter({ frequency: "weekly", weekday: 1 }, "2026-04-01"),
    ).toBe("2026-04-06");
    expect(
      nextRunAfter(
        { frequency: "custom", dates: ["2026-04-01", "2026-05-15"] },
        "2026-04-01",
      ),
    ).toBe("2026-05-15");
  });

  it("creates one draft per due date, even when the runner repeats", async () => {
    const clock = new FixedClock("2026-04-10");
    const { id: jobId } = await automation.createJob(
      scope,
      {
        name: "Weekly rent sale",
        kind: "recurring_entry",
        schedule: { frequency: "daily" },
        template: {
          voucherType: "sales",
          amount: "500.00",
          debitAccountId: id["Acme Corp"]!,
          creditAccountId: id["Sales Account"]!,
          partyAccountId: id["Acme Corp"]!,
          partyName: "Acme Corp",
        },
        mode: "draft",
      },
      clock,
    );

    const first = await automation.runJobNow(scope, jobId, clock);
    expect(first.status).toBe("success");
    expect(first.voucherId).toBeTruthy();

    const second = await automation.runJobNow(scope, jobId, clock);
    expect(second.id).toBe(first.id);

    const count = await withTenantTx(client, companyId, userId, async (tx) => {
      const rows = await tx.execute<{ n: string }>(sql`
        SELECT COUNT(*)::text AS n FROM job_run
        WHERE company_id = ${companyId} AND job_id = ${jobId}::uuid
      `);
      return Number(rows[0]!.n);
    });
    expect(count).toBe(1);
  });
});

describe("reminders", () => {
  it("drafts an overdue reminder once, and refuses to send before approval", async () => {
    await postInvoice("INV-001", "sales", "1000.00", "2026-04-01");
    const rule = await automation.createRule(scope, {
      name: "Seven days late",
      daysAfterDue: 7,
      channel: "email",
      subject: "Payment due for {invoice}",
      body: "Hi {party}, {amount} is {days} days overdue on {invoice}.",
    });
    const clock = new FixedClock("2026-04-10");

    const first = await automation.sweepReminders(scope, clock);
    expect(first.created).toBe(1);
    expect((await automation.sweepReminders(scope, clock)).created).toBe(0);

    const draft = (await automation.listDrafts(scope)).find(
      (row) => row.status === "draft",
    )!;
    expect(draft.body).toContain("Acme Corp");
    expect(draft.body).toContain("1000.00");

    await expect(automation.sendDraft(scope, draft.id)).rejects.toThrow(
      /Approve the reminder template/i,
    );

    await automation.approveRule(scope, rule.id);
    const result = await automation.sendDraft(scope, draft.id);
    expect(result.transport).toBe("console");
    expect(sent.at(-1)).toMatchObject({ to: "acme@example.com" });

    const after = (await automation.listDrafts(scope)).find(
      (row) => row.id === draft.id,
    )!;
    expect(after.status).toBe("sent");
  });

  it("returns a WhatsApp share link without sending through the email sink", async () => {
    await postInvoice(`INV-WA-${stamp}`, "sales", "125.00", "2026-04-01");
    const rule = await automation.createRule(scope, {
      name: "WhatsApp QA reminder",
      daysAfterDue: 7,
      channel: "whatsapp",
      subject: "",
      body: "Hi {party}, {amount} is due on {invoice}.",
    });
    await automation.sweepReminders(scope, new FixedClock("2026-04-10"));

    const draft = (await automation.listDrafts(scope)).find(
      (row) => row.channel === "whatsapp" && row.status === "draft",
    );
    expect(draft).toBeTruthy();
    if (!draft)
      throw new Error("The WhatsApp reminder fixture was not created.");

    await expect(automation.sendDraft(scope, draft.id)).rejects.toThrow(
      /Approve the reminder template/i,
    );
    const sentBeforeApproval = sent.length;
    await automation.approveRule(scope, rule.id);
    const result = await automation.sendDraft(scope, draft.id);

    expect(result.transport).toBe("whatsapp");
    expect(result.link).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(decodeURIComponent(result.link!.split("text=")[1] ?? "")).toContain(
      "Acme Corp",
    );
    expect(sent).toHaveLength(sentBeforeApproval);
    expect(
      (await automation.listDrafts(scope)).find((row) => row.id === draft.id)
        ?.status,
    ).toBe("draft");
  });
});

describe("notifications and checklist", () => {
  it("counts unread events and reads the setup checklist from real state", async () => {
    expect(await automation.unreadCount(scope)).toBeGreaterThan(0);
    const list = await automation.listNotifications(scope);
    expect(list.length).toBeGreaterThan(0);
    await automation.markAllRead(scope);
    expect(await automation.unreadCount(scope)).toBe(0);

    const checklist = await automation.checklist(scope);
    expect(checklist.map((item) => item.key)).toEqual([
      "company",
      "opening",
      "sale",
      "bank",
      "gst",
    ]);
    expect(checklist.find((item) => item.key === "sale")?.done).toBe(true);
    expect(checklist.find((item) => item.key === "bank")?.done).toBe(false);
  });
});
