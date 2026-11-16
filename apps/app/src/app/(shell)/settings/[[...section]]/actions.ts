"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { validateGstin } from "@indisoftpro/tax";
import {
  closeFiscalYearWithClosingEntry,
  reconcileAccountBalances,
  verifyBooksHealth,
  type BooksHealthReport,
} from "@indisoftpro/kernel";
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateTotpSecret,
  verifyTotpToken,
} from "@indisoftpro/services/security";
import QRCode from "qrcode";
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

export async function getBooksHealthAction(): Promise<GateResult<BooksHealthReport>> {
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
    const res = await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const reconciled = await reconcileAccountBalances(tx, scope.companyId, tenant.userId);
      const report = await verifyBooksHealth(tx, scope.companyId);
      return { updatedAccounts: reconciled.updatedAccounts, report };
    });
    revalidatePath("/settings/books");
    return res;
  });
}

export async function closeAndRolloverFiscalYearAction(fiscalYearId: string): Promise<
  GateResult<{
    closedYear: FiscalYearRow;
    closingVoucherId: string | null;
    closingVoucherNumber: string | null;
    netProfitOrLoss: string;
    nextYearId: string | null;
  }>
> {
  const gate = await writeGate("fiscal_year:close");
  return attempt(gate, "close financial year and transfer profit or loss", async (scope, tenant) => {
    const res = await withTenantTx(dbSql, scope.companyId, scope.userId, (tx) =>
      closeFiscalYearWithClosingEntry(tx, {
        companyId: scope.companyId,
        userId: tenant.userId,
        fiscalYearId,
      }),
    );
    revalidatePath("/settings/books");
    return res;
  });
}

export type SecuritySettingsData = {
  makerCheckerEnabled: boolean;
  approvalThreshold: string;
  totpEnabled: boolean;
  totpVerifiedAt: string | null;
  canManageTeam: boolean;
};

export async function getSecuritySettingsAction(): Promise<GateResult<SecuritySettingsData>> {
  const gate = await readGate();
  return attempt(gate, "load security policy", async (scope, tenant) => {
    return withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const policyRows = (await tx.execute(sql`
        SELECT maker_checker_enabled, approval_threshold::text AS approval_threshold
        FROM company_security_policy
        WHERE company_id = ${scope.companyId}::uuid
        LIMIT 1
      `)) as Array<{ maker_checker_enabled: boolean; approval_threshold: string }>;

      const totpRows = (await tx.execute(sql`
        SELECT enabled, verified_at::text AS verified_at
        FROM user_totp
        WHERE user_id = ${tenant.userId}
        LIMIT 1
      `)) as Array<{ enabled: boolean; verified_at: string | null }>;

      return {
        makerCheckerEnabled: policyRows[0]?.maker_checker_enabled ?? false,
        approvalThreshold: policyRows[0]?.approval_threshold ?? "100000.00",
        totpEnabled: totpRows[0]?.enabled ?? false,
        totpVerifiedAt: totpRows[0]?.verified_at ?? null,
        canManageTeam: tenant.role === "owner",
      };
    });
  });
}

export async function saveSecurityPolicyAction(input: {
  makerCheckerEnabled: boolean;
  approvalThreshold: string;
}): Promise<GateResult<{ makerCheckerEnabled: boolean; approvalThreshold: string }>> {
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
        changes: { makerCheckerEnabled: Boolean(input.makerCheckerEnabled), approvalThreshold: cleanThreshold },
      });
    });
    revalidatePath("/settings/team");
    return { makerCheckerEnabled: Boolean(input.makerCheckerEnabled), approvalThreshold: cleanThreshold };
  });
}

export async function updateMemberRoleAction(input: {
  membershipId: string;
  role: "admin" | "staff" | "viewer";
}): Promise<GateResult<{ membershipId: string; role: string }>> {
  const gate = await writeGate("team:manage");
  return attempt(gate, "update member role", async (scope, tenant) => {
    if (!["admin", "staff", "viewer"].includes(input.role)) {
      throw new Error("Choose Accountant/Admin, Staff, or Viewer role.");
    }
    await withTenantTx(dbSql, scope.companyId, scope.userId, async (tx) => {
      const [before] = await tx
        .select({ id: schema.membership.id, role: schema.membership.role, userId: schema.membership.userId })
        .from(schema.membership)
        .where(and(eq(schema.membership.id, input.membershipId), eq(schema.membership.companyId, scope.companyId)))
        .limit(1);
      if (!before) throw new Error("Team member not found.");
      if (before.role === "owner") throw new Error("Company owner role cannot be downgraded here.");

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

export async function enrollTotpAction(): Promise<
  GateResult<{ secret: string; otpAuthUri: string; qrDataUrl: string }>
> {
  const gate = await readGate();
  return attempt(gate, "generate 2FA setup QR", async (scope, tenant) => {
    const secret = generateTotpSecret();
    const accountName = tenant.userId;
    const otpAuthUri = buildOtpAuthUri({ secret, accountName, issuer: "Indisoftpro" });
    const qrDataUrl = await QRCode.toDataURL(otpAuthUri, { margin: 1, width: 160 });

    await withTenantTx(dbSql, scope.companyId, scope.userId, (tx) =>
      tx.execute(sql`
        INSERT INTO user_totp (user_id, secret_base32, enabled, updated_at)
        VALUES (${tenant.userId}, ${secret}, false, NOW())
        ON CONFLICT (user_id) DO UPDATE SET
          secret_base32 = EXCLUDED.secret_base32,
          enabled = false,
          updated_at = NOW()
      `),
    );

    return { secret, otpAuthUri, qrDataUrl };
  });
}

export async function verifyAndEnableTotpAction(code: string): Promise<
  GateResult<{ enabled: true; backupCodes: string[] }>
> {
  const gate = await writeGate();
  return attempt(gate, "enable 2FA", async (scope, tenant) => {
    const rows = (await dbSql`
      SELECT secret_base32 FROM user_totp WHERE user_id = ${tenant.userId} LIMIT 1
    `) as Array<{ secret_base32: string }>;
    const secret = rows[0]?.secret_base32;
    if (!secret) throw new Error("Start 2FA setup before verifying a code.");
    if (!verifyTotpToken(secret, code)) {
      throw new Error("Invalid 6-digit authenticator code. Check your clock and try again.");
    }
    const { plainCodes, hashedCodes } = generateBackupCodes(8);
    await dbSql`
      UPDATE user_totp
      SET enabled = true, backup_codes_hash = ${JSON.stringify(hashedCodes)}::jsonb, verified_at = NOW(), updated_at = NOW()
      WHERE user_id = ${tenant.userId}
    `;
    await withTenantTx(dbSql, scope.companyId, scope.userId, (tx) =>
      tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "ENABLE_TOTP_2FA",
        entityType: "user_totp",
        entityId: tenant.userId,
        changes: { enabled: true },
      }),
    );
    revalidatePath("/settings/team");
    return { enabled: true, backupCodes: plainCodes };
  });
}

export async function disableTotpAction(): Promise<GateResult<{ enabled: false }>> {
  const gate = await writeGate();
  return attempt(gate, "disable 2FA", async (scope, tenant) => {
    await dbSql`
      UPDATE user_totp SET enabled = false, updated_at = NOW() WHERE user_id = ${tenant.userId}
    `;
    await withTenantTx(dbSql, scope.companyId, scope.userId, (tx) =>
      tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: tenant.userId,
        action: "DISABLE_TOTP_2FA",
        entityType: "user_totp",
        entityId: tenant.userId,
        changes: { enabled: false },
      }),
    );
    revalidatePath("/settings/team");
    return { enabled: false };
  });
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
