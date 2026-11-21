import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createSql, ensureCompanyMasters } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createLedger, listAccountMasters } from "../accounts";
import { createPartyService } from "../parties";
import { createTransactionService } from "../transactions";

const sql = createSql();
const partyService = createPartyService();
const txService = createTransactionService();

describe("v11 Phase 2: Ledger vs Customer vs Supplier classification (S5, S6)", () => {
  let companyId: string;
  let userId: string;

  const ownerScope = (): ReportScope => ({
    companyId,
    userId,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
      compareFrom: null,
      compareTo: null,
    },
  });

  beforeAll(async () => {
    userId = `v11-p2-${randomUUID()}`;
    const [co] = await sql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, state_code, gst_registration_type)
      VALUES ('v11 Ledger Classification Test Co', ${userId}, '2026-04-01', '06', 'regular')
      RETURNING id::text
    `;
    companyId = co!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyId}::uuid, ${userId}, 'owner', true)
    `;
    await ensureCompanyMasters(companyId, { userId });
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("classifies OWNER_CAP as general ledger (not party) and excludes it from Customers and Suppliers", async () => {
    const groups = await listAccountMasters(ownerScope());
    const allLedgers = groups.flatMap((g) => g.ledgers);
    const ownerCap = allLedgers.find((l) => l.code === "OWNER_CAP");
    expect(ownerCap).toBeDefined();
    expect(ownerCap?.ledgerKind).toBe("general");
    expect(ownerCap?.isParty).toBe(false);
    expect(ownerCap?.partyType).toBeNull();

    const customers = await partyService.listParties(ownerScope(), {
      side: "debtor",
    });
    const suppliers = await partyService.listParties(ownerScope(), {
      side: "creditor",
    });
    expect(customers.some((c) => c.accountId === ownerCap?.id)).toBe(false);
    expect(suppliers.some((s) => s.accountId === ownerCap?.id)).toBe(false);

    const flowAccounts = await txService.listAccounts(ownerScope());
    const flowOwner = flowAccounts.find((a) => a.id === ownerCap?.id);
    expect(flowOwner?.ledgerKind).toBe("general");
    expect(flowOwner?.isParty).toBe(false);
  });

  it("enforces ledger_kind <-> account_group invariants on createLedger and sets ledger_kind on createParty", async () => {
    const groups = await listAccountMasters(ownerScope());
    const capitalGroup = groups.find(
      (g) => g.reservedKey === "capital_account",
    )!;
    const debtorsGroup = groups.find(
      (g) => g.reservedKey === "sundry_debtors",
    )!;
    const creditorsGroup = groups.find(
      (g) => g.reservedKey === "sundry_creditors",
    )!;

    // Mismatch: customer under Capital Account -> rejected
    await expect(
      createLedger(ownerScope(), {
        name: "Bad Customer Under Capital",
        groupId: capitalGroup.id,
        ledgerKind: "customer",
      }),
    ).rejects.toThrow(/Sundry Debtors/i);

    // Mismatch: general under Sundry Debtors -> rejected
    await expect(
      createLedger(ownerScope(), {
        name: "Bad General Under Debtors",
        groupId: debtorsGroup.id,
        ledgerKind: "general",
      }),
    ).rejects.toThrow(/Create a Customer or Supplier instead/i);

    // Mismatch: supplier under Sundry Debtors -> rejected
    await expect(
      createLedger(ownerScope(), {
        name: "Bad Supplier Under Debtors",
        groupId: debtorsGroup.id,
        ledgerKind: "supplier",
      }),
    ).rejects.toThrow(/Sundry Creditors/i);

    // Valid: general under Capital Account
    const cap = await createLedger(ownerScope(), {
      name: "Partner Capital — Dev",
      groupId: capitalGroup.id,
      ledgerKind: "general",
    });
    expect(cap.id).toBeTruthy();

    // Valid: customer via createParty -> ledgerKind = customer
    const cust = await partyService.createParty(ownerScope(), "debtor", {
      name: "Apex Retail Pvt Ltd",
      stateCode: "06",
    });
    const sup = await partyService.createParty(ownerScope(), "creditor", {
      name: "Bharat Electronics Distributors",
      stateCode: "07",
    });

    const refreshedGroups = await listAccountMasters(ownerScope());
    const refreshedLedgers = refreshedGroups.flatMap((g) => g.ledgers);
    expect(refreshedLedgers.find((l) => l.id === cap.id)?.ledgerKind).toBe(
      "general",
    );
    expect(
      refreshedLedgers.find((l) => l.id === cust.accountId)?.ledgerKind,
    ).toBe("customer");
    expect(
      refreshedLedgers.find((l) => l.id === sup.accountId)?.ledgerKind,
    ).toBe("supplier");
    expect(creditorsGroup.id).toBeTruthy();
  });
});
