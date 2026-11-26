import { describe, it, expect, beforeAll } from "vitest";
import Decimal from "decimal.js";
import { createSql, ensureCompanyMasters } from "@indisoftpro/db";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS, type FlowLine } from "../transactions/flows";
import type { ReportScope } from "@indisoftpro/contracts";

const client = createSql();
const service = createTransactionService();
const stamp = Date.now().toString(36);
const userId = `usr_phase_d_${stamp}`;
const period = { from: "2026-04-01", to: "2027-03-31" };

let companyId: string;
let scope: ReportScope;
let customerIntraId: string;
let customerInterId: string;
let salesLedgerId: string;
let taxRate0Id: string;
let taxRate5Id: string;
let taxRate12Id: string;
let taxRate18Id: string;
let pumpItemId: string;

beforeAll(async () => {
  // 1. Create company in Maharashtra (state_code: 27)
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, state_code, created_at, updated_at)
    VALUES (${`Phase D Tax Corp ${stamp}`}, ${userId}, '2026-04-01', '27', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };

  // 2. Ensure company masters
  await ensureCompanyMasters(companyId, { userId });

  // 3. Create Intra-state customer (Maharashtra 27)
  const intraCustomer = await service.createParty(scope, {
    name: "Apex Logistics India",
    gstin: "27AAPCA1234F1ZV",
    partyType: "debtor",
    stateCode: "27",
  });
  customerIntraId = intraCustomer.id;

  // 4. Create Inter-state customer (Karnataka 29)
  const interCustomer = await service.createParty(scope, {
    name: "Bangalore Tech Logistics",
    gstin: "29BBBCB5678G2ZA",
    partyType: "debtor",
    stateCode: "29",
  });
  customerInterId = interCustomer.id;

  // 5. Fetch sales ledger
  const ledgers = await client<{ id: string; name: string }[]>`
    SELECT a.id, a.name FROM account a
    JOIN account_group g ON g.id = a.account_group_id
    WHERE a.company_id = ${companyId}::uuid
      AND (g.reserved_key = 'sales_accounts' OR lower(a.name) IN ('sales', 'sales account'))
    ORDER BY
      CASE
        WHEN a.name = 'Sales Account' THEN 0
        WHEN lower(a.name) = 'sales' THEN 1
        ELSE 2
      END,
      a.name ASC
  `;
  salesLedgerId = ledgers[0]!.id;

  // 6. Fetch tax rates
  const taxRates = await client<{ id: string; rate: string }[]>`
    SELECT id, rate::text FROM tax_rate
    WHERE company_id = ${companyId}::uuid
    ORDER BY rate ASC
  `;
  taxRate0Id = taxRates.find((t) => Number(t.rate) === 0)!.id;
  taxRate5Id = taxRates.find((t) => Number(t.rate) === 5)!.id;
  taxRate12Id = taxRates.find((t) => Number(t.rate) === 12)!.id;
  taxRate18Id = taxRates.find((t) => Number(t.rate) === 18)!.id;

  // 7. Create stock item
  const itemRows = (await client`
    INSERT INTO stock_item (
      company_id, name, item_type, base_unit, standard_selling_price, gst_rate, hsn_sac, is_active
    ) VALUES (
      ${companyId}::uuid, 'Industrial Pump 5HP', 'stock', 'Nos', 4500.00, 18.00, '8413', true
    ) RETURNING id`) as { id: string }[];
  pumpItemId = itemRows[0]!.id;
});

describe("Phase D: Golden Tax Engine & Totals & Journal (To the Paisa)", () => {
  it("Golden Case 1: 10 x ₹4,500, 18%, intra-state -> taxable 45,000.00; CGST 4,050.00; SGST 4,050.00; total 53,100.00", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const itemLine: FlowLine = {
      key: "line-golden-1",
      accountId: salesLedgerId,
      description: "Industrial Pump 5HP",
      quantity: "10",
      rate: "4500.00",
      discount: "0.00",
      stockItemId: pumpItemId,
      taxRateId: taxRate18Id,
    };

    const submission = {
      flow: saleFlow,
      partyAccountId: customerIntraId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-10",
      narration: "Golden tax intra-state sale test",
      reference: `INV-G1-${stamp}`,
      dueDate: "2026-06-09",
      creditPeriodDays: 30,
      taxInclusive: false,
      items: [itemLine],
      journal: [],
      amount: "53100.00",
      allocations: [],
      stock: [
        {
          stockItemId: pumpItemId,
          stockItemName: "Industrial Pump 5HP",
          godownId: null,
          godownName: null,
          quantity: "10",
          unitSymbol: "Nos",
          rate: "4500.00",
          amount: "45000.00",
          direction: "out" as const,
        },
      ],
    };

    const preview = await service.previewFlow(scope, submission);

    // Exact statutory assertions
    expect(preview.tax.taxableValue).toBe("45000.00");
    expect(preview.tax.cgst).toBe("4050.00");
    expect(preview.tax.sgst).toBe("4050.00");
    expect(preview.tax.igst).toBe("0.00");
    expect(preview.tax.cess).toBe("0.00");
    expect(preview.total).toBe("53100.00");

    // Post and check journal Dr = Cr
    const posted = await service.postFlow(scope, submission);
    expect(posted.total).toBe("53100.00");

    // Verify journal postings in DB
    const voucherLines = await client<
      {
        account_id: string;
        ledger_name: string;
        debit: string;
        credit: string;
      }[]
    >`
      SELECT vl.account_id, a.name AS ledger_name, vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
      ORDER BY vl.id ASC
    `;

    expect(voucherLines.length).toBe(4);
    // 1. Sales Account Cr 45,000.00
    const salesLine = voucherLines.find((l) =>
      l.ledger_name.toLowerCase().includes("sales"),
    );
    expect(salesLine).toBeDefined();
    expect(Number(salesLine!.credit)).toBe(45000.0);

    // 2. Output CGST Cr 4,050.00
    const cgstLine = voucherLines.find((l) => l.ledger_name === "Output CGST");
    expect(cgstLine).toBeDefined();
    expect(Number(cgstLine!.credit)).toBe(4050.0);

    // 3. Output SGST Cr 4,050.00
    const sgstLine = voucherLines.find((l) => l.ledger_name === "Output SGST");
    expect(sgstLine).toBeDefined();
    expect(Number(sgstLine!.credit)).toBe(4050.0);

    // 4. Customer Dr 53,100.00 with real customer name
    const partyLine = voucherLines.find(
      (l) => l.account_id === customerIntraId,
    );
    expect(partyLine).toBeDefined();
    expect(partyLine!.ledger_name).toBe("Apex Logistics India");
    expect(Number(partyLine!.debit)).toBe(53100.0);

    // Dr = Cr strictly
    const sumDr = voucherLines.reduce(
      (acc, l) => acc.plus(l.debit),
      new Decimal(0),
    );
    const sumCr = voucherLines.reduce(
      (acc, l) => acc.plus(l.credit),
      new Decimal(0),
    );
    expect(sumDr.toFixed(2)).toBe("53100.00");
    expect(sumCr.toFixed(2)).toBe("53100.00");
  });

  it("Golden Case 2: 10 x ₹4,500, 18%, inter-state -> taxable 45,000.00; IGST 8,100.00; total 53,100.00", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const itemLine: FlowLine = {
      key: "line-golden-2",
      accountId: salesLedgerId,
      description: "Industrial Pump 5HP",
      quantity: "10",
      rate: "4500.00",
      discount: "0.00",
      stockItemId: pumpItemId,
      taxRateId: taxRate18Id,
    };

    const submission = {
      flow: saleFlow,
      partyAccountId: customerInterId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-11",
      narration: "Golden tax inter-state sale test",
      reference: `INV-G2-${stamp}`,
      dueDate: "2026-06-10",
      creditPeriodDays: 30,
      taxInclusive: false,
      items: [itemLine],
      journal: [],
      amount: "53100.00",
      allocations: [],
      stock: [
        {
          stockItemId: pumpItemId,
          stockItemName: "Industrial Pump 5HP",
          godownId: null,
          godownName: null,
          quantity: "10",
          unitSymbol: "Nos",
          rate: "4500.00",
          amount: "45000.00",
          direction: "out" as const,
        },
      ],
    };

    const preview = await service.previewFlow(scope, submission);

    // Exact statutory assertions
    expect(preview.tax.taxableValue).toBe("45000.00");
    expect(preview.tax.cgst).toBe("0.00");
    expect(preview.tax.sgst).toBe("0.00");
    expect(preview.tax.igst).toBe("8100.00");
    expect(preview.total).toBe("53100.00");

    const posted = await service.postFlow(scope, submission);
    expect(posted.total).toBe("53100.00");

    const voucherLines = await client<
      {
        account_id: string;
        ledger_name: string;
        debit: string;
        credit: string;
      }[]
    >`
      SELECT vl.account_id, a.name AS ledger_name, vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
      ORDER BY vl.id ASC
    `;

    expect(voucherLines.length).toBe(3);
    const igstLine = voucherLines.find((l) => l.ledger_name === "Output IGST");
    expect(igstLine).toBeDefined();
    expect(Number(igstLine!.credit)).toBe(8100.0);

    const partyLine = voucherLines.find(
      (l) => l.account_id === customerInterId,
    );
    expect(partyLine!.ledger_name).toBe("Bangalore Tech Logistics");
    expect(Number(partyLine!.debit)).toBe(53100.0);

    const sumDr = voucherLines.reduce(
      (acc, l) => acc.plus(l.debit),
      new Decimal(0),
    );
    const sumCr = voucherLines.reduce(
      (acc, l) => acc.plus(l.credit),
      new Decimal(0),
    );
    expect(sumDr.toFixed(2)).toBe("53100.00");
    expect(sumCr.toFixed(2)).toBe("53100.00");
  });

  it("Golden Case 3: Tax-inclusive ₹53,100 at 18% -> taxable 45,000.00, total 53,100.00", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const itemLine: FlowLine = {
      key: "line-golden-3",
      accountId: salesLedgerId,
      description: "Industrial Pump 5HP (Tax Inclusive)",
      quantity: "1",
      rate: "53100.00",
      discount: "0.00",
      stockItemId: pumpItemId,
      taxRateId: taxRate18Id,
    };

    const submission = {
      flow: saleFlow,
      partyAccountId: customerIntraId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-12",
      narration: "Golden tax tax-inclusive test",
      reference: `INV-G3-${stamp}`,
      dueDate: "2026-06-11",
      creditPeriodDays: 30,
      taxInclusive: true,
      items: [itemLine],
      journal: [],
      amount: "53100.00",
      allocations: [],
      stock: [
        {
          stockItemId: pumpItemId,
          stockItemName: "Industrial Pump 5HP",
          godownId: null,
          godownName: null,
          quantity: "1",
          unitSymbol: "Nos",
          rate: "45000.00",
          amount: "45000.00",
          direction: "out" as const,
        },
      ],
    };

    const preview = await service.previewFlow(scope, submission);

    // Tax-inclusive 53100 / 1.18 = 45000.00
    expect(preview.tax.taxableValue).toBe("45000.00");
    expect(preview.tax.cgst).toBe("4050.00");
    expect(preview.tax.sgst).toBe("4050.00");
    expect(preview.total).toBe("53100.00");

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<{ debit: string; credit: string }[]>`
      SELECT debit::text, credit::text
      FROM voucher_line
      WHERE voucher_id = ${posted.voucherId}::uuid
    `;

    const sumDr = voucherLines.reduce(
      (acc, l) => acc.plus(l.debit),
      new Decimal(0),
    );
    const sumCr = voucherLines.reduce(
      (acc, l) => acc.plus(l.credit),
      new Decimal(0),
    );
    expect(sumDr.toFixed(2)).toBe("53100.00");
    expect(sumCr.toFixed(2)).toBe("53100.00");
  });

  it("Golden Case 4: Mixed 5%/12%/18% lines with ₹110 document discount & round-off", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const lines: FlowLine[] = [
      {
        key: "line-mix-1",
        accountId: salesLedgerId,
        description: "Small Accessory (5%)",
        quantity: "1",
        rate: "1000.00",
        discount: "0.00",
        stockItemId: pumpItemId,
        taxRateId: taxRate5Id,
      },
      {
        key: "line-mix-2",
        accountId: salesLedgerId,
        description: "Standard Valve (12%)",
        quantity: "1",
        rate: "2000.00",
        discount: "0.00",
        stockItemId: pumpItemId,
        taxRateId: taxRate12Id,
      },
      {
        key: "line-mix-3",
        accountId: salesLedgerId,
        description: "Industrial Motor (18%)",
        quantity: "1",
        rate: "3000.00",
        discount: "0.00",
        stockItemId: pumpItemId,
        taxRateId: taxRate18Id,
      },
    ];

    const submission = {
      flow: saleFlow,
      partyAccountId: customerIntraId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-13",
      narration: "Mixed rates with document discount test",
      reference: `INV-G4-${stamp}`,
      dueDate: "2026-06-12",
      creditPeriodDays: 30,
      taxInclusive: false,
      documentDiscount: "110.00",
      roundOff: "1.00",
      items: lines,
      journal: [],
      amount: "6676.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);

    // Total gross = 6000.00. Document discount = 110.00 -> Net taxable = 5890.00
    expect(preview.tax.taxableValue).toBe("5890.00");
    expect(Number(preview.tax.cgst)).toBeGreaterThan(0);
    expect(Number(preview.tax.sgst)).toBeGreaterThan(0);
    expect(preview.tax.cgst).toBe(preview.tax.sgst);

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<
      {
        account_id: string;
        ledger_name: string;
        debit: string;
        credit: string;
      }[]
    >`
      SELECT vl.account_id, a.name AS ledger_name, vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
    `;

    // Strictly assert journal balance Dr = Cr
    const sumDr = voucherLines.reduce(
      (acc, l) => acc.plus(l.debit),
      new Decimal(0),
    );
    const sumCr = voucherLines.reduce(
      (acc, l) => acc.plus(l.credit),
      new Decimal(0),
    );
    expect(sumDr.toFixed(2)).toBe(sumCr.toFixed(2));
  });

  it("Golden Case 5: Nil-rated (0%) lines produce zero tax and balanced journal", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const itemLine: FlowLine = {
      key: "line-nil-1",
      accountId: salesLedgerId,
      description: "Exempt Agricultural Produce",
      quantity: "5",
      rate: "1000.00",
      discount: "0.00",
      stockItemId: pumpItemId,
      taxRateId: taxRate0Id,
    };

    const submission = {
      flow: saleFlow,
      partyAccountId: customerIntraId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-14",
      narration: "Nil rated sale test",
      reference: `INV-G5-${stamp}`,
      dueDate: "2026-06-13",
      creditPeriodDays: 30,
      taxInclusive: false,
      items: [itemLine],
      journal: [],
      amount: "5000.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    expect(preview.tax.taxableValue).toBe("5000.00");
    expect(preview.tax.cgst).toBe("0.00");
    expect(preview.tax.sgst).toBe("0.00");
    expect(preview.tax.igst).toBe("0.00");
    expect(preview.total).toBe("5000.00");

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<{ debit: string; credit: string }[]>`
      SELECT debit::text, credit::text
      FROM voucher_line
      WHERE voucher_id = ${posted.voucherId}::uuid
    `;

    const sumDr = voucherLines.reduce(
      (acc, l) => acc.plus(l.debit),
      new Decimal(0),
    );
    const sumCr = voucherLines.reduce(
      (acc, l) => acc.plus(l.credit),
      new Decimal(0),
    );
    expect(sumDr.toFixed(2)).toBe("5000.00");
    expect(sumCr.toFixed(2)).toBe("5000.00");
  });

  it("Golden Case 6: B2C walk-in customer defaults to intra-state and friendly ledger name", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const itemLine: FlowLine = {
      key: "line-walkin-1",
      accountId: salesLedgerId,
      description: "Industrial Pump 5HP",
      quantity: "1",
      rate: "4500.00",
      discount: "0.00",
      stockItemId: pumpItemId,
      taxRateId: taxRate18Id,
    };

    // Use partyAccountId: "walk-in"
    const submission = {
      flow: saleFlow,
      partyAccountId: "walk-in",
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-15",
      narration: "B2C walk-in customer sale",
      reference: `INV-G6-${stamp}`,
      dueDate: null,
      creditPeriodDays: 0,
      taxInclusive: false,
      items: [itemLine],
      journal: [],
      amount: "53100.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    // Unregistered walk-in defaults to intra-state supplier state (27)
    expect(preview.tax.taxableValue).toBe("4500.00");
    expect(preview.tax.cgst).toBe("405.00");
    expect(preview.tax.sgst).toBe("405.00");
    expect(preview.tax.igst).toBe("0.00");
    expect(preview.total).toBe("5310.00");
  });

  it("Golden Case 7: ₹49 × 1 @ 18% intra-state -> CGST 4.41, SGST 4.41, Round Off +0.18, total 58.00", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const submission = {
      flow: saleFlow,
      partyAccountId: customerIntraId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-16",
      narration: "Golden ₹49 round-off check",
      reference: `INV-G7-${stamp}`,
      dueDate: "2026-06-15",
      creditPeriodDays: 30,
      taxInclusive: false,
      roundOff: "1",
      items: [
        {
          key: "line-49-1",
          accountId: salesLedgerId,
          description: "Connector Plug",
          quantity: "1",
          rate: "49.00",
          discount: "0.00",
          stockItemId: pumpItemId,
          taxRateId: taxRate18Id,
        },
      ],
      journal: [],
      amount: "58.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    expect(preview.tax.taxableValue).toBe("49.00");
    expect(preview.tax.cgst).toBe("4.41");
    expect(preview.tax.sgst).toBe("4.41");
    expect(preview.tax.igst).toBe("0.00");
    expect(preview.tax.roundOff).toBe("0.18");
    expect(preview.total).toBe("58.00");

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<
      {
        ledger_name: string;
        debit: string;
        credit: string;
      }[]
    >`
      SELECT a.name AS ledger_name, vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
    `;

    expect(
      voucherLines.find((l) => l.ledger_name === "Sales Account")?.credit,
    ).toBe("49.00");
    expect(
      voucherLines.find((l) => l.ledger_name === "Output CGST")?.credit,
    ).toBe("4.41");
    expect(
      voucherLines.find((l) => l.ledger_name === "Output SGST")?.credit,
    ).toBe("4.41");
    expect(
      voucherLines.find((l) => l.ledger_name === "Round Off")?.credit,
    ).toBe("0.18");
    expect(
      voucherLines.find((l) => l.ledger_name === "Apex Logistics India")?.debit,
    ).toBe("58.00");
  });

  it("Golden Case 8: Mixed 3×1000@5%, 2×2500@12%, 1×10000@18% -> taxable 18,000, CGST 1,275, SGST 1,275, total 20,550", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const submission = {
      flow: saleFlow,
      partyAccountId: customerIntraId,
      cashAccountId: salesLedgerId,
      toAccountId: salesLedgerId,
      date: "2026-05-17",
      narration: "Golden mixed rates exact",
      reference: `INV-G8-${stamp}`,
      dueDate: "2026-06-16",
      creditPeriodDays: 30,
      taxInclusive: false,
      roundOff: "none",
      items: [
        {
          key: "l-5",
          accountId: salesLedgerId,
          description: "Item 5%",
          quantity: "3",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: pumpItemId,
          taxRateId: taxRate5Id,
        },
        {
          key: "l-12",
          accountId: salesLedgerId,
          description: "Item 12%",
          quantity: "2",
          rate: "2500.00",
          discount: "0.00",
          stockItemId: pumpItemId,
          taxRateId: taxRate12Id,
        },
        {
          key: "l-18",
          accountId: salesLedgerId,
          description: "Item 18%",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          stockItemId: pumpItemId,
          taxRateId: taxRate18Id,
        },
      ],
      journal: [],
      amount: "20550.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    expect(preview.tax.taxableValue).toBe("18000.00");
    expect(preview.tax.cgst).toBe("1275.00");
    expect(preview.tax.sgst).toBe("1275.00");
    expect(preview.tax.igst).toBe("0.00");
    expect(preview.total).toBe("20550.00");
  });
});
