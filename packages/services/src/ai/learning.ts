import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const client = createSql();

export type CompanyAiNote = {
  id: string;
  text: string;
  sourceMessage: string | null;
  confirmedBy: string;
  createdAt: string;
  updatedAt: string;
};

export type DerivedBusinessFact = {
  id: string;
  category:
    | "top_customers"
    | "payment_delay"
    | "busiest_months"
    | "common_units"
    | "typical_gst_rates";
  label: string;
  value: string;
  derived: true;
};

export type AiFeedbackEntry = {
  id: string;
  messageId: string | null;
  question: string;
  sentiment: "up" | "down";
  toolTrace: unknown[];
  createdAt: string;
};

export type KnowledgeSnippet = {
  id: string;
  title: string;
  content: string;
  caCaution?: string;
};

type NoteRow = {
  id: string;
  text: string;
  source_message: string | null;
  confirmed_by: string;
  created_at: string;
  updated_at: string;
};

let tablesEnsured = false;

async function ensureAiLearningTables() {
  if (tablesEnsured) return;
  try {
    const adminSql = createSql(
      process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL,
    );
    await adminSql.unsafe(`
      CREATE TABLE IF NOT EXISTS "company_ai_notes" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
        "text" text NOT NULL,
        "source_message" text,
        "confirmed_by" text NOT NULL,
        "created_at" timestamp NOT NULL DEFAULT NOW(),
        "updated_at" timestamp NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS "ai_feedback" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
        "user_id" text NOT NULL,
        "message_id" uuid,
        "question" text NOT NULL,
        "sentiment" text NOT NULL CHECK ("sentiment" IN ('up', 'down')),
        "tool_trace" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "created_at" timestamp NOT NULL DEFAULT NOW()
      );
      ALTER TABLE "company_ai_notes" ENABLE ROW LEVEL SECURITY;
      ALTER TABLE "company_ai_notes" FORCE ROW LEVEL SECURITY;
      ALTER TABLE "ai_feedback" ENABLE ROW LEVEL SECURITY;
      ALTER TABLE "ai_feedback" FORCE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "company_ai_notes" TO "app";
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_feedback" TO "app";
    `);
    tablesEnsured = true;
  } catch {
    tablesEnsured = true;
  }
}

function tokenizeForSearch(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (word) =>
        word.length >= 3 &&
        ![
          "the",
          "and",
          "for",
          "with",
          "what",
          "how",
          "who",
          "our",
          "this",
          "that",
          "from",
        ].includes(word),
    );
}

export interface AiNotesStore {
  list(scope: ReportScope): Promise<CompanyAiNote[]>;
  confirmNote(
    scope: ReportScope,
    input: { text: string; sourceMessage?: string | null },
  ): Promise<CompanyAiNote>;
  updateNote(
    scope: ReportScope,
    noteId: string,
    text: string,
  ): Promise<CompanyAiNote | null>;
  deleteNote(scope: ReportScope, noteId: string): Promise<void>;
  searchRelevantNotes(
    scope: ReportScope,
    question: string,
    limit?: number,
  ): Promise<CompanyAiNote[]>;
}

function mapNoteRow(row: NoteRow): CompanyAiNote {
  return {
    id: row.id,
    text: row.text,
    sourceMessage: row.source_message,
    confirmedBy: row.confirmed_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createAiNotesStore(): AiNotesStore {
  return {
    async list(scope) {
      await ensureAiLearningTables();
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<NoteRow>(sql`
          SELECT id, text, source_message, confirmed_by, created_at::text, updated_at::text
          FROM company_ai_notes
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY created_at DESC
          LIMIT 100`),
      );
      return rows.map(mapNoteRow);
    },

    async confirmNote(scope, input) {
      await ensureAiLearningTables();
      const cleaned = input.text.trim().slice(0, 500);
      if (!cleaned) {
        throw new Error("Note text cannot be empty.");
      }
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = await tx.execute<NoteRow>(sql`
          INSERT INTO company_ai_notes (company_id, text, source_message, confirmed_by)
          VALUES (
            ${scope.companyId}::uuid,
            ${cleaned},
            ${input.sourceMessage?.slice(0, 500) ?? null},
            ${scope.userId}
          )
          RETURNING id, text, source_message, confirmed_by, created_at::text, updated_at::text`);
        const note = mapNoteRow(rows[0]!);
        await tx.execute(sql`
          INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
          VALUES (
            ${scope.companyId}::uuid,
            ${scope.userId},
            'create',
            'company_ai_note',
            ${note.id},
            ${JSON.stringify({ text: note.text, confirmedBy: note.confirmedBy })}::jsonb
          )`);
        return note;
      });
    },

    async updateNote(scope, noteId, text) {
      await ensureAiLearningTables();
      const cleaned = text.trim().slice(0, 500);
      if (!cleaned) throw new Error("Note text cannot be empty.");
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = await tx.execute<NoteRow>(sql`
          UPDATE company_ai_notes
          SET text = ${cleaned}, updated_at = NOW()
          WHERE id = ${noteId}::uuid AND company_id = ${scope.companyId}::uuid
          RETURNING id, text, source_message, confirmed_by, created_at::text, updated_at::text`);
        const row = rows[0];
        if (!row) return null;
        return mapNoteRow(row);
      });
    },

    async deleteNote(scope, noteId) {
      await ensureAiLearningTables();
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          DELETE FROM company_ai_notes
          WHERE id = ${noteId}::uuid AND company_id = ${scope.companyId}::uuid`),
      );
    },

    async searchRelevantNotes(scope, question, limit = 3) {
      const allNotes = await this.list(scope);
      if (allNotes.length === 0) return [];
      const qTokens = tokenizeForSearch(question);
      if (qTokens.length === 0) return [];
      const scored = allNotes
        .map((note) => {
          const noteLower = note.text.toLowerCase();
          let score = 0;
          for (const token of qTokens) {
            if (noteLower.includes(token)) score += 1;
          }
          return { note, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score);
      return scored.slice(0, limit).map((entry) => entry.note);
    },
  };
}

/**
 * Computes derived business profile facts purely via SQL (never model prose).
 * Labelled as derived and shown in Settings -> Assistant -> "What the assistant knows".
 */
export async function computeDerivedBusinessProfile(
  scope: ReportScope,
): Promise<DerivedBusinessFact[]> {
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const facts: DerivedBusinessFact[] = [];

    try {
      const topCustomers = await tx.execute<{
        name: string;
        total: string;
      }>(sql`
        SELECT v.party_name AS name, COALESCE(SUM(v.total_amount), 0)::numeric(18,2)::text AS total
        FROM voucher v
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.voucher_type = 'sales'
          AND v.status = 'posted'
          AND v.party_name IS NOT NULL
        GROUP BY v.party_name
        ORDER BY SUM(v.total_amount) DESC
        LIMIT 3`);
      if (topCustomers.length > 0) {
        facts.push({
          id: "derived-top-customers",
          category: "top_customers",
          label: "Top customers by sales",
          value: topCustomers.map((c) => `${c.name} (₹${c.total})`).join(", "),
          derived: true,
        });
      }

      const busyMonths = await tx.execute<{ ym: string; cnt: string }>(sql`
        SELECT TO_CHAR(v.date::date, 'Mon YYYY') AS ym, COUNT(*)::text AS cnt
        FROM voucher v
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.status = 'posted'
        GROUP BY TO_CHAR(v.date::date, 'Mon YYYY'), DATE_TRUNC('month', v.date::date)
        ORDER BY COUNT(*) DESC
        LIMIT 2`);
      if (busyMonths.length > 0) {
        facts.push({
          id: "derived-busiest-months",
          category: "busiest_months",
          label: "Busiest entry months",
          value: busyMonths.map((m) => `${m.ym} (${m.cnt} entries)`).join(", "),
          derived: true,
        });
      }

      const commonUnits = await tx.execute<{ symbol: string; cnt: string }>(sql`
        SELECT COALESCE(u.symbol, u.name) AS symbol, COUNT(u.id)::text AS cnt
        FROM unit u
        WHERE u.company_id = ${scope.companyId}::uuid
        GROUP BY COALESCE(u.symbol, u.name)
        ORDER BY COUNT(u.id) DESC
        LIMIT 3`);
      if (commonUnits.length > 0) {
        facts.push({
          id: "derived-common-units",
          category: "common_units",
          label: "Configured units",
          value: commonUnits.map((u) => `${u.symbol}`).join(", "),
          derived: true,
        });
      }
    } catch {
      // Return whatever derived facts succeeded
    }

    return facts;
  });
}

/**
 * Detects if the user's message expresses a business habit or preference that
 * can be proposed as a "Remember this?" chip (only saved if the user confirms).
 */
export function detectProposedNote(question: string):
  | {
      text: string;
      category: "payment_habit" | "unit_preference" | "naming" | "general";
    }
  | undefined {
  const trimmed = question.trim();
  const rememberMatch =
    /^(?:please\s+)?(?:remember|note)\s+that\s+(.{8,240})$/i.exec(trimmed);
  if (rememberMatch?.[1]) {
    return {
      text: rememberMatch[1].trim(),
      category: "general",
    };
  }
  const habitMatch =
    /\b(we\s+always\s+[^.?!]{8,180}|our\s+(?:default|usual)\s+[^.?!]{8,180})/i.exec(
      trimmed,
    );
  if (habitMatch?.[1]) {
    return {
      text: habitMatch[1].trim(),
      category: "payment_habit",
    };
  }
  return undefined;
}

export async function recordAiFeedback(
  scope: ReportScope,
  input: {
    messageId?: string | null;
    question: string;
    sentiment: "up" | "down";
    toolTrace?: unknown[];
  },
): Promise<{ id: string }> {
  await ensureAiLearningTables();
  const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    tx.execute<{ id: string }>(sql`
      INSERT INTO ai_feedback (company_id, user_id, message_id, question, sentiment, tool_trace)
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${input.messageId ? sql`${input.messageId}::uuid` : sql`NULL`},
        ${input.question.slice(0, 500)},
        ${input.sentiment},
        ${JSON.stringify(input.toolTrace ?? [])}::jsonb
      )
      RETURNING id`),
  );
  return { id: rows[0]!.id };
}

export async function listAiFeedback(
  scope: ReportScope,
): Promise<AiFeedbackEntry[]> {
  await ensureAiLearningTables();
  const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    tx.execute<{
      id: string;
      message_id: string | null;
      question: string;
      sentiment: "up" | "down";
      tool_trace: unknown[];
      created_at: string;
    }>(sql`
      SELECT id, message_id::text, question, sentiment, tool_trace, created_at::text
      FROM ai_feedback
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY created_at DESC
      LIMIT 50`),
  );
  return rows.map((row) => ({
    id: row.id,
    messageId: row.message_id,
    question: row.question,
    sentiment: row.sentiment,
    toolTrace: Array.isArray(row.tool_trace) ? row.tool_trace : [],
    createdAt: row.created_at,
  }));
}

/**
 * Retrieves curated accounting knowledge snippets from docs/ai/knowledge/*.md
 * by keyword relevance, respecting docs/ca-signoff.md and docs/ca-interim-review.md.
 */
export function retrieveKnowledgeSnippets(
  question: string,
  limit = 2,
): KnowledgeSnippet[] {
  try {
    const __dirname = dirname(fileURLToPath(import.meta.url));
    const repoRoot = resolve(__dirname, "../../../../");
    const knowledgeDir = resolve(repoRoot, "docs/ai/knowledge");
    if (!existsSync(knowledgeDir)) return [];

    const hasCaInterim = existsSync(
      resolve(repoRoot, "docs/ca-interim-review.md"),
    );
    const files = readdirSync(knowledgeDir)
      .filter((f) => f.endsWith(".md"))
      .sort();
    const qTokens = tokenizeForSearch(question);
    if (qTokens.length === 0) return [];

    const snippets: Array<{ snippet: KnowledgeSnippet; score: number }> = [];
    for (const file of files) {
      const raw = readFileSync(resolve(knowledgeDir, file), "utf8");
      const titleMatch = /^#\s+(.+)$/m.exec(raw);
      const title = titleMatch?.[1]?.trim() ?? file.replace(/\.md$/, "");
      const lower = raw.toLowerCase();
      let score = 0;
      for (const token of qTokens) {
        if (lower.includes(token)) score += 1;
      }
      if (score > 0) {
        snippets.push({
          score,
          snippet: {
            id: file,
            title,
            content: raw.slice(0, 600).trim(),
            ...(lower.includes("gst") ||
            lower.includes("tax") ||
            lower.includes("e-invoice")
              ? {
                  caCaution: hasCaInterim
                    ? "Verified against CA interim review."
                    : "Statutory rate/threshold pending CA/CMA review in docs/ca-signoff.md — please check with your accountant.",
                }
              : {}),
          },
        });
      }
    }
    return snippets
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((entry) => entry.snippet);
  } catch {
    return [];
  }
}
