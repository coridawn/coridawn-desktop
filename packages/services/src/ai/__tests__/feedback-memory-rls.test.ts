import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as dSql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  deleteUserPreferenceMemory,
  listAiEvalCandidates,
  listUserPreferenceMemories,
  saveCopilotFeedback,
} from "../feedback-memory";

const sql = createSql();

describe("Phase 5 DB Integration: Feedback, Preference Memory, Eval Candidates & FORCE RLS", () => {
  let coA: string;
  let coB: string;
  const userA = `user_fb_a_${randomUUID().slice(0, 8)}`;
  const userB = `user_fb_b_${randomUUID().slice(0, 8)}`;

  const scopeA = (): ReportScope => ({
    companyId: coA,
    userId: userA,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  const scopeB = (): ReportScope => ({
    companyId: coB,
    userId: userB,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [rA] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Feedback Test Co A', ${userA}, '27', '2026-04-01')
      RETURNING id
    `;
    const [rB] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Feedback Test Co B', ${userB}, '29', '2026-04-01')
      RETURNING id
    `;
    coA = rA!.id;
    coB = rB!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${coA}::uuid, ${userA}, 'owner', true), (${coB}::uuid, ${userB}, 'owner', true)
    `;
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id IN (${coA}::uuid, ${coB}::uuid)`;
  });

  it("persists thumbs-down feedback, learns concise preference memory, queues eval candidate, and supports DPDP deletion with RLS isolation", async () => {
    const res = await saveCopilotFeedback(scopeA(), {
      question: "What is my GST liability this month?",
      rating: "down",
      reasonCode: "too_wordy",
      comment: "Keep summary short with INR bullets",
      traceSnapshot: { modelId: "gemini-4-hydrogen", ttftMs: 420 },
    });

    expect(res.feedbackId).toBeTruthy();
    expect(res.evalCandidateCreated).toBe(true);
    expect(res.learnedPreference?.key).toBe("response_verbosity");

    // Scope A sees learned preference & eval candidate
    const memA = await listUserPreferenceMemories(scopeA());
    expect(memA.length).toBe(1);
    expect(memA[0]?.key).toBe("response_verbosity");

    const evalsA = await listAiEvalCandidates(scopeA());
    expect(evalsA.some((e) => e.question.includes("GST liability"))).toBe(true);

    // Scope B cannot see Scope A's preferences or evals
    const memB = await listUserPreferenceMemories(scopeB());
    expect(memB).toHaveLength(0);
    const evalsB = await listAiEvalCandidates(scopeB());
    expect(evalsB).toHaveLength(0);

    // Explicit DPDP 1-click deletion removes user memory cleanly
    const del = await deleteUserPreferenceMemory(scopeA(), memA[0]!.id);
    expect(del.deletedCount).toBe(1);
    expect(await listUserPreferenceMemories(scopeA())).toHaveLength(0);

    // Positive feedback writes row without creating eval candidate
    const up = await saveCopilotFeedback(scopeA(), {
      question: "Show Stock Groups",
      rating: "up",
      reasonCode: "helpful",
    });
    expect(up.evalCandidateCreated).toBe(false);

    // Verify row-level security isolation on raw ai_message_feedback table via non-BYPASSRLS `app` role
    const coBRows = await withTenantTx(sql, coB, userB, async (tx) => {
      await tx.execute(dSql`SET LOCAL ROLE app`);
      return tx.execute(dSql`SELECT id FROM ai_message_feedback`);
    });
    expect(coBRows).toHaveLength(0);

    // Also verify coA sees its own 2 feedback rows as `app` role
    const coARows = await withTenantTx(sql, coA, userA, async (tx) => {
      await tx.execute(dSql`SET LOCAL ROLE app`);
      return tx.execute(dSql`SELECT id FROM ai_message_feedback`);
    });
    expect(coARows).toHaveLength(2);
  });
});
