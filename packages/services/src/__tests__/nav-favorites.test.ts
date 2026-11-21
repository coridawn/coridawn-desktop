import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, validateDbTarget, withTenantTx } from "@indisoftpro/db";
import {
  batchResolveFavoriteTargets,
  getUserNavPreferences,
  listRawFavorites,
  MAX_NAV_FAVORITES,
  parseFavoriteTargetKey,
  removeFavorite,
  renameFavorite,
  reorderFavorites,
  toggleFavorite,
  updateUserNavPreferences,
} from "../nav-favorites";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
const appRole = createSql(appRoleUrl());
const stamp = Date.now();
const userA = `nav-fav-user-a-${stamp}`;
const userB = `nav-fav-user-b-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyAId: string;
let companyBId: string;
let scopeA_userA: ReportScope;
let scopeA_userB: ReportScope;
let scopeB_userA: ReportScope;

function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}

async function createTestCompany(
  name: string,
  ownerId: string,
): Promise<string> {
  const created = (await owner`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`${name} ${stamp}`}, ${ownerId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  return created[0]!.id;
}

beforeAll(async () => {
  companyAId = await createTestCompany("Nav Fav Company A", userA);
  companyBId = await createTestCompany("Nav Fav Company B", userB);

  scopeA_userA = { companyId: companyAId, userId: userA, period };
  scopeA_userB = { companyId: companyAId, userId: userB, period };
  scopeB_userA = { companyId: companyBId, userId: userA, period };
});

afterAll(async () => {
  await owner`DELETE FROM company WHERE id IN (${companyAId}::uuid, ${companyBId}::uuid)`;
});

describe("nav-favorites target key parser & service contracts", () => {
  it("parses valid nav, view, report, and record target keys and rejects malformed keys", () => {
    expect(parseFavoriteTargetKey("nav:sales.invoices")).toEqual({
      type: "nav",
      key: "nav:sales.invoices",
      entryId: "sales.invoices",
    });
    expect(parseFavoriteTargetKey("report:profit-loss")).toEqual({
      type: "report",
      key: "report:profit-loss",
      slug: "profit-loss",
    });
    expect(parseFavoriteTargetKey("view:entries:sales:unpaid")).toEqual({
      type: "view",
      key: "view:entries:sales:unpaid",
      viewId: "entries:sales:unpaid",
    });
    expect(
      parseFavoriteTargetKey(
        "record:customer:00000000-0000-4000-8000-000000000001",
      ),
    ).toEqual({
      type: "record",
      key: "record:customer:00000000-0000-4000-8000-000000000001",
      entityKind: "customer",
      entityId: "00000000-0000-4000-8000-000000000001",
    });

    expect(() => parseFavoriteTargetKey("")).toThrow();
    expect(() => parseFavoriteTargetKey("invalid:thing")).toThrow();
    expect(() => parseFavoriteTargetKey("record:unknown:123")).toThrow();
    expect(() =>
      parseFavoriteTargetKey("record:customer:not-a-uuid"),
    ).toThrow();
  });

  it("idempotently toggles, renames, reorders, and removes favorites with position compaction", async () => {
    const t1 = await toggleFavorite(scopeA_userA, {
      targetKey: "nav:sales.invoices",
    });
    expect(t1.starred).toBe(true);
    expect(t1.favorites.map((f) => f.targetKey)).toEqual([
      "nav:sales.invoices",
    ]);
    expect(t1.favorites[0]!.position).toBe(0);

    const t2 = await toggleFavorite(scopeA_userA, {
      targetKey: "nav:purchases.bills",
    });
    expect(t2.starred).toBe(true);
    expect(t2.favorites.map((f) => f.targetKey)).toEqual([
      "nav:sales.invoices",
      "nav:purchases.bills",
    ]);

    const t3 = await toggleFavorite(scopeA_userA, {
      targetKey: "report:profit-loss",
      customLabel: "Monthly P&L",
    });
    expect(t3.starred).toBe(true);
    expect(t3.favorite?.customLabel).toBe("Monthly P&L");

    // Reorder: move report:profit-loss to position 0
    const reordered = await reorderFavorites(scopeA_userA, [
      "report:profit-loss",
      "nav:purchases.bills",
      "nav:sales.invoices",
    ]);
    expect(reordered.map((r) => [r.targetKey, r.position])).toEqual([
      ["report:profit-loss", 0],
      ["nav:purchases.bills", 1],
      ["nav:sales.invoices", 2],
    ]);

    // Rename
    const renamed = await renameFavorite(
      scopeA_userA,
      "nav:purchases.bills",
      "Vendor Bills",
    );
    expect(renamed?.customLabel).toBe("Vendor Bills");

    // Toggle off middle item -> positions compact to 0..1
    const untoggled = await toggleFavorite(scopeA_userA, {
      targetKey: "nav:purchases.bills",
    });
    expect(untoggled.starred).toBe(false);
    expect(untoggled.favorites.map((r) => [r.targetKey, r.position])).toEqual([
      ["report:profit-loss", 0],
      ["nav:sales.invoices", 1],
    ]);

    // Remove remaining
    const afterRemove = await removeFavorite(
      scopeA_userA,
      "report:profit-loss",
    );
    expect(afterRemove.map((r) => [r.targetKey, r.position])).toEqual([
      ["nav:sales.invoices", 0],
    ]);
  });

  it("enforces RLS isolation across both user_id (within same company) and company_id (across tenants)", async () => {
    // User A already has nav:sales.invoices in Company A
    const userAList = await listRawFavorites(scopeA_userA);
    expect(userAList.length).toBe(1);

    // User B in the SAME company must see 0 rows via service and via app role SQL
    const userBList = await listRawFavorites(scopeA_userB);
    expect(userBList.length).toBe(0);

    const rawCountForUserBInSameCompany = await withTenantTx(
      appRole,
      scopeA_userB.companyId,
      scopeA_userB.userId,
      async (tx) => {
        const rows = await tx.execute<{ n: number }>(sql`
          SELECT COUNT(*)::int AS n
          FROM user_nav_favorites
          WHERE company_id = ${companyAId}::uuid
        `);
        return rows[0]!.n;
      },
    );
    expect(rawCountForUserBInSameCompany).toBe(0);

    // User B cannot delete or rename User A's row even under app role
    await withTenantTx(
      appRole,
      scopeA_userB.companyId,
      scopeA_userB.userId,
      async (tx) => {
        await tx.execute(sql`
          DELETE FROM user_nav_favorites
          WHERE company_id = ${companyAId}::uuid
        `);
      },
    );
    const userAAfterUserBDelete = await listRawFavorites(scopeA_userA);
    expect(userAAfterUserBDelete.length).toBe(1);

    // User A in Company B must see 0 rows from Company A
    const companyBList = await listRawFavorites(scopeB_userA);
    expect(companyBList.length).toBe(0);
  });

  it("rejects starring a record belonging to another company and enforces the 15-item cap", async () => {
    // Reject non-existent / cross-tenant record UUID
    await expect(
      toggleFavorite(scopeA_userB, {
        targetKey: "record:customer:00000000-0000-4000-8000-999999999999",
      }),
    ).rejects.toThrow(/not found/i);

    // Fill User B up to MAX_NAV_FAVORITES (15)
    for (let i = 1; i <= MAX_NAV_FAVORITES; i++) {
      const res = await toggleFavorite(scopeA_userB, {
        targetKey: `nav:test.entry.${i}`,
      });
      expect(res.starred).toBe(true);
    }

    const fullList = await listRawFavorites(scopeA_userB);
    expect(fullList.length).toBe(MAX_NAV_FAVORITES);

    // 16th star must throw cap error
    await expect(
      toggleFavorite(scopeA_userB, {
        targetKey: "nav:test.entry.16",
      }),
    ).rejects.toThrow(/up to 15 items/i);
  });

  it("persists user navigation preferences per (company_id, user_id) with RLS isolation", async () => {
    const initial = await getUserNavPreferences(scopeA_userA);
    expect(initial.gotoShortcutsEnabled).toBe(true);
    expect(initial.dismissedFirstStarNudge).toBe(false);

    const updated = await updateUserNavPreferences(scopeA_userA, {
      gotoShortcutsEnabled: false,
      dismissedFirstStarNudge: true,
    });
    expect(updated.gotoShortcutsEnabled).toBe(false);
    expect(updated.dismissedFirstStarNudge).toBe(true);

    // User B in same company still has default preferences
    const userBPrefs = await getUserNavPreferences(scopeA_userB);
    expect(userBPrefs.gotoShortcutsEnabled).toBe(true);
    expect(userBPrefs.dismissedFirstStarNudge).toBe(false);

    // Batch resolve returns empty maps cleanly when no record/view targets exist
    const batch = await batchResolveFavoriteTargets(
      scopeA_userA,
      await listRawFavorites(scopeA_userA),
    );
    expect(batch.recordsByKey.size).toBe(0);
  });
});
