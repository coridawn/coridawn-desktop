import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fixedClock,
  getActiveClock,
  systemClock,
  withClock,
  type Period,
  type ReportScope,
} from "@coridawn/contracts";
import {
  createSql,
  getActiveClockNow,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  createAndPostVoucher,
  createDraftVoucher,
  postVoucher,
} from "@coridawn/kernel";
import { calculateGstinChecksum } from "@coridawn/tax";
import { getEntitlements } from "../billing";
import {
  clearDemoCommunications,
  listDemoCommunications,
  sendInvoiceEmail,
  sendWhatsAppMessage,
  setDemoCommunicationForceMock,
} from "../communication";
import { lookupGstin, registerMockGstinFixtures } from "../gst/gstin-lookup";
import {
  computeAuditEntryHash,
  verifyAuditChain,
} from "../security/audit-chain";
import { parseDemoCliArgs } from "../../../../scripts/demo/cli";
import {
  businessTimestampIso,
  computeDemoFyWindows,
  resolveAsOfDate,
  withBusinessDate,
} from "../../../../scripts/demo/framework/clock";
import {
  allocatePaiseByWeights,
  createPrng,
  deterministicUuid,
} from "../../../../scripts/demo/framework/prng";
import { assertSafeDemoEnvironment } from "../../../../scripts/demo/framework/safety";

const sql = createSql();
const stamp = Date.now();
const userId = `demo-p2-user-${stamp}`;
const period: Period = { key: "custom", from: "2025-04-01", to: "2026-03-31" };

let demoCompanyId = "";
let demoScope: ReportScope;

function buildValidGstin(prefix14: string): string {
  return `${prefix14}${calculateGstinChecksum(prefix14)}`;
}

beforeAll(async () => {
  const [company] = (await sql`
    INSERT INTO company (
      legal_name, owner_user_id, is_demo, state_code, books_begin_date, created_at, updated_at
    )
    VALUES (
      ${`Demo P2 Framework Co ${stamp}`},
      ${userId},
      true,
      '08',
      '2025-04-01',
      NOW(),
      NOW()
    )
    RETURNING id
  `) as { id: string }[];

  demoCompanyId = company!.id;
  demoScope = { companyId: demoCompanyId, userId, period };

  await withClock(fixedClock("2025-04-01T09:00:00+05:30"), async () => {
    await withTenantTx(sql, demoCompanyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId: demoCompanyId });
    });
  });
});

afterAll(async () => {
  setDemoCommunicationForceMock(false);
  clearDemoCommunications();
  if (demoCompanyId) {
    await sql`DELETE FROM company WHERE id = ${demoCompanyId}::uuid`;
  }
  await sql.end({ timeout: 5 });
});

describe("Demo P2 — Clock Seam, PRNG, FY Window, Mock Registry & Safety Guards", () => {
  it("defaults to systemClock outside withClock and isolates concurrent async clocks via AsyncLocalStorage", async () => {
    expect(getActiveClock()).toBe(systemClock);
    const beforeReal = Date.now();
    const activeNow = getActiveClockNow().getTime();
    expect(activeNow).toBeGreaterThanOrEqual(beforeReal - 50);

    const [firstResult, secondResult] = await Promise.all([
      withBusinessDate(
        "2025-05-14",
        async () => {
          await new Promise((r) => setTimeout(r, 15));
          return {
            today: getActiveClock().today(),
            iso: getActiveClockNow().toISOString(),
          };
        },
        10,
        15,
      ),
      withBusinessDate(
        "2026-09-22",
        async () => {
          await new Promise((r) => setTimeout(r, 5));
          return {
            today: getActiveClock().today(),
            iso: getActiveClockNow().toISOString(),
          };
        },
        16,
        45,
      ),
    ]);

    expect(firstResult.today).toBe("2025-05-14");
    expect(firstResult.iso).toBe(
      new Date(businessTimestampIso("2025-05-14", 10, 15)).toISOString(),
    );
    expect(secondResult.today).toBe("2026-09-22");
    expect(secondResult.iso).toBe(
      new Date(businessTimestampIso("2026-09-22", 16, 45)).toISOString(),
    );
    expect(getActiveClock()).toBe(systemClock);
  });

  it("propagates injected clock timestamps into kernel vouchers and audit_log entries", async () => {
    const accounts = await sql<{ id: string; name: string }[]>`
      SELECT id::text, name
      FROM account
      WHERE company_id = ${demoCompanyId}::uuid
        AND name IN ('Cash', 'Proprietor Capital', 'Owner / Proprietor')
      ORDER BY name
    `;
    const capAcc =
      accounts.find((a) => a.name === "Proprietor Capital") ??
      accounts.find((a) => a.name === "Owner / Proprietor")!;
    const cashAcc = accounts.find((a) => a.name === "Cash")!;

    const draftInstant = "2025-06-18T11:20:00+05:30";
    const postInstant = "2025-06-18T15:40:00+05:30";

    const draftVoucherId = await withClock(fixedClock(draftInstant), async () =>
      withTenantTx(sql, demoCompanyId, userId, async (tx) => {
        const res = await createDraftVoucher(tx, {
          companyId: demoCompanyId,
          userId,
          voucherType: "receipt",
          date: "2025-06-18",
          narration: "Clock seam test draft",
          lines: [
            {
              accountId: cashAcc.id,
              debit: "5000.00",
              credit: "0.00",
              ledgerName: cashAcc.name,
            },
            {
              accountId: capAcc.id,
              debit: "0.00",
              credit: "5000.00",
              ledgerName: capAcc.name,
            },
          ],
        });
        return res.voucher.id as string;
      }),
    );

    await withClock(fixedClock(postInstant), async () =>
      withTenantTx(sql, demoCompanyId, userId, async (tx) => {
        await postVoucher(tx, demoCompanyId, userId, draftVoucherId);
      }),
    );

    const [vRow] = await sql<
      {
        created_at: Date | string;
        updated_at: Date | string;
      }[]
    >`
      SELECT
        (created_at AT TIME ZONE 'UTC') AS created_at,
        (updated_at AT TIME ZONE 'UTC') AS updated_at
      FROM voucher
      WHERE id = ${draftVoucherId}::uuid
    `;
    expect(new Date(vRow!.created_at).toISOString()).toBe(
      new Date(draftInstant).toISOString(),
    );
    expect(new Date(vRow!.updated_at).toISOString()).toBe(
      new Date(postInstant).toISOString(),
    );

    const auditRows = await sql<
      {
        id: string;
        action: string;
        changes: Record<string, unknown>;
        created_at: Date | string;
      }[]
    >`
      SELECT
        id::text,
        action,
        changes,
        (created_at AT TIME ZONE 'UTC') AS created_at
      FROM audit_log
      WHERE company_id = ${demoCompanyId}::uuid
        AND entity_id = ${draftVoucherId}
        AND action IN ('CREATE_VOUCHER_DRAFT', 'POST_VOUCHER')
      ORDER BY created_at ASC
    `;

    expect(auditRows.map((r) => r.action)).toEqual([
      "CREATE_VOUCHER_DRAFT",
      "POST_VOUCHER",
    ]);
    expect(new Date(auditRows[0]!.created_at).toISOString()).toBe(
      new Date(draftInstant).toISOString(),
    );
    expect(new Date(auditRows[1]!.created_at).toISOString()).toBe(
      new Date(postInstant).toISOString(),
    );

    // Hash chain integrity over chronologically ordered audit entries
    let prevHash = "GENESIS_HASH_00000000000000000000000000000000";
    const chained = auditRows.map((row) => {
      const base = {
        id: row.id,
        companyId: demoCompanyId,
        userId,
        action: row.action,
        entityType: "voucher",
        entityId: draftVoucherId,
        timestamp: new Date(row.created_at).toISOString(),
        changes: row.changes,
      };
      const currentHash = computeAuditEntryHash(prevHash, base);
      const entry = { ...base, previousHash: prevHash, currentHash };
      prevHash = currentHash;
      return entry;
    });
    expect(verifyAuditChain(chained).valid).toBe(true);

    // Clean direct post via createAndPostVoucher also stamps clock
    const directInstant = "2025-07-02T10:05:00+05:30";
    const directVoucher = await withClock(fixedClock(directInstant), async () =>
      withTenantTx(sql, demoCompanyId, userId, async (tx) =>
        createAndPostVoucher(tx, {
          companyId: demoCompanyId,
          userId,
          voucherType: "receipt",
          date: "2025-07-02",
          narration: "Direct clock seam post",
          lines: [
            {
              accountId: cashAcc.id,
              debit: "1000.00",
              credit: "0.00",
              ledgerName: cashAcc.name,
            },
            {
              accountId: capAcc.id,
              debit: "0.00",
              credit: "1000.00",
              ledgerName: capAcc.name,
            },
          ],
        }),
      ),
    );
    expect(new Date(directVoucher.createdAt).toISOString()).toBe(
      new Date(directInstant).toISOString(),
    );
  });

  it("produces deterministic PRNG sequences, UUIDs, and zero-drift paise allocation", () => {
    const a = createPrng(20250401, "test");
    const b = createPrng(20250401, "test");
    const c = createPrng(20250402, "test");

    const seqA = Array.from({ length: 10 }, () => a.nextInt(1, 10000));
    const seqB = Array.from({ length: 10 }, () => b.nextInt(1, 10000));
    const seqC = Array.from({ length: 10 }, () => c.nextInt(1, 10000));

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    expect(deterministicUuid("company", "aranya-crafts")).toBe(
      deterministicUuid("company", "aranya-crafts"),
    );

    // Golden ₹60,000.00 Factory Rent split 3000 : 1000 : 500
    const shares = allocatePaiseByWeights(6000000, [3000, 1000, 500]);
    expect(shares).toEqual([4000000, 1333333, 666667]);
    expect(shares.reduce((s, x) => s + x, 0)).toBe(6000000);
  });

  it("computes Prior & Current FY windows cleanly for any --as-of anchor", () => {
    const novAnchor = computeDemoFyWindows("2026-11-21");
    expect(novAnchor.priorFy).toEqual({
      name: "FY 2025-26",
      startDate: "2025-04-01",
      endDate: "2026-03-31",
    });
    expect(novAnchor.currentFy).toEqual({
      name: "FY 2026-27",
      startDate: "2026-04-01",
      endDate: "2027-03-31",
    });
    expect(novAnchor.closedCurrentFyMonths).toEqual([
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
    expect(novAnchor.activeCurrentFyMonth).toBe("2026-11");

    const aprEarly = computeDemoFyWindows("2026-04-05");
    expect(aprEarly.closedCurrentFyMonths).toEqual([]);
    expect(aprEarly.activeCurrentFyMonth).toBe("2026-04");

    const febEnd = computeDemoFyWindows("2026-02-10");
    expect(febEnd.priorFy.name).toBe("FY 2024-25");
    expect(febEnd.currentFy.name).toBe("FY 2025-26");

    expect(() => resolveAsOfDate("2026-02-30")).toThrow();
    expect(() => resolveAsOfDate("not-a-date")).toThrow();
  });

  it("forces mock GSTIN lookups on is_demo companies and handles Active, Cancelled & Not Found fixtures", async () => {
    const activeGstin = buildValidGstin("08AABCT1001A1Z");
    const cancelledGstin = buildValidGstin("27AABCT1002B1Z");
    const notFoundGstin = buildValidGstin("29AABCT1003C1Z");

    registerMockGstinFixtures({
      [activeGstin]: {
        legalName: "JAIPUR HANDCRAFT SUPPLY CO",
        tradeName: "Jaipur Handcraft",
        status: "Active",
        taxpayerType: "Regular",
        constitution: "Private Limited Company",
        registrationDate: "2019-04-01",
        address: "RIICO Industrial Area, Jaipur 302022",
        city: "Jaipur",
        pincode: "302022",
      },
      [cancelledGstin]: {
        legalName: "RETIRED BRASS TRADERS",
        tradeName: "Retired Brass",
        status: "Cancelled",
        taxpayerType: "Regular",
        constitution: "Proprietorship",
        registrationDate: "2018-07-01",
        address: "Zaveri Bazaar, Mumbai 400002",
        city: "Mumbai",
        pincode: "400002",
      },
      [notFoundGstin]: {
        legalName: null,
        tradeName: null,
        status: "Not Found",
        taxpayerType: null,
        constitution: null,
        registrationDate: null,
        address: null,
        notFound: true,
      },
    });

    const active = await withClock(
      fixedClock("2026-05-10T12:00:00+05:30"),
      () => lookupGstin(demoScope, activeGstin, { forceRefresh: true }),
    );
    expect(active.valid).toBe(true);
    expect(active.isMock).toBe(true);
    expect(active.provider).toBe("mock");
    expect(active.legalName).toBe("JAIPUR HANDCRAFT SUPPLY CO");
    expect(active.fetchedAt).toBe(
      new Date("2026-05-10T12:00:00+05:30").toISOString(),
    );

    const cancelled = await lookupGstin(demoScope, cancelledGstin, {
      forceRefresh: true,
    });
    expect(cancelled.valid).toBe(true);
    expect(cancelled.status).toBe("Cancelled");
    expect(cancelled.isInactive).toBe(true);
    expect(cancelled.isMock).toBe(true);

    const notFound = await lookupGstin(demoScope, notFoundGstin, {
      forceRefresh: true,
    });
    expect(notFound.valid).toBe(false);
    expect(notFound.status).toBe("Not Found");
    expect(notFound.requiresManualEntry).toBe(true);
    expect(notFound.isMock).toBe(true);
  });

  it("intercepts demo communication channels to local sink and grants active enterprise entitlements", async () => {
    clearDemoCommunications();
    setDemoCommunicationForceMock(false);

    const emailRes = await sendInvoiceEmail(
      {
        toEmail: "ap@mehtacorp.example",
        customerName: "Mehta Corporate Gifting",
        companyName: "Aranya Crafts & Gifting Private Limited",
        companyGstin: "08AABCA7421K1Z8",
        voucherNumber: "SLS/26-27/001",
        date: "2026-10-15",
        dueDate: "2026-11-14",
        totalAmount: "45000.00",
      },
      { apiKey: "re_should_not_be_used" },
    );
    expect(emailRes.ok).toBe(true);
    expect(emailRes.isSandboxMock).toBe(true);

    setDemoCommunicationForceMock(true);
    const waRes = await sendWhatsAppMessage(
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: "919000000001",
        type: "text",
        text: { body: "Demo reminder" },
      },
      { accessToken: "wa_should_not_be_used", phoneNumberId: "0001" },
    );
    expect(waRes.ok).toBe(true);
    expect(waRes.isSandboxMock).toBe(true);

    const sink = listDemoCommunications();
    expect(sink).toHaveLength(2);
    expect(sink.map((s) => s.channel)).toEqual(["email", "whatsapp"]);

    const ent = await getEntitlements(demoCompanyId);
    expect(ent.planName).toBe("scale");
    expect(ent.status).toBe("active");
    expect(ent.isReadOnly).toBe(false);
    expect(ent.features.ai_assistant).toBe(true);
    expect(ent.features.einvoice).toBe(true);
  });

  it("enforces production & remote-DB safety rails and parses CLI flags", () => {
    expect(() =>
      assertSafeDemoEnvironment({
        env: { NODE_ENV: "production" },
        databaseUrl: "postgres://u:p@localhost:54330/hisab",
        expectedSlugs: ["aranya-crafts"],
      }),
    ).toThrow(/NODE_ENV=production/);

    expect(() =>
      assertSafeDemoEnvironment({
        env: { NODE_ENV: "development" },
        databaseUrl: "postgres://u:p@aws-remote.pooler.example:5432/prod",
        allowRemote: false,
        expectedSlugs: ["aranya-crafts"],
      }),
    ).toThrow(/--allow-remote/);

    expect(() =>
      assertSafeDemoEnvironment({
        env: { NODE_ENV: "development" },
        databaseUrl: "postgres://u:p@aws-remote.pooler.example:5432/prod",
        allowRemote: true,
        confirm: "wrong-slug",
        expectedSlugs: ["aranya-crafts"],
      }),
    ).toThrow(/--confirm=aranya-crafts/);

    expect(() =>
      assertSafeDemoEnvironment({
        env: { NODE_ENV: "development" },
        databaseUrl: "postgres://u:p@aws-remote.pooler.example:5432/prod",
        allowRemote: true,
        confirm: "aranya-crafts",
        expectedSlugs: ["aranya-crafts"],
      }),
    ).not.toThrow();

    const parsed = parseDemoCliArgs([
      "rebuild",
      "--company=showcase",
      "--as-of=2026-10-31",
      "--seed=99",
      "--json",
    ]);
    expect(parsed).toMatchObject({
      command: "rebuild",
      company: "showcase",
      asOf: "2026-10-31",
      seed: 99,
      json: true,
    });
    expect(randomUUID()).toBeTypeOf("string");
  });
});
