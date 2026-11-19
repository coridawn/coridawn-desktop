import { describe, expect, it } from "vitest";
import { buildFlowLines, flowById } from "../transactions/flows";

describe("Money-in / Money-out non-party counter-ledgers (Capital & Drawings)", () => {
  it("posts balanced journal lines with zero bill allocations for Capital introduced (Money-in)", () => {
    const flow = flowById("money-in");
    expect(flow).toBeDefined();

    const posting = buildFlowLines({
      flow: flow!,
      accounts: {
        partyAccountId: "acct-owner-capital",
        partyName: "Owner Capital A/c",
        counterLedgerIsParty: false,
        cashAccountId: "acct-hdfc-bank",
        cashAccountName: "HDFC Current A/c",
        toAccountId: "",
        toAccountName: "",
        names: {
          "acct-owner-capital": "Owner Capital A/c",
          "acct-hdfc-bank": "HDFC Current A/c",
        },
      },
      items: [],
      tax: [],
      journal: [],
      amount: "50000.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [
        // Even if stale allocations were passed, non-party counter-ledger must strip them
        {
          billType: "agst_ref",
          billName: "INV-001",
          amount: "50000.00",
          dueDate: null,
          creditPeriodDays: null,
        },
      ],
      narration: "Initial capital introduced by proprietor",
    });

    expect(posting.total).toBe("50000.00");
    expect(posting.lines).toHaveLength(2);

    const cashLine = posting.lines.find(
      (l) => l.accountId === "acct-hdfc-bank",
    );
    const capLine = posting.lines.find(
      (l) => l.accountId === "acct-owner-capital",
    );

    expect(cashLine?.debit).toBe("50000.00");
    expect(cashLine?.credit).toBe("0.00");
    expect(capLine?.debit).toBe("0.00");
    expect(capLine?.credit).toBe("50000.00");
    expect(capLine?.isParty).toBe(false);
    expect(capLine?.billAllocations).toEqual([]);
  });

  it("posts balanced journal lines with zero bill allocations for Drawings (Money-out)", () => {
    const flow = flowById("money-out");
    expect(flow).toBeDefined();

    const posting = buildFlowLines({
      flow: flow!,
      accounts: {
        partyAccountId: "acct-owner-capital",
        partyName: "Owner Capital A/c",
        counterLedgerIsParty: false,
        cashAccountId: "acct-cash",
        cashAccountName: "Cash",
        toAccountId: "",
        toAccountName: "",
        names: {
          "acct-owner-capital": "Owner Capital A/c",
          "acct-cash": "Cash",
        },
      },
      items: [],
      tax: [],
      journal: [],
      amount: "15000.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: "Proprietor drawings",
    });

    expect(posting.total).toBe("15000.00");
    expect(posting.lines).toHaveLength(2);

    const cashLine = posting.lines.find((l) => l.accountId === "acct-cash");
    const capLine = posting.lines.find(
      (l) => l.accountId === "acct-owner-capital",
    );

    expect(capLine?.debit).toBe("15000.00");
    expect(capLine?.credit).toBe("0.00");
    expect(capLine?.isParty).toBe(false);
    expect(capLine?.billAllocations).toEqual([]);
    expect(cashLine?.debit).toBe("0.00");
    expect(cashLine?.credit).toBe("15000.00");
  });

  it("preserves bill allocations for Sundry Debtor customer receipt", () => {
    const flow = flowById("money-in");
    expect(flow).toBeDefined();

    const posting = buildFlowLines({
      flow: flow!,
      accounts: {
        partyAccountId: "acct-cust-1",
        partyName: "Acme Traders",
        counterLedgerIsParty: true,
        cashAccountId: "acct-hdfc-bank",
        cashAccountName: "HDFC Current A/c",
        toAccountId: "",
        toAccountName: "",
        names: {
          "acct-cust-1": "Acme Traders",
          "acct-hdfc-bank": "HDFC Current A/c",
        },
      },
      items: [],
      tax: [],
      journal: [],
      amount: "12000.00",
      billName: "",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [
        {
          billType: "agst_ref",
          billName: "INV-2026-001",
          amount: "12000.00",
          dueDate: null,
          creditPeriodDays: null,
        },
      ],
      narration: "Payment against INV-2026-001",
    });

    const partyLine = posting.lines.find((l) => l.accountId === "acct-cust-1");
    expect(partyLine?.isParty).toBe(true);
    expect(partyLine?.billAllocations).toHaveLength(1);
    expect(partyLine?.billAllocations?.[0]?.billName).toBe("INV-2026-001");
  });
});
