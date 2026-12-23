import { describe, expect, it } from "vitest";
import { buildCashflowForecast } from "../cashflow-forecast";

describe("buildCashflowForecast", () => {
  it("buckets AR/AP, statutory outflows, and surfaces MSME 45-day alerts", () => {
    const res = buildCashflowForecast({
      asOfDate: "2026-04-01",
      openingCashAndBank: "100000.00",
      receivables: [
        {
          id: "ar-1",
          partyName: "Client A",
          dueDate: "2026-04-20", // day 19 -> 0-30
          openAmount: "50000.00",
          collectionProbabilityPct: "80", // weighted 40000
        },
        {
          id: "ar-2",
          partyName: "Client B",
          dueDate: "2026-05-15", // day 44 -> 31-60
          openAmount: "60000.00",
        },
      ],
      payables: [
        {
          id: "ap-msme",
          partyName: "MSME Supplier",
          invoiceDate: "2026-02-20", // +45 days = 2026-04-06 (5 days away -> critical)
          dueDate: "2026-05-20", // longer commercial credit ignored in favor of 45d cap!
          openAmount: "80000.00",
          isMsmeVendor: true,
        },
        {
          id: "ap-std",
          partyName: "Std Vendor",
          invoiceDate: "2026-04-01",
          dueDate: "2026-06-15", // day 75 -> 61-90
          openAmount: "100000.00",
        },
      ],
      statutoryOutflows: [
        {
          id: "gst-1",
          category: "gst",
          label: "GSTR-3B Payment",
          dueDate: "2026-04-20", // 0-30
          amount: "25000.00",
        },
        {
          id: "tds-1",
          category: "tds",
          label: "TDS Deposit",
          dueDate: "2026-05-07", // 31-60
          amount: "15000.00",
        },
      ],
    });

    // Bucket 0-30: open 100k + in 40k - (80k MSME + 25k GST) = 35k
    expect(res.buckets[0].expectedInflows).toBe("40000.00");
    expect(res.buckets[0].expectedApOutflows).toBe("80000.00");
    expect(res.buckets[0].statutoryOutflows).toBe("25000.00");
    expect(res.buckets[0].closingBalance).toBe("35000.00");

    // Bucket 31-60: open 35k + in 60k - 15k TDS = 80k
    expect(res.buckets[1].closingBalance).toBe("80000.00");

    // Bucket 61-90: open 80k - 100k = -20k (deficit!)
    expect(res.buckets[2].closingBalance).toBe("-20000.00");
    expect(res.hasCashDeficit).toBe(true);
    expect(res.minimumProjectedBalance).toBe("-20000.00");

    // MSME alert
    expect(res.msmeAlerts).toHaveLength(1);
    expect(res.msmeAlerts[0]?.severity).toBe("critical");
    expect(res.msmeAlerts[0]?.deadlineDate).toBe("2026-04-06");
  });
});
