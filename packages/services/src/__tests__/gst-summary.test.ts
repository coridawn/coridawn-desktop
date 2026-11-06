import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { calculateGstinChecksum } from "@indisoftpro/tax";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";
import {
  createEInvoiceService,
  createEwayService,
  createGstService,
} from "../gst/index";

const client = createSql();
const service = createTransactionService();
const gst = createGstService();
const eInvoice = createEInvoiceService();
const eway = createEwayService();

const userId = "gst_tester";
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
const from = "2026-04-01";
const to = "2026-04-30";

function gstin(state: string, pan: string, entity = "1"): string {
  const base = `${state}${pan}${entity}Z`;
  return base + calculateGstinChecksum(base);
}

const sellerGstin = gstin("27", "AAPFU0939F");
const intraGstin = gstin("27", "AABCU9603R");
const interGstin = gstin("29", "AAGCB7383J");

let companyId: string;
let scope: ReportScope;
let id: Record<string, string>;
let rate18: string;
let rate12cess1: string;

function flowOf(name: string): EntryFlow {
  const flow = ENTRY_FLOWS.find((f) => f.id === name);
  if (!flow) throw new Error(`Unknown flow ${name}`);
  return flow;
}

function submit(
  flowName: string,
  over: Partial<FlowSubmission> = {},
): FlowSubmission {
  const flow = flowOf(flowName);
  return {
    flow,
    partyAccountId:
      flow.party === "supplier" ? id["Zenith Suppliers"] : id["Acme Retail"],
    cashAccountId: id["Cash"],
    toAccountId: id["Cash"],
    date: "2026-04-12",
    narration: null,
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [],
    ...over,
  };
}

async function storedLines(voucherId: string): Promise<string[]> {
  const rows = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ name: string; debit: string; credit: string }>(sql`
      SELECT a.name, l.debit::text, l.credit::text
      FROM voucher_line l
      JOIN account a ON a.id = l.account_id
      WHERE l.voucher_id = ${voucherId}
    `),
  );
  return rows.map((r) => `${r.name}|${r.debit}|${r.credit}`).sort();
}

async function golden(
  flowName: string,
  over: Partial<FlowSubmission>,
  expected: string[],
): Promise<string> {
  const posted = await service.postFlow(scope, submit(flowName, over));
  expect(await storedLines(posted.voucherId)).toEqual([...expected].sort());
  return posted.voucherId;
}

function saleWith(
  partyAccountId: string,
  amount: string,
  taxRateId: string,
  reference: string,
  taxInclusive = false,
): Partial<FlowSubmission> {
  return {
    partyAccountId,
    reference,
    taxInclusive,
    items: [
      {
        key: "l1",
        accountId: id["Sales Account"],
        description: "Goods",
        quantity: "1",
        rate: amount,
        discount: "0.00",
        stockItemId: null,
        taxRateId,
      },
    ],
  };
}

let intraSaleId: string;
let interSaleId: string;
let purchaseId: string;

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, gstin, state_code, created_at, updated_at)
    VALUES (${`GST Traders ${stamp}`}, ${userId}, '2026-04-01', ${sellerGstin}, '27', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };
  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
    await tx.execute(sql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date)
      VALUES (${companyId}::uuid, 'FY 2026-27', '2026-04-01', '2027-03-31')
    `);
  });

  await service.createParty(scope, {
    name: "Acme Retail",
    partyType: "debtor",
    gstin: intraGstin,
    stateCode: "27",
  });
  await service.createParty(scope, {
    name: "Karnataka Traders",
    partyType: "debtor",
    gstin: interGstin,
    stateCode: "29",
  });
  await service.createParty(scope, {
    name: "Walk-in Customer",
    partyType: "debtor",
    stateCode: "27",
  });
  await service.createParty(scope, {
    name: "Zenith Suppliers",
    partyType: "creditor",
    stateCode: "27",
  });

  const list = await service.listAccounts(scope);
  id = Object.fromEntries(list.map((account) => [account.name, account.id]));

  // Asking for the list first seeds the two dev placeholders a new company gets.
  const seeded = await gst.listRates(scope);
  expect(seeded).toHaveLength(2);
  expect(seeded.every((rate) => !rate.verified && rate.devPlaceholder)).toBe(
    true,
  );

  const eighteen = await gst.addRate(scope, {
    label: "GST 18%",
    rate: "18.00",
    cess: "0.00",
    hsnSac: null,
    sourceUrl: "https://cbic-gst.gov.in/",
    effectiveFrom: "2026-04-01",
  });
  rate18 = eighteen.id;
  await gst.markVerified(scope, rate18, true);

  const cess = await gst.addRate(scope, {
    label: "GST 12% + 1% cess",
    rate: "12.00",
    cess: "1.00",
    hsnSac: null,
    sourceUrl: "https://cbic-gst.gov.in/",
    effectiveFrom: "2026-04-01",
  });
  rate12cess1 = cess.id;
  await gst.markVerified(scope, rate12cess1, true);
});

describe("golden GST postings", () => {
  it("posts intra-state sale tax to Output CGST and Output SGST", async () => {
    intraSaleId = await golden(
      "sale",
      {
        partyAccountId: id["Acme Retail"],
        reference: "INV-GST-1",
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Goods",
            quantity: "10",
            rate: "100.00",
            discount: "100.00",
            stockItemId: null,
            taxRateId: rate18,
          },
        ],
      },
      [
        "Acme Retail|1062.00|0.00",
        "Output CGST|0.00|81.00",
        "Output SGST|0.00|81.00",
        "Sales Account|0.00|900.00",
      ],
    );
  });

  it("posts inter-state sale tax to Output IGST", async () => {
    interSaleId = await golden(
      "sale",
      saleWith(id["Karnataka Traders"], "1000.00", rate18, "INV-GST-2"),
      [
        "Karnataka Traders|1180.00|0.00",
        "Output IGST|0.00|180.00",
        "Sales Account|0.00|1000.00",
      ],
    );
  });

  it("backs GST out of an inclusive price", async () => {
    await golden(
      "sale",
      saleWith(id["Walk-in Customer"], "500.00", rate18, "INV-GST-3", true),
      [
        "Output CGST|0.00|38.14",
        "Output SGST|0.00|38.13",
        "Sales Account|0.00|423.73",
        "Walk-in Customer|500.00|0.00",
      ],
    );
  });

  it("posts purchase tax to Input CGST and Input SGST", async () => {
    purchaseId = await golden(
      "purchase",
      {
        reference: "BILL-GST-1",
        items: [
          {
            key: "l1",
            accountId: id["Purchase Account"],
            description: "Stock",
            quantity: "4",
            rate: "250.00",
            discount: "10.00",
            stockItemId: null,
            taxRateId: rate18,
          },
        ],
      },
      [
        "Input CGST|89.10|0.00",
        "Input SGST|89.10|0.00",
        "Purchase Account|990.00|0.00",
        "Zenith Suppliers|0.00|1168.20",
      ],
    );
  });

  it("posts cess to Output Cess", async () => {
    await golden(
      "sale",
      saleWith(id["Acme Retail"], "1000.00", rate12cess1, "INV-GST-4"),
      [
        "Acme Retail|1130.00|0.00",
        "Output CGST|0.00|60.00",
        "Output Cess|0.00|10.00",
        "Output SGST|0.00|60.00",
        "Sales Account|0.00|1000.00",
      ],
    );
  });
});

describe("GST summary", () => {
  it("reports outward, inward, HSN, B2B/B2C and net liability to the paisa", async () => {
    const summary = await gst.getSummary(scope, from, to);
    expect(summary.outward).toEqual([
      {
        rate: "12.00",
        taxable: "1000.00",
        cgst: "60.00",
        sgst: "60.00",
        igst: "0.00",
        cess: "10.00",
      },
      {
        rate: "18.00",
        taxable: "2323.73",
        cgst: "119.14",
        sgst: "119.13",
        igst: "180.00",
        cess: "0.00",
      },
    ]);
    expect(summary.inward).toEqual([
      {
        rate: "18.00",
        taxable: "990.00",
        cgst: "89.10",
        sgst: "89.10",
        igst: "0.00",
        cess: "0.00",
      },
    ]);
    expect(
      summary.hsn.map((row) => [row.hsnSac, row.rate, row.taxable]),
    ).toEqual([
      ["—", "12.00", "1000.00"],
      ["—", "18.00", "2323.73"],
    ]);
    expect(summary.b2b).toEqual({
      count: 3,
      taxable: "2900.00",
      tax: "472.00",
    });
    expect(summary.b2c).toEqual({ count: 1, taxable: "423.73", tax: "76.27" });
    expect(summary.net).toEqual({
      cgst: "90.04",
      sgst: "90.03",
      igst: "180.00",
      cess: "10.00",
      payable: "370.07",
    });
    expect(summary.hasUnverifiedRates).toBe(false);
    expect(summary.unresolved).toEqual([]);
  });

  it("leaves a different period empty", async () => {
    const summary = await gst.getSummary(scope, "2026-05-01", "2026-05-31");
    expect(summary.outward).toEqual([]);
    expect(summary.b2b.count).toBe(0);
    expect(summary.net.payable).toBe("0.00");
  });
});

describe("e-invoice provider boundary", () => {
  it("generates a deterministic mock IRN, ack and QR", async () => {
    const first = await eInvoice.generate(scope, intraSaleId);
    expect(first.status).toBe("generated");
    expect(first.provider).toBe("mock");
    expect(first.irn).toMatch(/^[0-9A-F]{96}$/);
    expect(first.ackNo).toMatch(/^\d{12}$/);
    expect(first.ackDate).toBe("2026-04-12");

    const qr = JSON.parse(first.qrPayload!) as Record<string, unknown>;
    expect(qr.sandbox).toBe(true);
    expect(qr.Irn).toBe(first.irn);
    expect(qr.TotInvVal).toBe("1062.00");

    const retried = await eInvoice.generate(scope, intraSaleId);
    expect(retried.irn).toBe(first.irn);
    expect(retried.ackNo).toBe(first.ackNo);
  });

  it("requires a reason and cancels the generated e-invoice", async () => {
    await expect(eInvoice.cancel(scope, intraSaleId, "  ")).rejects.toThrow(
      /reason/i,
    );
    await eInvoice.cancel(scope, intraSaleId, "Customer cancelled the order");
    const record = await eInvoice.get(scope, intraSaleId);
    expect(record?.status).toBe("cancelled");
    expect(record?.cancelReason).toBe("Customer cancelled the order");
    await expect(eInvoice.cancel(scope, intraSaleId, "again")).rejects.toThrow(
      /generated/i,
    );
  });

  it("refuses a purchase, because only sales can carry an e-invoice", async () => {
    await expect(eInvoice.generate(scope, purchaseId)).rejects.toThrow(
      /only sales/i,
    );
  });
});

describe("e-way bill provider boundary", () => {
  it("rejects an incomplete transporter form", async () => {
    await expect(
      eway.generate(scope, interSaleId, {
        transporterName: " ",
        vehicleNumber: "",
      }),
    ).rejects.toThrow(/transporter/i);
  });

  it("generates and cancels a mock e-way bill", async () => {
    const record = await eway.generate(scope, interSaleId, {
      transporterName: "Blue Dart",
      vehicleNumber: "mh12ab1234",
    });
    expect(record.status).toBe("generated");
    expect(record.ewbNo).toMatch(/^\d{12}$/);
    expect(record.validUntil).toBe("2026-04-13");
    expect(record.vehicleNumber).toBe("MH12AB1234");

    const again = await eway.generate(scope, interSaleId, {
      transporterName: "Blue Dart",
      vehicleNumber: "MH12AB1234",
    });
    expect(again.ewbNo).toBe(record.ewbNo);

    await eway.cancel(scope, interSaleId);
    expect((await eway.get(scope, interSaleId))?.status).toBe("cancelled");
  });
});

describe("GST settings", () => {
  it("saves applicability and thresholds for the company", async () => {
    const empty = await gst.getSettings(scope);
    expect(empty.einvoiceApplicable).toBe(false);
    await gst.saveSettings(scope, {
      einvoiceApplicable: true,
      einvoiceThreshold: "50000000.00",
      ewayApplicable: true,
      ewayThreshold: null,
      thresholdSource: "Set by the owner; not verified in docs/ca-signoff.md.",
    });
    const saved = await gst.getSettings(scope);
    expect(saved.einvoiceApplicable).toBe(true);
    expect(saved.einvoiceThreshold).toBe("50000000.00");
    expect(saved.ewayThreshold).toBeNull();
    expect(saved.thresholdSource).toContain("not verified");
  });
});
