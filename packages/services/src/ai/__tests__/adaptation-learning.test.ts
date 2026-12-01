import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { buildIndiCompactSystemPrompt } from "@indisoftpro/ai/server";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import {
  computeAdaptationScore,
  extractPrimaryItemToken,
  getAdaptationProfileSummary,
  getLearnedQuickFixOverrides,
  recordAdaptationSignal,
  recordAdaptationSignalBackground,
  resetAdaptationProfile,
  setAdaptationLearningEnabled,
} from "../adaptation";

const pgClient = createSql();

describe("Copilot Background Learning & Personalization Pipeline", () => {
  let companyAId: string;
  let companyBId: string;
  const userA = `ux_adapt_a_${randomUUID().slice(0, 8)}`;
  const userB = `ux_adapt_b_${randomUUID().slice(0, 8)}`;

  const scopeA = (): ReportScope => ({
    companyId: companyAId,
    userId: userA,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  const scopeB = (): ReportScope => ({
    companyId: companyBId,
    userId: userB,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [coA] = await pgClient`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date)
      VALUES ('Adaptation Alpha Co', ${userA}, '2026-04-01')
      RETURNING id
    `;
    const [coB] = await pgClient`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date)
      VALUES ('Adaptation Beta Co', ${userB}, '2026-04-01')
      RETURNING id
    `;
    companyAId = coA!.id;
    companyBId = coB!.id;

    await pgClient`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyAId}::uuid, ${userA}, 'owner', true), (${companyBId}::uuid, ${userB}, 'owner', true)
    `;
  });

  afterAll(async () => {
    await pgClient`DELETE FROM company WHERE id IN (${companyAId}::uuid, ${companyBId}::uuid)`;
  });

  it("scores accepted vs dismissed suggestions deterministically and decays stale signals", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const recentAccepted = computeAdaptationScore({
      acceptCount: 3,
      editCount: 0,
      dismissCount: 0,
      observeCount: 1,
      lastSeenAt: now,
      now,
    });
    const staleAccepted = computeAdaptationScore({
      acceptCount: 3,
      editCount: 0,
      dismissCount: 0,
      observeCount: 1,
      lastSeenAt: new Date("2026-09-01T12:00:00Z"),
      now,
    });
    const heavilyDismissed = computeAdaptationScore({
      acceptCount: 1,
      editCount: 0,
      dismissCount: 3,
      observeCount: 0,
      lastSeenAt: now,
      now,
    });

    expect(recentAccepted.suppressed).toBe(false);
    expect(recentAccepted.confidence).toBeGreaterThanOrEqual(0.75);
    expect(recentAccepted.score).toBeGreaterThan(staleAccepted.score);

    expect(heavilyDismissed.suppressed).toBe(true);
    expect(heavilyDismissed.confidence).toBe(0);
    expect(heavilyDismissed.score).toBeLessThanOrEqual(0);
  });

  it("captures signals non-blockingly, respects FORCE RLS tenant isolation, down-weights dismissals, injects compact prompt context, and honors pause/reset controls", async () => {
    const sA = scopeA();
    const sB = scopeB();

    // Non-blocking background API returns synchronously (`undefined`) without blocking callers
    const syncRet = recordAdaptationSignalBackground(sA, {
      signalKind: "workflow_habit",
      subjectKey: "flow:sale",
      featureKey: "rounding_mode",
      candidateValue: "auto_round_off",
      candidateLabel: "Round off totals to ₹1 (GSTIN 27AAPFU0939F1ZV)",
      outcome: "observed",
    });
    expect(syncRet).toBeUndefined();

    // Repeated accepted choice for Item HSN -> high confidence
    await recordAdaptationSignal(sA, {
      signalKind: "item_pattern",
      subjectKey: `item_token:${extractPrimaryItemToken("Custom Brass Valve 25mm")}`,
      featureKey: "hsnSac",
      candidateValue: "8481",
      candidateLabel: "Brass Valve -> HSN 8481",
      outcome: "accepted",
    });
    await recordAdaptationSignal(sA, {
      signalKind: "item_pattern",
      subjectKey: `item_token:${extractPrimaryItemToken("Custom Brass Valve 25mm")}`,
      featureKey: "hsnSac",
      candidateValue: "8481",
      candidateLabel: "Brass Valve -> HSN 8481",
      outcome: "accepted",
    });

    // Repeatedly dismissed alternative gets suppressed automatically
    await recordAdaptationSignal(sA, {
      signalKind: "item_pattern",
      subjectKey: `item_token:${extractPrimaryItemToken("Custom Brass Valve 25mm")}`,
      featureKey: "hsnSac",
      candidateValue: "7307",
      candidateLabel: "Brass Valve -> HSN 7307",
      outcome: "dismissed",
    });
    await recordAdaptationSignal(sA, {
      signalKind: "item_pattern",
      subjectKey: `item_token:${extractPrimaryItemToken("Custom Brass Valve 25mm")}`,
      featureKey: "hsnSac",
      candidateValue: "7307",
      candidateLabel: "Brass Valve -> HSN 7307",
      outcome: "dismissed",
    });

    // Wait briefly for microtask background write too
    await new Promise((r) => setTimeout(r, 150));

    const summaryA = await getAdaptationProfileSummary(sA);
    expect(summaryA.learningEnabled).toBe(true);
    expect(summaryA.totalPatterns).toBeGreaterThanOrEqual(1);
    expect(summaryA.suppressedCount).toBe(1);

    // Quick-Fix overrides return accepted 8481, NEVER suppressed 7307
    const overrides = await getLearnedQuickFixOverrides(sA, "item", {
      name: "Custom Brass Valve 25mm",
    });
    expect(overrides?.length).toBe(1);
    expect(overrides?.[0]?.field).toBe("hsnSac");
    expect(overrides?.[0]?.value).toBe("8481");

    // Prompt injection includes learned pattern and redacts GSTIN PII
    const prompt = buildIndiCompactSystemPrompt({
      companyName: "Adaptation Alpha Co",
      learnedPatterns: summaryA.promptLines,
    });
    expect(prompt).toContain("LEARNED WORKFLOW ADAPTATION PROFILE");
    expect(prompt).toContain("8481");
    expect(prompt).not.toContain("27AAPFU0939F1ZV");

    // Cross-tenant isolation + non-superuser `app` role RLS check
    const summaryB = await getAdaptationProfileSummary(sB);
    expect(summaryB.patterns.length).toBe(0);

    await withTenantTx(pgClient, companyBId, userB, async (tx) => {
      await tx.execute(drizzleSql`SET LOCAL ROLE app`);
      const visible = await tx.execute<{ id: string }>(
        drizzleSql`SELECT id FROM ai_adaptation_profile`,
      );
      expect(visible.length).toBe(0);
    });

    // Disabling background learning immediately bypasses profile injection and blocks new captures
    await setAdaptationLearningEnabled(sA, false);
    const pausedSummary = await getAdaptationProfileSummary(sA);
    expect(pausedSummary.learningEnabled).toBe(false);
    expect(pausedSummary.patterns.length).toBe(0);
    expect(pausedSummary.promptLines.length).toBe(0);

    const pausedOverrides = await getLearnedQuickFixOverrides(sA, "item", {
      name: "Custom Brass Valve 25mm",
    });
    expect(pausedOverrides).toEqual([]);

    const blockedCapture = await recordAdaptationSignal(sA, {
      signalKind: "party_default",
      subjectKey: "party:p-test",
      featureKey: "creditPeriodDays",
      candidateValue: "45",
      outcome: "accepted",
    });
    expect(blockedCapture.recorded).toBe(false);
    expect(blockedCapture.reason).toBe("disabled");

    // Re-enabling shows prior patterns until explicitly reset; reset wipes cleanly
    await setAdaptationLearningEnabled(sA, true);
    const resetRes = await resetAdaptationProfile(sA);
    expect(resetRes.deletedCount).toBeGreaterThanOrEqual(2);
    const clearedSummary = await getAdaptationProfileSummary(sA);
    expect(clearedSummary.patterns.length).toBe(0);
  });
});
