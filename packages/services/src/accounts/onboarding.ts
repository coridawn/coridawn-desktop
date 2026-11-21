import Decimal from "decimal.js";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  createSql,
  ensureCompanyMasters,
  recordAuditLogInTx,
  schema,
  withUserTx,
} from "@indisoftpro/db";
import {
  createAndPostVoucher,
  rebuildAccountBalances,
  runImport,
} from "@indisoftpro/kernel";
import {
  derivePanFromGstin,
  GST_STATE_MAP,
  validateGstin,
} from "@indisoftpro/tax";

const pgClient = createSql();

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const optionalTrimmed = (max = 200) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(max).optional(),
  );

const optionalMoney = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .trim()
    .regex(
      /^\d+(\.\d{1,2})?$/,
      "Enter a valid non-negative amount (max 2 decimals)",
    )
    .optional(),
);

export const onboardCompanySchema = z.object({
  idempotencyKey: optionalTrimmed(120),
  legalName: z
    .string()
    .trim()
    .min(2, "Business / Legal name must be at least 2 characters")
    .max(200),
  tradeName: optionalTrimmed(200),
  businessConstitution: z
    .enum(["proprietorship", "partnership", "llp", "pvt_ltd", "opc"])
    .default("proprietorship"),
  businessType: z.string().trim().min(1).max(60).default("retail"),
  gstRegistrationType: z
    .enum(["regular", "composition", "unregistered"])
    .default("regular"),
  gstin: optionalTrimmed(15),
  pan: optionalTrimmed(10),
  stateCode: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^\d{2}$/, "Select a valid 2-digit Indian state/UT")
      .optional(),
  ),
  address: optionalTrimmed(500),
  city: optionalTrimmed(100),
  pincode: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Pin code must be 6 digits")
      .optional(),
  ),
  email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().email("Enter a valid email address").optional(),
  ),
  phone: optionalTrimmed(60),
  fyStart: z
    .string()
    .trim()
    .regex(isoDateRegex, "Financial year start must be YYYY-MM-DD")
    .default("2026-04-01"),
  booksBeginDate: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(isoDateRegex, "Books beginning date must be YYYY-MM-DD")
      .optional(),
  ),
  enableGodowns: z.boolean().default(false),
  defaultInvoicePrefix: optionalTrimmed(24),
  currency: z.string().trim().min(3).max(6).default("INR"),
  numberFormat: z.enum(["indian", "international"]).default("indian"),
  logoUrl: optionalTrimmed(250_000),
  logoSeed: optionalTrimmed(120),
  importSource: z
    .enum(["fresh", "tally_bridge", "tally_xml", "busy_xml", "csv"])
    .default("fresh"),
  importJobId: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().uuid().optional(),
  ),
  autoCommitImport: z.boolean().default(true),
  // Step A3: Banking & Opening Balances
  bankName: optionalTrimmed(120),
  bankAccountNumber: optionalTrimmed(32),
  bankIfsc: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter a valid 11-character IFSC code")
      .optional(),
  ),
  upiId: optionalTrimmed(120),
  openingBankBalance: optionalMoney,
  openingCashBalance: optionalMoney,
});

export type OnboardCompanyInput = z.input<typeof onboardCompanySchema>;
export type ParsedOnboardCompanyInput = z.infer<typeof onboardCompanySchema>;

export interface ProvisionOnboardedCompanyResult {
  companyId: string;
  legalName: string;
  stateCode: string;
  fiscalYearName: string;
  openingVoucherNumber: string | null;
  importedCounts: {
    mastersCommitted: number;
    vouchersCommitted: number;
  } | null;
  replayed?: boolean;
}

function deriveFiscalYearWindow(fyStart: string): {
  name: string;
  startDate: string;
  endDate: string;
} {
  const start = new Date(`${fyStart}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) {
    throw new Error("Invalid financial year start date.");
  }
  const end = new Date(
    Date.UTC(
      start.getUTCFullYear() + 1,
      start.getUTCMonth(),
      start.getUTCDate() - 1,
    ),
  );
  const startYear = start.getUTCFullYear();
  const endYearShort = String(end.getUTCFullYear()).slice(-2);
  return {
    name: `FY ${startYear}-${endYearShort}`,
    startDate: fyStart,
    endDate: end.toISOString().slice(0, 10),
  };
}

export async function provisionOnboardedCompany(params: {
  userId: string;
  input: ParsedOnboardCompanyInput;
}): Promise<ProvisionOnboardedCompanyResult> {
  const { userId, input } = params;

  let normalizedGstin: string | undefined;
  let resolvedStateCode: string | undefined = input.stateCode;
  let resolvedPan = input.pan?.toUpperCase();

  if (input.gstin) {
    const cleanGstin = input.gstin.trim().toUpperCase();
    const check = validateGstin(cleanGstin);
    if (!check.valid) {
      throw new Error(check.reason ?? "Invalid 15-character GSTIN.");
    }
    normalizedGstin = cleanGstin;
    if (resolvedStateCode && resolvedStateCode !== check.stateCode) {
      throw new Error(
        `State code (${resolvedStateCode}) does not match GSTIN prefix (${check.stateCode}).`,
      );
    }
    resolvedStateCode = check.stateCode;
    if (!resolvedPan) {
      resolvedPan = check.pan ?? derivePanFromGstin(cleanGstin) ?? undefined;
    }
  }

  const finalStateCode: string = resolvedStateCode ?? "27";

  if (!GST_STATE_MAP.has(finalStateCode)) {
    throw new Error(`Unsupported Indian state code "${finalStateCode}".`);
  }

  if (resolvedPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(resolvedPan)) {
    throw new Error("PAN must be 10 characters in AAAAA0000A format.");
  }

  const openingBankDec = new Decimal(input.openingBankBalance ?? "0");
  const openingCashDec = new Decimal(input.openingCashBalance ?? "0");
  if (openingBankDec.isNegative() || openingCashDec.isNegative()) {
    throw new Error("Opening cash and bank balances cannot be negative.");
  }
  if (openingBankDec.gt(0) && !input.bankName && !input.bankAccountNumber) {
    throw new Error(
      "Provide a Primary Bank Name or Account Number when entering an Opening Bank Balance.",
    );
  }

  const booksBeginDate = input.booksBeginDate ?? input.fyStart;
  const fyWindow = deriveFiscalYearWindow(input.fyStart);
  const scopedIdempKey = input.idempotencyKey
    ? `onboard:${userId}:${input.idempotencyKey}`
    : null;

  return withUserTx(pgClient, userId, async (tx) => {
    if (scopedIdempKey) {
      const [cached] = await tx
        .select()
        .from(schema.idempotencyKey)
        .where(
          and(
            eq(schema.idempotencyKey.key, scopedIdempKey),
            gt(schema.idempotencyKey.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (cached) {
        try {
          const parsedCached = JSON.parse(
            cached.response,
          ) as ProvisionOnboardedCompanyResult;
          const [owned] = await tx
            .select({ id: schema.membership.id })
            .from(schema.membership)
            .where(
              and(
                eq(schema.membership.companyId, parsedCached.companyId),
                eq(schema.membership.userId, userId),
                eq(schema.membership.isActive, true),
              ),
            )
            .limit(1);
          if (owned) {
            return { ...parsedCached, replayed: true };
          }
        } catch {
          // Proceed with creation if cached payload is unreadable
        }
      }
    }

    // Verify importJob belongs to the caller before creating the company
    if (input.importJobId) {
      const [job] = await tx
        .select({ id: schema.importJob.id, userId: schema.importJob.userId })
        .from(schema.importJob)
        .where(eq(schema.importJob.id, input.importJobId))
        .limit(1);
      if (!job || job.userId !== userId) {
        throw new Error("Import job not found or does not belong to you.");
      }
    }

    const invoicePrefix = input.defaultInvoicePrefix || "INV/26-27/";

    const [createdCompany] = await tx
      .insert(schema.company)
      .values({
        legalName: input.legalName,
        tradeName: input.tradeName ?? input.legalName,
        ownerUserId: userId,
        businessType: input.businessType,
        gstRegistrationType: input.gstRegistrationType,
        gstin: normalizedGstin ?? null,
        pan: resolvedPan ?? null,
        stateCode: finalStateCode,
        address: input.address ?? null,
        city: input.city ?? null,
        pincode: input.pincode ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        currency: input.currency,
        numberFormat: input.numberFormat,
        booksBeginDate,
        logoUrl: input.logoUrl ?? null,
        logoSeed: input.logoSeed ?? null,
        importSource: input.importSource,
        bankName: input.bankName ?? null,
        bankAccountNumber: input.bankAccountNumber ?? null,
        bankIfsc: input.bankIfsc ?? null,
        upiId: input.upiId ?? null,
        invoicePrefix,
      })
      .returning();

    if (!createdCompany) {
      throw new Error("Failed to create company record.");
    }

    const companyId = createdCompany.id;

    // 1. Grant owner membership BEFORE activating tenant RLS context
    await tx.insert(schema.membership).values({
      companyId,
      userId,
      role: "owner",
      isActive: true,
    });

    await tx.execute(
      sql`SELECT set_config('app.company_id', ${companyId}, true)`,
    );

    // 2. Create initial Fiscal Year
    const [createdFy] = await tx
      .insert(schema.fiscalYear)
      .values({
        companyId,
        name: fyWindow.name,
        startDate: fyWindow.startDate,
        endDate: fyWindow.endDate,
        isClosed: false,
      })
      .returning({ id: schema.fiscalYear.id });

    // 3. Seed complete Indian Statutory CoA, GST ledgers, UQC, voucher types & main godown
    await ensureCompanyMasters({ tx, companyId, userId });

    // Apply requested Sales invoice prefix & seed FY-scoped numbering sequences cleanly
    const fyShort = `${fyWindow.startDate.slice(2, 4)}-${fyWindow.endDate.slice(2, 4)}`;
    const defaultSeriesByType: Array<{
      voucherType: string;
      name: string;
      prefix: string;
    }> = [
      {
        voucherType: "sales",
        name: "Sales",
        prefix: invoicePrefix || `INV/${fyShort}/`,
      },
      { voucherType: "purchase", name: "Purchase", prefix: `PUR/${fyShort}/` },
      { voucherType: "receipt", name: "Receipt", prefix: `RCT/${fyShort}/` },
      { voucherType: "payment", name: "Payment", prefix: `PMT/${fyShort}/` },
      { voucherType: "contra", name: "Contra", prefix: `CTR/${fyShort}/` },
      { voucherType: "journal", name: "Journal", prefix: `JRN/${fyShort}/` },
      {
        voucherType: "credit_note",
        name: "Credit Note",
        prefix: `CN/${fyShort}/`,
      },
      {
        voucherType: "debit_note",
        name: "Debit Note",
        prefix: `DN/${fyShort}/`,
      },
      {
        voucherType: "purchase_order",
        name: "Purchase Order",
        prefix: `PO/${fyShort}/`,
      },
      {
        voucherType: "receipt_note",
        name: "Receipt Note",
        prefix: `GRN/${fyShort}/`,
      },
    ];
    for (const seqDef of defaultSeriesByType) {
      if (createdFy?.id) {
        await tx
          .insert(schema.numberingSequence)
          .values({
            companyId,
            fiscalYearId: createdFy.id,
            voucherType: seqDef.voucherType,
            prefix: seqDef.prefix,
            currentValue: 0,
            padding: 4,
          })
          .onConflictDoUpdate({
            target: [
              schema.numberingSequence.companyId,
              schema.numberingSequence.voucherType,
              schema.numberingSequence.fiscalYearId,
            ],
            set: { prefix: seqDef.prefix, padding: 4, updatedAt: new Date() },
          });
      }
      await tx
        .update(schema.voucherType)
        .set({
          numberingPrefix: seqDef.prefix,
          numberingPadding: 4,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.voucherType.companyId, companyId),
            eq(schema.voucherType.name, seqDef.name),
          ),
        );
    }

    // 4. Optional Primary Bank Account & Opening Balance Journal Entry (fresh setups)
    let bankLedgerId: string | null = null;
    if (input.bankName || input.bankAccountNumber || openingBankDec.gt(0)) {
      const bankGroups = await tx.execute<{ id: string }>(sql`
        SELECT id FROM account_group
        WHERE company_id = ${companyId}::uuid AND name = 'Bank Accounts'
        LIMIT 1
      `);
      const bankGroupId = bankGroups[0]?.id;
      if (!bankGroupId) {
        throw new Error(
          "Seeded 'Bank Accounts' group missing during onboarding.",
        );
      }

      const acctNumClean = input.bankAccountNumber?.replace(/\s+/g, "") ?? "";
      const accountLast4 =
        acctNumClean.length >= 4
          ? acctNumClean.slice(-4)
          : acctNumClean || null;
      const bankDisplayName = `${input.bankName || "Primary Bank"}${
        accountLast4 ? ` (${accountLast4})` : ""
      }`;

      const insertedLedger = await tx.execute<{ id: string }>(sql`
        INSERT INTO account
          (company_id, account_group_id, name, opening_balance,
           opening_balance_type, is_system, is_predefined, is_party)
        VALUES
          (${companyId}::uuid, ${bankGroupId}::uuid, ${bankDisplayName},
           '0.00', 'Dr', false, false, false)
        RETURNING id
      `);
      bankLedgerId = insertedLedger[0]?.id ?? null;
      if (!bankLedgerId) {
        throw new Error("Could not create bank ledger account.");
      }

      await tx.insert(schema.bankAccount).values({
        companyId,
        name: bankDisplayName,
        bankName: input.bankName ?? null,
        accountLast4,
        ifsc: input.bankIfsc ?? null,
        ledgerAccountId: bankLedgerId,
        openingBalance: openingBankDec.toFixed(2),
        openingOn: booksBeginDate,
      });
    }

    let openingVoucherNumber: string | null = null;
    const totalOpeningDec = openingBankDec.plus(openingCashDec);
    if (totalOpeningDec.gt(0)) {
      const [cashRows, diffRows] = await Promise.all([
        tx.execute<{ id: string }>(sql`
          SELECT id FROM account
          WHERE company_id = ${companyId}::uuid AND name = 'Cash'
          LIMIT 1
        `),
        tx.execute<{ id: string }>(sql`
          SELECT id FROM account
          WHERE company_id = ${companyId}::uuid AND name = 'Opening Balance Difference'
          LIMIT 1
        `),
      ]);
      const cashLedgerId = cashRows[0]?.id;
      const diffLedgerId = diffRows[0]?.id;
      if (!cashLedgerId || !diffLedgerId) {
        throw new Error(
          "Seeded Cash or Opening Balance Difference ledger missing.",
        );
      }

      const lines: Array<{
        accountId: string;
        debit: string;
        credit: string;
        narration: string;
      }> = [];

      if (openingCashDec.gt(0)) {
        lines.push({
          accountId: cashLedgerId,
          debit: openingCashDec.toFixed(2),
          credit: "0.00",
          narration: "Opening Cash-in-Hand balance",
        });
      }
      if (openingBankDec.gt(0) && bankLedgerId) {
        lines.push({
          accountId: bankLedgerId,
          debit: openingBankDec.toFixed(2),
          credit: "0.00",
          narration: "Opening Bank balance",
        });
      }
      lines.push({
        accountId: diffLedgerId,
        debit: "0.00",
        credit: totalOpeningDec.toFixed(2),
        narration: "Opening balance offset from onboarding",
      });

      const posted = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        date: booksBeginDate,
        narration: "Opening cash & bank balances initialized during onboarding",
        lines,
      });
      openingVoucherNumber = posted.voucherNumber;
    }

    // 5. Link staged ERP migration & commit atomically inside same transaction
    let importedCounts: ProvisionOnboardedCompanyResult["importedCounts"] =
      null;
    if (input.importJobId) {
      await tx
        .update(schema.importJob)
        .set({ companyId, updatedAt: new Date() })
        .where(
          and(
            eq(schema.importJob.id, input.importJobId),
            eq(schema.importJob.userId, userId),
          ),
        );

      await tx
        .update(schema.importStaging)
        .set({ companyId, updatedAt: new Date() })
        .where(eq(schema.importStaging.jobId, input.importJobId));

      if (input.autoCommitImport) {
        const importRes = await runImport(tx, {
          jobId: input.importJobId,
          userId,
          companyId,
          autoBalanceOpening: true,
        });
        const mastersCommitted = importRes.entities.reduce(
          (acc, e) => acc + e.committed,
          0,
        );
        importedCounts = {
          mastersCommitted,
          vouchersCommitted: importRes.vouchers.committed,
        };
      }
    }

    await rebuildAccountBalances(tx, companyId);

    await recordAuditLogInTx(tx, {
      companyId,
      userId,
      action: "ONBOARD_COMPANY",
      entityType: "company",
      entityId: companyId,
      changes: {
        legalName: input.legalName,
        businessConstitution: input.businessConstitution,
        businessType: input.businessType,
        gstRegistrationType: input.gstRegistrationType,
        stateCode: finalStateCode,
        enableGodowns: input.enableGodowns,
        invoicePrefix,
        importSource: input.importSource,
        importJobId: input.importJobId ?? null,
        openingVoucherNumber,
        importedCounts,
      },
    });

    const result: ProvisionOnboardedCompanyResult = {
      companyId,
      legalName: input.legalName,
      stateCode: finalStateCode,
      fiscalYearName: fyWindow.name,
      openingVoucherNumber,
      importedCounts,
    };

    if (scopedIdempKey) {
      await tx
        .insert(schema.idempotencyKey)
        .values({
          key: scopedIdempKey,
          response: JSON.stringify(result),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        })
        .onConflictDoNothing();
    }

    return result;
  });
}
