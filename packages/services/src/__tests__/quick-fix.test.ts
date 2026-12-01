import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createPartyService } from "../parties/index";
import { createStockMasters } from "../stock/masters";
import {
  applyQuickFixPatch,
  listHomeQuickFixes,
  suggestAiQuickFixForRecord,
} from "../quick-fix/index";

const pgClient = createSql();
const partyService = createPartyService();
const stockMasters = createStockMasters();

describe("Quick-Fix service + non-blocking recommended fields", () => {
  let companyAId: string;
  let companyBId: string;
  const userA = `ux_qf_a_${randomUUID().slice(0, 8)}`;
  const userB = `ux_qf_b_${randomUUID().slice(0, 8)}`;

  const scopeA = (): ReportScope => ({
    companyId: companyAId,
    userId: userA,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  const scopeB = (): ReportScope => ({
    companyId: companyBId,
    userId: userB,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [coA] = await pgClient`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date)
      VALUES ('QuickFix Alpha Co', ${userA}, '2026-04-01')
      RETURNING id
    `;
    companyAId = coA!.id;

    const [coB] = await pgClient`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date)
      VALUES ('QuickFix Beta Co', ${userB}, '2026-04-01')
      RETURNING id
    `;
    companyBId = coB!.id;

    await pgClient`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyAId}::uuid, ${userA}, 'owner', true)`;
    await pgClient`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyBId}::uuid, ${userB}, 'owner', true)`;

    await withTenantTx(pgClient, companyAId, userA, async (tx) => {
      await ensureCompanyMasters(companyAId, { userId: userA, tx });
    });
    await withTenantTx(pgClient, companyBId, userB, async (tx) => {
      await ensureCompanyMasters(companyBId, { userId: userB, tx });
    });
  });

  afterAll(async () => {
    await pgClient`DELETE FROM company WHERE id IN (${companyAId}::uuid, ${companyBId}::uuid)`;
  });

  it("allows saving minimal Party and Item with blank recommended fields, surfaces them in Quick-Fix, applies patches safely without overwriting user fields, and supports Undo", async () => {
    const sA = scopeA();
    const sB = scopeB();

    const minimalParty = await partyService.createParty(sA, "creditor", {
      name: `QF Test Supplier ${Date.now()}`,
      phone: "9811122334", // already entered by user — must NEVER be overwritten!
      enforceSoftAck: true,
    });

    const minimalItem = await stockMasters.createItem(sA, {
      name: `QF Milk 1 Ltr ${Date.now()}`,
      itemType: "stock",
      hsnSac: null,
      gstRate: null,
      reorderLevel: null,
      enforceSoftAck: true,
    });

    const initialSummary = await listHomeQuickFixes(sA, {
      maxItemsPerGroup: 15,
    });
    const partyItem = initialSummary.groups
      .find((g) => g.group === "party")
      ?.items.find((i) => i.recordId === minimalParty.accountId);
    const stockItemRow = initialSummary.groups
      .find((g) => g.group === "item")
      ?.items.find((i) => i.recordId === minimalItem.id);

    expect(partyItem).toBeDefined();
    expect(partyItem?.missingFields.some((f) => f.field === "phone")).toBe(
      false,
    );
    expect(partyItem?.missingFields.some((f) => f.field === "email")).toBe(
      true,
    );

    expect(stockItemRow).toBeDefined();
    expect(stockItemRow?.suggestion?.fields.hsnSac).toBe("0401");

    // Attempt patch containing both an empty field (email, stateCode) AND an already-populated field (phone)
    const patchRes = await applyQuickFixPatch(sA, {
      group: "party",
      recordId: minimalParty.accountId,
      patch: {
        phone: "9000000000",
        email: "accounts@qftest.in",
        stateCode: "27",
      },
    });
    expect(patchRes.appliedFields).toEqual(["email", "stateCode"]);
    expect(patchRes.skippedUserFields).toEqual(["phone"]);

    const { party: refreshedParty } = await partyService.getParty(
      sA,
      minimalParty.accountId,
    );
    expect(refreshedParty?.phone).toBe("9811122334");
    expect(refreshedParty?.email).toBe("accounts@qftest.in");
    expect(refreshedParty?.stateCode).toBe("27");

    // Undo restores email & stateCode back to null while leaving phone intact
    await applyQuickFixPatch(sA, {
      group: "party",
      recordId: minimalParty.accountId,
      patch: patchRes.undoPatch,
      isUndo: true,
    });
    const { party: undoneParty } = await partyService.getParty(
      sA,
      minimalParty.accountId,
    );
    expect(undoneParty?.phone).toBe("9811122334");
    expect(undoneParty?.email).toBeNull();
    expect(undoneParty?.stateCode).toBeNull();

    // Item AI/rule suggestion + apply clears item from missing list immediately
    const aiSug = await suggestAiQuickFixForRecord(sA, {
      group: "item",
      recordId: minimalItem.id,
    });
    expect(aiSug?.fields.hsnSac).toBe("0401");
    await applyQuickFixPatch(sA, {
      group: "item",
      recordId: minimalItem.id,
      patch: {
        hsnSac: "0401",
        gstRate: "0",
        reorderLevel: "5",
        sellingPrice: "65.00",
      },
    });
    const postFixSummary = await listHomeQuickFixes(sA, {
      maxItemsPerGroup: 15,
    });
    const resolvedItem = postFixSummary.groups
      .find((g) => g.group === "item")
      ?.items.find((i) => i.recordId === minimalItem.id);
    expect(resolvedItem).toBeUndefined();

    // Cross-tenant isolation: Company B cannot see Company A's records
    const betaSummary = await listHomeQuickFixes(sB, {
      maxItemsPerGroup: 15,
    });
    const leaked = betaSummary.groups
      .flatMap((g) => g.items)
      .find((i) => i.recordId === minimalParty.accountId);
    expect(leaked).toBeUndefined();
  });
});
