import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import {
  createAiConfigStore,
  indiaCalendarDate,
} from "../ai/config";

const client = createSql();
const configStore = createAiConfigStore();
const userId = `ai-config-${randomUUID()}`;
const period: Period = {
  key: "custom",
  from: "2026-04-01",
  to: "2026-04-30",
};
const companyIds: string[] = [];
let first: ReportScope;
let second: ReportScope;

async function createCompany(name: string): Promise<ReportScope> {
  const rows = (await client`
    INSERT INTO company (
      legal_name, owner_user_id, books_begin_date, created_at, updated_at
    )
    VALUES (${`${name} ${randomUUID()}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  const companyId = rows[0]!.id;
  companyIds.push(companyId);
  await client`
    INSERT INTO membership (company_id, user_id, role, is_active)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true)`;
  return { companyId, userId, period };
}

beforeAll(async () => {
  first = await createCompany("AI Config First");
  second = await createCompany("AI Config Second");
});

afterAll(async () => {
  if (companyIds.length > 0) {
    await client`
      DELETE FROM company
      WHERE id = ANY(${companyIds}::uuid[])`;
  }
});

describe("hosted AI consent and daily usage", () => {
  it("counts atomically per company and resets at the supplied India date", async () => {
    await expect(
      configStore.reserveHostedCall(first, "2026-04-30"),
    ).resolves.toBe("disabled");

    await configStore.consent(first, { hostedEnabled: true });
    await configStore.consent(second, { hostedEnabled: true });

    for (let call = 0; call < 20; call += 1) {
      await expect(
        configStore.reserveHostedCall(first, "2026-04-30"),
      ).resolves.toBe("allowed");
    }

    await expect(
      configStore.reserveHostedCall(first, "2026-04-30"),
    ).resolves.toBe("cap_exceeded");
    await expect(
      configStore.reserveHostedCall(second, "2026-04-30"),
    ).resolves.toBe("allowed");

    const exhausted = await configStore.get(first);
    expect(exhausted.hostedDailyCount).toBe(20);
    expect(exhausted.hostedDailyDate).toBe("2026-04-30");

    await expect(
      configStore.reserveHostedCall(first, "2026-05-01"),
    ).resolves.toBe("allowed");
    const reset = await configStore.get(first);
    expect(reset.hostedDailyCount).toBe(1);
    expect(reset.hostedDailyDate).toBe("2026-05-01");

    const parallel = await Promise.all(
      Array.from({ length: 25 }, () =>
        configStore.reserveHostedCall(first, "2026-05-02"),
      ),
    );
    expect(parallel.filter((result) => result === "allowed")).toHaveLength(20);
    expect(parallel.filter((result) => result === "cap_exceeded")).toHaveLength(
      5,
    );
  });

  it("records consent changes in the company audit log", async () => {
    const config = await configStore.get(second);
    expect(config.consentAt).not.toBeNull();
    expect(config.consentBy).toBe(userId);

    const rows = (await client`
      SELECT COUNT(*)::text AS count
      FROM audit_log
      WHERE company_id = ${second.companyId}::uuid
        AND user_id = ${userId}
        AND entity_type = 'ai_config'`) as { count: string }[];
    expect(rows[0]?.count).toBe("1");
  });

  it("stops reserving hosted calls immediately after consent is revoked", async () => {
    const config = await configStore.consent(second, { hostedEnabled: false });
    expect(config.hostedEnabled).toBe(false);
    expect(config.consentAt).toBeNull();
    expect(config.consentBy).toBeNull();
    await expect(
      configStore.reserveHostedCall(second, "2026-04-30"),
    ).resolves.toBe("disabled");
  });

  it("uses the Asia/Kolkata date boundary", () => {
    expect(indiaCalendarDate(new Date("2026-04-30T18:29:59.999Z"))).toBe(
      "2026-04-30",
    );
    expect(indiaCalendarDate(new Date("2026-04-30T18:30:00.000Z"))).toBe(
      "2026-05-01",
    );
  });
});
