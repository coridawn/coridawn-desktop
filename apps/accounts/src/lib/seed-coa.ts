import { schema } from "@indisoftpro/db";

export interface SeedCoaContext {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any;
  companyId: string;
}

/**
 * Seeds standard Chart of Accounts (groups + ledgers) for a fresh company in India.
 * Aligns with Schedule III / Indian GAAP accounting standards.
 */
export async function seedDefaultChartOfAccounts({
  tx,
  companyId,
}: SeedCoaContext) {
  // 1. Primary Groups (Asset, Liability, Equity, Income, Expense)
  const primaryGroups = [
    { name: "Current Assets", nature: "asset", code: "1000" },
    { name: "Fixed Assets", nature: "asset", code: "1500" },
    { name: "Current Liabilities", nature: "liability", code: "2000" },
    { name: "Loans (Liability)", nature: "liability", code: "2500" },
    { name: "Capital Account", nature: "equity", code: "3000" },
    { name: "Reserves & Surplus", nature: "equity", code: "3500" },
    { name: "Sales Accounts", nature: "income", code: "4000" },
    { name: "Direct Incomes", nature: "income", code: "4500" },
    { name: "Indirect Incomes", nature: "income", code: "4600" },
    { name: "Purchase Accounts", nature: "expense", code: "5000" },
    { name: "Direct Expenses", nature: "expense", code: "5500" },
    { name: "Indirect Expenses", nature: "expense", code: "5600" },
  ];

  const groupMap = new Map<string, string>();

  for (const g of primaryGroups) {
    const [inserted] = await tx
      .insert(schema.accountGroup)
      .values({
        companyId,
        name: g.name,
        nature: g.nature,
        code: g.code,
      })
      .returning();
    groupMap.set(g.name, inserted.id);
  }

  // 2. Subgroups
  const subGroups = [
    {
      name: "Bank Accounts",
      nature: "asset",
      parent: "Current Assets",
      code: "1010",
    },
    {
      name: "Cash-in-Hand",
      nature: "asset",
      parent: "Current Assets",
      code: "1020",
    },
    {
      name: "Sundry Debtors",
      nature: "asset",
      parent: "Current Assets",
      code: "1030",
    },
    {
      name: "Duties & Taxes",
      nature: "liability",
      parent: "Current Liabilities",
      code: "2010",
    },
    {
      name: "Sundry Creditors",
      nature: "liability",
      parent: "Current Liabilities",
      code: "2020",
    },
  ];

  for (const sg of subGroups) {
    const parentId = groupMap.get(sg.parent);
    const [inserted] = await tx
      .insert(schema.accountGroup)
      .values({
        companyId,
        name: sg.name,
        nature: sg.nature,
        parentId: parentId || null,
        code: sg.code,
      })
      .returning();
    groupMap.set(sg.name, inserted.id);
  }

  // 3. Essential default accounts / ledgers
  const defaultAccounts = [
    {
      name: "Cash",
      group: "Cash-in-Hand",
      isSystem: true,
      opType: "Dr",
      code: "CASH01",
    },
    {
      name: "Profit & Loss A/c",
      group: "Reserves & Surplus",
      isSystem: true,
      opType: "Cr",
      code: "PL01",
    },
    {
      name: "Sales Account",
      group: "Sales Accounts",
      isSystem: true,
      opType: "Cr",
      code: "SALE01",
    },
    {
      name: "Purchase Account",
      group: "Purchase Accounts",
      isSystem: true,
      opType: "Dr",
      code: "PUR01",
    },
    {
      name: "Input CGST",
      group: "Duties & Taxes",
      isSystem: true,
      opType: "Dr",
      code: "CGST_IN",
    },
    {
      name: "Output CGST",
      group: "Duties & Taxes",
      isSystem: true,
      opType: "Cr",
      code: "CGST_OUT",
    },
    {
      name: "Input SGST",
      group: "Duties & Taxes",
      isSystem: true,
      opType: "Dr",
      code: "SGST_IN",
    },
    {
      name: "Output SGST",
      group: "Duties & Taxes",
      isSystem: true,
      opType: "Cr",
      code: "SGST_OUT",
    },
    {
      name: "Input IGST",
      group: "Duties & Taxes",
      isSystem: true,
      opType: "Dr",
      code: "IGST_IN",
    },
    {
      name: "Output IGST",
      group: "Duties & Taxes",
      isSystem: true,
      opType: "Cr",
      code: "IGST_OUT",
    },
  ];

  for (const acc of defaultAccounts) {
    const groupId = groupMap.get(acc.group);
    if (!groupId) continue;

    const [insertedAcc] = await tx
      .insert(schema.account)
      .values({
        companyId,
        accountGroupId: groupId,
        name: acc.name,
        code: acc.code,
        isSystem: acc.isSystem,
        openingBalance: "0.00",
        openingBalanceType: acc.opType,
      })
      .returning();

    // Initialise accountBalance record
    await tx.insert(schema.accountBalance).values({
      companyId,
      accountId: insertedAcc.id,
      debitTotal: "0.00",
      creditTotal: "0.00",
      netBalance: "0.00",
      netBalanceType: acc.opType,
    });
  }

  // 4. Default numbering sequences
  const voucherTypes = [
    "sales",
    "purchase",
    "receipt",
    "payment",
    "journal",
    "contra",
    "credit_note",
    "debit_note",
  ];
  for (const vt of voucherTypes) {
    await tx.insert(schema.numberingSequence).values({
      companyId,
      voucherType: vt,
      prefix: vt.slice(0, 3).toUpperCase() + "/",
      currentValue: 0,
      padding: 4,
    });
  }
}
