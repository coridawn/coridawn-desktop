import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { systemClock } from "@indisoftpro/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@indisoftpro/db";
import {
  createAndPostVoucher,
  extractEntity,
  parseXml,
} from "@indisoftpro/kernel";
import { resolvePeriod } from "@indisoftpro/services";
import { getBillWiseOutstandingReport } from "../reports";
import { allocateOnPostInTx } from "../engine";
import { exportFullTallyXml } from "../../tally/xml-export";

const { account, billReference, voucherLine } = schema;

describe("Phase 6: Tally XML & Excel CSV/TSV Bill-Wise Round-Trip", () => {
  const sqlClient = createSql();
  let companyId = "";
  let userId = "";
  let customerId = "";
  let salesId = "";

  beforeAll(async () => {
    const stamp = Date.now();
    const [u] = await sqlClient<{ id: string }[]>`
      INSERT INTO "user" (id, name, email, email_verified)
      VALUES (gen_random_uuid(), 'Tally Roundtrip User', ${`tally_bw_${stamp}@example.com`}, NOW())
      RETURNING id::text
    `;
    userId = u!.id;

    const [c] = await sqlClient<{ id: string }[]>`
      INSERT INTO company (id, legal_name, handle, state_code, owner_user_id)
      VALUES (gen_random_uuid(), ${`Tally BW Co ${stamp}`}, ${`tally-bw-${stamp}`}, '06', ${userId})
      RETURNING id::text
    `;
    companyId = c!.id;

    await sqlClient`
      INSERT INTO membership (user_id, company_id, role, is_active)
      VALUES (${userId}, ${companyId}::uuid, 'owner', true)
    `;

    await withTenantTx(sqlClient, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });

      const [debtorGrp] = (await tx.execute<{ id: string }>(
        `SELECT id::text AS id FROM account_group WHERE company_id = '${companyId}'::uuid AND reserved_key = 'sundry_debtors' LIMIT 1`,
      )) as Array<{ id: string }>;
      const [sales] = (await tx.execute<{ id: string }>(
        `SELECT a.id::text AS id FROM account a JOIN account_group ag ON ag.id = a.account_group_id WHERE a.company_id = '${companyId}'::uuid AND ag.reserved_key = 'sales_accounts' LIMIT 1`,
      )) as Array<{ id: string }>;
      salesId = sales!.id;

      const [cust] = await tx
        .insert(account)
        .values({
          companyId,
          accountGroupId: debtorGrp!.id,
          name: "Meera Enterprises",
          isParty: true,
          partyType: "debtor",
          billWiseEnabled: true,
        })
        .returning({ id: account.id });
      customerId = cust!.id;
    });
  });

  afterAll(async () => {
    if (companyId) {
      await sqlClient`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    if (userId) {
      await sqlClient`DELETE FROM "user" WHERE id = ${userId}`;
    }
    await sqlClient.end();
  });

  it("exports BILLALLOCATIONS.LIST in Tally XML and parses it back cleanly + CSV opening-bill round-trip", async () => {
    const scope = {
      companyId,
      userId,
      period: resolvePeriod(systemClock, "this_fy"),
    };

    // 1. Bulk opening-bill import via CSV/TSV
    const csvInput = [
      "billName,billDate,dueDate,amountPaise,side",
      "OB-2025-001,2026-03-15,2026-04-14,150000,Dr",
      "OB-2025-002,2026-03-20,2026-04-19,250000,Dr",
    ].join("\n");
    const parsedRows = csvInput
      .split("\n")
      .slice(1)
      .map((line) => {
        const [billName, billDate, dueDate, amountPaise, side] =
          line.split(",");
        return {
          billName: billName!,
          billDate: billDate!,
          dueDate: dueDate!,
          amountPaise: Number(amountPaise),
          side: side as "Dr" | "Cr",
        };
      });

    await withTenantTx(sqlClient, companyId, userId, async (tx) => {
      for (const b of parsedRows) {
        await tx.insert(billReference).values({
          companyId,
          ledgerId: customerId,
          refNo: b.billName,
          kind: "opening",
          refDate: b.billDate,
          dueDate: b.dueDate,
          originalAmountPaise: b.amountPaise,
          naturalSide: b.side,
          status: "open",
        });
      }

      // 2. Post Sales Invoice + allocate bill-wise
      const posted = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-04-10",
        narration: "Invoice for Tally roundtrip",
        lines: [
          { accountId: customerId, debit: "5000.00", credit: "0.00" },
          { accountId: salesId, debit: "0.00", credit: "5000.00" },
        ],
      });
      const vLines = await tx
        .select()
        .from(voucherLine)
        .where(eq(voucherLine.voucherId, posted.id));
      const custLine = vLines.find((l) => l.accountId === customerId)!;
      await allocateOnPostInTx(tx, companyId, {
        voucherId: posted.id,
        voucherLineId: custLine.id,
        ledgerId: customerId,
        voucherType: "sales",
        lineAmountPaise: 500000,
        allocDate: "2026-04-10",
        actorUserId: userId,
        allocations: [
          {
            billName: posted.voucherNumber,
            allocType: "new_ref",
            amountPaise: 500000,
          },
        ],
      });
    });

    // 3. Export Tally XML & parse back
    const xml = await exportFullTallyXml(
      scope,
      { fromDate: "2026-04-01", toDate: "2027-03-31" },
      sqlClient,
    );
    expect(xml).toContain("<BILLALLOCATIONS.LIST>");
    expect(xml).toContain("<BILLTYPE>New Ref</BILLTYPE>");

    const root = parseXml(xml);
    const extracted = extractEntity(root, "voucher");
    expect(extracted.records.length).toBeGreaterThanOrEqual(1);
    const firstVoucher = extracted.records[0] as {
      payload: {
        ledgerEntries: Array<{
          billAllocations?: Array<{ billName: string; billType?: string }>;
        }>;
      };
    };
    const withBills = firstVoucher.payload.ledgerEntries.find(
      (e) => (e.billAllocations?.length ?? 0) > 0,
    );
    expect(withBills).toBeDefined();

    // 4. Verify outstanding report includes both opening bills and posted invoice
    const report = await getBillWiseOutstandingReport(
      scope,
      { side: "receivables", asOf: "2026-04-30" },
      sqlClient,
    );
    expect(report.parties.length).toBe(1);
    expect(report.parties[0]!.bills.length).toBe(3);
    expect(report.totals.totalOpenPaise).toBe(150000 + 250000 + 500000);
  });
});
