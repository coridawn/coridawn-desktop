import Decimal from "decimal.js";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  isValidCompanyHandle,
  slugifyCompanyHandle,
} from "@indisoftpro/config/handles";
import {
  createDb,
  createSql,
  ensureCompanyMasters,
  recordAuditLogInTx,
  schema,
  withTenantTx,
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
import { createPartyService } from "../parties";
import { createStockMasters } from "../stock/masters";
import { ENTRY_FLOWS, createTransactionService } from "../transactions";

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

const BUSINESS_CONSTITUTIONS = [
  "proprietorship",
  "partnership",
  "llp",
  "pvt_ltd",
  "public_ltd",
  "opc",
  "huf",
  "others",
] as const;

const CONSTITUTION_SET = new Set<string>(BUSINESS_CONSTITUTIONS);

export const onboardCompanySchema = z.object({
  idempotencyKey: optionalTrimmed(120),
  legalName: z
    .string()
    .trim()
    .min(2, "Business / Legal name must be at least 2 characters")
    .max(200),
  tradeName: optionalTrimmed(200),
  businessConstitution: z.enum(BUSINESS_CONSTITUTIONS).optional(),
  constitutionOther: optionalTrimmed(120),
  businessType: z.string().trim().min(1).max(60).default("retail"),
  handle: optionalTrimmed(60),
  selectedIndustries: z.array(z.string().trim().max(60)).max(20).optional(),
  selectedGoals: z.array(z.string().trim().max(60)).max(20).optional(),
  seedSampleData: z.boolean().optional().default(false),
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
}).superRefine((val, ctx) => {
  if (
    val.businessConstitution === "others" &&
    (!val.constitutionOther || val.constitutionOther.trim().length === 0)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["constitutionOther"],
      message: "Specify the business constitution when selecting Others.",
    });
  }
});

export type OnboardCompanyInput = z.input<typeof onboardCompanySchema>;
export type ParsedOnboardCompanyInput = z.infer<typeof onboardCompanySchema>;

export interface ProvisionOnboardedCompanyResult {
  companyId: string;
  handle: string;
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

  const resolvedConstitution =
    input.businessConstitution ??
    (CONSTITUTION_SET.has(input.businessType)
      ? input.businessType
      : undefined) ??
    "proprietorship";
  const resolvedConstitutionOther =
    resolvedConstitution === "others"
      ? input.constitutionOther?.trim() || null
      : null;
  if (input.businessConstitution === "others" && !resolvedConstitutionOther) {
    throw new Error(
      "Specify the business constitution when selecting Others.",
    );
  }
  const storedBusinessType = input.businessConstitution ?? input.businessType;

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

    // Resolve unique URL handle for /c/{handle}/...
    let candidateHandle: string;
    if (input.handle) {
      const cleanReq = input.handle.trim().toLowerCase();
      if (!isValidCompanyHandle(cleanReq)) {
        throw new Error(
          "Company handle must be 3–60 lowercase letters, numbers, or hyphens and cannot use a reserved path.",
        );
      }
      const existingHandle = await tx
        .select({ id: schema.company.id })
        .from(schema.company)
        .where(eq(schema.company.handle, cleanReq))
        .limit(1);
      if (existingHandle[0]) {
        throw new Error(
          `Company URL handle "${cleanReq}" is already in use. Choose another handle.`,
        );
      }
      candidateHandle = cleanReq;
    } else {
      const baseSlug = slugifyCompanyHandle(input.tradeName ?? input.legalName);
      candidateHandle = baseSlug;
      let suffix = 2;
      while (true) {
        const collision = await tx
          .select({ id: schema.company.id })
          .from(schema.company)
          .where(eq(schema.company.handle, candidateHandle))
          .limit(1);
        if (!collision[0]) break;
        candidateHandle = `${baseSlug.slice(0, 48).replace(/-+$/, "")}-${suffix}`;
        suffix += 1;
      }
    }

    const [createdCompany] = await tx
      .insert(schema.company)
      .values({
        legalName: input.legalName,
        tradeName: input.tradeName ?? input.legalName,
        handle: candidateHandle,
        onboardingCompletedAt: new Date(),
        ownerUserId: userId,
        businessType: storedBusinessType,
        constitutionOther: resolvedConstitutionOther,
        multiGodownEnabled: input.enableGodowns,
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
        businessConstitution: resolvedConstitution,
        constitutionOther: resolvedConstitutionOther,
        businessType: storedBusinessType,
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
      handle: createdCompany.handle,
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
  }).then(async (out) => {
    if (input.seedSampleData && !out.replayed) {
      await seedSampleCompanyData({
        companyId: out.companyId,
        userId,
        fyStart: fyWindow.startDate,
        fyEnd: fyWindow.endDate,
        voucherDate: booksBeginDate,
        companyStateCode: out.stateCode,
      });
    }
    return out;
  });
}

async function seedSampleCompanyData(params: {
  companyId: string;
  userId: string;
  fyStart: string;
  fyEnd: string;
  voucherDate: string;
  companyStateCode: string;
}): Promise<void> {
  const scope = {
    companyId: params.companyId,
    userId: params.userId,
    period: { key: "this_fy" as const, from: params.fyStart, to: params.fyEnd },
  };

  const partySvc = createPartyService();
  const stockSvc = createStockMasters();
  const txSvc = createTransactionService();

  const [customer, _supplier] = await Promise.all([
    partySvc.createParty(scope, "debtor", {
      name: "Meera Retail Enterprises (Sample)",
      stateCode: params.companyStateCode,
      creditPeriodDays: 15,
      phone: "+91 98201 00101",
      email: "accounts@meeraretail.sample",
    }),
    partySvc.createParty(scope, "creditor", {
      name: "Bharath Wholesale Distributors (Sample)",
      stateCode: params.companyStateCode,
      creditPeriodDays: 30,
      phone: "+91 98112 00202",
      email: "billing@bharathwholesale.sample",
    }),
  ]);

  const { salesAccountId, pcsUnitId, gst18RateId } = await withTenantTx(
    pgClient,
    params.companyId,
    params.userId,
    async (tx) => {
      const [salesRows, unitRows, rateRows] = await Promise.all([
        tx.execute<{ id: string }>(sql`
          SELECT id::text FROM account
          WHERE company_id = ${params.companyId}::uuid
            AND name IN ('Sales Account', 'Sales')
          ORDER BY CASE WHEN name = 'Sales Account' THEN 0 ELSE 1 END
          LIMIT 1
        `),
        tx.execute<{ id: string }>(sql`
          SELECT id::text FROM unit
          WHERE company_id = ${params.companyId}::uuid
            AND UPPER(symbol) IN ('PCS', 'NOS')
          LIMIT 1
        `),
        tx.execute<{ id: string }>(sql`
          SELECT id::text FROM tax_rate
          WHERE company_id = ${params.companyId}::uuid
            AND rate = 18
          LIMIT 1
        `),
      ]);
      return {
        salesAccountId: salesRows[0]?.id ?? null,
        pcsUnitId: unitRows[0]?.id ?? null,
        gst18RateId: rateRows[0]?.id ?? null,
      };
    },
  );

  const sampleItemsSpec = [
    {
      name: "Cotton Kurta Set (Sample)",
      hsnSac: "6204",
      sellingPrice: "1450.00",
      buyingPrice: "920.00",
      openingQuantity: "40",
      openingRate: "920.00",
      gstRate: "5",
    },
    {
      name: "Stainless Water Bottle 1L (Sample)",
      hsnSac: "7323",
      sellingPrice: "499.00",
      buyingPrice: "280.00",
      openingQuantity: "80",
      openingRate: "280.00",
      gstRate: "18",
    },
    {
      name: "A4 Copier Paper Ream 500 Sheets (Sample)",
      hsnSac: "4802",
      sellingPrice: "320.00",
      buyingPrice: "215.00",
      openingQuantity: "120",
      openingRate: "215.00",
      gstRate: "12",
    },
    {
      name: "Wireless Barcode Scanner (Sample)",
      hsnSac: "8471",
      sellingPrice: "3200.00",
      buyingPrice: "2100.00",
      openingQuantity: "12",
      openingRate: "2100.00",
      gstRate: "18",
    },
    {
      name: "LED Desk Lamp 12W (Sample)",
      hsnSac: "9405",
      sellingPrice: "890.00",
      buyingPrice: "520.00",
      openingQuantity: "25",
      openingRate: "520.00",
      gstRate: "18",
    },
  ];

  const createdItems = [];
  for (const spec of sampleItemsSpec) {
    const item = await stockSvc.createItem(scope, {
      ...spec,
      unitId: pcsUnitId,
      openingDate: params.voucherDate,
      allowNegativeStock: true,
    });
    createdItems.push(item);
  }

  const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale");
  const primaryItem = createdItems[1] ?? createdItems[0];
  if (saleFlow && salesAccountId && primaryItem) {
    await txSvc.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: customer.accountId,
      cashAccountId: "",
      toAccountId: "",
      date: params.voucherDate,
      narration: "Sample GST sales invoice generated during onboarding",
      reference: "SAMPLE-INV-001",
      dueDate: params.voucherDate,
      creditPeriodDays: 15,
      items: [
        {
          key: "sample-line-1",
          accountId: salesAccountId,
          description: primaryItem.name,
          quantity: "10",
          rate: "499.00",
          discount: "0.00",
          stockItemId: primaryItem.id,
          taxRateId: gst18RateId,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
  }
}

export interface UserOnboardingStateRecord {
  currentStep: number;
  data: Record<string, unknown>;
  updatedAt: string;
}

export async function getUserOnboardingState(
  userId: string,
): Promise<UserOnboardingStateRecord | null> {
  const [row] = await createDb()
    .select({
      currentStep: schema.userOnboardingState.currentStep,
      data: schema.userOnboardingState.data,
      updatedAt: schema.userOnboardingState.updatedAt,
    })
    .from(schema.userOnboardingState)
    .where(eq(schema.userOnboardingState.userId, userId))
    .limit(1);

  if (!row) return null;
  return {
    currentStep: row.currentStep,
    data: row.data ?? {},
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function saveUserOnboardingState(params: {
  userId: string;
  currentStep: number;
  data: Record<string, unknown>;
}): Promise<UserOnboardingStateRecord> {
  const step = Math.max(1, Math.min(4, Math.trunc(params.currentStep || 1)));
  const rows = (await pgClient`
    INSERT INTO user_onboarding_state (user_id, current_step, data, updated_at)
    VALUES (${params.userId}, ${step}, ${JSON.stringify(params.data)}::jsonb, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      current_step = EXCLUDED.current_step,
      data = EXCLUDED.data,
      updated_at = NOW()
    RETURNING current_step AS "currentStep", data, updated_at AS "updatedAt"
  `) as Array<{
    currentStep: number;
    data: Record<string, unknown>;
    updatedAt: Date;
  }>;

  const saved = rows[0]!;
  return {
    currentStep: saved.currentStep,
    data: saved.data ?? {},
    updatedAt: new Date(saved.updatedAt).toISOString(),
  };
}

export async function clearUserOnboardingState(userId: string): Promise<void> {
  await Promise.all([
    pgClient`DELETE FROM user_onboarding_state WHERE user_id = ${userId}`,
    pgClient`DELETE FROM onboarding_draft WHERE user_id = ${userId}`,
  ]);
}
