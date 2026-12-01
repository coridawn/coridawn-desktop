import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
  withUserTx,
} from "@indisoftpro/db";
import { cleanTallyXml, stageTallyBundle } from "@indisoftpro/kernel";
import { provisionOnboardedCompany } from "../accounts/onboarding";
import {
  completeBridgeSyncJob,
  createBridgeBatchFromStagedImportInTx,
  enqueueBridgeSyncJob,
} from "../bridge/index";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const ownerSql = createSql();
const appSql = createSql(appRoleUrl());

const syntheticTallyBundleXml = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE><HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER><BODY><DATA><TALLYMESSAGE>
  <COMPANY>
    <NAME>Synthetic Beta Distributors Pvt Ltd</NAME>
    <STARTINGFROM>20260401</STARTINGFROM>
    <BOOKSFROM>20260401</BOOKSFROM>
    <STATENAME>Maharashtra</STATENAME>
  </COMPANY>
  <LEDGER NAME="Synthetic Travel Expense">
    <NAME>Synthetic Travel Expense</NAME>
    <GUID>guid-b5-travel</GUID>
    <ALTERID>5</ALTERID>
    <PARENT>Indirect Expenses</PARENT>
    <OPENINGBALANCE>0.00</OPENINGBALANCE>
  </LEDGER>
  <VOUCHER REMOTEID="rem-b5-v1" VCHTYPE="Sales" ACTION="Create">
    <GUID>guid-b5-v1</GUID>
    <ALTERID>6</ALTERID>
    <DATE>20260415</DATE>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>SLS-B5-001</VOUCHERNUMBER>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-500.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>500.00</AMOUNT></ALLLEDGERENTRIES.LIST>
  </VOUCHER>
</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;

describe("Bridge v2 Phase B5 — Single Code Path Unification & Legacy Deprecation", () => {
  let companyBridge = "";
  let companyUpload = "";
  let userA = "";
  const createdCompanyIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    userA = `b5_user_${randomUUID().slice(0, 8)}`;
    createdUserIds.push(userA);
    await ownerSql`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES (${userA}, 'Synthetic B5 Owner', ${`${userA}@example.test`}, NOW(), NOW(), NOW())
      ON CONFLICT DO NOTHING
    `;

    for (const label of ["Bridge", "Upload"]) {
      const [co] = await ownerSql<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`Synthetic B5 ${label} ${randomUUID().slice(0, 6)}`}, ${userA}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id
      `;
      await ownerSql`
        INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
        VALUES (${co!.id}::uuid, ${userA}, 'owner', true, NOW(), NOW())
      `;
      await withTenantTx(ownerSql, co!.id, userA, async (tx) => {
        await seedCompanyMasters({ tx, companyId: co!.id });
        const fy = await tx
          .select({ id: schema.fiscalYear.id })
          .from(schema.fiscalYear)
          .where(eq(schema.fiscalYear.companyId, co!.id))
          .limit(1);
        if (fy.length === 0) {
          await tx.insert(schema.fiscalYear).values({
            companyId: co!.id,
            name: "FY 2026-27",
            startDate: "2026-04-01",
            endDate: "2027-03-31",
            isClosed: false,
          });
        }
      });
      createdCompanyIds.push(co!.id);
      if (label === "Bridge") companyBridge = co!.id;
      else companyUpload = co!.id;
    }
  });

  afterAll(async () => {
    for (const id of createdCompanyIds) {
      await ownerSql`DELETE FROM company WHERE id = ${id}`.catch(() => {});
    }
    for (const u of createdUserIds) {
      await ownerSql`DELETE FROM import_job WHERE user_id = ${u}`.catch(
        () => {},
      );
      await ownerSql`DELETE FROM "user" WHERE id = ${u}`.catch(() => {});
    }
    await appSql.end({ timeout: 5 });
    await ownerSql.end({ timeout: 5 });
  });

  it("produces identical bridge_sync_batch & bridge_sync_item rows for live bridge and XML upload", async () => {
    // Path 1: Live Bridge v2
    const bridgeJob = await enqueueBridgeSyncJob({
      companyId: companyBridge,
      userId: userA,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    const liveSummary = await completeBridgeSyncJob({
      companyId: companyBridge,
      userId: userA,
      jobId: bridgeJob.jobId,
      xmlBlobs: [{ entity: "bundle", xml: syntheticTallyBundleXml }],
      sql: appSql,
    });

    // Path 2: /api/erp-bridge/upload shared BridgeSyncEngine core
    const uploadSummary = await withTenantTx(
      appSql,
      companyUpload,
      userA,
      async (tx) => {
        const [impJob] = await tx
          .insert(schema.importJob)
          .values({
            userId: userA,
            companyId: companyUpload,
            sourceType: "tally_xml",
            status: "profile_ready",
            expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
          })
          .returning();

        await stageTallyBundle(tx, {
          jobId: impJob!.id,
          userId: userA,
          companyId: companyUpload,
          xml: cleanTallyXml(syntheticTallyBundleXml),
        });

        return createBridgeBatchFromStagedImportInTx(tx, {
          companyId: companyUpload,
          userId: userA,
          importJobId: impJob!.id,
          sourceKind: "initial",
          committed: false,
          emitNotification: true,
        });
      },
    );

    expect(uploadSummary.status).toBe(liveSummary.status);
    expect(uploadSummary.totalItems).toBe(liveSummary.totalItems);
    expect(uploadSummary.validItems).toBe(liveSummary.validItems);
    expect(uploadSummary.quarantinedItems).toBe(liveSummary.quarantinedItems);
    expect(uploadSummary.openingDifference).toBe(liveSummary.openingDifference);

    const bridgeItems = await withTenantTx(
      appSql,
      companyBridge,
      userA,
      async (tx) =>
        tx
          .select()
          .from(schema.bridgeSyncItem)
          .where(eq(schema.bridgeSyncItem.batchId, liveSummary.batchId)),
    );
    const uploadItems = await withTenantTx(
      appSql,
      companyUpload,
      userA,
      async (tx) =>
        tx
          .select()
          .from(schema.bridgeSyncItem)
          .where(eq(schema.bridgeSyncItem.batchId, uploadSummary.batchId)),
    );

    const normalize = (rows: typeof bridgeItems) =>
      rows
        .map((r) => ({
          entityType: r.entityType,
          tallyGuid: r.tallyGuid,
          operation: r.operation,
          validationStatus: r.validationStatus,
          reasonCode: r.reasonCode,
          payloadHash: r.payloadHash,
        }))
        .sort((a, b) =>
          `${a.entityType}:${a.tallyGuid}`.localeCompare(
            `${b.entityType}:${b.tallyGuid}`,
          ),
        );

    expect(normalize(uploadItems)).toEqual(normalize(bridgeItems));
  });

  it("creates committed bridge_sync_batch & bridge_entity_map rows during provisionOnboardedCompany", async () => {
    const preJobId = await withUserTx(appSql, userA, async (tx) => {
      const [imp] = await tx
        .insert(schema.importJob)
        .values({
          userId: userA,
          companyId: null,
          sourceType: "tally_xml",
          status: "profile_ready",
          expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        })
        .returning();
      await stageTallyBundle(tx, {
        jobId: imp!.id,
        userId: userA,
        companyId: null,
        xml: cleanTallyXml(syntheticTallyBundleXml),
      });
      return imp!.id;
    });

    const onboarded = await provisionOnboardedCompany({
      userId: userA,
      input: {
        idempotencyKey: `b5_onb_${randomUUID()}`,
        legalName: `Synthetic B5 Onboarded ${randomUUID().slice(0, 6)}`,
        stateCode: "27",
        fyStart: "2026-04-01",
        booksBeginDate: "2026-04-01",
        businessType: "retail",
        currency: "INR",
        numberFormat: "indian",
        importSource: "tally_xml",
        importJobId: preJobId,
        autoCommitImport: true,
      },
    });
    createdCompanyIds.push(onboarded.companyId);

    expect(onboarded.importedCounts?.vouchersCommitted).toBe(1);

    await withTenantTx(appSql, onboarded.companyId, userA, async (tx) => {
      const batches = await tx
        .select()
        .from(schema.bridgeSyncBatch)
        .where(eq(schema.bridgeSyncBatch.companyId, onboarded.companyId));
      expect(batches.length).toBe(1);
      expect(batches[0]!.status).toBe("committed");

      const entityMap = await tx
        .select()
        .from(schema.bridgeEntityMap)
        .where(eq(schema.bridgeEntityMap.companyId, onboarded.companyId));
      expect(entityMap.some((e) => e.tallyGuid === "guid-b5-travel")).toBe(
        true,
      );
      expect(entityMap.some((e) => e.tallyGuid === "guid-b5-v1")).toBe(true);
    });
  });

  it("removes all frontend fetch calls to deprecated /api/erp-bridge/tally", () => {
    const repoRoot = resolve(import.meta.dirname, "../../../..");
    const importHubSrc = readFileSync(
      resolve(repoRoot, "apps/app/src/modules/import/import-hub-screen.tsx"),
      "utf8",
    );
    const dualPathSrc = readFileSync(
      resolve(
        repoRoot,
        "apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx",
      ),
      "utf8",
    );
    const legacyRouteSrc = readFileSync(
      resolve(repoRoot, "apps/app/src/app/api/erp-bridge/tally/route.ts"),
      "utf8",
    );

    expect(importHubSrc).not.toContain("/api/erp-bridge/tally");
    expect(dualPathSrc).not.toContain("/api/erp-bridge/tally");
    expect(legacyRouteSrc).toContain("BRIDGE_V1_DEPRECATED");
    expect(legacyRouteSrc).toContain("410");
  });
});
