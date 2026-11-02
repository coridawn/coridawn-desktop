"use server";

import { and, eq, gte, lte, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  createAiConfigStore,
  indiaCalendarDate,
  type AiConfig,
} from "@indisoftpro/services/ai";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const dbSql = createSql();
const aiConfigStore = createAiConfigStore();

export type AiSettingsData = {
  config: AiConfig;
  canManage: boolean;
  todayIndia: string;
  providerConfigured: boolean;
};

export async function getAiSettingsAction(): Promise<
  GateResult<AiSettingsData>
> {
  const gate = await readGate();
  return attempt(gate, "load AI settings", async (scope, tenant) => ({
    config: await aiConfigStore.get(scope),
    canManage: tenant.role === "owner",
    todayIndia: indiaCalendarDate(),
    providerConfigured: Boolean(process.env.GEMINI_API_KEY),
  }));
}

export async function setHostedAiConsentAction(input: {
  enabled: boolean;
}): Promise<GateResult<AiConfig>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role !== "owner") {
    return {
      ok: false,
      error: "Only the company owner can manage hosted AI consent.",
      code: "ROLE_FORBIDDEN",
    };
  }
  if (typeof input?.enabled !== "boolean") {
    return {
      ok: false,
      error: "Choose whether hosted AI is enabled.",
      code: "INVALID_INPUT",
    };
  }

  return attempt(gate, "update hosted AI consent", (scope) =>
    aiConfigStore.consent(scope, { hostedEnabled: input.enabled }),
  );
}

export type FiscalYearRow = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
};

export type FiscalYearSettingsData = {
  years: FiscalYearRow[];
  canManage: boolean;
};

export async function getFiscalYearsAction(): Promise<
  GateResult<FiscalYearSettingsData>
> {
  const gate = await readGate();
  return attempt(gate, "load financial years", async (scope, tenant) => {
    const years = await withTenantTx(
      dbSql,
      scope.companyId,
      scope.userId,
      (tx) =>
        tx
          .select({
            id: schema.fiscalYear.id,
            name: schema.fiscalYear.name,
            startDate: schema.fiscalYear.startDate,
            endDate: schema.fiscalYear.endDate,
            isClosed: schema.fiscalYear.isClosed,
          })
          .from(schema.fiscalYear)
          .where(eq(schema.fiscalYear.companyId, scope.companyId))
          .orderBy(schema.fiscalYear.startDate),
    );
    return {
      years,
      canManage: tenant.role === "owner" || tenant.role === "admin",
    };
  });
}

export async function createFiscalYearAction(input: {
  name: string;
  startDate: string;
  endDate: string;
}): Promise<GateResult<FiscalYearRow>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role !== "owner" && gate.tenant.role !== "admin") {
    return {
      ok: false,
      error: "Only owners and accountants can manage financial years.",
      code: "ROLE_FORBIDDEN",
    };
  }

  return attempt(gate, "create a financial year", async (scope, tenant) => {
    if (
      typeof input?.name !== "string" ||
      typeof input?.startDate !== "string" ||
      typeof input?.endDate !== "string"
    ) {
      throw new Error("Enter a name, start date, and end date.");
    }
    const name = input.name.trim();
    if (!name || name.length > 100) {
      throw new Error("Enter a financial-year name of 1 to 100 characters.");
    }
    if (!isIsoDate(input.startDate) || !isIsoDate(input.endDate)) {
      throw new Error("Enter valid start and end dates.");
    }
    if (input.startDate > input.endDate) {
      throw new Error("The start date must be on or before the end date.");
    }

    return withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${scope.companyId} || ':fiscal_years'))`,
      );
      const overlaps = await tx
        .select({ id: schema.fiscalYear.id })
        .from(schema.fiscalYear)
        .where(
          and(
            eq(schema.fiscalYear.companyId, scope.companyId),
            lte(schema.fiscalYear.startDate, input.endDate),
            gte(schema.fiscalYear.endDate, input.startDate),
          ),
        )
        .limit(1);
      if (overlaps.length) {
        throw new Error("The financial-year dates overlap an existing year.");
      }

      const [year] = await tx
        .insert(schema.fiscalYear)
        .values({
          companyId: scope.companyId,
          name,
          startDate: input.startDate,
          endDate: input.endDate,
        })
        .returning({
          id: schema.fiscalYear.id,
          name: schema.fiscalYear.name,
          startDate: schema.fiscalYear.startDate,
          endDate: schema.fiscalYear.endDate,
          isClosed: schema.fiscalYear.isClosed,
        });
      if (!year) throw new Error("The financial year could not be created.");

      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "create",
        entityType: "fiscal_year",
        entityId: year.id,
        changes: { after: year },
      });
      return year;
    });
  });
}

export async function setFiscalYearClosedAction(input: {
  id: string;
  isClosed: boolean;
}): Promise<GateResult<FiscalYearRow>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role !== "owner" && gate.tenant.role !== "admin") {
    return {
      ok: false,
      error: "Only owners and accountants can manage financial years.",
      code: "ROLE_FORBIDDEN",
    };
  }

  return attempt(
    gate,
    "update financial-year status",
    async (scope, tenant) => {
      if (
        typeof input?.id !== "string" ||
        typeof input?.isClosed !== "boolean"
      ) {
        throw new Error("Choose a financial year and status.");
      }

      return withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
        const [before] = await tx
          .select({
            id: schema.fiscalYear.id,
            name: schema.fiscalYear.name,
            startDate: schema.fiscalYear.startDate,
            endDate: schema.fiscalYear.endDate,
            isClosed: schema.fiscalYear.isClosed,
          })
          .from(schema.fiscalYear)
          .where(
            and(
              eq(schema.fiscalYear.id, input.id),
              eq(schema.fiscalYear.companyId, scope.companyId),
            ),
          )
          .for("update");
        if (!before) throw new Error("Financial year not found.");
        if (before.isClosed === input.isClosed) return before;

        const [after] = await tx
          .update(schema.fiscalYear)
          .set({ isClosed: input.isClosed, updatedAt: new Date() })
          .where(
            and(
              eq(schema.fiscalYear.id, input.id),
              eq(schema.fiscalYear.companyId, scope.companyId),
            ),
          )
          .returning({
            id: schema.fiscalYear.id,
            name: schema.fiscalYear.name,
            startDate: schema.fiscalYear.startDate,
            endDate: schema.fiscalYear.endDate,
            isClosed: schema.fiscalYear.isClosed,
          });
        if (!after)
          throw new Error("Financial-year status could not be updated.");

        await tx.insert(schema.auditLog).values({
          companyId: scope.companyId,
          userId: tenant.userId,
          action: "update",
          entityType: "fiscal_year",
          entityId: after.id,
          changes: {
            before: { isClosed: before.isClosed },
            after: { isClosed: after.isClosed },
          },
        });
        return after;
      });
    },
  );
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
