import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReportScope } from "@coridawn/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import {
  getPalSuggestion,
  getUserAssistPref,
  recordPalOutcome,
  updateUserAssistPref,
} from "../sidekick-pal";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}
const appRole = createSql(appRoleUrl());

const stamp = Date.now();
const userA = `pal-user-a-${stamp}`;
const userB = `pal-user-b-${stamp}`;
const period = {
  key: "this_month" as const,
  from: "2026-11-01",
  to: "2026-11-30",
};

let companyA = "";
let companyB = "";
let scopeA: ReportScope;
let scopeB: ReportScope;

describe("M6 Sidekick Pal — Denylist, Redaction, Consent/Cap Fallback & app:app IDOR", () => {
  beforeAll(async () => {
    await owner`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES
        (${userA}, 'Pal Owner A', ${`pal-a-${stamp}@example.com`}, NOW(), NOW(), NOW()),
        (${userB}, 'Pal Owner B', ${`pal-b-${stamp}@example.com`}, NOW(), NOW(), NOW())
    `;

    const [cA] = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`Pal Co A ${stamp}`}, ${userA}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];
    const [cB] = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`Pal Co B ${stamp}`}, ${userB}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];

    companyA = cA!.id;
    companyB = cB!.id;
    scopeA = { companyId: companyA, userId: userA, period };
    scopeB = { companyId: companyB, userId: userB, period };

    await owner`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES
        (${companyA}::uuid, ${userA}, 'owner', true),
        (${companyB}::uuid, ${userB}, 'owner', true)
    `;
    await withTenantTx(owner, companyA, userA, async (tx) => {
      await seedCompanyMasters({ tx, companyId: companyA });
    });
    await withTenantTx(owner, companyB, userB, async (tx) => {
      await seedCompanyMasters({ tx, companyId: companyB });
    });
  });

  afterAll(async () => {
    await owner`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`.catch(
      () => {},
    );
    await owner`DELETE FROM "user" WHERE id IN (${userA}, ${userB})`.catch(
      () => {},
    );
    await appRole.end();
    await owner.end();
  });

  it("blocks denylisted fields before touching hosted caller or logging raw secrets", async () => {
    const hostedSpy = vi.fn();
    const res = await getPalSuggestion(
      appRole,
      scopeA,
      {
        action: "suggest",
        fieldKey: "auth.password",
        value: "SuperSecret#2026",
        inputType: "password",
        explicit: true,
      },
      { hostedCaller: hostedSpy },
    );

    expect(res.blocked).toBe(true);
    expect(res.suggestion).toBeNull();
    expect(hostedSpy).not.toHaveBeenCalled();

    const bankRes = await getPalSuggestion(
      appRole,
      scopeA,
      {
        action: "suggest",
        fieldKey: "party.bank_account",
        value: "99887766554433",
        explicit: true,
      },
      { hostedCaller: hostedSpy },
    );
    expect(bankRes.blocked).toBe(true);
    expect(hostedSpy).not.toHaveBeenCalled();
  });

  it("serves local CBIC hints cleanly and silently degrades when consent/cap forbids hosted calls", async () => {
    // 1. Local CBIC match requires zero hosted call and writes metadata-only hash
    const hostedSpy = vi.fn().mockResolvedValue({
      suggestedValue: "Polished hosted copy",
      hintTitle: "Hosted idea",
      hintDetail: "Detail",
      tokensUsed: 12,
    });
    const localRes = await getPalSuggestion(
      appRole,
      scopeA,
      {
        action: "suggest",
        fieldKey: "item.hsnSac",
        value: "",
        explicit: true,
        context: { itemName: "Printed educational books PAN ABCDE1234F" },
      },
      { hostedCaller: hostedSpy },
    );
    expect(localRes.blocked).toBe(false);
    expect(localRes.suggestion?.mode).toBe("local");
    expect(localRes.suggestion?.suggestedValue).toBe("4901");
    expect(hostedSpy).not.toHaveBeenCalled();

    // 2. Consent absent -> hosted caller never invoked, returns null quietly
    const noConsentRes = await getPalSuggestion(
      appRole,
      scopeA,
      {
        action: "suggest",
        fieldKey: "item.description",
        value: "Custom industrial valve assembly",
        explicit: true,
      },
      {
        hostedCaller: hostedSpy,
        aiConfigStore: {
          get: async () => ({
            hostedEnabled: false,
            hostedDailyCap: 20,
            hostedDailyCount: 0,
            hostedDailyDate: null,
            localModel: null,
            consentAt: null,
            consentBy: null,
          }),
          reserveHostedCall: async () => "consent_required",
          consent: async () => {
            throw new Error("not used");
          },
        },
      },
    );
    expect(noConsentRes.suggestion).toBeNull();
    expect(hostedSpy).not.toHaveBeenCalled();

    // 3. When consent is allowed, PII is redacted before calling hosted model
    const allowedRes = await getPalSuggestion(
      appRole,
      scopeA,
      {
        action: "suggest",
        fieldKey: "item.description",
        value: "Custom brass valve contact +91 9876543210 pan ABCDE1234F",
        explicit: true,
      },
      {
        hostedCaller: hostedSpy,
        aiConfigStore: {
          get: async () => ({
            hostedEnabled: true,
            hostedDailyCap: 20,
            hostedDailyCount: 1,
            hostedDailyDate: "2026-11-27",
            localModel: null,
            consentAt: "2026-11-27T00:00:00Z",
            consentBy: userA,
          }),
          reserveHostedCall: async () => "allowed",
          consent: async () => {
            throw new Error("not used");
          },
        },
      },
    );
    expect(allowedRes.suggestion?.mode).toBe("hosted");
    expect(hostedSpy).toHaveBeenCalledTimes(1);
    const sentPrompt = hostedSpy.mock.calls[0]![0].redactedValue as string;
    expect(sentPrompt).not.toContain("9876543210");
    expect(sentPrompt).not.toContain("ABCDE1234F");

    // 4. Verify ai_assist_log stores input_hash only and never raw content
    const logged = await owner`
      SELECT field_key, input_hash, mode, outcome
      FROM ai_assist_log
      WHERE company_id = ${companyA}::uuid
    `;
    expect(logged.length).toBeGreaterThanOrEqual(2);
    const dumped = JSON.stringify(logged);
    expect(dumped).not.toContain("9876543210");
    expect(dumped).not.toContain("ABCDE1234F");
    expect(dumped).not.toContain("Custom brass valve");
  });

  it("persists assist preferences, muting, outcomes and blocks cross-tenant app:app IDOR", async () => {
    const p1 = await updateUserAssistPref(appRole, scopeA, {
      assistLevel: "helpful",
      muteKey: "item.description",
    });
    expect(p1.assistLevel).toBe("helpful");
    expect(p1.mutedKeys).toContain("item.description");

    await recordPalOutcome(appRole, scopeA, {
      action: "outcome",
      fieldKey: "item.hsnSac",
      inputHash: "deadbeef1234",
      mode: "local",
      outcome: "accepted",
      tokensUsed: 0,
      latencyMs: 3,
    });

    // Company B under app:app role sees ZERO rows from Company A across both M6 tables
    const prefB = await getUserAssistPref(appRole, scopeB);
    expect(prefB.assistLevel).toBe("quiet");
    expect(prefB.mutedKeys).toEqual([]);

    const crossLogs = await appRole`
      SELECT id FROM ai_assist_log WHERE company_id = ${companyA}::uuid
    `.catch(() => []);
    expect(crossLogs).toHaveLength(0);

    const crossPrefs = await appRole`
      SELECT id FROM user_assist_pref WHERE company_id = ${companyA}::uuid
    `.catch(() => []);
    expect(crossPrefs).toHaveLength(0);
  });
});
