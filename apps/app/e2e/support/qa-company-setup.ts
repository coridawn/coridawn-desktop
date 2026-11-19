import { createDb, ensureCompanyMasters, schema } from "@indisoftpro/db";
import { eq } from "drizzle-orm";
import type { BrowserContext } from "@playwright/test";
import { createCompany, signInAs } from "./qa-session";

export interface QaCompanyFixture {
  companyId: string;
  legalName: string;
  gstin: string;
  stateCode: string;
  customers: {
    mhB2b: { id: string; name: string; gstin: string };
    kaB2b: { id: string; name: string; gstin: string };
    walkIn: { id: string; name: string };
  };
  items: {
    pumps: {
      id: string;
      name: string;
      hsn: string;
      rate: string;
      taxRate: string;
    };
    bearing: {
      id: string;
      name: string;
      hsn: string;
      rate: string;
      taxRate: string;
    };
    maintenance: {
      id: string;
      name: string;
      sac: string;
      rate: string;
      taxRate: string;
    };
    consulting: {
      id: string;
      name: string;
      sac: string;
      rate: string;
      taxRate: string;
    };
    grainSeeds: {
      id: string;
      name: string;
      hsn: string;
      rate: string;
      taxRate: string;
    };
    hindiPumps: {
      id: string;
      name: string;
      hsn: string;
      rate: string;
      taxRate: string;
    };
  };
}

export async function setupQaCompany(
  context: BrowserContext,
): Promise<QaCompanyFixture> {
  const session = await signInAs(context, {
    role: "owner",
    name: "Auditor QA",
  });
  const compRes = await createCompany(context.request, {
    legalName: "Hindustan Engineering Works Pvt Ltd",
    gstin: "27AAPFU0939F1ZV",
    state: "27",
    businessType: "pvt_ltd",
  });
  const companyId = compRes.companyId;

  // Add cookies for app domain
  const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
  const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
  const cookies = await context.cookies(accountsUrl);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await context.addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: appUrl,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }

  // Ensure masters are provisioned
  await ensureCompanyMasters(companyId, { userId: session.userId });

  const db = createDb();

  // Update company profile with full bank, UPI, address, signature
  await db
    .update(schema.company)
    .set({
      tradeName: "Hindustan Engineering",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "27",
      address: "Plot 42, MIDC Industrial Area, Andheri East",
      city: "Mumbai",
      pincode: "400093",
      email: "contact@hindustan-eng.com",
      phone: "+91 98200 12345",
      bankName: "State Bank of India",
      bankAccountHolder: "Hindustan Engineering Works Pvt Ltd",
      bankAccountNumber: "38920192831",
      bankIfsc: "SBIN0001234",
      bankBranch: "Andheri East",
      upiId: "hindustaneng@sbi",
      signatoryName: "Rajesh Sharma",
      signatoryImageUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      defaultTerms:
        "1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged for delayed payment.",
      defaultNotes: "Thank you for your business.",
      defaultDocumentStyle: {
        template: "classic",
        accentColor: "indigo",
        density: "comfortable",
      },
    })
    .where(eq(schema.company.id, companyId));

  // Find sales and debtors groups/ledgers
  const debtorsGroup = await db.query.accountGroup.findFirst({
    where: (ag, { and, eq, or }) =>
      and(
        eq(ag.companyId, companyId),
        or(eq(ag.reservedKey, "sundry_debtors"), eq(ag.name, "Sundry Debtors")),
      ),
  });
  if (!debtorsGroup?.id) {
    throw new Error("Failed to find sundry debtors group for QA company");
  }
  const salesAccount = await db.query.account.findFirst({
    where: (a, { and, eq }) =>
      and(eq(a.companyId, companyId), eq(a.name, "Sales")),
  });

  // Create Customers in Account table
  // Customer 1: Maharashtra B2B with GSTIN
  const [mhAccount] = await db
    .insert(schema.account)
    .values({
      companyId,
      name: "Apex Logistics Pvt Ltd",
      accountGroupId: debtorsGroup.id,
      isParty: true,
      partyType: "debtor",
      gstin: "27AABCU9603R1ZN",
      stateCode: "27",
      address: "Gala 12, Logistics Park, Bhiwandi, Thane 421302",
      phone: "+91 98210 54321",
    })
    .returning();

  // Customer 2: Karnataka B2B with GSTIN
  const [kaAccount] = await db
    .insert(schema.account)
    .values({
      companyId,
      name: "Bangalore Tech Instruments",
      accountGroupId: debtorsGroup.id,
      isParty: true,
      partyType: "debtor",
      gstin: "29AABCU9603R1ZJ",
      stateCode: "29",
      address: "88 Industrial Layout, Peenya, Bengaluru 560058",
      phone: "+91 98450 67890",
    })
    .returning();

  // Customer 3: Walk-in / Cash
  const [walkInAccount] = await db
    .insert(schema.account)
    .values({
      companyId,
      name: "Walk-in Customer",
      accountGroupId: debtorsGroup.id,
      isParty: true,
      partyType: "debtor",
      stateCode: "27",
    })
    .returning();

  // Seed 5 items: 2 goods with stock, 2 services, 1 nil-rated + 1 Hindi named
  const [pumps] = await db
    .insert(schema.stockItem)
    .values({
      companyId,
      name: "Industrial Pumps Model X",
      hsnSac: "8413",
      gstRate: "18.00",
      itemType: "stock",
      taxability: "taxable",
      standardSellingPrice: "4500.00",
      openingQuantity: "100.0000",
      incomeAccountId: salesAccount?.id,
    })
    .returning();

  const [bearing] = await db
    .insert(schema.stockItem)
    .values({
      companyId,
      name: "Ball Bearing 6205",
      hsnSac: "8482",
      gstRate: "18.00",
      itemType: "stock",
      taxability: "taxable",
      standardSellingPrice: "250.00",
      openingQuantity: "500.0000",
      incomeAccountId: salesAccount?.id,
    })
    .returning();

  const [maintenance] = await db
    .insert(schema.stockItem)
    .values({
      companyId,
      name: "Equipment Maintenance Service",
      hsnSac: "9987",
      gstRate: "18.00",
      itemType: "service",
      taxability: "taxable",
      standardSellingPrice: "3000.00",
      openingQuantity: "0.0000",
      incomeAccountId: salesAccount?.id,
    })
    .returning();

  const [consulting] = await db
    .insert(schema.stockItem)
    .values({
      companyId,
      name: "Software Consulting",
      hsnSac: "9983",
      gstRate: "18.00",
      itemType: "service",
      taxability: "taxable",
      standardSellingPrice: "15000.00",
      openingQuantity: "0.0000",
      incomeAccountId: salesAccount?.id,
    })
    .returning();

  const [grainSeeds] = await db
    .insert(schema.stockItem)
    .values({
      companyId,
      name: "Organic Grain Seeds",
      hsnSac: "1001",
      gstRate: "0.00",
      itemType: "stock",
      taxability: "nil_rated",
      isNilRated: true,
      standardSellingPrice: "500.00",
      openingQuantity: "200.0000",
      incomeAccountId: salesAccount?.id,
    })
    .returning();

  const [hindiPumps] = await db
    .insert(schema.stockItem)
    .values({
      companyId,
      name: "औद्योगिक पंप",
      hsnSac: "8413",
      gstRate: "18.00",
      itemType: "stock",
      taxability: "taxable",
      standardSellingPrice: "4500.00",
      openingQuantity: "50.0000",
      incomeAccountId: salesAccount?.id,
    })
    .returning();

  if (
    !mhAccount ||
    !kaAccount ||
    !walkInAccount ||
    !pumps ||
    !bearing ||
    !maintenance ||
    !consulting ||
    !grainSeeds ||
    !hindiPumps
  ) {
    throw new Error("Failed to insert required QA company records");
  }

  return {
    companyId,
    legalName: "Hindustan Engineering Works Pvt Ltd",
    gstin: "27AAPFU0939F1ZV",
    stateCode: "27",
    customers: {
      mhB2b: {
        id: mhAccount.id,
        name: mhAccount.name,
        gstin: "27AABCU9603R1ZN",
      },
      kaB2b: {
        id: kaAccount.id,
        name: kaAccount.name,
        gstin: "29AABCU9603R1ZJ",
      },
      walkIn: { id: walkInAccount.id, name: walkInAccount.name },
    },
    items: {
      pumps: {
        id: pumps.id,
        name: pumps.name,
        hsn: "8413",
        rate: "4500.00",
        taxRate: "18.00",
      },
      bearing: {
        id: bearing.id,
        name: bearing.name,
        hsn: "8482",
        rate: "250.00",
        taxRate: "18.00",
      },
      maintenance: {
        id: maintenance.id,
        name: maintenance.name,
        sac: "9987",
        rate: "3000.00",
        taxRate: "18.00",
      },
      consulting: {
        id: consulting.id,
        name: consulting.name,
        sac: "9983",
        rate: "15000.00",
        taxRate: "18.00",
      },
      grainSeeds: {
        id: grainSeeds.id,
        name: grainSeeds.name,
        hsn: "1001",
        rate: "500.00",
        taxRate: "0.00",
      },
      hindiPumps: {
        id: hindiPumps.id,
        name: hindiPumps.name,
        hsn: "8413",
        rate: "4500.00",
        taxRate: "18.00",
      },
    },
  };
}

export async function teardownQaCompany(companyId: string): Promise<void> {
  if (!companyId) return;
  const db = createDb();
  await db.delete(schema.company).where(eq(schema.company.id, companyId));
}
