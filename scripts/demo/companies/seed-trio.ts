import { randomBytes, scryptSync } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  createDb,
  ensureCompanyMasters,
  recordAuditLogInTx,
  schema,
  seedHsnSacMaster,
  withTenantTx,
} from "../../../packages/db/src/index";
import type { createSql } from "../../../packages/db/src/index";
import {
  createDraftVoucher,
  postVoucher,
  type VoucherType,
} from "../../../packages/kernel/src/index";
import { withBusinessDate } from "../framework/clock";
import { deterministicUuid } from "../framework/prng";
import { hasIncompleteDemoSeed, removeDemoCompany } from "../framework/safety";
import type { DemoCompanySpec } from "../framework/types";
import { seedDenseFeatureLayers, type DenseLayerCounts } from "./dense-layers";
import type { DemoCompanyDataset } from "./types";

type Sql = ReturnType<typeof createSql>;

export interface TrioSeedResult {
  companyId: string;
  companyHandle: string;
  companyName: string;
  ownerUserId: string;
  ownerEmail: string;
  godownCount: number;
  accountCount: number;
  itemCount: number;
  vouchersPosted: number;
  vouchersDraft: number;
  dense: DenseLayerCounts;
}

function hashDemoPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${key}`;
}

function resolveTrioPassword(): string {
  const envPw = process.env.DEMO_PASSWORD?.trim();
  if (envPw && envPw.length >= 8) return envPw;
  return `CoridawnDemo!${randomBytes(8).toString("base64url")}`;
}

function inferFiscalYears(
  fromIso: string,
  toIso: string,
): Array<{ name: string; startDate: string; endDate: string }> {
  const fyStartYearFor = (iso: string): number => {
    const year = Number(iso.slice(0, 4));
    const month = Number(iso.slice(5, 7));
    return month >= 4 ? year : year - 1;
  };
  const firstYear = fyStartYearFor(fromIso);
  const lastYear = fyStartYearFor(toIso);
  const out: Array<{ name: string; startDate: string; endDate: string }> = [];
  for (let y = firstYear; y <= lastYear; y += 1) {
    out.push({
      name: `FY ${y}-${String(y + 1).slice(2)}`,
      startDate: `${y}-04-01`,
      endDate: `${y + 1}-03-31`,
    });
  }
  return out;
}

function classifyAccountGroupKey(
  code: string,
  name: string,
): {
  reservedKey: string;
  isParty: boolean;
  partyType: "debtor" | "creditor" | null;
} {
  const lower = `${code} ${name}`.toLowerCase();
  if (/\b(debtor|receivable|customer|sundry debtor)\b/.test(lower)) {
    return {
      reservedKey: "sundry_debtors",
      isParty: true,
      partyType: "debtor",
    };
  }
  if (
    /\b(creditor|payable\s+vendor|supplier|vendor|sundry creditor)\b/.test(
      lower,
    )
  ) {
    return {
      reservedKey: "sundry_creditors",
      isParty: true,
      partyType: "creditor",
    };
  }
  if (/\b(cash|petty\s*cash)\b/.test(lower)) {
    return { reservedKey: "cash_in_hand", isParty: false, partyType: null };
  }
  if (/\b(bank|hdfc|icici|sbi|axis|kotak|upi)\b/.test(lower)) {
    return { reservedKey: "bank_accounts", isParty: false, partyType: null };
  }
  if (
    /\b(input\s*(?:cgst|sgst|igst|gst)|itc|tds\s*receivable|advance)\b/.test(
      lower,
    )
  ) {
    return { reservedKey: "current_assets", isParty: false, partyType: null };
  }
  if (/\b(inventory|stock|raw\s*material|finished\s*goods|wip)\b/.test(lower)) {
    return { reservedKey: "stock_in_hand", isParty: false, partyType: null };
  }
  if (
    /\b(output\s*(?:cgst|sgst|igst|gst)|gst\s*payable|rcm|tds\s*payable|duties|tax\s*payable)\b/.test(
      lower,
    )
  ) {
    return { reservedKey: "duties_and_taxes", isParty: false, partyType: null };
  }
  if (/\b(capital|equity|owner|partner|retained|reserve)\b/.test(lower)) {
    return { reservedKey: "capital_account", isParty: false, partyType: null };
  }
  if (
    /\b(sales|revenue|income|advisory\s*fee|retainer|service\s*fee|consulting)\b/.test(
      lower,
    )
  ) {
    return { reservedKey: "sales_accounts", isParty: false, partyType: null };
  }
  if (
    /\b(purchase|cogs|cost\s*of\s*goods|direct\s*material|raw\s*material\s*consumed)\b/.test(
      lower,
    )
  ) {
    return {
      reservedKey: "purchase_accounts",
      isParty: false,
      partyType: null,
    };
  }
  if (
    /\b(salary|salaries|rent|legal|audit|freight|expense|utility|office|software|marketing|commission|depreciation|power)\b/.test(
      lower,
    )
  ) {
    return {
      reservedKey: "indirect_expenses",
      isParty: false,
      partyType: null,
    };
  }
  if (/^1/.test(code)) {
    return { reservedKey: "current_assets", isParty: false, partyType: null };
  }
  if (/^2/.test(code)) {
    return {
      reservedKey: "current_liabilities",
      isParty: false,
      partyType: null,
    };
  }
  if (/^3/.test(code)) {
    return { reservedKey: "capital_account", isParty: false, partyType: null };
  }
  if (/^4/.test(code)) {
    return { reservedKey: "sales_accounts", isParty: false, partyType: null };
  }
  return { reservedKey: "indirect_expenses", isParty: false, partyType: null };
}

function mapVoucherType(raw: string): VoucherType {
  switch (raw) {
    case "sales":
    case "purchase":
    case "receipt":
    case "payment":
    case "journal":
    case "contra":
    case "credit_note":
    case "debit_note":
    case "delivery_note":
    case "receipt_note":
    case "stock_journal":
      return raw;
    default:
      return "journal";
  }
}

const VOUCHER_PREFIXES: ReadonlyArray<readonly [VoucherType, string]> = [
  ["sales", "INV"],
  ["purchase", "PUR"],
  ["receipt", "RCT"],
  ["payment", "PMT"],
  ["journal", "JRN"],
  ["contra", "CTR"],
  ["credit_note", "CN"],
  ["debit_note", "DN"],
  ["delivery_note", "DEL"],
  ["receipt_note", "GRN"],
  ["stock_journal", "SJ"],
];

export async function seedTrioCompany(
  sqlClient: Sql,
  spec: DemoCompanySpec,
  dataset: DemoCompanyDataset,
): Promise<TrioSeedResult> {
  const db = createDb();
  const companyId = dataset.companyId;
  const nowDate = new Date(`${dataset.fromDate}T09:00:00+05:30`);

  // Clean any prior incomplete or stale demo seed for this exact company only.
  const incomplete = await hasIncompleteDemoSeed(sqlClient, companyId);
  const existingRows = await sqlClient<{ id: string }[]>`
    SELECT id::text FROM company
    WHERE is_demo = true AND (id = ${companyId}::uuid OR handle = ${dataset.slug})
    LIMIT 1
  `;
  if (incomplete || existingRows[0]) {
    await removeDemoCompany(sqlClient, spec);
  }

  return withBusinessDate(dataset.fromDate, async () => {
    const existingUser = await sqlClient<{ id: string }[]>`
      SELECT id FROM "user" WHERE LOWER(email) = LOWER(${spec.ownerEmail}) LIMIT 1
    `;
    const ownerUserId = existingUser[0]?.id ?? spec.ownerUserId;
    if (!existingUser[0]) {
      await db.insert(schema.user).values({
        id: ownerUserId,
        name: `${dataset.tradeName} (Demo Owner)`,
        email: spec.ownerEmail,
        emailVerified: nowDate,
        createdAt: nowDate,
        updatedAt: nowDate,
      });
      await db.insert(schema.authAccount).values({
        id: deterministicUuid("auth_account", spec.ownerEmail),
        userId: ownerUserId,
        accountId: spec.ownerEmail,
        providerId: "credential",
        password: hashDemoPassword(resolveTrioPassword()),
        createdAt: nowDate,
        updatedAt: nowDate,
      });
    }

    await sqlClient`
      INSERT INTO plan (name, display_name)
      VALUES ('starter', 'Starter Plan')
      ON CONFLICT (name) DO NOTHING
    `;

    await db.insert(schema.company).values({
      id: companyId,
      legalName: dataset.legalName,
      tradeName: dataset.tradeName,
      handle: dataset.slug,
      ownerUserId,
      businessType: dataset.key === "services_agency" ? "llp" : "pvt_ltd",
      multiGodownEnabled: dataset.godowns.length > 1,
      gstin: dataset.gstin,
      pan: dataset.gstin.length >= 12 ? dataset.gstin.slice(2, 12) : null,
      stateCode: dataset.stateCode,
      currency: "INR",
      numberFormat: "indian",
      booksBeginDate: dataset.fromDate,
      isDemo: true,
      gstRegistrationType: "regular",
      costProfitCentresEnabled: Boolean(dataset.projectBudgets?.length),
      trackCostCentres: Boolean(dataset.projectBudgets?.length),
      trackProfitCentres: Boolean(dataset.projectBudgets?.length),
      onboardingCompletedAt: nowDate,
      createdAt: nowDate,
      updatedAt: nowDate,
    });

    await db.insert(schema.membership).values({
      companyId,
      userId: ownerUserId,
      role: "owner",
      isActive: true,
      createdAt: nowDate,
      updatedAt: nowDate,
    });

    await seedHsnSacMaster(sqlClient);

    const fiscalYears = inferFiscalYears(dataset.fromDate, dataset.toDate);
    const groupsByKey = new Map<string, string>();
    const accountsByKey = new Map<string, string>();
    const godownsByCode = new Map<string, string>();
    const itemsBySku = new Map<string, string>();
    let defaultUnitId: string | null = null;

    await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
      for (const fyDef of fiscalYears) {
        const [fy] = await tx
          .insert(schema.fiscalYear)
          .values({
            companyId,
            name: fyDef.name,
            startDate: fyDef.startDate,
            endDate: fyDef.endDate,
            isClosed: false,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.fiscalYear.id });

        const fyShort = `${fyDef.startDate.slice(2, 4)}-${fyDef.endDate.slice(2, 4)}`;
        for (const [vType, prefix] of VOUCHER_PREFIXES) {
          await tx
            .insert(schema.numberingSequence)
            .values({
              companyId,
              fiscalYearId: fy!.id,
              voucherType: vType,
              prefix: `${prefix}/${fyShort}/`,
              currentValue: 0,
              padding: 4,
            })
            .onConflictDoNothing();
        }
      }

      await ensureCompanyMasters({ tx, companyId, userId: ownerUserId });

      const gRows = await tx.execute<{
        id: string;
        reserved_key: string | null;
        nature: string;
      }>(sql`
        SELECT id::text, reserved_key, nature
        FROM account_group
        WHERE company_id = ${companyId}::uuid
      `);
      for (const g of gRows) {
        if (g.reserved_key) groupsByKey.set(g.reserved_key, g.id);
      }
      const fallbackGroupId = gRows[0]?.id;
      if (!fallbackGroupId) {
        throw new Error(
          `No default account groups seeded for ${dataset.slug}.`,
        );
      }

      const existingAccRows = await tx.execute<{
        id: string;
        name: string;
        code: string | null;
      }>(sql`
        SELECT id::text, name, code
        FROM account
        WHERE company_id = ${companyId}::uuid
      `);
      for (const a of existingAccRows) {
        accountsByKey.set(a.name.trim().toLowerCase(), a.id);
        if (a.code) accountsByKey.set(a.code.trim().toLowerCase(), a.id);
      }

      // Ensure every unique ledger referenced in dataset vouchers exists
      const uniqueAccounts = new Map<string, { code: string; name: string }>();
      for (const v of dataset.vouchers) {
        for (const line of v.lines) {
          const nameKey = line.accountName.trim().toLowerCase();
          if (!uniqueAccounts.has(nameKey)) {
            uniqueAccounts.set(nameKey, {
              code: line.accountCode.trim(),
              name: line.accountName.trim(),
            });
          }
        }
      }

      for (const acc of uniqueAccounts.values()) {
        const nameKey = acc.name.toLowerCase();
        const codeKey = acc.code.toLowerCase();
        const existingId =
          accountsByKey.get(nameKey) ?? accountsByKey.get(codeKey);
        if (existingId) {
          accountsByKey.set(nameKey, existingId);
          accountsByKey.set(codeKey, existingId);
          continue;
        }
        const cls = classifyAccountGroupKey(acc.code, acc.name);
        const groupId = groupsByKey.get(cls.reservedKey) ?? fallbackGroupId;
        const [inserted] = await tx
          .insert(schema.account)
          .values({
            companyId,
            accountGroupId: groupId,
            name: acc.name,
            code: acc.code || null,
            ledgerKind:
              cls.partyType === "debtor"
                ? "customer"
                : cls.partyType === "creditor"
                  ? "supplier"
                  : "general",
            isParty: cls.isParty,
            partyType: cls.partyType,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.account.id });
        accountsByKey.set(nameKey, inserted!.id);
        if (codeKey) accountsByKey.set(codeKey, inserted!.id);
      }

      // Godowns
      for (const g of dataset.godowns) {
        const existing = await tx.execute<{ id: string }>(sql`
          SELECT id::text FROM godown
          WHERE company_id = ${companyId}::uuid AND LOWER(name) = LOWER(${g.name})
          LIMIT 1
        `);
        if (existing[0]) {
          godownsByCode.set(g.code, existing[0].id);
          continue;
        }
        const [inserted] = await tx
          .insert(schema.godown)
          .values({
            companyId,
            name: g.name,
            isPrimary: godownsByCode.size === 0,
            isActive: true,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.godown.id });
        godownsByCode.set(g.code, inserted!.id);
      }

      // Default unit for stock items
      const unitRows = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM unit
        WHERE company_id = ${companyId}::uuid
        ORDER BY is_simple DESC, created_at ASC
        LIMIT 1
      `);
      defaultUnitId = unitRows[0]?.id ?? null;

      // Unique stock items referenced across vouchers
      const uniqueItems = new Map<
        string,
        { sku: string; name: string; unit: string; rate: string }
      >();
      for (const v of dataset.vouchers) {
        for (const s of v.stockLines ?? []) {
          if (!uniqueItems.has(s.sku)) {
            uniqueItems.set(s.sku, {
              sku: s.sku,
              name: s.itemName,
              unit: s.unit,
              rate: s.rate,
            });
          }
        }
      }
      for (const item of uniqueItems.values()) {
        const [inserted] = await tx
          .insert(schema.stockItem)
          .values({
            companyId,
            name: item.name,
            sku: item.sku,
            itemType: "stock",
            unitId: defaultUnitId,
            baseUnit: item.unit || "Nos",
            standardSellingPrice: item.rate,
            gstRate: "18.00",
            isActive: true,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.stockItem.id });
        itemsBySku.set(item.sku, inserted!.id);
      }

      await recordAuditLogInTx(tx, {
        companyId,
        userId: ownerUserId,
        action: "DEMO_SEED_STARTED",
        entityType: "demo_seed",
        entityId: companyId,
        changes: {
          slug: dataset.slug,
          fromDate: dataset.fromDate,
          toDate: dataset.toDate,
          vouchersCount: dataset.vouchers.length,
        },
      });
    });

    // Post all vouchers through the canonical Voucher Kernel anchored to dataset.toDate
    // so historical 18-month vouchers never trip the future-dated entry guard.
    let vouchersPosted = 0;
    let vouchersDraft = 0;
    const BATCH_SIZE = 20;

    await withBusinessDate(dataset.toDate, async () => {
      for (let i = 0; i < dataset.vouchers.length; i += BATCH_SIZE) {
        const batch = dataset.vouchers.slice(i, i + BATCH_SIZE);
        await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
          for (const v of batch) {
            const kernelLines = v.lines.map((line) => {
              const accountId =
                accountsByKey.get(line.accountName.trim().toLowerCase()) ??
                accountsByKey.get(line.accountCode.trim().toLowerCase());
              if (!accountId) {
                throw new Error(
                  `Missing seeded account "${line.accountName}" (${line.accountCode}) for voucher ${v.voucherNumber}.`,
                );
              }
              return {
                accountId,
                debit: line.debit,
                credit: line.credit,
                narration: line.narration,
                ledgerName: line.accountName,
              };
            });

            const kernelStockLines = (v.stockLines ?? []).map((s) => ({
              stockItemId: itemsBySku.get(s.sku) ?? null,
              stockItemName: s.itemName,
              godownId: godownsByCode.get(s.godownCode) ?? null,
              batchName: s.batchNo || null,
              quantity: s.quantity,
              unitSymbol: s.unit || "Nos",
              rate: s.rate,
              amount: s.amount,
              isDeemedPositive: s.direction === "in",
            }));

            const { voucher } = await createDraftVoucher(tx, {
              companyId,
              userId: ownerUserId,
              voucherType: mapVoucherType(v.voucherType),
              date: v.date,
              narration: v.narration,
              partyName: v.partyName,
              placeOfSupply: v.gst?.placeOfSupplyStateCode ?? null,
              isInvoice: v.isInvoice,
              isReverseCharge: v.gst?.supplyType === "rcm",
              lines: kernelLines,
              stockLines: kernelStockLines,
            });

            if (v.isDraft) {
              vouchersDraft += 1;
            } else {
              await postVoucher(tx, companyId, ownerUserId, voucher.id);
              vouchersPosted += 1;
            }
          }
        });
      }
    });

    const dense = await seedDenseFeatureLayers({
      sqlClient,
      companyId,
      ownerUserId,
      dataset,
      asOfIso: dataset.toDate,
      godownsByCode,
      accountsByKey,
      groupsByKey,
    });

    return {
      companyId,
      companyHandle: dataset.slug,
      companyName: dataset.legalName,
      ownerUserId,
      ownerEmail: spec.ownerEmail,
      godownCount: godownsByCode.size,
      accountCount: accountsByKey.size,
      itemCount: dense.stockItems,
      vouchersPosted,
      vouchersDraft,
      dense,
    };
  });
}
