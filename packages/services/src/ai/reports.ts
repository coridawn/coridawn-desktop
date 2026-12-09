import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import type { Fact, InsightBlock, Source, ToolName } from "@coridawn/ai";
import { createAiExecutor, type AiToolResult } from "./executor";

export const DEFAULT_SHARE_TTL_DAYS = 30;
export const MAX_SHARE_TTL_DAYS = 90;

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function resolveShareExpiresAt(
  ttlDays: number = DEFAULT_SHARE_TTL_DAYS,
  now: Date = new Date(),
): Date {
  if (
    !Number.isInteger(ttlDays) ||
    ttlDays < 1 ||
    ttlDays > MAX_SHARE_TTL_DAYS
  ) {
    throw new Error(
      `Share link expiry must be between 1 and ${MAX_SHARE_TTL_DAYS} days.`,
    );
  }
  const expiresAt = new Date(now.getTime());
  expiresAt.setUTCDate(expiresAt.getUTCDate() + ttlDays);
  return expiresAt;
}

const client = createSql();
const executor = createAiExecutor();

export type ReportTemplate =
  | "monthly_summary"
  | "receivables_follow_up"
  | "cash_health"
  | "gst_summary"
  | "custom";

export type ReportBlockKind = "heading" | "text" | "insight" | "takeaways";

export type ReportBlockInput =
  | { kind: "heading"; text: string }
  | { kind: "text"; text: string }
  | { kind: "takeaways"; text: string }
  | { kind: "insight"; tool: ToolName; input: Record<string, unknown> };

export type ReportOutput = {
  facts: Fact[];
  blocks: InsightBlock[];
  sources: Source[];
};

export type SavedReportBlock = {
  id: string;
  position: number;
  kind: ReportBlockKind;
  text: string | null;
  tool: string | null;
  toolInput: Record<string, unknown> | null;
  output: ReportOutput | null;
};

export type SavedReport = {
  id: string;
  name: string;
  template: string | null;
  periodFrom: string;
  periodTo: string;
  shareToken: string | null;
  hasActiveShare: boolean;
  shareExpiresAt: string | null;
  shareLastAccessedAt: string | null;
  shareRevokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  blocks: SavedReportBlock[];
};

export type ReportSummary = Omit<SavedReport, "blocks">;

export const REPORT_TEMPLATES: Record<
  Exclude<ReportTemplate, "custom">,
  {
    label: string;
    build: (period: { from: string; to: string }) => ReportBlockInput[];
  }
> = {
  monthly_summary: {
    label: "Monthly summary",
    build: ({ from, to }) => [
      { kind: "heading", text: "How the month went" },
      { kind: "insight", tool: "get_sales", input: { from, to } },
      { kind: "insight", tool: "get_expenses", input: { from, to } },
      {
        kind: "insight",
        tool: "get_receivables",
        input: { from, to, limit: 10 },
      },
      { kind: "insight", tool: "get_payables", input: { from, to, limit: 10 } },
      { kind: "takeaways", text: "" },
    ],
  },
  receivables_follow_up: {
    label: "Receivables follow-up",
    build: ({ from, to }) => [
      { kind: "heading", text: "Who to follow up with" },
      {
        kind: "insight",
        tool: "get_receivables",
        input: { from, to, limit: 20 },
      },
      {
        kind: "insight",
        tool: "list_overdue",
        input: { side: "owed_to_us", asOf: to },
      },
      { kind: "takeaways", text: "" },
    ],
  },
  cash_health: {
    label: "Cash health",
    build: ({ from, to }) => [
      { kind: "heading", text: "Cash and what is owed" },
      { kind: "insight", tool: "get_summary", input: { from, to } },
      { kind: "insight", tool: "get_balance_sheet", input: { asOf: to } },
      { kind: "takeaways", text: "" },
    ],
  },
  gst_summary: {
    label: "GST summary",
    build: ({ from, to }) => [
      { kind: "heading", text: "Sales and spending for the period" },
      { kind: "insight", tool: "get_sales", input: { from, to } },
      { kind: "insight", tool: "get_expenses", input: { from, to } },
      {
        kind: "text",
        text: "Tax figures are prepared in the GST section once the rates are verified.",
      },
      { kind: "takeaways", text: "" },
    ],
  },
};

type ReportRow = {
  id: string;
  name: string;
  template: string | null;
  period_from: string;
  period_to: string;
  share_token: string | null;
  has_active_share: boolean;
  share_expires_at: string | null;
  share_last_accessed_at: string | null;
  share_revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

type BlockRow = {
  id: string;
  position: number;
  kind: ReportBlockKind;
  text: string | null;
  tool: string | null;
  tool_input: Record<string, unknown> | null;
  output: ReportOutput | null;
};

function toSummary(row: ReportRow): ReportSummary {
  return {
    id: row.id,
    name: row.name,
    template: row.template,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    shareToken: null, // DEC-08: plaintext token is never stored or re-exposed after issuance
    hasActiveShare: Boolean(row.has_active_share),
    shareExpiresAt: row.share_expires_at ?? null,
    shareLastAccessedAt: row.share_last_accessed_at ?? null,
    shareRevokedAt: row.share_revoked_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toBlock(row: BlockRow): SavedReportBlock {
  return {
    id: row.id,
    position: row.position,
    kind: row.kind,
    text: row.text,
    tool: row.tool,
    toolInput: row.tool_input,
    output: row.output,
  };
}

/** Takeaways come from facts, never from a model sentence with its own figures. */
export function takeawaysFor(results: AiToolResult[]): string {
  const facts = results.flatMap((result) => result.facts);
  if (facts.length === 0)
    return "There is nothing to report for this period yet.";
  return facts
    .slice(0, 8)
    .map((entry) => `${entry.label}: ${entry.value}`)
    .join("\n");
}

async function runBlock(
  scope: ReportScope,
  block: Extract<ReportBlockInput, { kind: "insight" }>,
): Promise<ReportOutput> {
  const result = await executor.run(scope, {
    tool: block.tool,
    input: block.input,
  });
  return {
    facts: result.facts,
    blocks: result.blocks,
    sources: result.sources,
  };
}

function periodScope(
  scope: ReportScope,
  from: string,
  to: string,
): ReportScope {
  return { ...scope, period: { key: "custom", from, to } };
}

export interface AiReportStore {
  create(
    scope: ReportScope,
    input: {
      name: string;
      template?: ReportTemplate;
      periodFrom: string;
      periodTo: string;
      blocks?: ReportBlockInput[];
    },
  ): Promise<{ id: string }>;
  list(scope: ReportScope): Promise<ReportSummary[]>;
  get(scope: ReportScope, reportId: string): Promise<SavedReport | null>;
  refresh(scope: ReportScope, reportId: string): Promise<SavedReport | null>;
  share(
    scope: ReportScope,
    reportId: string,
    options?: { ttlDays?: number },
  ): Promise<{ token: string; expiresAt: string } | null>;
  revokeShare(scope: ReportScope, reportId: string): Promise<boolean>;
  getSharePolicy(scope: Pick<ReportScope, "companyId" | "userId">): Promise<{
    aiShareLinksEnabled: boolean;
  }>;
  setSharePolicy(
    scope: Pick<ReportScope, "companyId" | "userId">,
    enabled: boolean,
  ): Promise<{ aiShareLinksEnabled: boolean }>;
  getShared(token: string): Promise<SavedReport | null>;
  remove(scope: ReportScope, reportId: string): Promise<void>;
}

const REPORT_SELECT_FIELDS = sql`
  id, name, template, period_from::text, period_to::text,
  NULL::text AS share_token,
  (
    share_token_hash IS NOT NULL
    AND share_revoked_at IS NULL
    AND (share_expires_at IS NULL OR share_expires_at > NOW())
  ) AS has_active_share,
  share_expires_at::text,
  share_last_accessed_at::text,
  share_revoked_at::text,
  created_at::text, updated_at::text
`;

export function createAiReportStore(): AiReportStore {
  async function load(
    scope: ReportScope,
    reportId: string,
  ): Promise<SavedReport | null> {
    return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<ReportRow>(sql`
        SELECT ${REPORT_SELECT_FIELDS}
        FROM ai_report
        WHERE id = ${reportId}::uuid AND company_id = ${scope.companyId}::uuid
          AND user_id = ${scope.userId}`);
      const report = rows[0];
      if (!report) return null;
      const blocks = await tx.execute<BlockRow>(sql`
        SELECT id, position, kind, text, tool, tool_input, output
        FROM ai_report_block
        WHERE report_id = ${reportId}::uuid AND company_id = ${scope.companyId}::uuid
        ORDER BY position`);
      return { ...toSummary(report), blocks: blocks.map(toBlock) };
    });
  }

  return {
    async create(scope, input) {
      const template = input.template ?? "custom";
      const blocks =
        input.blocks ??
        (template === "custom"
          ? []
          : REPORT_TEMPLATES[template].build({
              from: input.periodFrom,
              to: input.periodTo,
            }));
      const runScope = periodScope(scope, input.periodFrom, input.periodTo);
      const outputs = new Map<number, ReportOutput>();
      for (const [index, block] of blocks.entries()) {
        if (block.kind === "insight") {
          outputs.set(index, await runBlock(runScope, block));
        }
      }
      const findings: AiToolResult[] = [...outputs.values()].map((output) => ({
        facts: output.facts,
        blocks: [],
        sources: output.sources,
      }));
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const created = await tx.execute<{ id: string }>(sql`
          INSERT INTO ai_report (company_id, user_id, name, template, period_from, period_to)
          VALUES (${scope.companyId}::uuid, ${scope.userId}, ${input.name.slice(0, 120)},
                  ${template}, ${input.periodFrom}::date, ${input.periodTo}::date)
          RETURNING id`);
        const reportId = created[0]!.id;
        for (const [position, block] of blocks.entries()) {
          const output = outputs.get(position) ?? null;
          const text =
            block.kind === "takeaways"
              ? takeawaysFor(findings)
              : block.kind === "insight"
                ? null
                : block.text;
          await tx.execute(sql`
            INSERT INTO ai_report_block (company_id, report_id, position, kind, text,
                                         tool, tool_input, output)
            VALUES (${scope.companyId}::uuid, ${reportId}::uuid, ${position}, ${block.kind},
                    ${text}, ${block.kind === "insight" ? block.tool : null},
                    ${block.kind === "insight" ? JSON.stringify(block.input) : null}::jsonb,
                    ${output ? JSON.stringify(output) : null}::jsonb)`);
        }
        return { id: reportId };
      });
    },

    async list(scope) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ReportRow>(sql`
          SELECT ${REPORT_SELECT_FIELDS}
          FROM ai_report
          WHERE company_id = ${scope.companyId}::uuid AND user_id = ${scope.userId}
          ORDER BY updated_at DESC
          LIMIT 100`),
      );
      return rows.map(toSummary);
    },

    get(scope, reportId) {
      return load(scope, reportId);
    },

    async refresh(scope, reportId) {
      const report = await load(scope, reportId);
      if (!report) return null;
      const runScope = periodScope(scope, report.periodFrom, report.periodTo);
      const results: AiToolResult[] = [];
      for (const block of report.blocks) {
        if (block.kind !== "insight" || !block.tool || !block.toolInput)
          continue;
        const output = await runBlock(runScope, {
          kind: "insight",
          tool: block.tool as ToolName,
          input: block.toolInput,
        });
        results.push({
          facts: output.facts,
          blocks: [],
          sources: output.sources,
        });
        await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
          tx.execute(sql`
            UPDATE ai_report_block SET output = ${JSON.stringify(output)}::jsonb
            WHERE id = ${block.id}::uuid AND company_id = ${scope.companyId}::uuid`),
        );
      }
      if (results.length > 0) {
        const takeaways = report.blocks.find(
          (block) => block.kind === "takeaways",
        );
        if (takeaways) {
          await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
            tx.execute(sql`
              UPDATE ai_report_block SET text = ${takeawaysFor(results)}
              WHERE id = ${takeaways.id}::uuid AND company_id = ${scope.companyId}::uuid`),
          );
        }
      }
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          UPDATE ai_report SET updated_at = NOW()
          WHERE id = ${reportId}::uuid AND company_id = ${scope.companyId}::uuid`),
      );
      return load(scope, reportId);
    },

    async share(scope, reportId, options) {
      const expiresAt = resolveShareExpiresAt(options?.ttlDays);
      const token = randomBytes(32).toString("hex");
      const tokenHash = hashShareToken(token);
      const updated = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const policy = await tx.execute<{ ai_share_links_enabled: boolean }>(
            sql`
              SELECT ai_share_links_enabled
              FROM company_security_policy
              WHERE company_id = ${scope.companyId}::uuid
              LIMIT 1`,
          );
          if (policy[0]?.ai_share_links_enabled === false) {
            throw new Error(
              "Shareable report links are disabled by your company security policy.",
            );
          }
          return tx.execute(sql`
            UPDATE ai_report
            SET share_token = NULL,
                share_token_hash = ${tokenHash},
                share_expires_at = ${expiresAt.toISOString()}::timestamptz,
                share_revoked_at = NULL,
                share_last_accessed_at = NULL,
                updated_at = NOW()
            WHERE id = ${reportId}::uuid AND company_id = ${scope.companyId}::uuid
              AND user_id = ${scope.userId}
            RETURNING id`);
        },
      );
      if (updated.length === 0) return null;
      return { token, expiresAt: expiresAt.toISOString() };
    },

    async revokeShare(scope, reportId) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ id: string }>(sql`
            UPDATE ai_report
            SET share_token = NULL,
                share_token_hash = NULL,
                share_revoked_at = NOW(),
                updated_at = NOW()
            WHERE id = ${reportId}::uuid AND company_id = ${scope.companyId}::uuid
              AND user_id = ${scope.userId}
            RETURNING id`),
      );
      return rows.length > 0;
    },

    async getSharePolicy(scope) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ ai_share_links_enabled: boolean }>(sql`
            SELECT ai_share_links_enabled
            FROM company_security_policy
            WHERE company_id = ${scope.companyId}::uuid
            LIMIT 1`),
      );
      return {
        aiShareLinksEnabled: rows[0]?.ai_share_links_enabled ?? true,
      };
    },

    async setSharePolicy(scope, enabled) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ ai_share_links_enabled: boolean }>(sql`
            INSERT INTO company_security_policy (company_id, ai_share_links_enabled, updated_by, updated_at)
            VALUES (${scope.companyId}::uuid, ${enabled}, ${scope.userId}, NOW())
            ON CONFLICT (company_id) DO UPDATE
              SET ai_share_links_enabled = EXCLUDED.ai_share_links_enabled,
                  updated_by = EXCLUDED.updated_by,
                  updated_at = NOW()
            RETURNING ai_share_links_enabled`),
      );
      return {
        aiShareLinksEnabled: rows[0]?.ai_share_links_enabled ?? enabled,
      };
    },

    async getShared(token) {
      if (!token || token.length < 16) return null;
      const tokenHash = hashShareToken(token);
      // The hash of the token resolves only the report's own tenant inside ai_share_lookup,
      // which enforces revocation, TTL expiry, and the company's share-link kill switch.
      const rows = (await client`
        SELECT company_id, user_id FROM ai_share_lookup(${tokenHash})`) as {
        company_id: string;
        user_id: string;
      }[];
      const owner = rows[0];
      if (!owner) return null;
      const report = await withTenantTx(
        client,
        owner.company_id,
        owner.user_id,
        async (tx) => {
          const policy = await tx.execute<{ ai_share_links_enabled: boolean }>(
            sql`
              SELECT ai_share_links_enabled
              FROM company_security_policy
              WHERE company_id = ${owner.company_id}::uuid
              LIMIT 1`,
          );
          if (policy[0]?.ai_share_links_enabled === false) {
            return null;
          }
          const found = await tx.execute<ReportRow>(sql`
            UPDATE ai_report
            SET share_last_accessed_at = NOW()
            WHERE share_token_hash = ${tokenHash}
              AND share_revoked_at IS NULL
              AND (share_expires_at IS NULL OR share_expires_at > NOW())
            RETURNING ${REPORT_SELECT_FIELDS}`);
          return found[0] ?? null;
        },
      );
      if (!report) return null;
      return withTenantTx(
        client,
        owner.company_id,
        owner.user_id,
        async (tx) => {
          const blocks = await tx.execute<BlockRow>(sql`
            SELECT id, position, kind, text, tool, tool_input, output
            FROM ai_report_block
            WHERE report_id = ${report.id}::uuid
              AND company_id = ${owner.company_id}::uuid
            ORDER BY position`);
          return { ...toSummary(report), blocks: blocks.map(toBlock) };
        },
      );
    },

    async remove(scope, reportId) {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          DELETE FROM ai_report
          WHERE id = ${reportId}::uuid AND company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}`),
      );
    },
  };
}

export type { ReportScope };
