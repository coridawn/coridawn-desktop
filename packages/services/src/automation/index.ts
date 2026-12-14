import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";
import {
  createDraftVoucher,
  postVoucher,
  type CreateVoucherInput,
  type VoucherLineInput,
} from "@coridawn/kernel";
import type { ReportScope } from "@coridawn/contracts";
import {
  purgeExpiredCaptureDrafts,
  purgeExpiredCaptureSessions,
} from "../capture";
import { purgeExpiredBridgeArtifacts } from "../bridge";
import {
  type Clock,
  type NotificationSink,
  defaultEmailSink,
  systemClock,
} from "./contracts";
import { type JobSchedule, nextRunAfter, runDedupeKey } from "./schedule";
import type { IsoDate } from "@coridawn/contracts";
import { validateCentresForDateInTx } from "../cpc/reference-pickup";

export * from "./schedule";
export * from "./contracts";
export * from "./tick";

type Tx = ReturnType<typeof createDb>;

const pgClient = createSql();

export interface RecurringTemplate {
  voucherType: "sales" | "purchase" | "journal";
  amount: string;
  debitAccountId: string;
  creditAccountId: string;
  partyAccountId?: string;
  partyName?: string;
  narration?: string;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  internalOrderId?: string | null;
  costCentreAllocations?: Array<{
    costCategoryId: string;
    costCentreId: string;
    costCentreName: string;
    amount?: string;
    sharePercent?: string;
    shareBasis?: "amount" | "percent" | "equal" | "derived";
  }> | null;
  costCategoryValues?: Record<string, string> | null;
}

export interface ScheduledJobRow {
  id: string;
  name: string;
  kind: "recurring_entry" | "reminder_sweep";
  mode: "draft" | "post";
  status: "active" | "paused";
  schedule: JobSchedule;
  template: RecurringTemplate;
  nextRunAt: string;
  lastRunAt: string | null;
}

export interface JobRunRow extends Record<string, unknown> {
  id: string;
  jobId: string;
  jobName: string;
  dueOn: string;
  attempt: number;
  status: "running" | "success" | "failed" | "dead";
  voucherId: string | null;
  error: string | null;
  createdAt: string;
}

export interface ReminderRuleRow extends Record<string, unknown> {
  id: string;
  name: string;
  daysAfterDue: number;
  channel: "email" | "whatsapp";
  subject: string | null;
  body: string;
  partyAccountId: string | null;
  partyName: string | null;
  isActive: boolean;
  approved: boolean;
}

export interface ReminderDraftRow extends Record<string, unknown> {
  id: string;
  partyAccountId: string | null;
  partyName: string;
  channel: string;
  subject: string | null;
  body: string;
  amountDue: string | null;
  status: "draft" | "discarded" | "sent";
  createdAt: string;
}

export interface NotificationRow extends Record<string, unknown> {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ActivityRow extends Record<string, unknown> {
  id: string;
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  changes: unknown;
  createdAt: string;
}

export interface AuditChainCheckResult {
  verifiedCount: number;
  chronological: boolean;
  dbTriggerActive: boolean;
  triggerNames: string[];
  latestAt: string | null;
  verifiedAt: string;
}

export interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
  hint: string;
  link: string;
}

export interface JobInput {
  name: string;
  kind: "recurring_entry" | "reminder_sweep";
  schedule: JobSchedule;
  template?: RecurringTemplate;
  mode?: "draft" | "post";
}

export interface ReminderRuleInput {
  name: string;
  daysAfterDue: number;
  channel: "email" | "whatsapp";
  subject?: string | null;
  body: string;
  partyAccountId?: string | null;
}

async function audit(
  tx: Tx,
  scope: ReportScope,
  action: "create" | "update" | "delete",
  entityType: string,
  entityId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action,
    entityType,
    entityId,
    changes,
  });
}

async function notify(
  tx: Tx,
  scope: ReportScope,
  input: {
    kind: string;
    title: string;
    body?: string;
    link?: string;
    dedupeKey: string;
  },
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO notification (company_id, kind, title, body, link, dedupe_key)
    VALUES (${scope.companyId}::uuid, ${input.kind}, ${input.title},
            ${input.body ?? null}, ${input.link ?? null}, ${input.dedupeKey})
    ON CONFLICT (company_id, dedupe_key) DO NOTHING
  `);
}

function asSchedule(value: unknown): JobSchedule {
  return value as JobSchedule;
}

function asTemplate(value: unknown): RecurringTemplate {
  return value as RecurringTemplate;
}

export interface AutomationService {
  listJobs(scope: ReportScope): Promise<ScheduledJobRow[]>;
  createJob(
    scope: ReportScope,
    input: JobInput,
    clock?: Clock,
  ): Promise<{ id: string }>;
  setJobStatus(
    scope: ReportScope,
    id: string,
    status: "active" | "paused",
  ): Promise<void>;
  runJobNow(scope: ReportScope, id: string, clock?: Clock): Promise<JobRunRow>;
  listRuns(scope: ReportScope): Promise<JobRunRow[]>;
  retryRun(
    scope: ReportScope,
    runId: string,
    clock?: Clock,
  ): Promise<JobRunRow>;
  runDueJobs(clock?: Clock): Promise<{
    ran: number;
    failed: number;
    purgedCaptureDrafts: number;
    purgedCaptureSessions: number;
  }>;

  listRules(scope: ReportScope): Promise<ReminderRuleRow[]>;
  createRule(
    scope: ReportScope,
    input: ReminderRuleInput,
  ): Promise<{ id: string }>;
  approveRule(scope: ReportScope, id: string): Promise<void>;
  setRuleActive(scope: ReportScope, id: string, active: boolean): Promise<void>;
  sweepReminders(
    scope: ReportScope,
    clock?: Clock,
  ): Promise<{ created: number }>;
  listDrafts(scope: ReportScope): Promise<ReminderDraftRow[]>;
  sendDraft(
    scope: ReportScope,
    id: string,
    sink?: NotificationSink,
  ): Promise<{ transport: "resend" | "console" | "whatsapp"; link?: string }>;
  discardDraft(scope: ReportScope, id: string): Promise<void>;

  listNotifications(scope: ReportScope): Promise<NotificationRow[]>;
  unreadCount(scope: ReportScope): Promise<number>;
  markRead(scope: ReportScope, id: string): Promise<void>;
  markAllRead(scope: ReportScope): Promise<void>;

  listActivity(
    scope: ReportScope,
    filters?: {
      entityType?: string;
      action?: string;
      from?: string;
      to?: string;
    },
  ): Promise<ActivityRow[]>;
  verifyActivityChain(scope: ReportScope): Promise<AuditChainCheckResult>;
  checklist(scope: ReportScope): Promise<ChecklistItem[]>;
}

export function createAutomationService(deps?: {
  email?: NotificationSink;
}): AutomationService {
  const email = deps?.email ?? defaultEmailSink();

  async function runInTx(
    tx: Tx,
    scope: ReportScope,
    job: ScheduledJobRow,
    dueOn: string,
    clock: Clock,
  ): Promise<JobRunRow> {
    const dedupe = runDedupeKey(job.id, dueOn);
    const inserted = await tx.execute<{ id: string }>(sql`
      INSERT INTO job_run (company_id, job_id, due_on, status, dedupe_key)
      VALUES (${scope.companyId}::uuid, ${job.id}::uuid, ${dueOn}::date,
              'running', ${dedupe})
      ON CONFLICT (company_id, dedupe_key) DO NOTHING
      RETURNING id
    `);
    const runId = inserted[0]?.id;

    if (!runId) {
      const existing = await tx.execute<JobRunRow>(sql`
        SELECT id, job_id AS "jobId", due_on::text AS "dueOn", attempt, status,
               voucher_id AS "voucherId", error, created_at::text AS "createdAt"
        FROM job_run WHERE company_id = ${scope.companyId}::uuid AND dedupe_key = ${dedupe}
      `);
      return { ...existing[0]!, jobName: job.name };
    }

    try {
      let voucherId: string | null = null;
      if (job.kind === "recurring_entry") {
        const template = asTemplate(job.template);
        if (!template.debitAccountId || !template.creditAccountId) {
          throw new Error("The recurring entry needs both accounts.");
        }
        const amount = new Decimal(template.amount || "0");
        if (!amount.isPositive())
          throw new Error("The recurring amount must be above zero.");
        const candidateCentres: Array<{
          dimension: "cost_centre" | "profit_centre";
          id: string;
        }> = [];
        if (template.costCentreId) {
          candidateCentres.push({
            dimension: "cost_centre",
            id: template.costCentreId,
          });
        }
        if (template.profitCentreId) {
          candidateCentres.push({
            dimension: "profit_centre",
            id: template.profitCentreId,
          });
        }
        for (const alloc of template.costCentreAllocations ?? []) {
          if (alloc.costCentreId) {
            candidateCentres.push({
              dimension: "cost_centre",
              id: alloc.costCentreId,
            });
          }
        }
        const validity =
          candidateCentres.length > 0
            ? await validateCentresForDateInTx(
                tx,
                scope.companyId,
                dueOn as IsoDate,
                candidateCentres,
                template.voucherType === "sales" ? "revenue" : "expense",
              )
            : {
                validCostCentreIds: new Set<string>(),
                validProfitCentreIds: new Set<string>(),
                warnings: [],
              };

        const safePcId =
          template.profitCentreId &&
          validity.validProfitCentreIds.has(template.profitCentreId)
            ? template.profitCentreId
            : null;
        const safeAllocs: VoucherLineInput["costCentreAllocations"] =
          template.costCentreAllocations
            ?.filter((a) => validity.validCostCentreIds.has(a.costCentreId))
            .map((a) => ({
              costCategoryId: a.costCategoryId,
              costCentreId: a.costCentreId,
              costCentreName: a.costCentreName ?? "",
              amount: a.amount ?? amount.toFixed(2),
              sharePercent: a.sharePercent ?? "100.0000",
              shareBasis: a.shareBasis ?? "derived",
              source: "default" as const,
            }));

        const input: CreateVoucherInput = {
          companyId: scope.companyId,
          userId: scope.userId,
          voucherType: template.voucherType,
          date: dueOn,
          narration: template.narration ?? job.name,
          partyName: template.partyName ?? null,
          lines: [
            {
              accountId: template.debitAccountId,
              debit: amount.toFixed(2),
              credit: "0.00",
              isParty: template.partyAccountId === template.debitAccountId,
              ...(template.partyAccountId !== template.debitAccountId
                ? {
                    profitCentreId: safePcId,
                    ...(safeAllocs && safeAllocs.length > 0
                      ? { costCentreAllocations: safeAllocs }
                      : {}),
                  }
                : {}),
            },
            {
              accountId: template.creditAccountId,
              debit: "0.00",
              credit: amount.toFixed(2),
              isParty: template.partyAccountId === template.creditAccountId,
              ...(template.partyAccountId !== template.creditAccountId &&
              template.voucherType === "sales"
                ? {
                    profitCentreId: safePcId,
                    ...(safeAllocs && safeAllocs.length > 0
                      ? { costCentreAllocations: safeAllocs }
                      : {}),
                  }
                : {}),
            },
          ],
        };
        const created = await createDraftVoucher(tx, input);
        voucherId = created.voucher.id;
        if (job.mode === "post") {
          await postVoucher(
            tx,
            scope.companyId,
            scope.userId,
            created.voucher.id,
          );
        }
        await audit(tx, scope, "create", "voucher", created.voucher.id, {
          after: { source: "recurring_job", job: job.name, mode: job.mode },
        });
        await notify(tx, scope, {
          kind: "automation",
          title:
            job.mode === "post"
              ? `${job.name} posted`
              : `${job.name} is ready to review`,
          body: `${formatMoney(amount)} on ${dueOn}.`,
          link: `/vouchers/${created.voucher.id}`,
          dedupeKey: `job:${dedupe}`,
        });
      } else {
        const created = await sweepInTx(tx, scope, clock);
        await notify(tx, scope, {
          kind: "automation",
          title: `${job.name} checked overdue invoices`,
          body:
            created > 0
              ? `${created} reminder draft${created === 1 ? "" : "s"} waiting for approval.`
              : "No new reminder was needed.",
          link: "/automation",
          dedupeKey: `job:${dedupe}`,
        });
      }

      await tx.execute(sql`
        UPDATE job_run SET status = 'success', voucher_id = ${voucherId}::uuid,
               finished_at = NOW()
        WHERE id = ${runId}::uuid
      `);

      const next = nextRunAfter(asSchedule(job.schedule), dueOn);
      await tx.execute(sql`
        UPDATE scheduled_job
        SET last_run_at = NOW(),
            next_run_at = ${next ?? dueOn}::date::timestamp,
            status = ${next ? "active" : "paused"},
            updated_at = NOW()
        WHERE id = ${job.id}::uuid
      `);

      return {
        id: runId,
        jobId: job.id,
        jobName: job.name,
        dueOn,
        attempt: 1,
        status: "success",
        voucherId,
        error: null,
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await tx.execute(sql`
        UPDATE job_run SET status = 'dead', error = ${message}, finished_at = NOW()
        WHERE id = ${runId}::uuid
      `);
      await notify(tx, scope, {
        kind: "automation_failed",
        title: `${job.name} could not run`,
        body: message,
        link: "/automation",
        dedupeKey: `job_failed:${dedupe}`,
      });
      throw error;
    }
  }

  async function sweepInTx(
    tx: Tx,
    scope: ReportScope,
    clock: Clock,
  ): Promise<number> {
    const today = clock.today();
    const rules = await tx.execute<{
      id: string;
      name: string;
      daysAfterDue: number;
      channel: "email" | "whatsapp";
      subject: string | null;
      body: string;
      partyAccountId: string | null;
    }>(sql`
      SELECT id, name, days_after_due AS "daysAfterDue", channel, subject, body,
             party_account_id::text AS "partyAccountId"
      FROM reminder_rule
      WHERE company_id = ${scope.companyId}::uuid AND is_active = true
    `);
    if (rules.length === 0) return 0;

    const invoices = await tx.execute<{
      voucherId: string;
      voucherNumber: string;
      partyName: string | null;
      partyAccountId: string | null;
      total: string;
      dueDate: string | null;
      fallbackDate: string;
      outstanding: string;
    }>(sql`
      SELECT v.id AS "voucherId", v.voucher_number AS "voucherNumber",
             v.party_name AS "partyName",
             (SELECT l.account_id::text FROM voucher_line l
               WHERE l.voucher_id = v.id AND l.is_party LIMIT 1) AS "partyAccountId",
             v.total_amount::text AS total,
             (SELECT MIN(b.due_date)::text FROM bill_allocation b
               WHERE b.voucher_id = v.id AND b.due_date IS NOT NULL) AS "dueDate",
             v.date::text AS "fallbackDate",
             COALESCE((SELECT SUM(l.debit - l.credit) FROM voucher_line l
               JOIN voucher vv ON vv.id = l.voucher_id
               WHERE vv.company_id = v.company_id AND vv.status = 'posted'
                 AND l.account_id = (SELECT l2.account_id FROM voucher_line l2
                   WHERE l2.voucher_id = v.id AND l2.is_party LIMIT 1)), 0)::text AS "outstanding"
      FROM voucher v
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.status = 'posted' AND v.voucher_type = 'sales'
      ORDER BY v.date
    `);

    const overrides = new Set(
      rules
        .filter((rule) => rule.partyAccountId)
        .map((rule) => rule.partyAccountId!),
    );
    let created = 0;

    for (const invoice of invoices) {
      if (!invoice.partyAccountId) continue;
      if (new Decimal(invoice.outstanding).lessThanOrEqualTo(0)) continue;
      const due = invoice.dueDate ?? invoice.fallbackDate;
      if (!due) continue;

      for (const rule of rules) {
        if (
          rule.partyAccountId &&
          rule.partyAccountId !== invoice.partyAccountId
        )
          continue;
        if (!rule.partyAccountId && overrides.has(invoice.partyAccountId))
          continue;
        const daysLate = daysBetween(due, today);
        if (daysLate < rule.daysAfterDue) continue;

        const body = fillTemplate(rule.body, {
          party: invoice.partyName ?? "Customer",
          amount: formatMoney(invoice.outstanding),
          invoice: invoice.voucherNumber,
          days: String(daysLate),
        });
        const dedupeKey = `reminder:${rule.id}:${invoice.voucherId}:${today}`;
        const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO message_draft (company_id, party_account_id, channel, subject,
                                     body, amount_due, created_by, dedupe_key, rule_id)
          VALUES (${scope.companyId}::uuid, ${invoice.partyAccountId}::uuid,
                  ${rule.channel}, ${rule.subject}, ${body},
                  ${invoice.outstanding}::numeric, ${scope.userId}, ${dedupeKey},
                  ${rule.id}::uuid)
          ON CONFLICT (company_id, dedupe_key) WHERE dedupe_key IS NOT NULL
          DO NOTHING
          RETURNING id
        `);
        if (!inserted[0]) continue;
        created += 1;
        await notify(tx, scope, {
          kind: "reminder",
          title: `Reminder ready for ${invoice.partyName ?? "a customer"}`,
          body: `${invoice.voucherNumber} is ${daysLate} day${daysLate === 1 ? "" : "s"} overdue. Review before sending.`,
          link: "/automation",
          dedupeKey: `reminder_notice:${inserted[0].id}`,
        });
      }
    }
    return created;
  }

  async function listJobs(scope: ReportScope): Promise<ScheduledJobRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        id: string;
        name: string;
        kind: ScheduledJobRow["kind"];
        mode: ScheduledJobRow["mode"];
        status: ScheduledJobRow["status"];
        schedule: unknown;
        template: unknown;
        nextRunAt: string;
        lastRunAt: string | null;
      }>(sql`
        SELECT id, name, kind, mode, status, schedule, template,
               next_run_at::text AS "nextRunAt", last_run_at::text AS "lastRunAt"
        FROM scheduled_job WHERE company_id = ${scope.companyId}::uuid
        ORDER BY name
      `);
      return rows.map((row) => ({
        ...row,
        schedule: asSchedule(row.schedule),
        template: asTemplate(row.template),
      }));
    });
  }

  async function createJob(
    scope: ReportScope,
    input: JobInput,
    clock: Clock = systemClock,
  ): Promise<{ id: string }> {
    const firstRun = nextRunAfter(input.schedule, clock.today());
    if (!firstRun) throw new Error("Choose a date the job can run on.");
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO scheduled_job (company_id, name, kind, schedule, template, mode,
                                   next_run_at, created_by)
        VALUES (${scope.companyId}::uuid, ${input.name}, ${input.kind},
                ${JSON.stringify(input.schedule)}::jsonb,
                ${JSON.stringify(input.template ?? {})}::jsonb,
                ${input.mode ?? "draft"}, ${firstRun}::date::timestamp, ${scope.userId})
        RETURNING id
      `);
      const id = rows[0]?.id;
      if (!id) throw new Error("The job could not be saved.");
      await audit(tx, scope, "create", "scheduled_job", id, {
        after: { name: input.name },
      });
      return { id };
    });
  }

  async function setJobStatus(
    scope: ReportScope,
    id: string,
    status: "active" | "paused",
  ): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE scheduled_job SET status = ${status}, updated_at = NOW()
        WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      await audit(tx, scope, "update", "scheduled_job", id, {
        after: { status },
      });
    });
  }

  async function loadJob(
    tx: Tx,
    scope: ReportScope,
    id: string,
  ): Promise<ScheduledJobRow> {
    const rows = await tx.execute<{
      id: string;
      name: string;
      kind: ScheduledJobRow["kind"];
      mode: ScheduledJobRow["mode"];
      status: ScheduledJobRow["status"];
      schedule: unknown;
      template: unknown;
      nextRunAt: string;
      lastRunAt: string | null;
    }>(sql`
      SELECT id, name, kind, mode, status, schedule, template,
             next_run_at::text AS "nextRunAt", last_run_at::text AS "lastRunAt"
      FROM scheduled_job
      WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
    `);
    const row = rows[0];
    if (!row) throw new Error("That job was not found.");
    return {
      ...row,
      schedule: asSchedule(row.schedule),
      template: asTemplate(row.template),
    };
  }

  async function runJobNow(
    scope: ReportScope,
    id: string,
    clock: Clock = systemClock,
  ): Promise<JobRunRow> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const job = await loadJob(tx, scope, id);
      return runInTx(tx, scope, job, clock.today(), clock);
    });
  }

  async function listRuns(scope: ReportScope): Promise<JobRunRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<JobRunRow>(sql`
        SELECT r.id, r.job_id AS "jobId", j.name AS "jobName", r.due_on::text AS "dueOn",
               r.attempt, r.status, r.voucher_id AS "voucherId", r.error,
               r.created_at::text AS "createdAt"
        FROM job_run r JOIN scheduled_job j ON j.id = r.job_id
        WHERE r.company_id = ${scope.companyId}::uuid
        ORDER BY r.created_at DESC LIMIT 50
      `),
    );
  }

  async function retryRun(
    scope: ReportScope,
    runId: string,
    clock: Clock = systemClock,
  ): Promise<JobRunRow> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        jobId: string;
        dueOn: string;
        status: string;
      }>(sql`
        SELECT job_id::text AS "jobId", due_on::text AS "dueOn", status
        FROM job_run WHERE id = ${runId}::uuid AND company_id = ${scope.companyId}::uuid
        FOR UPDATE
      `);
      const run = rows[0];
      if (!run) throw new Error("That run was not found.");
      if (run.status === "success")
        throw new Error("That run already succeeded.");
      await tx.execute(sql`
        UPDATE job_run SET status = 'running', attempt = attempt + 1,
               error = NULL, finished_at = NULL
        WHERE id = ${runId}::uuid
      `);
      const job = await loadJob(tx, scope, run.jobId);
      const dueOn = run.dueOn.slice(0, 10);
      try {
        let voucherId: string | null = null;
        if (job.kind === "recurring_entry") {
          const template = asTemplate(job.template);
          const amount = new Decimal(template.amount || "0");
          const created = await createDraftVoucher(tx, {
            companyId: scope.companyId,
            userId: scope.userId,
            voucherType: template.voucherType,
            date: dueOn,
            narration: template.narration ?? job.name,
            partyName: template.partyName ?? null,
            lines: [
              {
                accountId: template.debitAccountId,
                debit: amount.toFixed(2),
                credit: "0.00",
              },
              {
                accountId: template.creditAccountId,
                debit: "0.00",
                credit: amount.toFixed(2),
              },
            ],
          });
          voucherId = created.voucher.id;
          if (job.mode === "post") {
            await postVoucher(
              tx,
              scope.companyId,
              scope.userId,
              created.voucher.id,
            );
          }
        } else {
          await sweepInTx(tx, scope, clock);
        }
        await tx.execute(sql`
          UPDATE job_run SET status = 'success', voucher_id = ${voucherId}::uuid,
                 finished_at = NOW()
          WHERE id = ${runId}::uuid
        `);
        return {
          id: runId,
          jobId: job.id,
          jobName: job.name,
          dueOn,
          attempt: 2,
          status: "success",
          voucherId,
          error: null,
          createdAt: new Date().toISOString(),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await tx.execute(sql`
          UPDATE job_run SET status = 'dead', error = ${message}, finished_at = NOW()
          WHERE id = ${runId}::uuid
        `);
        return {
          id: runId,
          jobId: job.id,
          jobName: job.name,
          dueOn,
          attempt: 2,
          status: "dead",
          voucherId: null,
          error: message,
          createdAt: new Date().toISOString(),
        };
      }
    });
  }

  async function runDueJobs(clock: Clock = systemClock): Promise<{
    ran: number;
    failed: number;
    purgedCaptureDrafts: number;
    purgedCaptureSessions: number;
  }> {
    const runner =
      process.env.JOB_RUNNER_DATABASE_URL &&
      process.env.JOB_RUNNER_DATABASE_URL !== ""
        ? createDb(process.env.JOB_RUNNER_DATABASE_URL)
        : createDb();
    const runnerSql =
      process.env.JOB_RUNNER_DATABASE_URL &&
      process.env.JOB_RUNNER_DATABASE_URL !== ""
        ? createSql(process.env.JOB_RUNNER_DATABASE_URL)
        : createSql();
    const due = await runner.execute<{
      id: string;
      companyId: string;
      createdBy: string;
    }>(sql`
      SELECT id, company_id::text AS "companyId", created_by AS "createdBy"
      FROM scheduled_job
      WHERE status = 'active' AND next_run_at::date <= ${clock.today()}::date
      ORDER BY next_run_at
      LIMIT 100
    `);
    let ran = 0;
    let failed = 0;
    for (const row of due) {
      const scope: ReportScope = {
        companyId: row.companyId,
        userId: row.createdBy,
        period: { key: "custom", from: clock.today(), to: clock.today() },
      };
      try {
        await runJobNow(scope, row.id, clock);
        ran += 1;
      } catch {
        failed += 1;
      }
    }

    // T9 / DEC-02: Sweep expired unposted capture drafts & companion sessions (retention = 30 days)
    let purgedCaptureDrafts = 0;
    let purgedCaptureSessions = 0;
    const cutoffIso = `${clock.today()}T23:59:59+05:30`;
    const companies = await runner.execute<{
      companyId: string;
      userId: string;
    }>(sql`
      SELECT id::text AS "companyId", owner_user_id AS "userId"
      FROM public.company
      ORDER BY created_at DESC
      LIMIT 500
    `);
    for (const c of companies) {
      const sweepScope: ReportScope = {
        companyId: c.companyId,
        userId: c.userId,
        period: { key: "custom", from: clock.today(), to: clock.today() },
      };
      try {
        const d = await purgeExpiredCaptureDrafts(sweepScope, {
          asOfIsoTimestamp: cutoffIso,
          sqlClient: runnerSql,
        });
        const s = await purgeExpiredCaptureSessions(sweepScope, {
          asOfIsoTimestamp: cutoffIso,
          sqlClient: runnerSql,
        });
        await purgeExpiredBridgeArtifacts(sweepScope, {
          asOfIsoTimestamp: cutoffIso,
          maxAgeDays: 14,
          sqlClient: runnerSql,
        });
        purgedCaptureDrafts += d.purgedCount;
        purgedCaptureSessions += s.purgedCount;
      } catch {
        failed += 1;
      }
    }

    return { ran, failed, purgedCaptureDrafts, purgedCaptureSessions };
  }

  async function listRules(scope: ReportScope): Promise<ReminderRuleRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<ReminderRuleRow>(sql`
        SELECT r.id, r.name, r.days_after_due AS "daysAfterDue", r.channel,
               r.subject, r.body, r.party_account_id::text AS "partyAccountId",
               a.name AS "partyName", r.is_active AS "isActive",
               (r.template_approved_at IS NOT NULL) AS approved
        FROM reminder_rule r LEFT JOIN account a ON a.id = r.party_account_id
        WHERE r.company_id = ${scope.companyId}::uuid
        ORDER BY r.party_account_id NULLS FIRST, r.name
      `),
    );
  }

  async function createRule(
    scope: ReportScope,
    input: ReminderRuleInput,
  ): Promise<{ id: string }> {
    if (!input.body.trim()) throw new Error("Write the reminder text first.");
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO reminder_rule (company_id, name, days_after_due, channel,
                                   subject, body, party_account_id, created_by)
        VALUES (${scope.companyId}::uuid, ${input.name}, ${input.daysAfterDue},
                ${input.channel}, ${input.subject ?? null}, ${input.body},
                ${input.partyAccountId ?? null}::uuid, ${scope.userId})
        RETURNING id
      `);
      const id = rows[0]?.id;
      if (!id) throw new Error("The rule could not be saved.");
      await audit(tx, scope, "create", "reminder_rule", id, {
        after: { name: input.name },
      });
      return { id };
    });
  }

  async function approveRule(scope: ReportScope, id: string): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE reminder_rule SET template_approved_at = NOW(),
               template_approved_by = ${scope.userId}, updated_at = NOW()
        WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      await audit(tx, scope, "update", "reminder_rule", id, {
        after: { templateApproved: true },
      });
    });
  }

  async function setRuleActive(
    scope: ReportScope,
    id: string,
    active: boolean,
  ): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE reminder_rule SET is_active = ${active}, updated_at = NOW()
        WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      await audit(tx, scope, "update", "reminder_rule", id, {
        after: { active },
      });
    });
  }

  async function sweepReminders(
    scope: ReportScope,
    clock: Clock = systemClock,
  ): Promise<{ created: number }> {
    return withTenantTx(
      pgClient,
      scope.companyId,
      scope.userId,
      async (tx) => ({
        created: await sweepInTx(tx, scope, clock),
      }),
    );
  }

  async function listDrafts(scope: ReportScope): Promise<ReminderDraftRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<ReminderDraftRow>(sql`
        SELECT d.id, d.party_account_id::text AS "partyAccountId",
               COALESCE(a.name, 'Customer') AS "partyName", d.channel, d.subject,
               d.body, d.amount_due::text AS "amountDue", d.status,
               d.created_at::text AS "createdAt"
        FROM message_draft d LEFT JOIN account a ON a.id = d.party_account_id
        WHERE d.company_id = ${scope.companyId}::uuid
        ORDER BY d.created_at DESC LIMIT 100
      `),
    );
  }

  async function sendDraft(
    scope: ReportScope,
    id: string,
    sink: NotificationSink = email,
  ): Promise<{ transport: "resend" | "console" | "whatsapp"; link?: string }> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        id: string;
        channel: string;
        subject: string | null;
        body: string;
        status: string;
        partyAccountId: string | null;
        partyName: string | null;
        email: string | null;
        phone: string | null;
        ruleId: string | null;
        approvedAt: string | null;
      }>(sql`
        SELECT d.id, d.channel, d.subject, d.body, d.status,
               d.party_account_id::text AS "partyAccountId", a.name AS "partyName",
               a.email, a.phone, d.rule_id::text AS "ruleId",
               r.template_approved_at::text AS "approvedAt"
        FROM message_draft d
          LEFT JOIN account a ON a.id = d.party_account_id
          LEFT JOIN reminder_rule r ON r.id = d.rule_id
        WHERE d.id = ${id}::uuid AND d.company_id = ${scope.companyId}::uuid
      `);
      const draft = rows[0];
      if (!draft) throw new Error("That reminder was not found.");
      if (draft.status !== "draft")
        throw new Error("That reminder is no longer a draft.");
      if (draft.ruleId && !draft.approvedAt) {
        throw new Error(
          "Approve the reminder template before sending anything.",
        );
      }

      if (draft.channel === "whatsapp") {
        const digits = (draft.phone ?? "").replace(/\D/g, "");
        const number = digits.length === 10 ? `91${digits}` : digits;
        const link = `https://wa.me/${number}?text=${encodeURIComponent(draft.body)}`;
        await audit(tx, scope, "update", "message_draft", draft.id, {
          after: { shareLink: true },
        });
        return { transport: "whatsapp", link };
      }

      if (!draft.email) {
        throw new Error(
          `Add an email address for ${draft.partyName ?? "the customer"} first.`,
        );
      }
      const result = await sink.sendEmail({
        to: draft.email,
        subject: draft.subject ?? "Payment reminder",
        text: draft.body,
      });
      await tx.execute(sql`
        UPDATE message_draft SET status = 'sent', sent_at = NOW(),
               approved_at = NOW(), approved_by = ${scope.userId}
        WHERE id = ${draft.id}::uuid
      `);
      await audit(tx, scope, "update", "message_draft", draft.id, {
        after: { sent: true, transport: result.transport },
      });
      return { transport: result.transport };
    });
  }

  async function discardDraft(scope: ReportScope, id: string): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE message_draft SET status = 'discarded'
        WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
      `);
      await audit(tx, scope, "update", "message_draft", id, {
        after: { discarded: true },
      });
    });
  }

  async function listNotifications(
    scope: ReportScope,
  ): Promise<NotificationRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<NotificationRow>(sql`
        SELECT id, kind, title, body, link, read_at::text AS "readAt",
               created_at::text AS "createdAt"
        FROM notification
        WHERE company_id = ${scope.companyId}::uuid
          AND archived_at IS NULL
          AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
        ORDER BY created_at DESC LIMIT 100
      `),
    );
  }

  async function unreadCount(scope: ReportScope): Promise<number> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{ n: string }>(sql`
        SELECT COUNT(*)::text AS n FROM notification
        WHERE company_id = ${scope.companyId}::uuid
          AND archived_at IS NULL
          AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
          AND read_at IS NULL
      `);
      return Number(rows[0]?.n ?? 0);
    });
  }

  async function markRead(scope: ReportScope, id: string): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE notification SET read_at = NOW()
        WHERE id = ${id}::uuid
          AND company_id = ${scope.companyId}::uuid
          AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
      `);
    });
  }

  async function markAllRead(scope: ReportScope): Promise<void> {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE notification SET read_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid
          AND archived_at IS NULL
          AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
          AND read_at IS NULL
      `);
    });
  }

  async function listActivity(
    scope: ReportScope,
    filters: {
      entityType?: string;
      action?: string;
      from?: string;
      to?: string;
    } = {},
  ): Promise<ActivityRow[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
      tx.execute<ActivityRow>(sql`
        SELECT a.id, a.user_id AS "userId", u.name AS "userName", u.email AS "userEmail",
               a.action, a.entity_type AS "entityType",
               a.entity_id AS "entityId", a.changes, a.created_at::text AS "createdAt"
        FROM audit_log a
        LEFT JOIN "user" u ON u.id = a.user_id
        WHERE a.company_id = ${scope.companyId}::uuid
          ${filters.entityType ? sql`AND a.entity_type = ${filters.entityType}` : sql``}
          ${filters.action ? sql`AND a.action = ${filters.action}` : sql``}
          ${filters.from ? sql`AND a.created_at::date >= ${filters.from}::date` : sql``}
          ${filters.to ? sql`AND a.created_at::date <= ${filters.to}::date` : sql``}
        ORDER BY a.created_at DESC LIMIT 200
      `),
    );
  }

  async function verifyActivityChain(
    scope: ReportScope,
  ): Promise<AuditChainCheckResult> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const [stats] = await tx.execute<{
        total: number;
        latest_at: string | null;
        out_of_order: number;
      }>(sql`
        WITH ordered AS (
          SELECT created_at,
                 LAG(created_at) OVER (ORDER BY created_at ASC, id ASC) AS prev_created_at
          FROM audit_log
          WHERE company_id = ${scope.companyId}::uuid
        )
        SELECT
          COUNT(*)::int AS total,
          MAX(created_at)::text AS latest_at,
          COUNT(*) FILTER (WHERE prev_created_at IS NOT NULL AND created_at < prev_created_at)::int AS out_of_order
        FROM ordered
      `);

      const triggers = await tx.execute<{ tgname: string }>(sql`
        SELECT t.tgname
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        WHERE c.relname = 'audit_log'
          AND NOT t.tgisinternal
          AND t.tgenabled <> 'D'
      `);

      const triggerNames = triggers.map((t) => t.tgname);
      return {
        verifiedCount: Number(stats?.total ?? 0),
        chronological: Number(stats?.out_of_order ?? 0) === 0,
        dbTriggerActive: triggerNames.length > 0,
        triggerNames,
        latestAt: stats?.latest_at ?? null,
        verifiedAt: new Date().toISOString(),
      };
    });
  }

  async function checklist(scope: ReportScope): Promise<ChecklistItem[]> {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<{
        companyReady: boolean;
        openingReady: boolean;
        itemsReady: boolean;
        partiesReady: boolean;
        saleReady: boolean;
        bankReady: boolean;
        gstReady: boolean;
      }>(sql`
        SELECT
          (c.legal_name <> '') AS "companyReady",
          EXISTS (SELECT 1 FROM account a WHERE a.company_id = c.id
                  AND a.opening_balance <> 0) AS "openingReady",
          EXISTS (SELECT 1 FROM stock_item si WHERE si.company_id = c.id) AS "itemsReady",
          EXISTS (SELECT 1 FROM account p WHERE p.company_id = c.id AND p.is_party) AS "partiesReady",
          EXISTS (SELECT 1 FROM voucher v WHERE v.company_id = c.id
                  AND v.voucher_type = 'sales' AND v.status = 'posted') AS "saleReady",
          EXISTS (SELECT 1 FROM bank_account b WHERE b.company_id = c.id) AS "bankReady",
          ((c.gstin IS NOT NULL AND c.gstin <> '')
            OR EXISTS (SELECT 1 FROM gst_settings g WHERE g.company_id = c.id)) AS "gstReady"
        FROM company c WHERE c.id = ${scope.companyId}::uuid
      `);
      const row = rows[0];
      return [
        {
          key: "company",
          label: "Company details",
          done: Boolean(row?.companyReady),
          hint: "Name, address and financial year.",
          link: "/settings/profile",
        },
        {
          key: "items",
          label: "Items & services",
          done: Boolean(row?.itemsReady),
          hint: "Add your first product or service with HSN/GST.",
          link: "/items/new",
        },
        {
          key: "parties",
          label: "Customers & suppliers",
          done: Boolean(row?.partiesReady),
          hint: "Add customer and vendor ledgers.",
          link: "/parties",
        },
        {
          key: "opening",
          label: "Opening balances",
          done: Boolean(row?.openingReady),
          hint: "What the books start with.",
          link: "/settings/books",
        },
        {
          key: "sale",
          label: "First sale",
          done: Boolean(row?.saleReady),
          hint: "Post one invoice to see the reports fill in.",
          link: "/vouchers/new?type=sales",
        },
        {
          key: "bank",
          label: "Bank account",
          done: Boolean(row?.bankReady),
          hint: "Add the account you import statements from.",
          link: "/banking",
        },
        {
          key: "gst",
          label: "GST settings",
          done: Boolean(row?.gstReady),
          hint: "Configure GSTIN, e-invoices, and e-way bills.",
          link: "/gst/settings",
        },
      ];
    });
  }

  return {
    listJobs,
    createJob,
    setJobStatus,
    runJobNow,
    listRuns,
    retryRun,
    runDueJobs,
    listRules,
    createRule,
    approveRule,
    setRuleActive,
    sweepReminders,
    listDrafts,
    sendDraft,
    discardDraft,
    listNotifications,
    unreadCount,
    markRead,
    markAllRead,
    listActivity,
    verifyActivityChain,
    checklist,
  };
}

function formatMoney(value: Decimal.Value): string {
  return new Decimal(value).toFixed(2);
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00.000Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00.000Z`);
  return Math.floor((b - a) / 86_400_000);
}

function fillTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(
    /\{(\w+)\}/g,
    (match, key: string) => values[key] ?? match,
  );
}
