"use server";

import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { getClientAccountsUrl } from "@coridawn/config/urls";
import { validateGstin } from "@coridawn/tax";
import { lookupGstin, type GstinLookupResult } from "@coridawn/services/gst";
import {
  closeFiscalYearWithClosingEntry,
  reconcileAccountBalances,
  verifyBooksHealth,
  type BooksHealthReport,
} from "@coridawn/kernel";
import { getOpeningBalanceSummary } from "@coridawn/services/accounts";
import { getCpcSchemaCapsInTx } from "@coridawn/services/cpc";
import { authorize } from "@coridawn/services/security";
import {
  getAiProviderDiagnostics,
  type AiProviderDiagnostics,
} from "@coridawn/ai";
import {
  createAiConfigStore,
  indiaCalendarDate,
  type AiConfig,
} from "@coridawn/services/ai";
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
  diagnostics: AiProviderDiagnostics;
};

export async function getAiSettingsAction(): Promise<
  GateResult<AiSettingsData>
> {
  const gate = await readGate();
  return attempt(gate, "load AI settings", async (scope, tenant) => {
    const diagnostics = getAiProviderDiagnostics();
    return {
      config: await aiConfigStore.get(scope),
      canManage: tenant.role === "owner",
      todayIndia: indiaCalendarDate(),
      providerConfigured: diagnostics.anyChatProviderActive,
      diagnostics,
    };
  });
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
  const gate = await writeGate("settings:manage");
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
  const gate = await writeGate("settings:manage");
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
  constitutionOther: string | null;
  multiGodownEnabled: boolean;
  numberFormat: string;
  currency: string;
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
  deletedAt: string | null;
  purgeAfter: string | null;
  deleteRequestedBy: string | null;
  customDomain: string | null;
  domainVerifyToken: string | null;
  domainVerifiedAt: string | null;
};

export type SettingsMemberRow = {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  role: string;
  isActive: boolean;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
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
          constitutionOther: schema.company.constitutionOther,
          multiGodownEnabled: schema.company.multiGodownEnabled,
          numberFormat: schema.company.numberFormat,
          currency: schema.company.currency,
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
          deletedAt: schema.company.deletedAt,
          purgeAfter: schema.company.purgeAfter,
          deleteRequestedBy: schema.company.deleteRequestedBy,
          customDomain: schema.company.customDomain,
          domainVerifyToken: schema.company.domainVerifyToken,
          domainVerifiedAt: schema.company.domainVerifiedAt,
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

      const caps = await getCpcSchemaCapsInTx(tx);
      const memberRows = caps.hasLineGranularityCols
        ? await tx
            .select({
              id: schema.membership.id,
              userId: schema.membership.userId,
              name: schema.user.name,
              email: schema.user.email,
              role: schema.membership.role,
              isActive: schema.membership.isActive,
              defaultCostCentreId: schema.membership.defaultCostCentreId,
              defaultProfitCentreId: schema.membership.defaultProfitCentreId,
            })
            .from(schema.membership)
            .leftJoin(schema.user, eq(schema.membership.userId, schema.user.id))
            .where(eq(schema.membership.companyId, scope.companyId))
        : (
            await tx
              .select({
                id: schema.membership.id,
                userId: schema.membership.userId,
                name: schema.user.name,
                email: schema.user.email,
                role: schema.membership.role,
                isActive: schema.membership.isActive,
              })
              .from(schema.membership)
              .leftJoin(
                schema.user,
                eq(schema.membership.userId, schema.user.id),
              )
              .where(eq(schema.membership.companyId, scope.companyId))
          ).map((m) => ({
            ...m,
            defaultCostCentreId: null as string | null,
            defaultProfitCentreId: null as string | null,
          }));

      return {
        company: {
          ...comp,
          defaultDocumentStyle:
            (comp.defaultDocumentStyle as SettingsCompanyProfile["defaultDocumentStyle"]) ??
            null,
          deletedAt: comp.deletedAt ? comp.deletedAt.toISOString() : null,
          purgeAfter: comp.purgeAfter ? comp.purgeAfter.toISOString() : null,
          domainVerifiedAt: comp.domainVerifiedAt
            ? comp.domainVerifiedAt.toISOString()
            : null,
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
          defaultCostCentreId: m.defaultCostCentreId ?? null,
          defaultProfitCentreId: m.defaultProfitCentreId ?? null,
        })),
        canManage: authorize(tenant.role, "settings:manage").allowed,
      };
    });
  });
}

export async function lookupCompanyGstinAction(input: {
  gstin: string;
  forceRefresh?: boolean;
}): Promise<GateResult<GstinLookupResult>> {
  const gate = await readGate();
  return attempt(gate, "lookup GSTIN details", (scope) =>
    lookupGstin(scope, input.gstin, { forceRefresh: input.forceRefresh }),
  );
}

export async function updateBusinessProfileAction(input: {
  legalName: string;
  tradeName?: string;
  gstin?: string;
  gstRegistrationType?: string | null;
  businessType?: string | null;
  constitutionOther?: string | null;
  multiGodownEnabled?: boolean;
  numberFormat?: "indian" | "international";
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  pincode?: string;
}): Promise<GateResult<{ saved: true }>> {
  const gate = await writeGate("settings:manage");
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

    const nextBizType = input.businessType?.trim() || undefined;
    const nextConstOther =
      nextBizType === "others"
        ? input.constitutionOther?.trim() || null
        : nextBizType
          ? null
          : undefined;
    if (nextBizType === "others" && !nextConstOther) {
      throw new Error(
        "Specify the business constitution when selecting Others.",
      );
    }

    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({
          legalName,
          tradeName: input.tradeName?.trim() || null,
          gstin: cleanGstin,
          ...(input.gstRegistrationType !== undefined
            ? {
                gstRegistrationType: input.gstRegistrationType?.trim() || null,
              }
            : {}),
          ...(nextBizType !== undefined ? { businessType: nextBizType } : {}),
          ...(nextConstOther !== undefined
            ? { constitutionOther: nextConstOther }
            : {}),
          ...(input.multiGodownEnabled !== undefined
            ? { multiGodownEnabled: Boolean(input.multiGodownEnabled) }
            : {}),
          ...(input.numberFormat !== undefined
            ? {
                numberFormat:
                  input.numberFormat === "international"
                    ? "international"
                    : "indian",
              }
            : {}),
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
        changes: {
          after: {
            legalName,
            gstin: cleanGstin,
            gstRegistrationType: input.gstRegistrationType,
            businessType: nextBizType,
            multiGodownEnabled: input.multiGodownEnabled,
            numberFormat: input.numberFormat,
          },
        },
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
  const gate = await writeGate("settings:manage");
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
  const gate = await writeGate("settings:manage");
  if (!gate.ok) return gate;

  return attempt(gate, "update template and API settings", async (scope) => {
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const [comp] = await tx
        .select({ style: schema.company.defaultDocumentStyle })
        .from(schema.company)
        .where(eq(schema.company.id, scope.companyId))
        .limit(1);

      const prevStyle = (comp?.style as Record<string, unknown> | null) ?? {};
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

export async function getBooksHealthAction(): Promise<
  GateResult<BooksHealthReport>
> {
  const gate = await readGate();
  return attempt(gate, "verify books health", (scope) =>
    withTenantTx(dbSql, scope.companyId, scope.userId, (tx) =>
      verifyBooksHealth(tx, scope.companyId),
    ),
  );
}

export async function reconcileBooksAction(): Promise<
  GateResult<{ updatedAccounts: number; report: BooksHealthReport }>
> {
  const gate = await writeGate("settings:manage");
  return attempt(gate, "reconcile ledger balances", async (scope, tenant) => {
    const res = await withTenantTx(
      dbSql,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const reconciled = await reconcileAccountBalances(
          tx,
          scope.companyId,
          tenant.userId,
        );
        const report = await verifyBooksHealth(tx, scope.companyId);
        return { updatedAccounts: reconciled.updatedAccounts, report };
      },
    );
    revalidatePath("/settings/books");
    return res;
  });
}

export async function closeAndRolloverFiscalYearAction(
  fiscalYearId: string,
): Promise<
  GateResult<{
    closedYear: FiscalYearRow;
    closingVoucherId: string | null;
    closingVoucherNumber: string | null;
    netProfitOrLoss: string;
    nextYearId: string | null;
  }>
> {
  const gate = await writeGate("fiscal_year:close");
  return attempt(
    gate,
    "close financial year and transfer profit or loss",
    async (scope, tenant) => {
      const res = await withTenantTx(
        dbSql,
        scope.companyId,
        scope.userId,
        (tx) =>
          closeFiscalYearWithClosingEntry(tx, {
            companyId: scope.companyId,
            userId: tenant.userId,
            fiscalYearId,
          }),
      );
      revalidatePath("/settings/books");
      return res;
    },
  );
}

export type SecuritySettingsData = {
  makerCheckerEnabled: boolean;
  approvalThreshold: string;
  companyName: string;
  recommendSecureAuthentication: boolean;
  membersWithAuthenticatorVerification: number;
  membersWithPasskey: number;
  activeMembers: number;
  canManageTeam: boolean;
};

export async function getSecuritySettingsAction(): Promise<
  GateResult<SecuritySettingsData>
> {
  const gate = await readGate();
  return attempt(gate, "load security policy", async (scope, tenant) => {
    return withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const policyRows = (await tx.execute(sql`
        SELECT
          maker_checker_enabled,
          approval_threshold::text AS approval_threshold,
          recommend_secure_authentication
        FROM company_security_policy
        WHERE company_id = ${scope.companyId}::uuid
        LIMIT 1
      `)) as Array<{
        maker_checker_enabled: boolean;
        approval_threshold: string;
        recommend_secure_authentication: boolean;
      }>;

      const [memberCounts] = await tx.execute<{
        active_members: number;
        members_with_authenticator: number;
        members_with_passkey: number;
      }>(sql`
        SELECT
          COUNT(*) FILTER (WHERE m.is_active)::int AS active_members,
          COUNT(*) FILTER (
            WHERE m.is_active AND u.totp_enabled
          )::int AS members_with_authenticator,
          COUNT(*) FILTER (
            WHERE m.is_active AND EXISTS (
              SELECT 1 FROM user_passkey p WHERE p.user_id = m.user_id
            )
          )::int AS members_with_passkey
        FROM membership m
        JOIN "user" u ON u.id = m.user_id
        WHERE m.company_id = ${scope.companyId}::uuid
      `);

      return {
        makerCheckerEnabled: policyRows[0]?.maker_checker_enabled ?? false,
        approvalThreshold: policyRows[0]?.approval_threshold ?? "100000.00",
        companyName: tenant.companyName,
        recommendSecureAuthentication:
          policyRows[0]?.recommend_secure_authentication ?? true,
        membersWithAuthenticatorVerification:
          memberCounts?.members_with_authenticator ?? 0,
        membersWithPasskey: memberCounts?.members_with_passkey ?? 0,
        activeMembers: memberCounts?.active_members ?? 0,
        canManageTeam: tenant.role === "owner",
      };
    });
  });
}

export async function saveSecurityRecommendationAction(input: {
  recommendSecureAuthentication: boolean;
}): Promise<GateResult<{ recommendSecureAuthentication: boolean }>> {
  const gate = await writeGate("team:manage");
  return attempt(
    gate,
    "update company authentication recommendation",
    async (scope, tenant) => {
      if (typeof input?.recommendSecureAuthentication !== "boolean") {
        throw new Error("Choose whether to recommend stronger authentication.");
      }

      await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          INSERT INTO company_security_policy (
            company_id,
            recommend_secure_authentication,
            updated_by,
            updated_at
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${input.recommendSecureAuthentication},
            ${tenant.userId},
            NOW()
          )
          ON CONFLICT (company_id) DO UPDATE SET
            recommend_secure_authentication = EXCLUDED.recommend_secure_authentication,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        `);
        await tx.insert(schema.auditLog).values({
          companyId: scope.companyId,
          userId: tenant.userId,
          action: "update",
          entityType: "company_security_policy",
          entityId: scope.companyId,
          changes: {
            recommendSecureAuthentication: input.recommendSecureAuthentication,
          },
        });
      });

      revalidatePath("/settings/security");
      return {
        recommendSecureAuthentication: input.recommendSecureAuthentication,
      };
    },
  );
}

export async function saveSecurityPolicyAction(input: {
  makerCheckerEnabled: boolean;
  approvalThreshold: string;
}): Promise<
  GateResult<{ makerCheckerEnabled: boolean; approvalThreshold: string }>
> {
  const gate = await writeGate("team:manage");
  return attempt(gate, "update maker-checker policy", async (scope, tenant) => {
    const thresholdNum = Number(input.approvalThreshold);
    if (!Number.isFinite(thresholdNum) || thresholdNum < 0) {
      throw new Error("Enter a valid non-negative approval threshold.");
    }
    const cleanThreshold = thresholdNum.toFixed(2);
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        INSERT INTO company_security_policy (company_id, maker_checker_enabled, approval_threshold, updated_by, updated_at)
        VALUES (${scope.companyId}::uuid, ${Boolean(input.makerCheckerEnabled)}, ${cleanThreshold}::numeric, ${tenant.userId}, NOW())
        ON CONFLICT (company_id) DO UPDATE SET
          maker_checker_enabled = EXCLUDED.maker_checker_enabled,
          approval_threshold = EXCLUDED.approval_threshold,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()
      `);
      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "update",
        entityType: "company_security_policy",
        entityId: scope.companyId,
        changes: {
          makerCheckerEnabled: Boolean(input.makerCheckerEnabled),
          approvalThreshold: cleanThreshold,
        },
      });
    });
    revalidatePath("/settings/team");
    return {
      makerCheckerEnabled: Boolean(input.makerCheckerEnabled),
      approvalThreshold: cleanThreshold,
    };
  });
}

export async function updateMemberRoleAction(input: {
  membershipId: string;
  role: "admin" | "staff" | "ca_auditor" | "viewer";
}): Promise<GateResult<{ membershipId: string; role: string }>> {
  const gate = await writeGate("team:manage");
  return attempt(gate, "update member role", async (scope, tenant) => {
    if (!["admin", "staff", "ca_auditor", "viewer"].includes(input.role)) {
      throw new Error(
        "Choose Accountant/Admin, Staff, External CA, or Viewer role.",
      );
    }
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const [before] = await tx
        .select({
          id: schema.membership.id,
          role: schema.membership.role,
          userId: schema.membership.userId,
        })
        .from(schema.membership)
        .where(
          and(
            eq(schema.membership.id, input.membershipId),
            eq(schema.membership.companyId, scope.companyId),
          ),
        )
        .limit(1);
      if (!before) throw new Error("Team member not found.");
      if (before.role === "owner")
        throw new Error("Company owner role cannot be downgraded here.");

      await tx
        .update(schema.membership)
        .set({ role: input.role, updatedAt: new Date() })
        .where(eq(schema.membership.id, input.membershipId));

      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "update",
        entityType: "membership",
        entityId: input.membershipId,
        changes: { before: { role: before.role }, after: { role: input.role } },
      });
    });
    revalidatePath("/settings/team");
    return { membershipId: input.membershipId, role: input.role };
  });
}

export async function updateMemberCentreDefaultsAction(input: {
  membershipId: string;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
}): Promise<
  GateResult<{
    membershipId: string;
    defaultCostCentreId: string | null;
    defaultProfitCentreId: string | null;
  }>
> {
  const gate = await writeGate("team:manage");
  return attempt(
    gate,
    "update member default centres",
    async (scope, tenant) => {
      const nextCcId = input.defaultCostCentreId?.trim() || null;
      const nextPcId = input.defaultProfitCentreId?.trim() || null;
      await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
        const caps = await getCpcSchemaCapsInTx(tx);
        if (!caps.hasLineGranularityCols) {
          throw new Error(
            "Salesperson cost centre mapping requires the latest database migration.",
          );
        }
        const [before] = await tx
          .select({
            id: schema.membership.id,
            defaultCostCentreId: schema.membership.defaultCostCentreId,
            defaultProfitCentreId: schema.membership.defaultProfitCentreId,
          })
          .from(schema.membership)
          .where(
            and(
              eq(schema.membership.id, input.membershipId),
              eq(schema.membership.companyId, scope.companyId),
            ),
          )
          .limit(1);
        if (!before) throw new Error("Team member not found.");

        await tx
          .update(schema.membership)
          .set({
            defaultCostCentreId: nextCcId,
            defaultProfitCentreId: nextPcId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.membership.id, input.membershipId),
              eq(schema.membership.companyId, scope.companyId),
            ),
          );

        await tx.insert(schema.auditLog).values({
          companyId: scope.companyId,
          userId: tenant.userId,
          action: "update",
          entityType: "membership",
          entityId: input.membershipId,
          changes: {
            before: {
              defaultCostCentreId: before.defaultCostCentreId,
              defaultProfitCentreId: before.defaultProfitCentreId,
            },
            after: {
              defaultCostCentreId: nextCcId,
              defaultProfitCentreId: nextPcId,
            },
          },
        });
      });
      revalidatePath("/settings/team");
      return {
        membershipId: input.membershipId,
        defaultCostCentreId: nextCcId,
        defaultProfitCentreId: nextPcId,
      };
    },
  );
}

export async function exportCompanyDataBundleAction(): Promise<
  GateResult<{ filename: string; json: string }>
> {
  const gate = await readGate();
  return attempt(gate, "export company data bundle", async (scope, tenant) => {
    const data = await withTenantTx(
      dbSql,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const [companyRows, accounts, items, vouchers] = await Promise.all([
          tx
            .select()
            .from(schema.company)
            .where(eq(schema.company.id, scope.companyId))
            .limit(1),
          tx
            .select({
              id: schema.account.id,
              name: schema.account.name,
              gstin: schema.account.gstin,
              openingBalance: schema.account.openingBalance,
              openingBalanceType: schema.account.openingBalanceType,
              isParty: schema.account.isParty,
            })
            .from(schema.account)
            .where(eq(schema.account.companyId, scope.companyId))
            .limit(2000),
          tx
            .select({
              id: schema.stockItem.id,
              name: schema.stockItem.name,
              hsnSac: schema.stockItem.hsnSac,
              gstRate: schema.stockItem.gstRate,
              baseUnit: schema.stockItem.baseUnit,
            })
            .from(schema.stockItem)
            .where(eq(schema.stockItem.companyId, scope.companyId))
            .limit(2000),
          tx
            .select({
              id: schema.voucher.id,
              voucherNumber: schema.voucher.voucherNumber,
              voucherType: schema.voucher.voucherType,
              date: schema.voucher.date,
              status: schema.voucher.status,
              partyName: schema.voucher.partyName,
            })
            .from(schema.voucher)
            .where(eq(schema.voucher.companyId, scope.companyId))
            .limit(5000),
        ]);

        await tx.insert(schema.auditLog).values({
          companyId: scope.companyId,
          userId: tenant.userId,
          action: "DPDP_DATA_EXPORT",
          entityType: "company",
          entityId: scope.companyId,
          changes: { exportedAt: new Date().toISOString() },
        });

        return {
          schema: "indisoftpro-dpdp-export-v1",
          exportedAt: new Date().toISOString(),
          company: companyRows[0] ?? null,
          accounts,
          stockItems: items,
          vouchers,
        };
      },
    );

    const slug = (tenant.tradeName || tenant.legalName || "company")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    return {
      filename: `${slug || "company"}-dpdp-export.json`,
      json: JSON.stringify(data, null, 2),
    };
  });
}

export async function requestAccountDeletionAction(
  reason: string,
): Promise<GateResult<{ referenceId: string }>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role !== "owner") {
    return {
      ok: false,
      error: "Only the company owner can submit a DPDP data erasure request.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return attempt(gate, "record deletion request", async (scope, tenant) => {
    const referenceId = `DEL-${Date.now().toString(36).toUpperCase()}`;
    await withTenantTx(dbSql, scope.companyId, scope.userId, (tx) =>
      tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "DPDP_ERASURE_REQUEST",
        entityType: "company",
        entityId: scope.companyId,
        changes: {
          referenceId,
          reason: reason.trim().slice(0, 500) || "Owner erasure request",
          status: "queued_for_statutory_verification",
        },
      }),
    );
    revalidatePath("/activity");
    return { referenceId };
  });
}

export type SetupChecklistStep = {
  id: string;
  label: string;
  done: boolean;
  href: string;
  detail: string;
};

export type SetupChecklistData = {
  completedCount: number;
  totalCount: number;
  steps: SetupChecklistStep[];
};

export async function getSetupChecklistAction(): Promise<
  GateResult<SetupChecklistData>
> {
  const gate = await readGate();
  return attempt(gate, "compute setup checklist", async (scope, tenant) => {
    const [openingSummary, dbCounts] = await Promise.all([
      getOpeningBalanceSummary(scope),
      withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
        const [comp] = await tx.execute<{
          legal_name: string;
          gstin: string | null;
          state_code: string | null;
        }>(sql`
          SELECT legal_name, gstin, state_code FROM company
          WHERE id = ${scope.companyId}::uuid LIMIT 1
        `);
        const [partyCount] = await tx.execute<{ cnt: string }>(sql`
          SELECT COUNT(*)::text AS cnt FROM account
          WHERE company_id = ${scope.companyId}::uuid AND is_party = true
        `);
        const [voucherCount] = await tx.execute<{ cnt: string }>(sql`
          SELECT COUNT(*)::text AS cnt FROM voucher
          WHERE company_id = ${scope.companyId}::uuid AND status = 'posted'
        `);
        const [securityMethods] = await tx.execute<{
          has_passkey: boolean;
          authenticator_enabled: boolean;
        }>(sql`
          SELECT
            u.totp_enabled AS authenticator_enabled,
            EXISTS (
              SELECT 1 FROM user_passkey p WHERE p.user_id = u.id
            ) AS has_passkey
          FROM "user" u
          WHERE u.id = ${tenant.userId}
          LIMIT 1
        `);
        return { comp, partyCount, voucherCount, securityMethods };
      }),
    ]);

    const profileDone = Boolean(
      dbCounts.comp?.legal_name && dbCounts.comp?.state_code,
    );
    const partyDone = Number(dbCounts.partyCount?.cnt ?? "0") > 0;
    const voucherDone = Number(dbCounts.voucherCount?.cnt ?? "0") > 0;
    const securityDone = Boolean(
      dbCounts.securityMethods?.has_passkey ||
      dbCounts.securityMethods?.authenticator_enabled,
    );

    const steps: SetupChecklistStep[] = [
      {
        id: "profile",
        label: "Configure Business Name, State & GSTIN",
        done: profileDone,
        href: "/settings/profile",
        detail: dbCounts.comp?.gstin
          ? `GSTIN ${dbCounts.comp.gstin} set`
          : profileDone
            ? "Legal name & state configured"
            : "Add business state / GSTIN",
      },
      {
        id: "opening",
        label: "Verify Balanced Opening Balances",
        done: openingSummary.isBalanced,
        href: "/books/accounts",
        detail: openingSummary.isBalanced
          ? `Balanced (₹${openingSummary.debitTotal} Dr / Cr)`
          : `Difference ₹${openingSummary.differenceAmount} ${openingSummary.differenceType}`,
      },
      {
        id: "party",
        label: "Add Your First Customer or Supplier",
        done: partyDone,
        href: "/parties",
        detail: partyDone
          ? `${dbCounts.partyCount?.cnt} party master(s) ready`
          : "Create a party for invoicing & TDS tracking",
      },
      {
        id: "voucher",
        label: "Post Your First Voucher",
        done: voucherDone,
        href: "/vouchers/new?flow=sale",
        detail: voucherDone
          ? `${dbCounts.voucherCount?.cnt} posted entry(s)`
          : "Record a sale, purchase, receipt, or payment",
      },
      {
        id: "security",
        label: "Set up personal account security",
        done: securityDone,
        href: getClientAccountsUrl("/account"),
        detail: securityDone
          ? "A passkey or authenticator verification is active"
          : "Add a passkey for sign-in or an authenticator for sensitive actions",
      },
    ];

    const completedCount = steps.filter((s) => s.done).length;
    return { completedCount, totalCount: steps.length, steps };
  });
}

export async function saveCustomDomainAction(
  domain: string,
): Promise<GateResult<{ customDomain: string | null; token: string | null }>> {
  const gate = await writeGate("settings:manage");
  return attempt(gate, "save custom domain", async (scope, tenant) => {
    const clean = domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "");
    if (clean && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(clean)) {
      throw new Error("Enter a valid domain such as books.yourcompany.in.");
    }
    const token = clean
      ? `indisoftpro-verify=${createHash("sha256")
          .update(`${scope.companyId}:${clean}`)
          .digest("hex")
          .slice(0, 16)}`
      : null;

    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({
          customDomain: clean || null,
          domainVerifyToken: token,
          domainVerifiedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.company.id, scope.companyId));
      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "update_custom_domain",
        entityType: "company",
        entityId: scope.companyId,
        changes: { customDomain: clean || null },
      });
    });
    revalidatePath("/settings/backup");
    return { customDomain: clean || null, token };
  });
}

export async function verifyCustomDomainDnsAction(): Promise<
  GateResult<{ verified: boolean; message: string }>
> {
  const gate = await writeGate("settings:manage");
  return attempt(
    gate,
    "verify domain DNS TXT record",
    async (scope, tenant) => {
      const [comp] = await withTenantTx(
        dbSql,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx
            .select({
              customDomain: schema.company.customDomain,
              domainVerifyToken: schema.company.domainVerifyToken,
            })
            .from(schema.company)
            .where(eq(schema.company.id, scope.companyId))
            .limit(1),
      );
      if (!comp?.customDomain || !comp.domainVerifyToken) {
        throw new Error(
          "Save a custom domain before running DNS verification.",
        );
      }
      let verified: boolean;
      try {
        const txtRecords = await resolveTxt(
          `_indisoftpro.${comp.customDomain}`,
        );
        const flat = txtRecords.flat();
        verified = flat.includes(comp.domainVerifyToken);
      } catch {
        return {
          verified: false,
          message: `TXT record "${comp.domainVerifyToken}" not found yet on _indisoftpro.${comp.customDomain}. Add it in DNS and retry.`,
        };
      }

      if (verified) {
        await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
          await tx
            .update(schema.company)
            .set({ domainVerifiedAt: new Date(), updatedAt: new Date() })
            .where(eq(schema.company.id, scope.companyId));
          await tx.insert(schema.auditLog).values({
            companyId: scope.companyId,
            userId: tenant.userId,
            action: "VERIFY_CUSTOM_DOMAIN",
            entityType: "company",
            entityId: scope.companyId,
            changes: { customDomain: comp.customDomain },
          });
        });
        revalidatePath("/settings/backup");
        return { verified: true, message: "DNS TXT record verified." };
      }
      return {
        verified: false,
        message: `TXT record "${comp.domainVerifyToken}" not found yet on _indisoftpro.${comp.customDomain}. Add it in DNS and retry.`,
      };
    },
  );
}

export async function scheduleCompanyDeletionAction(input: {
  confirmName: string;
  reason?: string;
}): Promise<GateResult<{ deletedAt: string; purgeAfter: string }>> {
  const gate = await writeGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role !== "owner") {
    return {
      ok: false,
      error: "Only the company owner can schedule company deletion.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return attempt(gate, "schedule company deletion", async (scope, tenant) => {
    const typed = input.confirmName.trim();
    const expectedLegal = tenant.legalName.trim();
    const expectedDisplay = (tenant.tradeName ?? tenant.legalName).trim();
    if (!typed || (typed !== expectedLegal && typed !== expectedDisplay)) {
      throw new Error(
        `Type the exact company name ("${expectedDisplay}") to confirm deletion.`,
      );
    }
    const now = new Date();
    const purge = new Date(now.getTime() + 30 * 86_400_000);
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({
          deletedAt: now,
          purgeAfter: purge,
          deleteRequestedBy: tenant.userId,
          updatedAt: now,
        })
        .where(eq(schema.company.id, scope.companyId));
      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "COMPANY_SCHEDULED_DELETE",
        entityType: "company",
        entityId: scope.companyId,
        changes: {
          reason:
            (input.reason ?? "").trim().slice(0, 500) ||
            "Owner scheduled deletion",
          purgeAfter: purge.toISOString(),
        },
      });
    });
    revalidatePath("/settings/backup");
    revalidatePath("/activity");
    return { deletedAt: now.toISOString(), purgeAfter: purge.toISOString() };
  });
}

export async function cancelCompanyDeletionAction(): Promise<
  GateResult<{ restored: true }>
> {
  const gate = await writeGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role !== "owner") {
    return {
      ok: false,
      error: "Only the company owner can cancel a scheduled deletion.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return attempt(gate, "cancel scheduled deletion", async (scope, tenant) => {
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({
          deletedAt: null,
          purgeAfter: null,
          deleteRequestedBy: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.company.id, scope.companyId));
      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "COMPANY_DELETE_CANCELLED",
        entityType: "company",
        entityId: scope.companyId,
        changes: { cancelledAt: new Date().toISOString() },
      });
    });
    revalidatePath("/settings/backup");
    revalidatePath("/activity");
    return { restored: true };
  });
}
