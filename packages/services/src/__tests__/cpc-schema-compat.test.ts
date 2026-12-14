import { describe, expect, it } from "vitest";
import { createSql } from "@coridawn/db";
import {
  getCpcSchemaCapsInTx,
  resetCpcSchemaCapsCache,
} from "../cpc/schema-compat";

describe("CPC pre-migration schema compatibility", () => {
  it("detects unmigrated database cleanly when Wave 1/Wave 2 columns and tables are absent", async () => {
    resetCpcSchemaCapsCache();
    const fakeUnmigratedTx = {
      execute: async () => [],
    };
    const caps = await getCpcSchemaCapsInTx(
      fakeUnmigratedTx as unknown as Parameters<typeof getCpcSchemaCapsInTx>[0],
    );
    expect(caps.allocPostingType).toBe(false);
    expect(caps.companyCpcSettings).toBe(false);
    expect(caps.accountGroupApplicability).toBe(false);
    expect(caps.costCentreLifecycle).toBe(false);
    expect(caps.cycleMethodCols).toBe(false);
    expect(caps.voucherLineTransferCols).toBe(false);
    expect(caps.skfTypeCol).toBe(false);
    expect(caps.hasDerivationRuleTable).toBe(false);
    expect(caps.hasAiCacheTable).toBe(false);
    expect(caps.hasMasterVersionTable).toBe(false);
    expect(caps.hasMasterAuditLogTable).toBe(false);
    expect(caps.hasAltHierarchyTable).toBe(false);
    expect(caps.hasRuleTable).toBe(false);
    expect(caps.hasActivityTypeTable).toBe(false);
    expect(caps.hasInternalOrderTable).toBe(false);
    expect(caps.aiCacheSchemaVersionCol).toBe(false);
    expect(caps.hasBehaviorPatternTable).toBe(false);
    expect(caps.hasAiUsageDailyTable).toBe(false);
    expect(caps.hasTimelineEventTable).toBe(false);
    expect(caps.hasLineGranularityCols).toBe(false);
  });

  it("detects full Wave 1/Wave 2 capabilities on migrated database", async () => {
    resetCpcSchemaCapsCache();
    const sqlClient = createSql();
    try {
      const fakeDbTx = {
        execute: async (query: unknown) => {
          const { createDb } = await import("@coridawn/db");
          const db = createDb();
          return (db as { execute: (q: unknown) => Promise<unknown[]> }).execute(
            query,
          );
        },
      };
      const caps = await getCpcSchemaCapsInTx(
        fakeDbTx as unknown as Parameters<typeof getCpcSchemaCapsInTx>[0],
      );
      expect(caps.allocPostingType).toBe(true);
      expect(caps.companyCpcSettings).toBe(true);
      expect(caps.accountGroupApplicability).toBe(true);
      expect(caps.costCentreLifecycle).toBe(true);
      expect(caps.cycleMethodCols).toBe(true);
      expect(caps.voucherLineTransferCols).toBe(true);
      expect(caps.skfTypeCol).toBe(true);
      expect(caps.hasDerivationRuleTable).toBe(true);
      expect(caps.hasRuleTable).toBe(true);
      expect(caps.aiCacheSchemaVersionCol).toBe(true);
      expect(caps.hasBehaviorPatternTable).toBe(true);
      expect(caps.hasAiUsageDailyTable).toBe(true);
      expect(caps.hasTimelineEventTable).toBe(true);
      expect(caps.hasLineGranularityCols).toBe(true);
    } finally {
      await sqlClient.end({ timeout: 5 });
    }
  });
});
