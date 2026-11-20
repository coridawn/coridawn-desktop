import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createSql, ensureCompanyMasters } from "@indisoftpro/db";
import { createTransactionService } from "../transactions";
import { emptyLine, ENTRY_FLOWS, type FlowLine } from "../transactions/flows";
import type { ReportScope } from "@indisoftpro/contracts";

const client = createSql();
const service = createTransactionService();
// Keep transient DB fixture names unique across concurrent test runs.
const stamp = Date.now().toString(36);
const userId = `usr_phase_c_${stamp}`;
const period = { from: "2026-04-01", to: "2027-03-31" };

let companyId: string;
let scope: ReportScope;
let customerAccountId: string;
let supplierAccountId: string;
let salesLedgerId: string;
let purchaseLedgerId: string;
let taxRate18Id: string;
let industrialPumpId: string;
let maintenanceServiceId: string;

beforeAll(async () => {
  // 1. Create company
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, state_code, created_at, updated_at)
    VALUES (${`Phase C Industrial Corp ${stamp}`}, ${userId}, '2026-04-01', '27', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };

  // 2. Provision standard masters
  await ensureCompanyMasters(companyId, { userId });

  // 3. Create customer and supplier
  const customer = await service.createParty(scope, {
    name: "Apex Logistics India",
    gstin: "27AAPCA1234F1ZV",
    partyType: "debtor",
    stateCode: "27",
  });
  customerAccountId = customer.id;

  const supplier = await service.createParty(scope, {
    name: "Kirloskar Brothers Ltd",
    gstin: "27AAACK0123L1ZT",
    partyType: "creditor",
    stateCode: "27",
  });
  supplierAccountId = supplier.id;

  // 4. Fetch ledgers and tax rate
  const ledgers = await client<{ id: string; name: string }[]>`
    SELECT a.id, a.name FROM account a
    JOIN account_group g ON g.id = a.account_group_id
    WHERE a.company_id = ${companyId}::uuid
      AND (g.reserved_key IN ('sales_accounts', 'purchase_accounts') OR lower(a.name) IN ('sales', 'purchase', 'sales account', 'purchase account'))
  `;
  const salesAccount = ledgers.find((l) =>
    l.name.toLowerCase().includes("sales"),
  );
  const purchaseAccount = ledgers.find((l) =>
    l.name.toLowerCase().includes("purchase"),
  );
  if (!salesAccount || !purchaseAccount) {
    throw new Error(
      `Could not find sales/purchase accounts in ${JSON.stringify(ledgers)}`,
    );
  }
  salesLedgerId = salesAccount.id;
  purchaseLedgerId = purchaseAccount.id;

  const rates = await client<{ id: string; rate: string }[]>`
    SELECT id, rate::text FROM tax_rate
    WHERE company_id = ${companyId}::uuid AND rate = 18.00
    LIMIT 1
  `;
  taxRate18Id = rates[0]!.id;

  // 5. Create Goods item: "Industrial Pump" with 50 opening stock
  const pump = (await client`
    INSERT INTO stock_item (
      company_id, name, item_type, base_unit, standard_selling_price, standard_cost,
      gst_rate, hsn_sac, opening_quantity, income_account_id, expense_account_id, status, is_active
    ) VALUES (
      ${companyId}::uuid, 'Industrial Pump', 'stock', 'Nos', 4500.00, 3200.00,
      18.00, '841370', 50.0000, ${salesLedgerId}::uuid, ${purchaseLedgerId}::uuid, 'active', true
    ) RETURNING id`) as { id: string }[];
  industrialPumpId = pump[0]!.id;

  // Record opening movement so stock level reflects 50 Nos
  await client`
    INSERT INTO stock_movement (
      company_id, stock_item_id, direction, kind, quantity, rate, value, occurred_on, idempotency_key
    ) VALUES (
      ${companyId}::uuid, ${industrialPumpId}::uuid, 'in', 'opening', 50.0000, 3200.00, 160000.00, '2026-04-01', ${`open:${industrialPumpId}`}
    )
  `;

  // 6. Create Service item: "Annual Maintenance Contract" (no stock)
  const serviceItem = (await client`
    INSERT INTO stock_item (
      company_id, name, item_type, base_unit, standard_selling_price, standard_cost,
      gst_rate, hsn_sac, opening_quantity, income_account_id, expense_account_id, status, is_active
    ) VALUES (
      ${companyId}::uuid, 'Annual Maintenance Contract', 'service', 'Hrs', 1500.00, 0.00,
      18.00, '998719', 0.0000, ${salesLedgerId}::uuid, null, 'active', true
    ) RETURNING id`) as { id: string }[];
  maintenanceServiceId = serviceItem[0]!.id;
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
});

describe("Phase C: Items, Stock & Services Catalog Combobox & Postings", () => {
  it("autofills rate, GST slab, HSN/SAC, unit, and income ledger from item master", async () => {
    const itemRows = await client<
      {
        id: string;
        name: string;
        hsn_sac: string;
        rate: string;
        gst_rate: string;
        income_account_id: string;
      }[]
    >`
      SELECT id, name, hsn_sac, standard_selling_price::text as rate, gst_rate::text, income_account_id
      FROM stock_item WHERE company_id = ${companyId}::uuid AND id = ${industrialPumpId}::uuid
    `;
    const item = itemRows[0]!;
    expect(item.name).toBe("Industrial Pump");
    expect(item.hsn_sac).toBe("841370");
    expect(Number(item.rate)).toBe(4500.0);
    expect(Number(item.gst_rate)).toBe(18.0);
    expect(item.income_account_id).toBe(salesLedgerId);
  });

  it("posts a selected catalog item and ignores an empty line", async () => {
    // Check initial stock is 50
    const initialMoves = await client<{ total: string }[]>`
      SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END), 0)::text AS total
      FROM stock_movement WHERE company_id = ${companyId}::uuid AND stock_item_id = ${industrialPumpId}::uuid
    `;
    expect(Number(initialMoves[0]?.total)).toBe(50);

    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const line: FlowLine = {
      key: "line-pump-1",
      accountId: salesLedgerId,
      description: "Industrial Pump",
      quantity: "10.0000",
      rate: "4500.00",
      discount: "0.00",
      stockItemId: industrialPumpId,
      taxRateId: taxRate18Id,
    };

    const res = await service.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: customerAccountId,
      cashAccountId: null,
      toAccountId: null,
      date: "2026-06-15",
      reference: `INV/26-27/001-${stamp}`,
      narration: "Sale of 10 industrial pumps",
      dueDate: "2026-07-15",
      creditPeriodDays: 30,
      taxInclusive: false,
      items: [line, emptyLine(salesLedgerId, "line-empty")],
      journal: [],
      amount: "53100.00",
      allocations: [],
      stock: [
        {
          stockItemId: industrialPumpId,
          stockItemName: "Industrial Pump",
          godownId: null,
          godownName: null,
          quantity: "10.0000",
          unitSymbol: "Nos",
          rate: "4500.00",
          amount: "45000.00",
          direction: "out",
        },
      ],
    });

    expect(res.voucherId).toBeDefined();

    // Verify stock is now 50 - 10 = 40
    const updatedMoves = await client<{ total: string }[]>`
      SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END), 0)::text AS total
      FROM stock_movement WHERE company_id = ${companyId}::uuid AND stock_item_id = ${industrialPumpId}::uuid
    `;
    expect(Number(updatedMoves[0]?.total)).toBe(40);

    // Verify movement row details
    const outMove = await client<{ direction: string; quantity: string }[]>`
      SELECT direction, quantity::text FROM stock_movement
      WHERE company_id = ${companyId}::uuid AND voucher_id = ${res.voucherId}::uuid
    `;
    expect(outMove[0]?.direction).toBe("out");
    expect(Number(outMove[0]?.quantity)).toBe(10);
  });

  it("increases stock on posting a purchase bill for goods", async () => {
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const line: FlowLine = {
      key: "line-pump-buy",
      accountId: purchaseLedgerId,
      description: "Industrial Pump",
      quantity: "25.0000",
      rate: "3200.00",
      discount: "0.00",
      stockItemId: industrialPumpId,
      taxRateId: taxRate18Id,
    };

    const res = await service.postFlow(scope, {
      flow: purchaseFlow,
      partyAccountId: supplierAccountId,
      cashAccountId: null,
      toAccountId: null,
      date: "2026-06-20",
      reference: `BILL/KBL/902-${stamp}`,
      narration: "Purchase of 25 pumps from Kirloskar",
      dueDate: "2026-07-20",
      creditPeriodDays: 30,
      taxInclusive: false,
      items: [line],
      journal: [],
      amount: "94400.00",
      allocations: [],
      stock: [
        {
          stockItemId: industrialPumpId,
          stockItemName: "Industrial Pump",
          godownId: null,
          godownName: null,
          quantity: "25.0000",
          unitSymbol: "Nos",
          rate: "3200.00",
          amount: "80000.00",
          direction: "in",
        },
      ],
    });

    expect(res.voucherId).toBeDefined();

    // Verify stock is now 40 + 25 = 65
    const updatedMoves = await client<{ total: string }[]>`
      SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END), 0)::text AS total
      FROM stock_movement WHERE company_id = ${companyId}::uuid AND stock_item_id = ${industrialPumpId}::uuid
    `;
    expect(Number(updatedMoves[0]?.total)).toBe(65);
  });

  it("rejects made-up / free-text line without backing stockItem master", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const fakeLine: FlowLine = {
      key: "line-fake",
      accountId: salesLedgerId,
      description: "Non-existent Random Widget",
      quantity: "1.0000",
      rate: "999.00",
      discount: "0.00",
      stockItemId: null, // NOT selected from catalog
      taxRateId: taxRate18Id,
    };

    await expect(
      service.postFlow(scope, {
        flow: saleFlow,
        partyAccountId: customerAccountId,
        cashAccountId: null,
        toAccountId: null,
        date: "2026-06-25",
        reference: `INV/FAKE-${stamp}`,
        narration: "Test fake item",
        dueDate: null,
        creditPeriodDays: null,
        taxInclusive: false,
        items: [fakeLine],
        journal: [],
        amount: "1178.82",
        allocations: [],
        stock: [],
      }),
    ).rejects.toThrow(/must be selected from your items or services catalog/i);
  });

  it("posts service line successfully without creating stock movements", async () => {
    const initialMovesCount = await client<{ count: string }[]>`
      SELECT count(*)::text as count FROM stock_movement
      WHERE company_id = ${companyId}::uuid AND stock_item_id = ${maintenanceServiceId}::uuid
    `;
    expect(Number(initialMovesCount[0]?.count)).toBe(0);

    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const serviceLine: FlowLine = {
      key: "line-service-1",
      accountId: salesLedgerId,
      description: "Annual Maintenance Contract",
      quantity: "2.0000",
      rate: "1500.00",
      discount: "0.00",
      stockItemId: maintenanceServiceId,
      taxRateId: taxRate18Id,
    };

    const res = await service.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: customerAccountId,
      cashAccountId: null,
      toAccountId: null,
      date: "2026-06-28",
      reference: `INV/SVC-${stamp}`,
      narration: "Service billing",
      dueDate: "2026-07-28",
      creditPeriodDays: 30,
      taxInclusive: false,
      items: [serviceLine],
      journal: [],
      amount: "3540.00",
      allocations: [],
      stock: [], // Service items have no stock movement
    });

    expect(res.voucherId).toBeDefined();

    // Verify 0 movements for service item
    const afterMovesCount = await client<{ count: string }[]>`
      SELECT count(*)::text as count FROM stock_movement
      WHERE company_id = ${companyId}::uuid AND stock_item_id = ${maintenanceServiceId}::uuid
    `;
    expect(Number(afterMovesCount[0]?.count)).toBe(0);
  });

  it("posts a walk-in sale using the seeded customer ledger UUID", async () => {
    const walkInParty = (await service.listAccounts(scope)).find(
      (account) =>
        account.isParty &&
        account.partyType === "debtor" &&
        account.name === "Walk-in / Cash Customer",
    );
    if (!walkInParty) throw new Error("Walk-in customer fixture is missing.");

    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const submission = {
      flow: saleFlow,
      partyAccountId: "walk-in",
      cashAccountId: null,
      toAccountId: null,
      date: "2026-06-29",
      reference: `INV/WALK-IN-${stamp}`,
      narration: "Walk-in service sale",
      dueDate: null,
      creditPeriodDays: 0,
      taxInclusive: false,
      items: [
        {
          key: "line-walk-in-service",
          accountId: salesLedgerId,
          description: "Annual Maintenance Contract",
          quantity: "1.0000",
          rate: "100.00",
          discount: "0.00",
          stockItemId: maintenanceServiceId,
          taxRateId: taxRate18Id,
        },
      ],
      journal: [],
      amount: "118.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    expect(
      preview.lines.some((line) => line.accountId === walkInParty.id),
    ).toBe(true);

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<{ account_id: string }[]>`
      SELECT account_id::text
      FROM voucher_line
      WHERE company_id = ${companyId}::uuid
        AND voucher_id = ${posted.voucherId}::uuid
    `;
    expect(
      voucherLines.some((line) => line.account_id === walkInParty.id),
    ).toBe(true);
  });

  it("posts an owner sale (Billed To Owner / Proprietor) on credit using the seeded capital ledger UUID", async () => {
    const ownerParty = (await service.listAccounts(scope)).find(
      (account) =>
        !account.isParty &&
        account.partyType === null &&
        account.reservedKey === "capital_account" &&
        account.name === "Owner / Proprietor",
    );
    if (!ownerParty) throw new Error("Owner / Proprietor fixture is missing.");

    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const submission = {
      flow: saleFlow,
      partyAccountId: "owner",
      cashAccountId: null,
      toAccountId: null,
      date: "2026-06-29",
      reference: `INV/OWN-${stamp}`,
      narration: "Sale billed to business owner",
      dueDate: null,
      creditPeriodDays: 0,
      taxInclusive: false,
      items: [
        {
          key: "line-owner-sale",
          accountId: salesLedgerId,
          description: "Annual Maintenance Contract",
          quantity: "1.0000",
          rate: "100.00",
          discount: "0.00",
          stockItemId: maintenanceServiceId,
          taxRateId: taxRate18Id,
        },
      ],
      journal: [],
      amount: "118.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    expect(preview.lines.some((line) => line.accountId === ownerParty.id)).toBe(
      true,
    );

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<
      { account_id: string; debit: string; credit: string }[]
    >`
      SELECT account_id::text, debit::text, credit::text
      FROM voucher_line
      WHERE company_id = ${companyId}::uuid
        AND voucher_id = ${posted.voucherId}::uuid
    `;
    const ownerLine = voucherLines.find(
      (line) => line.account_id === ownerParty.id,
    );
    expect(ownerLine).toBeDefined();
    expect(Number(ownerLine?.debit)).toBe(118);

    const voucherRows = await client<{ party_name: string | null }[]>`
      SELECT party_name FROM voucher WHERE company_id = ${companyId}::uuid AND id = ${posted.voucherId}::uuid
    `;
    expect(voucherRows[0]?.party_name).toBe("Owner / Proprietor");
  });

  it("posts an owner purchase (Billed From Owner / Proprietor) on credit using the seeded capital ledger UUID", async () => {
    const ownerParty = (await service.listAccounts(scope)).find(
      (account) =>
        !account.isParty &&
        account.partyType === null &&
        account.reservedKey === "capital_account" &&
        account.name === "Owner / Proprietor",
    );
    if (!ownerParty) throw new Error("Owner / Proprietor fixture is missing.");

    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const submission = {
      flow: purchaseFlow,
      partyAccountId: "owner",
      cashAccountId: null,
      toAccountId: null,
      date: "2026-06-29",
      reference: `PUR/OWN-${stamp}`,
      narration: "Initial stock introduced by business owner",
      dueDate: null,
      creditPeriodDays: 0,
      taxInclusive: false,
      items: [
        {
          key: "line-owner-purchase",
          accountId: purchaseLedgerId,
          description: "Industrial Submersible Pump 5HP",
          quantity: "1.0000",
          rate: "500.00",
          discount: "0.00",
          stockItemId: industrialPumpId,
          taxRateId: taxRate18Id,
        },
      ],
      journal: [],
      amount: "590.00",
      allocations: [],
      stock: [],
    };

    const preview = await service.previewFlow(scope, submission);
    expect(preview.lines.some((line) => line.accountId === ownerParty.id)).toBe(
      true,
    );

    const posted = await service.postFlow(scope, submission);
    const voucherLines = await client<
      { account_id: string; debit: string; credit: string }[]
    >`
      SELECT account_id::text, debit::text, credit::text
      FROM voucher_line
      WHERE company_id = ${companyId}::uuid
        AND voucher_id = ${posted.voucherId}::uuid
    `;
    const ownerLine = voucherLines.find(
      (line) => line.account_id === ownerParty.id,
    );
    expect(ownerLine).toBeDefined();
    expect(Number(ownerLine?.credit)).toBe(590);

    const voucherRows = await client<{ party_name: string | null }[]>`
      SELECT party_name FROM voucher WHERE company_id = ${companyId}::uuid AND id = ${posted.voucherId}::uuid
    `;
    expect(voucherRows[0]?.party_name).toBe("Owner / Proprietor");
  });
});
