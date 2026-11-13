import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  ENTRY_FLOWS,
  buildFlowLines,
  isBalanced,
  type EntryFlow,
  type FlowAccounts,
} from "../transactions/flows";

function getFlow(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((item) => item.id === id);
  if (!f) throw new Error(`Flow not found: ${id}`);
  return f;
}

const mockAccounts: FlowAccounts = {
  partyAccountId: "acc-party-1",
  partyName: "Apex Logistics Pvt Ltd",
  cashAccountId: "acc-cash-1",
  cashAccountName: "HDFC Current A/c",
  toAccountId: "acc-bank-2",
  toAccountName: "ICICI Operational A/c",
  names: {
    "acc-party-1": "Apex Logistics Pvt Ltd",
    "acc-cash-1": "HDFC Current A/c",
    "acc-bank-2": "ICICI Operational A/c",
    "acc-sales-1": "Sales Revenue Account",
    "acc-purch-1": "Purchase Account",
    "acc-cgst-out": "Output CGST",
    "acc-sgst-out": "Output SGST",
    "acc-cgst-in": "Input CGST",
    "acc-sgst-in": "Input SGST",
    "acc-adj-dr": "Rent Expense",
    "acc-adj-cr": "Rent Payable",
  },
};

describe("Books Impact: 8 Voucher Flow Effects", () => {
  it("1. Sale: balances Dr Customer, Cr Sales, Cr Taxes with honest ledger names", () => {
    const flow = getFlow("sale");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [
        {
          key: "line-1",
          accountId: "acc-sales-1",
          description: "Consulting & SaaS License",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: "gst-18",
        },
      ],
      tax: [
        {
          taxRateId: "gst-cgst-9",
          accountName: "Output CGST",
          amount: "900.00",
          ratePercent: "9",
        },
        {
          taxRateId: "gst-sgst-9",
          accountName: "Output SGST",
          amount: "900.00",
          ratePercent: "9",
        },
      ],
      journal: [],
      amount: "0.00",
      billName: "INV/26-27/0001",
      dueDate: "2026-05-15",
      creditPeriodDays: 30,
      allocations: [],
      narration: "Invoice for consulting services",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.lines.length).toBe(4); // Value, CGST, SGST, Party
    expect(posting.total).toBe("11800.00");

    // Check Party line
    const partyLine = posting.lines.find((l) => l.accountId === "acc-party-1");
    expect(partyLine).toBeDefined();
    expect(partyLine?.debit).toBe("11800.00");
    expect(partyLine?.credit).toBe("0.00");
    expect(partyLine?.ledgerName).toBe("Apex Logistics Pvt Ltd");

    // Check Sales line
    const salesLine = posting.lines.find((l) => l.accountId === "acc-sales-1");
    expect(salesLine).toBeDefined();
    expect(salesLine?.credit).toBe("10000.00");
    expect(salesLine?.ledgerName).toBe("Sales Revenue Account");

    // Check effects have clear meanings and non-empty ledger names
    expect(posting.effect.length).toBe(4);
    for (const eff of posting.effect) {
      expect(eff.ledgerName.trim().length).toBeGreaterThan(0);
      expect(eff.meaning.trim().length).toBeGreaterThan(0);
    }
  });

  it("2. Purchase: balances Dr Purchases, Dr ITC, Cr Supplier", () => {
    const flow = getFlow("purchase");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [
        {
          key: "p-1",
          accountId: "acc-purch-1",
          description: "Raw Material Spares",
          quantity: "5",
          rate: "2000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: "gst-18",
        },
      ],
      tax: [
        {
          taxRateId: "gst-cgst-9",
          accountName: "Input CGST",
          amount: "900.00",
          ratePercent: "9",
        },
        {
          taxRateId: "gst-sgst-9",
          accountName: "Input SGST",
          amount: "900.00",
          ratePercent: "9",
        },
      ],
      journal: [],
      amount: "0.00",
      billName: "BILL-849",
      dueDate: "2026-05-10",
      creditPeriodDays: 15,
      allocations: [],
      narration: "Vendor bill for spares",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.total).toBe("11800.00");

    // Check party is Credited
    const partyLine = posting.lines.find((l) => l.accountId === "acc-party-1");
    expect(partyLine?.credit).toBe("11800.00");
    expect(partyLine?.debit).toBe("0.00");

    // Check purchases is Debited
    const purchLine = posting.lines.find((l) => l.accountId === "acc-purch-1");
    expect(purchLine?.debit).toBe("10000.00");
  });

  it("3. Money-In: balances Dr Bank/Cash, Cr Customer", () => {
    const flow = getFlow("money-in");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [],
      tax: [],
      journal: [],
      amount: "11800.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Payment received via NEFT",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.lines.length).toBe(2);

    const cashLine = posting.lines.find((l) => l.accountId === "acc-cash-1");
    expect(cashLine?.debit).toBe("11800.00");
    expect(cashLine?.credit).toBe("0.00");

    const partyLine = posting.lines.find((l) => l.accountId === "acc-party-1");
    expect(partyLine?.credit).toBe("11800.00");
    expect(partyLine?.debit).toBe("0.00");
  });

  it("4. Money-Out: balances Dr Supplier, Cr Bank/Cash", () => {
    const flow = getFlow("money-out");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [],
      tax: [],
      journal: [],
      amount: "5000.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Vendor payment via RTGS",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.lines.length).toBe(2);

    const partyLine = posting.lines.find((l) => l.accountId === "acc-party-1");
    expect(partyLine?.debit).toBe("5000.00");
    expect(partyLine?.credit).toBe("0.00");

    const cashLine = posting.lines.find((l) => l.accountId === "acc-cash-1");
    expect(cashLine?.credit).toBe("5000.00");
    expect(cashLine?.debit).toBe("0.00");
  });

  it("5. Adjustment (Journal): balances custom Dr and Cr lines", () => {
    const flow = getFlow("adjustment");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [],
      tax: [],
      journal: [
        { accountId: "acc-adj-dr", debit: "25000.00", credit: "0.00" },
        { accountId: "acc-adj-cr", debit: "0.00", credit: "25000.00" },
      ],
      amount: "0.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Month-end rent accrual",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.lines.length).toBe(2);
    expect(posting.lines[0]?.ledgerName).toBe("Rent Expense");
    expect(posting.lines[1]?.ledgerName).toBe("Rent Payable");
  });

  it("6. Transfer (Contra): balances Dr Destination Bank, Cr Source Bank", () => {
    const flow = getFlow("transfer");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [],
      tax: [],
      journal: [],
      amount: "15000.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Inter-bank fund transfer",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.lines.length).toBe(2);

    const toLine = posting.lines.find((l) => l.accountId === "acc-bank-2");
    expect(toLine?.debit).toBe("15000.00");
    expect(toLine?.ledgerName).toBe("ICICI Operational A/c");

    const fromLine = posting.lines.find((l) => l.accountId === "acc-cash-1");
    expect(fromLine?.credit).toBe("15000.00");
    expect(fromLine?.ledgerName).toBe("HDFC Current A/c");
  });

  it("7. Sale-Return (Credit Note): balances Dr Sales Returns, Dr Taxes, Cr Customer", () => {
    const flow = getFlow("sale-return");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [
        {
          key: "sr-1",
          accountId: "acc-sales-1",
          description: "Defective unit returned",
          quantity: "1",
          rate: "2000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: "gst-18",
        },
      ],
      tax: [
        {
          taxRateId: "gst-cgst-9",
          accountName: "Output CGST",
          amount: "180.00",
          ratePercent: "9",
        },
        {
          taxRateId: "gst-sgst-9",
          accountName: "Output SGST",
          amount: "180.00",
          ratePercent: "9",
        },
      ],
      journal: [],
      amount: "0.00",
      billName: "CR-001",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Credit note for returned goods",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.total).toBe("2360.00");

    // Party is Credited (reduces their debt)
    const partyLine = posting.lines.find((l) => l.accountId === "acc-party-1");
    expect(partyLine?.credit).toBe("2360.00");
    expect(partyLine?.debit).toBe("0.00");

    // Value is Debited (reduces sales)
    const valLine = posting.lines.find((l) => l.accountId === "acc-sales-1");
    expect(valLine?.debit).toBe("2000.00");
  });

  it("8. Purchase-Return (Debit Note): balances Dr Supplier, Cr Purchases, Cr Taxes", () => {
    const flow = getFlow("purchase-return");
    const posting = buildFlowLines({
      flow,
      accounts: mockAccounts,
      items: [
        {
          key: "pr-1",
          accountId: "acc-purch-1",
          description: "Spares returned to vendor",
          quantity: "1",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: "gst-18",
        },
      ],
      tax: [
        {
          taxRateId: "gst-cgst-9",
          accountName: "Input CGST",
          amount: "90.00",
          ratePercent: "9",
        },
        {
          taxRateId: "gst-sgst-9",
          accountName: "Input SGST",
          amount: "90.00",
          ratePercent: "9",
        },
      ],
      journal: [],
      amount: "0.00",
      billName: "DR-001",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Debit note for returned spares",
    });

    expect(isBalanced(posting.lines)).toBe(true);
    expect(posting.total).toBe("1180.00");

    // Supplier is Debited (reduces amount owed to them)
    const partyLine = posting.lines.find((l) => l.accountId === "acc-party-1");
    expect(partyLine?.debit).toBe("1180.00");
    expect(partyLine?.credit).toBe("0.00");

    // Purchases is Credited
    const purchLine = posting.lines.find((l) => l.accountId === "acc-purch-1");
    expect(purchLine?.credit).toBe("1000.00");
  });

  it("Ensures fallback names are never empty even if accounts map is missing party/cash keys", () => {
    const flow = getFlow("sale");
    const emptyAccounts: FlowAccounts = {
      partyAccountId: "",
      partyName: "",
      cashAccountId: "",
      cashAccountName: "",
      toAccountId: "",
      toAccountName: "",
      names: {},
    };

    const posting = buildFlowLines({
      flow,
      accounts: emptyAccounts,
      items: [
        {
          key: "line-x",
          accountId: "unknown-account-id",
          description: "Item without ledger",
          quantity: "1",
          rate: "500.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      tax: [],
      journal: [],
      amount: "0.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: null,
    });

    for (const line of posting.lines) {
      expect(line.ledgerName.trim().length).toBeGreaterThan(0);
      expect(line.ledgerName).not.toBe("");
    }
  });
});
