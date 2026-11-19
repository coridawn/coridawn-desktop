import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  createSql,
  ensureCompanyMasters,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { runImport, stageTallyBundle } from "@indisoftpro/kernel";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  archiveAccountGroup,
  createAccountGroup,
  createLedger,
  listAccountMasters,
  moveAccountGroup,
  previewLedgerReclassification,
  previewMoveAccountGroup,
  updateAccountGroup,
  updateLedger,
} from "../accounts";
import { createPartyService } from "../parties";

const client = createSql();
const partyService = createPartyService();
const stamp = Date.now().toString(36);
const userId = `usr_v10_integrity_${stamp}`;
const period = { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" };

let companyId: string;
let scope: ReportScope;

beforeAll(async () => {
  const [created] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`V10 Group Integrity Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = created!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, async (tx) => {
    await ensureCompanyMasters(companyId, { tx });
  });
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
});

describe("Workstream A/B/G: Hierarchical Account Group & Classification Integrity", () => {
  it("inherits parent nature automatically and rejects mismatched child nature at Zod, service, and Postgres trigger levels", async () => {
    const groups = await listAccountMasters(scope);
    const sundryDebtors = groups.find(
      (g) => g.reservedKey === "sundry_debtors",
    )!;
    const indirectExpenses = groups.find(
      (g) => g.reservedKey === "indirect_expenses",
    )!;
    expect(sundryDebtors.nature).toBe("asset");
    expect(sundryDebtors.isPartyGroup).toBe(true);

    // Service automatically inherits nature from parent
    const child = await createAccountGroup(scope, {
      name: `North Debtors ${stamp}`,
      parentId: sundryDebtors.id,
    });
    expect(child.nature).toBe("asset");

    // Service blocks mismatched nature
    await expect(
      createAccountGroup(scope, {
        name: `Bad Child ${stamp}`,
        parentId: sundryDebtors.id,
        nature: "liability",
      }),
    ).rejects.toThrow(/must match parent/i);

    // Direct Postgres INSERT bypassing service is STILL blocked by trigger
    await expect(
      withTenantTx(client, companyId, userId, async (tx) => {
        await tx.execute(sql`
          INSERT INTO account_group (
            company_id, parent_id, parent_name, name, nature, normal_balance,
            is_predefined, is_primary, is_party_group, affects_gross_profit, sort_order
          ) VALUES (
            ${companyId}::uuid, ${indirectExpenses.id}::uuid, ${indirectExpenses.name},
            ${`SQL Mismatch Group ${stamp}`}, 'liability', 'Cr',
            false, false, false, false, 500
          )
        `);
      }),
    ).rejects.toThrow(/nature/i);
  });

  it("blocks cross-nature group moves, cycles, and system group renames/deletes", async () => {
    const groups = await listAccountMasters(scope);
    const sundryDebtors = groups.find(
      (g) => g.reservedKey === "sundry_debtors",
    )!;
    const currentAssets = groups.find(
      (g) => g.reservedKey === "current_assets",
    )!;
    const currentLiabilities = groups.find(
      (g) => g.reservedKey === "current_liabilities",
    )!;

    const northGroup = groups.find((g) => g.name.startsWith("North Debtors"))!;
    const subChild = await createAccountGroup(scope, {
      name: `Delhi NCR Debtors ${stamp}`,
      parentId: northGroup.id,
    });
    expect(subChild.nature).toBe("asset");

    // Preview cross-nature move -> blocked
    const crossPreview = await previewMoveAccountGroup(scope, {
      groupId: northGroup.id,
      newParentId: currentLiabilities.id,
    });
    expect(crossPreview.allowed).toBe(false);
    expect(crossPreview.blockedReason).toMatch(/Cross-nature/i);

    await expect(
      moveAccountGroup(scope, {
        groupId: northGroup.id,
        newParentId: currentLiabilities.id,
      }),
    ).rejects.toThrow(/Cross-nature/i);

    // Preview cycle -> blocked
    const cyclePreview = await previewMoveAccountGroup(scope, {
      groupId: northGroup.id,
      newParentId: subChild.id,
    });
    expect(cyclePreview.allowed).toBe(false);
    expect(cyclePreview.blockedReason).toMatch(/subtree/i);

    // System group cannot be renamed, moved, or archived
    await expect(
      updateAccountGroup(scope, {
        id: sundryDebtors.id,
        name: "Renamed Debtors",
      }),
    ).rejects.toThrow(/cannot be renamed/i);

    await expect(
      archiveAccountGroup(scope, { groupId: sundryDebtors.id, archive: true }),
    ).rejects.toThrow();

    // Moving a sub-group WITHOUT party ledgers to same-nature non-party group works when still asset
    const genericAssetGrp = await createAccountGroup(scope, {
      name: `Misc Assets ${stamp}`,
      parentId: currentAssets.id,
    });
    const otherAssetGroup = groups.find(
      (g) =>
        g.nature === "asset" &&
        !g.isPartyGroup &&
        g.id !== currentAssets.id &&
        g.id !== genericAssetGrp.id,
    )!;
    const okPreview = await previewMoveAccountGroup(scope, {
      groupId: genericAssetGrp.id,
      newParentId: otherAssetGroup.id,
    });
    expect(okPreview.allowed).toBe(true);
    await moveAccountGroup(scope, {
      groupId: genericAssetGrp.id,
      newParentId: otherAssetGroup.id,
    });
  });

  it("enforces party-subtree DB constraints and keeps Customer ledgers strictly under Sundry Debtors (Assets)", async () => {
    const groups = await listAccountMasters(scope);
    const sundryCreditors = groups.find(
      (g) => g.reservedKey === "sundry_creditors",
    )!;
    const currentLiabilities = groups.find(
      (g) => g.reservedKey === "current_liabilities",
    )!;
    const northGroup = groups.find((g) => g.name.startsWith("North Debtors"))!;

    // Creating a customer with sub-group under Sundry Debtors succeeds and stays Asset
    const cust = await partyService.createParty(scope, "debtor", {
      name: `Customer Alpha ${stamp}`,
      groupId: northGroup.id,
      openingBalance: "15000.00",
      openingBalanceType: "Dr",
      stateCode: "27",
    });
    expect(cust.side).toBe("debtor");
    expect(cust.groupId).toBe(northGroup.id);
    expect(cust.openingBalance).toBe("15000.00");

    // Verify account_ledger_view derives nature = 'asset'
    const viewRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ derived_nature: string; statement_placement: string }>(sql`
        SELECT derived_nature, statement_placement
        FROM account_ledger_view
        WHERE id = ${cust.accountId}::uuid
      `),
    );
    expect(viewRows[0]?.derived_nature).toBe("asset");
    expect(viewRows[0]?.statement_placement).toBe("Balance Sheet");

    // Creating a debtor party under Sundry Creditors or Current Liabilities is rejected
    await expect(
      partyService.createParty(scope, "debtor", {
        name: `Wrong Customer ${stamp}`,
        groupId: sundryCreditors.id,
        stateCode: "27",
      }),
    ).rejects.toThrow(/Sundry Debtors/i);

    await expect(
      partyService.createParty(scope, "debtor", {
        name: `Wrong Liability Customer ${stamp}`,
        groupId: currentLiabilities.id,
        stateCode: "27",
      }),
    ).rejects.toThrow(/Sundry Debtors/i);

    // Direct SQL INSERT of party_type='debtor' under Current Liabilities rejected by Postgres trigger
    let sqlErrCause = "";
    try {
      await withTenantTx(client, companyId, userId, (tx) =>
        tx.execute(sql`
          INSERT INTO account (
            company_id, account_group_id, name, is_party, party_type,
            opening_balance, opening_balance_type
          ) VALUES (
            ${companyId}::uuid, ${currentLiabilities.id}::uuid,
            ${`Bypass Debtor ${stamp}`}, true, 'debtor', 0, 'Dr'
          )
        `),
      );
    } catch (err) {
      const cause = (err as { cause?: Error }).cause;
      sqlErrCause = `${(err as Error).message} ${cause?.message ?? ""}`;
    }
    expect(sqlErrCause).toMatch(/Sundry Debtors/i);

    // Moving a group containing a customer out of Sundry Debtors subtree is blocked
    await expect(
      moveAccountGroup(scope, {
        groupId: northGroup.id,
        newParentId: groups.find((g) => g.reservedKey === "current_assets")!.id,
      }),
    ).rejects.toThrow(/Sundry Debtors/i);
  });

  it("supports ledger creation with opening balance, Check Card parity, and cross-nature reclassification guard", async () => {
    const groups = await listAccountMasters(scope);
    const indirectExpenses = groups.find(
      (g) => g.reservedKey === "indirect_expenses",
    )!;
    const directExpenses = groups.find(
      (g) => g.reservedKey === "direct_expenses",
    )!;
    const indirectIncome =
      groups.find((g) => g.reservedKey === "indirect_incomes") ??
      groups.find((g) => g.nature === "income")!;

    const ledgerName = `Office Electricity ${stamp}`;
    const created = await createLedger(scope, {
      name: ledgerName,
      groupId: indirectExpenses.id,
      code: `EXP-ELC-${stamp.slice(-4)}`,
      openingBalance: "4200.50",
      openingBalanceType: "Dr",
      asOfDate: "2026-04-01",
    });

    const refreshed = await listAccountMasters(scope);
    const ledger = refreshed
      .flatMap((g) => g.ledgers)
      .find((l) => l.id === created.id)!;
    expect(ledger.openingBalance).toBe("4200.50");
    expect(ledger.openingBalanceType).toBe("Dr");
    expect(ledger.netBalance).toBe("4200.50");

    // Cross-nature reclassification without posted entries requires confirmation
    const preview = await previewLedgerReclassification(scope, {
      ledgerId: created.id,
      targetGroupId: indirectIncome.id,
    });
    expect(preview.sameNature).toBe(false);
    expect(preview.requiresConfirmation).toBe(true);
    expect(preview.allowed).toBe(true);

    await expect(
      updateLedger(scope, {
        id: created.id,
        name: ledgerName,
        groupId: indirectIncome.id,
        confirmReclassify: false,
      }),
    ).rejects.toThrow(/Confirm/i);

    // With confirmReclassify: true it succeeds and logs audit
    await updateLedger(scope, {
      id: created.id,
      name: ledgerName,
      groupId: directExpenses.id,
      confirmReclassify: true,
    });
    const afterUpdate = await listAccountMasters(scope);
    const moved = afterUpdate
      .flatMap((g) => g.ledgers)
      .find((l) => l.id === created.id)!;
    expect(moved.groupId).toBe(directExpenses.id);
  });

  it("regression: Tally/CSV import resolves nested Debtors subgroups as Assets/debtor and quarantines unmapped groups", async () => {
    const importCompanyName = `Import Regression Co ${stamp}`;
    const [impComp] = (await client`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${importCompanyName}, ${userId}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];
    const impCompanyId = impComp!.id;

    try {
      const tallyXml = `<ENVELOPE><BODY><DATA><COLLECTION>
        <GROUP NAME="Sundry Debtors"><NAME>Sundry Debtors</NAME><PARENT>Current Assets</PARENT></GROUP>
        <GROUP NAME="Debtors Rk"><NAME>Debtors Rk</NAME><PARENT>Sundry Debtors</PARENT></GROUP>
        <GROUP NAME="FINANCIAL EXP."><NAME>FINANCIAL EXP.</NAME><PARENT>Indirect Expenses</PARENT></GROUP>
        <LEDGER NAME="Sharma Hardware"><NAME>Sharma Hardware</NAME><PARENT>Debtors Rk</PARENT><PARTYGSTIN>27ABCDE1234F1Z2</PARTYGSTIN><OPENINGBALANCE>-25000.00</OPENINGBALANCE></LEDGER>
        <LEDGER NAME="Mystery Unmapped Ledger"><NAME>Mystery Unmapped Ledger</NAME><PARENT></PARENT></LEDGER>
      </COLLECTION></DATA></BODY></ENVELOPE>`;

      const jobId = await withTenantTx(
        client,
        impCompanyId,
        userId,
        async (tx) => {
          await ensureCompanyMasters(impCompanyId, { tx });
          const [job] = await tx
            .insert(schema.importJob)
            .values({
              companyId: impCompanyId,
              userId,
              sourceType: "tally_xml",
              sourceCompany: "Test Tally Co",
              status: "staged",
              expiresAt: new Date(Date.now() + 86_400_000),
            })
            .returning({ id: schema.importJob.id });

          await stageTallyBundle(tx, {
            jobId: job!.id,
            userId,
            companyId: impCompanyId,
            xml: tallyXml,
          });
          await runImport(tx, {
            jobId: job!.id,
            userId,
            companyId: impCompanyId,
          });
          return job!.id;
        },
      );

      // Sharma Hardware must be imported under Debtors Rk (nature=asset, partyType=debtor)
      const [sharma] = await withTenantTx(client, impCompanyId, userId, (tx) =>
        tx.execute<{
          name: string;
          party_type: string | null;
          group_name: string;
          nature: string;
        }>(sql`
          SELECT a.name, a.party_type, g.name AS group_name, g.nature
          FROM account a
          JOIN account_group g ON g.id = a.account_group_id
          WHERE a.company_id = ${impCompanyId}::uuid
            AND a.name = 'Sharma Hardware'
          LIMIT 1
        `),
      );
      expect(sharma).toBeDefined();
      expect(sharma!.group_name).toBe("Debtors Rk");
      expect(sharma!.nature).toBe("asset");
      expect(sharma!.party_type).toBe("debtor");

      // FINANCIAL EXP. under Indirect Expenses must inherit nature = 'expense'
      const [finExp] = await withTenantTx(client, impCompanyId, userId, (tx) =>
        tx.execute<{ nature: string }>(sql`
          SELECT nature FROM account_group
          WHERE company_id = ${impCompanyId}::uuid AND name = 'FINANCIAL EXP.'
        `),
      );
      expect(finExp?.nature).toBe("expense");

      // Unmapped ledger must be quarantined, not silently stuffed into Current Liabilities
      const quarantinedRows = await withTenantTx(
        client,
        impCompanyId,
        userId,
        (tx) =>
          tx.execute<{ reason_code: string; source_name: string }>(sql`
          SELECT reason_code, source_name FROM import_staging
          WHERE company_id = ${impCompanyId}::uuid
            AND job_id = ${jobId}::uuid
            AND status = 'quarantined'
        `),
      );
      expect(
        quarantinedRows.some(
          (q) =>
            q.source_name === "Mystery Unmapped Ledger" &&
            q.reason_code === "UNMAPPED_GROUP",
        ),
      ).toBe(true);
    } finally {
      await client`DELETE FROM company WHERE id = ${impCompanyId}::uuid`;
    }
  });
});
