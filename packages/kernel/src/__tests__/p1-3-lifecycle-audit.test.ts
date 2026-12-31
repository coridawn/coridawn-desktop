import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  PREDEFINED_LEDGERS_SEED,
  assertTestDbReachable,
  computeAuditEventHash,
  createDb,
  createSql,
  schema,
  seedCompanyMasters,
  verifyAuditEventChain,
  verifyCanonicalAuditEventList,
  withTenantTx,
} from "@coridawn/db";
import {
  ALLOWED_VOUCHER_TRANSITIONS,
  VOUCHER_LIFECYCLE_STATES,
  assertValidVoucherTransition,
  cancelVoucher,
  createAndPostVoucher,
  createDraftVoucher,
  deriveVoucherStatusBadge,
  generateShortDraftRef,
  postVoucher,
  reverseVoucher,
} from "../index";
import { extractEntity, type GodownRecord } from "../migration/tally";
import { parseXml } from "../migration/xml";

const dbReachable = await assertTestDbReachable();

function createMockKernelTx(initialRows?: {
  voucher?: {
    id: string;
    companyId: string;
    voucherType: string;
    voucherNumber: string;
    customVoucherNumber?: boolean;
    draftRef?: string | null;
    date: string;
    status: string;
    isCancelled?: boolean;
    totalAmount: string;
    narration?: string | null;
    reversalOfId?: string | null;
    reversedById?: string | null;
  };
}) {
  const inserts: Array<{ table: unknown; values: unknown }> = [];
  const updates: Array<{ values: unknown }> = [];
  let currentVoucher = initialRows?.voucher ? { ...initialRows.voucher } : null;

  const mockTx = {
    select: () => ({
      from: () => ({
        where: () =>
          Object.assign(
            Promise.resolve(currentVoucher ? [currentVoucher] : []),
            {
              limit: async () => (currentVoucher ? [currentVoucher] : []),
              for: async () => (currentVoucher ? [currentVoucher] : []),
            },
          ),
      }),
    }),
    insert: (table: unknown) => ({
      values: (values: unknown) => {
        inserts.push({ table, values });
        return {
          returning: async () => {
            if (table === schema.voucher) {
              const row = {
                id: randomUUID(),
                ...(values as Record<string, unknown>),
              };
              currentVoucher = row as typeof currentVoucher;
              return [row];
            }
            return [values];
          },
        };
      },
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () =>
          Object.assign(
            Promise.resolve().then(() => {
              updates.push({ values });
              if (currentVoucher) {
                currentVoucher = { ...currentVoucher, ...values };
              }
              return [currentVoucher];
            }),
            {
              returning: async () => {
                updates.push({ values });
                if (currentVoucher) {
                  currentVoucher = { ...currentVoucher, ...values };
                }
                return currentVoucher ? [currentVoucher] : [];
              },
            },
          ),
      }),
    }),
    execute: async () => [],
  };

  return {
    tx: mockTx as unknown as Parameters<typeof createDraftVoucher>[0],
    inserts,
    updates,
    getVoucher: () => currentVoucher,
  };
}

describe("Phase 1.3 Lifecycle State Machine, Draft Numbering, Audit Hash & Masters", () => {
  it("enforces allowed transitions and rejects all illegal lifecycle transitions", () => {
    expect(VOUCHER_LIFECYCLE_STATES).toEqual([
      "draft",
      "posted",
      "reversed",
      "cancelled",
      "amended",
    ]);

    for (const [from, targets] of Object.entries(ALLOWED_VOUCHER_TRANSITIONS)) {
      for (const target of targets) {
        expect(() => assertValidVoucherTransition(from, target)).not.toThrow();
      }
    }

    const illegalPairs: Array<[string, string]> = [
      ["draft", "reversed"],
      ["draft", "amended"],
      ["reversed", "draft"],
      ["reversed", "posted"],
      ["reversed", "cancelled"],
      ["reversed", "amended"],
      ["cancelled", "draft"],
      ["cancelled", "posted"],
      ["cancelled", "reversed"],
      ["amended", "draft"],
      ["amended", "posted"],
      ["amended", "reversed"],
    ];

    for (const [from, to] of illegalPairs) {
      expect(() =>
        assertValidVoucherTransition(from, to as "draft" | "posted"),
      ).toThrow(/Illegal voucher status transition/);
    }
  });

  it("derives status badges accurately and never labels reversed/cancelled/amended as Draft (D6)", () => {
    expect(deriveVoucherStatusBadge("draft")).toBe("Draft");
    expect(deriveVoucherStatusBadge("posted")).toBe("Posted");
    expect(deriveVoucherStatusBadge("reversed")).toBe("Reversed");
    expect(deriveVoucherStatusBadge("cancelled")).toBe("Cancelled");
    expect(deriveVoucherStatusBadge("amended")).toBe("Amended");
    expect(deriveVoucherStatusBadge("posted", true)).toBe("Cancelled");
  });

  it("creates drafts with forced voucherNumber 'DRAFT' and short draftRef without allocating serial numbers (KNOWN_DEFECT_D6)", async () => {
    const ref = generateShortDraftRef();
    expect(ref).toMatch(/^DRF-[A-F0-9]{6}$/);

    const mock = createMockKernelTx();
    const res = await createDraftVoucher(mock.tx, {
      companyId: randomUUID(),
      userId: "user-1",
      voucherType: "sales",
      date: "2026-06-15",
      customVoucherNumber: true,
      voucherNumber: "INV/26-27/0099",
      lines: [
        { accountId: randomUUID(), debit: "100.00", credit: "0.00" },
        { accountId: randomUUID(), debit: "0.00", credit: "100.00" },
      ],
    });

    expect(res.voucher.voucherNumber).toBe("DRAFT");
    expect(res.voucher.status).toBe("draft");
    expect(res.voucher.draftRef).toMatch(/^DRF-[A-F0-9]{6}$/);
    const insertedVoucher = mock.inserts.find((i) => i.table === schema.voucher)
      ?.values as Record<string, unknown>;
    expect(insertedVoucher.voucherNumber).toBe("DRAFT");
    expect(insertedVoucher.customVoucherNumber).toBe(false);
  });

  it("cancels draft vouchers cleanly while blocking cancellation of reversed/cancelled vouchers", async () => {
    const voucherId = randomUUID();
    const companyId = randomUUID();
    const draftMock = createMockKernelTx({
      voucher: {
        id: voucherId,
        companyId,
        voucherType: "sales",
        voucherNumber: "DRAFT",
        draftRef: "DRF-A1B2C3",
        date: "2026-06-15",
        status: "draft",
        isCancelled: false,
        totalAmount: "100.00",
      },
    });

    const cancelled = await cancelVoucher(
      draftMock.tx,
      companyId,
      "user-1",
      voucherId,
      "Duplicate entry",
    );
    expect(cancelled.cancelledVoucher?.status).toBe("cancelled");
    expect(draftMock.getVoucher()?.voucherNumber).toBe("DRAFT");
    expect(draftMock.getVoucher()?.status).toBe("cancelled");
    expect(draftMock.getVoucher()?.isCancelled).toBe(true);

    const reversedMock = createMockKernelTx({
      voucher: {
        id: voucherId,
        companyId,
        voucherType: "sales",
        voucherNumber: "INV/26-27/0001",
        date: "2026-06-15",
        status: "reversed",
        isCancelled: true,
        totalAmount: "100.00",
      },
    });

    await expect(
      cancelVoucher(reversedMock.tx, companyId, "user-1", voucherId, "Retry"),
    ).rejects.toThrow(/Illegal voucher status transition/);
  });

  it("verifies SHA-256 audit hash chain and catches payload or prev_hash tampering", () => {
    const companyId = randomUUID();
    const voucherId = randomUUID();

    const e1Base = {
      companyId,
      entityType: "voucher",
      entityId: voucherId,
      action: "INSERT",
      actorUserId: "u1",
      requestId: "req-1",
      reason: null,
      createdAtIsoUtc: "2026-06-15T10:00:00.000Z",
      beforeData: null,
      afterData: { status: "draft", total_amount: "100.00" },
      diffData: null,
      prevHash: "GENESIS",
    };
    const h1 = computeAuditEventHash(e1Base);

    const e2Base = {
      companyId,
      entityType: "voucher",
      entityId: voucherId,
      action: "UPDATE",
      actorUserId: "u1",
      requestId: "req-2",
      reason: null,
      createdAtIsoUtc: "2026-06-15T10:01:00.000Z",
      beforeData: { status: "draft" },
      afterData: { status: "posted", total_amount: "100.00" },
      diffData: { status: { before: "draft", after: "posted" } },
      prevHash: h1,
    };
    const h2 = computeAuditEventHash(e2Base);

    const validChain = [
      { id: "ev-1", ...e1Base, eventHash: h1 },
      { id: "ev-2", ...e2Base, eventHash: h2 },
    ];

    expect(verifyCanonicalAuditEventList(validChain)).toEqual({
      ok: true,
      checkedRows: 2,
      firstBrokenId: null,
      reason: null,
    });

    // Tamper event 2 payload without updating hash
    const tamperedPayloadChain = [
      validChain[0]!,
      {
        ...validChain[1]!,
        afterData: { status: "posted", total_amount: "999.00" },
      },
    ];
    const tamperedPayloadRes =
      verifyCanonicalAuditEventList(tamperedPayloadChain);
    expect(tamperedPayloadRes.ok).toBe(false);
    expect(tamperedPayloadRes.firstBrokenId).toBe("ev-2");

    // Tamper prevHash linkage
    const tamperedLinkChain = [
      validChain[0]!,
      { ...validChain[1]!, prevHash: "deadbeef" },
    ];
    const tamperedLinkRes = verifyCanonicalAuditEventList(tamperedLinkChain);
    expect(tamperedLinkRes.ok).toBe(false);
    expect(tamperedLinkRes.firstBrokenId).toBe("ev-2");
  });

  it("removes 'Owner / Proprietor' from PREDEFINED_LEDGERS_SEED (KNOWN_DEFECT_D9)", () => {
    const ownerSeed = PREDEFINED_LEDGERS_SEED.find(
      (l) => l.name === "Owner / Proprietor",
    );
    expect(ownerSeed).toBeUndefined();
  });

  it("parses structured Tally godown fields (address, city, stateName, pincode, gstin)", () => {
    const tallyXml = `<?xml version="1.0" encoding="utf-8"?>
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <GODOWN NAME="Pune Warehouse">
                <GUID>gd-pune-001</GUID>
                <ADDRESS.LIST>
                  <ADDRESS>Plot 7, Chakan MIDC</ADDRESS>
                  <ADDRESS>Phase II</ADDRESS>
                </ADDRESS.LIST>
                <CITY>Pune</CITY>
                <STATENAME>Maharashtra</STATENAME>
                <PINCODE>410501</PINCODE>
                <PARTYGSTIN>27aabcu9603r1zm</PARTYGSTIN>
              </GODOWN>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>`;

    const root = parseXml(tallyXml);
    const extracted = extractEntity(root, "godown");
    const rec = extracted.records.find(
      (r) => r.sourceName === "Pune Warehouse",
    );
    expect(rec).toBeDefined();
    const godown = rec?.payload as GodownRecord;
    expect(godown.address).toBe("Plot 7, Chakan MIDC, Phase II");
    expect(godown.city).toBe("Pune");
    expect(godown.stateName).toBe("Maharashtra");
    expect(godown.pincode).toBe("410501");
    expect(godown.gstin).toBe("27AABCU9603R1ZM");
  });
});

describe.runIf(dbReachable)(
  "Phase 1.3 Live DB Concurrency, Numbering, Triggers & Audit Hash Chain",
  () => {
    const client = createSql();
    const userId = "p1_3_db_tester";
    let companyId = "";
    let debtorId = "";
    let salesId = "";

    beforeAll(async () => {
      const [co] = await client<{ id: string }[]>`
        INSERT INTO company (
          legal_name, trade_name, business_type, owner_user_id,
          state_code, books_begin_date, created_at, updated_at
        )
        VALUES (
          ${`P1.3 Test Legal ${randomUUID().slice(0, 6)}`},
          ${`P1.3 Trade Name`},
          'sole_proprietorship',
          ${userId},
          '27',
          '2026-04-01',
          NOW(),
          NOW()
        )
        RETURNING id
      `;
      companyId = co!.id;

      await withTenantTx(client, companyId, userId, async (tx) => {
        await seedCompanyMasters({ tx, companyId });
        await tx
          .update(schema.numberingSequence)
          .set({ prefix: "INV/26-27/", padding: 4 })
          .where(eq(schema.numberingSequence.companyId, companyId));
      });

      const rows = await withTenantTx(client, companyId, userId, async (tx) =>
        tx.execute<{ id: string; name: string; code: string }>(sql`
          SELECT id::text AS id, name, code FROM account WHERE company_id = ${companyId}::uuid
        `),
      );
      const byName = Object.fromEntries(rows.map((r) => [r.name, r.id]));
      debtorId = byName["Walk-in / Cash Customer"]!;
      salesId = byName["Sales Account"]!;
    });

    afterAll(async () => {
      if (companyId) {
        await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
      }
      await client.end({ timeout: 5 });
    });

    it("allocates 50 gapless unique numbers across 50 concurrent posts & verifies append-only audit hash chain", async () => {
      const results = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          withTenantTx(client, companyId, userId, async (tx) =>
            createAndPostVoucher(tx, {
              companyId,
              userId,
              voucherType: "sales",
              date: "2026-05-10",
              narration: `Concurrent post #${i + 1}`,
              isInvoice: true,
              lines: [
                {
                  accountId: debtorId,
                  debit: "100.00",
                  credit: "0.00",
                  isParty: true,
                },
                { accountId: salesId, debit: "0.00", credit: "100.00" },
              ],
            }),
          ),
        ),
      );

      const numbers = results.map((r) => r.voucherNumber).sort();
      expect(new Set(numbers).size).toBe(50);
      expect(numbers[0]).toBe("INV/26-27/0001");
      expect(numbers[49]).toBe("INV/26-27/0050");

      const v1 = results[0]!;
      await withTenantTx(client, companyId, userId, async (tx) => {
        await reverseVoucher(tx, companyId, userId, v1.id, "Test reversal", {
          date: "2026-05-11",
        });
      });

      const v51 = await withTenantTx(client, companyId, userId, async (tx) =>
        createAndPostVoucher(tx, {
          companyId,
          userId,
          voucherType: "sales",
          date: "2026-05-11",
          lines: [
            {
              accountId: debtorId,
              debit: "50.00",
              credit: "0.00",
              isParty: true,
            },
            { accountId: salesId, debit: "0.00", credit: "50.00" },
          ],
        }),
      );
      expect(v51.voucherNumber).toBe("INV/26-27/0051");

      await expect(
        withTenantTx(client, companyId, userId, async (tx) => {
          await tx.execute(sql`
            UPDATE voucher SET status = 'draft'
            WHERE company_id = ${companyId}::uuid AND id = ${v1.id}::uuid
          `);
        }),
      ).rejects.toThrow();

      const db = createDb();
      const chainRes = await withTenantTx(
        client,
        companyId,
        userId,
        async (tx) => verifyAuditEventChain(tx, companyId),
      );
      expect(chainRes.ok).toBe(true);
      expect(chainRes.checkedRows).toBeGreaterThan(0);

      await expect(
        db.transaction(async (tx) => {
          await tx.execute(sql`
            DELETE FROM audit_log WHERE company_id = ${companyId}::uuid
          `);
        }),
      ).rejects.toThrow();

      const draftRes = await withTenantTx(
        client,
        companyId,
        userId,
        async (tx) =>
          createDraftVoucher(tx, {
            companyId,
            userId,
            voucherType: "sales",
            date: "2026-05-12",
            lines: [
              {
                accountId: debtorId,
                debit: "25.00",
                credit: "0.00",
                isParty: true,
              },
              { accountId: salesId, debit: "0.00", credit: "25.00" },
            ],
          }),
      );
      expect(draftRes.voucher.voucherNumber).toBe("DRAFT");
      const post52 = await withTenantTx(client, companyId, userId, async (tx) =>
        postVoucher(tx, companyId, userId, draftRes.voucher.id),
      );
      expect(post52.voucherNumber).toBe("INV/26-27/0052");
    });
  },
);
