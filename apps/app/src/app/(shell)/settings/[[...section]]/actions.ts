"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { validateGstin } from "@indisoftpro/tax";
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

export type SettingsCompanyProfile = {
  id: string;
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  pan: string | null;
  stateCode: string | null;
  gstRegistrationType: string | null;
  businessType: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  invoicePrefix: string | null;
  bankName: string | null;
  bankAccountHolder: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankBranch: string | null;
  upiId: string | null;
  signatoryName: string | null;
  defaultTerms: string | null;
  defaultNotes: string | null;
  defaultDocumentStyle: {
    template?: string;
    showBankDetails?: boolean;
    showPaymentQr?: boolean;
    documentTitle?: string;
    webhookUrl?: string;
  } | null;
};

export type SettingsMemberRow = {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  role: string;
  isActive: boolean;
};

export type SettingsBundleData = {
  company: SettingsCompanyProfile;
  numbering: {
    salesPrefix: string;
    purchasePrefix: string;
    paymentPrefix: string;
    receiptPrefix: string;
  };
  members: SettingsMemberRow[];
  canManage: boolean;
};

export async function getSettingsBundleAction(): Promise<
  GateResult<SettingsBundleData>
> {
  const gate = await readGate();
  return attempt(gate, "load company settings", async (scope, tenant) => {
    return withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const [comp] = await tx
        .select({
          id: schema.company.id,
          legalName: schema.company.legalName,
          tradeName: schema.company.tradeName,
          gstin: schema.company.gstin,
          pan: schema.company.pan,
          stateCode: schema.company.stateCode,
          gstRegistrationType: schema.company.gstRegistrationType,
          businessType: schema.company.businessType,
          address: schema.company.address,
          city: schema.company.city,
          pincode: schema.company.pincode,
          phone: schema.company.phone,
          email: schema.company.email,
          website: schema.company.website,
          invoicePrefix: schema.company.invoicePrefix,
          bankName: schema.company.bankName,
          bankAccountHolder: schema.company.bankAccountHolder,
          bankAccountNumber: schema.company.bankAccountNumber,
          bankIfsc: schema.company.bankIfsc,
          bankBranch: schema.company.bankBranch,
          upiId: schema.company.upiId,
          signatoryName: schema.company.signatoryName,
          defaultTerms: schema.company.defaultTerms,
          defaultNotes: schema.company.defaultNotes,
          defaultDocumentStyle: schema.company.defaultDocumentStyle,
        })
        .from(schema.company)
        .where(eq(schema.company.id, scope.companyId))
        .limit(1);

      if (!comp) throw new Error("Active company record not found.");

      const sequences = await tx
        .select({
          voucherType: schema.numberingSequence.voucherType,
          prefix: schema.numberingSequence.prefix,
        })
        .from(schema.numberingSequence)
        .where(eq(schema.numberingSequence.companyId, scope.companyId));

      const prefixOf = (vType: string, fallback: string) =>
        sequences.find((s) => s.voucherType === vType)?.prefix ?? fallback;

      const memberRows = await tx
        .select({
          id: schema.membership.id,
          userId: schema.membership.userId,
          name: schema.user.name,
          email: schema.user.email,
          role: schema.membership.role,
          isActive: schema.membership.isActive,
        })
        .from(schema.membership)
        .leftJoin(schema.user, eq(schema.membership.userId, schema.user.id))
        .where(eq(schema.membership.companyId, scope.companyId));

      return {
        company: {
          ...comp,
          defaultDocumentStyle:
            (comp.defaultDocumentStyle as SettingsCompanyProfile["defaultDocumentStyle"]) ??
            null,
        },
        numbering: {
          salesPrefix: prefixOf("sales", comp.invoicePrefix || "INV/"),
          purchasePrefix: prefixOf("purchase", "PUR/"),
          paymentPrefix: prefixOf("payment", "PAY/"),
          receiptPrefix: prefixOf("receipt", "REC/"),
        },
        members: memberRows.map((m) => ({
          id: m.id,
          userId: m.userId,
          name: m.name,
          email: m.email ?? m.userId,
          role: m.role,
          isActive: m.isActive,
        })),
        canManage: tenant.role !== "viewer",
      };
    });
  });
}

export async function updateBusinessProfileAction(input: {
  legalName: string;
  tradeName?: string;
  gstin?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  pincode?: string;
}): Promise<GateResult<{ saved: true }>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;

  return attempt(gate, "update business profile", async (scope, tenant) => {
    const legalName = input.legalName?.trim();
    if (!legalName) throw new Error("Business legal name is required.");

    const cleanGstin = input.gstin?.trim().toUpperCase() || null;
    let derivedPan: string | undefined;
    let derivedStateCode: string | undefined;
    if (cleanGstin) {
      const check = validateGstin(cleanGstin);
      if (!check.valid) {
        throw new Error(check.reason || "Invalid 15-character GSTIN.");
      }
      derivedPan = check.pan;
      derivedStateCode = check.stateCode;
    }

    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({
          legalName,
          tradeName: input.tradeName?.trim() || null,
          gstin: cleanGstin,
          ...(derivedPan ? { pan: derivedPan } : {}),
          ...(derivedStateCode ? { stateCode: derivedStateCode } : {}),
          phone: input.phone?.trim() || null,
          email: input.email?.trim() || null,
          address: input.address?.trim() || null,
          city: input.city?.trim() || null,
          pincode: input.pincode?.trim() || null,
          updatedAt: new Date(),
        })
        .where(eq(schema.company.id, scope.companyId));

      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "update",
        entityType: "company",
        entityId: scope.companyId,
        changes: { after: { legalName, gstin: cleanGstin } },
      });
    });

    revalidatePath("/settings");
    revalidatePath("/");
    return { saved: true };
  });
}

export async function updateNumberingRulesAction(input: {
  salesPrefix: string;
  purchasePrefix: string;
  paymentPrefix: string;
  receiptPrefix: string;
}): Promise<GateResult<{ saved: true }>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;

  return attempt(gate, "update numbering rules", async (scope) => {
    const pairs: Array<[string, string]> = [
      ["sales", input.salesPrefix.trim() || "INV/"],
      ["purchase", input.purchasePrefix.trim() || "PUR/"],
      ["payment", input.paymentPrefix.trim() || "PAY/"],
      ["receipt", input.receiptPrefix.trim() || "REC/"],
    ];

    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({ invoicePrefix: pairs[0]![1], updatedAt: new Date() })
        .where(eq(schema.company.id, scope.companyId));

      for (const [voucherType, prefix] of pairs) {
        const [existing] = await tx
          .select({ id: schema.numberingSequence.id })
          .from(schema.numberingSequence)
          .where(
            and(
              eq(schema.numberingSequence.companyId, scope.companyId),
              eq(schema.numberingSequence.voucherType, voucherType),
            ),
          )
          .limit(1);
        if (existing) {
          await tx
            .update(schema.numberingSequence)
            .set({ prefix })
            .where(eq(schema.numberingSequence.id, existing.id));
        } else {
          await tx.insert(schema.numberingSequence).values({
            companyId: scope.companyId,
            voucherType,
            prefix,
            currentValue: 0,
            padding: 4,
          });
        }
      }
    });

    revalidatePath("/settings");
    return { saved: true };
  });
}

export async function updateTemplateSettingsAction(input: {
  documentTitle?: string;
  showBankDetails?: boolean;
  showPaymentQr?: boolean;
  defaultTerms?: string;
  webhookUrl?: string;
}): Promise<GateResult<{ saved: true }>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;

  return attempt(gate, "update template and API settings", async (scope) => {
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const [comp] = await tx
        .select({ style: schema.company.defaultDocumentStyle })
        .from(schema.company)
        .where(eq(schema.company.id, scope.companyId))
        .limit(1);

      const prevStyle =
        (comp?.style as Record<string, unknown> | null) ?? {};
      const nextStyle = {
        ...prevStyle,
        ...(input.documentTitle !== undefined
          ? { documentTitle: input.documentTitle.trim() }
          : {}),
        ...(input.showBankDetails !== undefined
          ? { showBankDetails: input.showBankDetails }
          : {}),
        ...(input.showPaymentQr !== undefined
          ? { showPaymentQr: input.showPaymentQr }
          : {}),
        ...(input.webhookUrl !== undefined
          ? { webhookUrl: input.webhookUrl.trim() }
          : {}),
      };

      await tx
        .update(schema.company)
        .set({
          defaultDocumentStyle: nextStyle,
          ...(input.defaultTerms !== undefined
            ? { defaultTerms: input.defaultTerms }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.company.id, scope.companyId));
    });

    revalidatePath("/settings");
    return { saved: true };
  });
}
