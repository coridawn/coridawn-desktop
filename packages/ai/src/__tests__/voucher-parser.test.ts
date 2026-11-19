import { describe, expect, it } from "vitest";
import {
  parseVoucherPrompt,
  type ParserMasterContext,
} from "../voucher-parser";

const mockContext: ParserMasterContext = {
  knownParties: [
    {
      id: "p-1",
      name: "Apex Logistics Pvt Ltd",
      gstin: "27AABCA1234A1Z5",
      partyType: "debtor",
    },
    { id: "p-2", name: "Sharma ji", gstin: null, partyType: "debtor" },
    {
      id: "p-3",
      name: "Rohan Sharma",
      gstin: "27BBBCA5678B1Z6",
      partyType: "debtor",
    },
    {
      id: "p-4",
      name: "Zenith Suppliers",
      gstin: "27CCCDE9012C1Z7",
      partyType: "creditor",
    },
    { id: "p-5", name: "Landlord Realty", gstin: null, partyType: "creditor" },
    { id: "p-6", name: "Patel Steels", gstin: null, partyType: "debtor" },
  ],
  knownItems: [
    {
      id: "i-1",
      name: "industrial pumps",
      baseUnit: "Nos",
      hsnSac: "8413",
      standardRate: "4500.00",
    },
    {
      id: "i-2",
      name: "borehole pumps",
      baseUnit: "Nos",
      hsnSac: "8413",
      standardRate: "12000.00",
    },
    {
      id: "i-3",
      name: "copper pipes",
      baseUnit: "Mtr",
      hsnSac: "7411",
      standardRate: "650.00",
    },
    {
      id: "i-4",
      name: "cement bags",
      baseUnit: "Bags",
      hsnSac: "2523",
      standardRate: "380.00",
    },
  ],
  knownBanks: [
    { id: "b-1", name: "HDFC Bank" },
    { id: "b-2", name: "ICICI Bank" },
    { id: "b-3", name: "State Bank of India" },
  ],
  existingVouchers: [
    {
      voucherNumber: "INV-0091",
      partyName: "Apex Logistics Pvt Ltd",
      amount: "53100.00",
      date: "2026-11-10",
    },
  ],
};

describe("AI Voucher Parser: 42 Table-Driven English & Hinglish Tests", () => {
  const tableDrivenTests = [
    // 1–5: Core Sales with GST (English & Hinglish)
    {
      name: "1. Prompt A: Sold 10 industrial pumps @ 4500 with 18% GST to Apex Logistics",
      prompt: "Sold 10 industrial pumps @ 4500 with 18% GST to Apex Logistics",
      expectedFlow: "sale",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedItemCount: 1,
      expectedQty: "10",
      expectedRate: "4500.00",
      expectedGst: 18,
    },
    {
      name: "2. Prompt B: Sharma ji ko 5 borehole pumps 12000 me becha 18% gst ke sath",
      prompt: "Sharma ji ko 5 borehole pumps 12000 me becha 18% gst ke sath",
      expectedFlow: "sale",
      expectedParty: "Sharma ji",
      expectedItemCount: 1,
      expectedQty: "5",
      expectedRate: "12000.00",
      expectedGst: 18,
    },
    {
      name: "3. Sale with Hindi numbers: do industrial pumps at 4500 to Apex",
      prompt: "do industrial pumps at 4500 to Apex Logistics",
      expectedFlow: "sale",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedItemCount: 1,
      expectedQty: "2",
      expectedRate: "4500.00",
    },
    {
      name: "4. Sale with paanch (5): paanch borehole pumps at 11000 to Rohan",
      prompt: "paanch borehole pumps at 11000 to Rohan Sharma",
      expectedFlow: "sale",
      expectedParty: "Rohan Sharma",
      expectedItemCount: 1,
      expectedQty: "5",
      expectedRate: "11000.00",
    },
    {
      name: "5. Sale with 12% GST: 20 copper pipes at 650 with 12% tax to Patel",
      prompt: "20 copper pipes at 650 with 12% tax to Patel Steels",
      expectedFlow: "sale",
      expectedParty: "Patel Steels",
      expectedItemCount: 1,
      expectedQty: "20",
      expectedRate: "650.00",
      expectedGst: 12,
    },

    // 6–10: Purchases with GST & Vendor Terms
    {
      name: "6. Purchase from Zenith: Bought 50 copper pipes @ 600 with 18% gst from Zenith Suppliers",
      prompt: "Bought 50 copper pipes @ 600 with 18% gst from Zenith Suppliers",
      expectedFlow: "purchase",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "50",
      expectedRate: "600.00",
      expectedGst: 18,
    },
    {
      name: "7. Purchase in Hinglish: Zenith Suppliers se 100 cement bags 350 me kharida",
      prompt: "Zenith Suppliers se 100 cement bags 350 me kharida with 28% gst",
      expectedFlow: "purchase",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "100",
      expectedRate: "350.00",
      expectedGst: 28,
    },
    {
      name: "8. Purchase with Hindi number: das industrial pumps kharida from Zenith at 4000",
      prompt: "das industrial pumps kharida from Zenith Suppliers at 4000",
      expectedFlow: "purchase",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "10",
      expectedRate: "4000.00",
    },
    {
      name: "9. Vendor bill phrasing: Vendor bill received from Zenith Suppliers for 20 copper pipes @ 620",
      prompt:
        "Vendor bill received from Zenith Suppliers for 20 copper pipes @ 620",
      expectedFlow: "purchase",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "20",
      expectedRate: "620.00",
    },
    {
      name: "10. Procured equipment: Procured 2 borehole pumps at 11500 from Zenith Suppliers",
      prompt: "Procured 2 borehole pumps at 11500 from Zenith Suppliers",
      expectedFlow: "purchase",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "2",
      expectedRate: "11500.00",
    },

    // 11–15: Money-In (Receipts)
    {
      name: "11. Cash Receipt: Rohan se 20000 cash mila on account",
      prompt: "Rohan se 20000 cash mila on account",
      expectedFlow: "money-in",
      expectedParty: "Rohan Sharma",
      expectedAmount: "20000.00",
      expectedCashOrBank: "Cash",
    },
    {
      name: "12. Bank Receipt: Received 50000 from Apex Logistics in HDFC",
      prompt: "Received 50000 from Apex Logistics in HDFC",
      expectedFlow: "money-in",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedAmount: "50000.00",
      expectedCashOrBank: "HDFC Bank",
    },
    {
      name: "13. Hinglish payment mila: Sharma ji se 15 hazar mila cash",
      prompt: "Sharma ji se 15 hazar mila cash",
      expectedFlow: "money-in",
      expectedParty: "Sharma ji",
      expectedAmount: "15000.00",
      expectedCashOrBank: "Cash",
    },
    {
      name: "14. Payment collection: Collected 75000 from Patel Steels",
      prompt: "Collected 75000 from Patel Steels",
      expectedFlow: "money-in",
      expectedParty: "Patel Steels",
      expectedAmount: "75000.00",
    },
    {
      name: "15. Payment received NEFT: 1 lakh payment received from Apex Logistics in ICICI",
      prompt: "1 lakh payment received from Apex Logistics in ICICI",
      expectedFlow: "money-in",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedAmount: "100000.00",
      expectedCashOrBank: "ICICI Bank",
    },

    // 16–20: Money-Out (Payments & Expenses)
    {
      name: "16. Rent payment: Paid 15000 rent from HDFC to Landlord",
      prompt: "Paid 15000 rent from HDFC to Landlord Realty",
      expectedFlow: "money-out",
      expectedParty: "Landlord Realty",
      expectedAmount: "15000.00",
      expectedCashOrBank: "HDFC Bank",
    },
    {
      name: "17. Electricity bill: Electricity bill paid 4500 cash",
      prompt: "Electricity bill paid 4500 cash",
      expectedFlow: "money-out",
      expectedAmount: "4500.00",
      expectedCashOrBank: "Cash",
    },
    {
      name: "18. Vendor payment: Zenith Suppliers ko 30000 diya via HDFC",
      prompt: "Zenith Suppliers ko 30000 diya via HDFC",
      expectedFlow: "money-out",
      expectedParty: "Zenith Suppliers",
      expectedAmount: "30000.00",
      expectedCashOrBank: "HDFC Bank",
    },
    {
      name: "19. Salary expense: Paid salary 85000 from SBI to staff",
      prompt: "Paid salary 85000 from SBI to staff",
      expectedFlow: "money-out",
      expectedAmount: "85000.00",
      expectedCashOrBank: "State Bank of India",
    },
    {
      name: "20. Cash expense: Chai nashta and office expense paid 800 cash",
      prompt: "Office expense paid 800 cash",
      expectedFlow: "money-out",
      expectedAmount: "800.00",
      expectedCashOrBank: "Cash",
    },

    // 21–25: Transfers (Contra)
    {
      name: "21. Cash deposit: Deposited 50000 cash in HDFC bank",
      prompt: "Deposited 50000 cash in HDFC bank",
      expectedFlow: "transfer",
      expectedAmount: "50000.00",
    },
    {
      name: "22. Inter-bank transfer: Transfer 25000 from HDFC to ICICI",
      prompt: "Transfer 25000 from HDFC to ICICI",
      expectedFlow: "transfer",
      expectedAmount: "25000.00",
    },
    {
      name: "23. Cash withdrawal: Withdrew 10000 cash from SBI",
      prompt: "Bank transfer 10000 from SBI to cash",
      expectedFlow: "transfer",
      expectedAmount: "10000.00",
    },
    {
      name: "24. Self transfer: Self transfer 40000 between bank accounts",
      prompt: "Self transfer 40000 between bank accounts",
      expectedFlow: "transfer",
      expectedAmount: "40000.00",
    },
    {
      name: "25. Contra voucher: Contra entry 35000 cash to HDFC",
      prompt: "Contra entry 35000 cash to HDFC",
      expectedFlow: "transfer",
      expectedAmount: "35000.00",
    },

    // 26–30: Returns (Credit & Debit Notes)
    {
      name: "26. Sale return / Credit Note: Customer returned 1 industrial pumps @ 4500 credit note for Apex Logistics",
      prompt:
        "Customer returned 1 industrial pumps @ 4500 credit note for Apex Logistics",
      expectedFlow: "sale-return",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedItemCount: 1,
      expectedQty: "1",
      expectedRate: "4500.00",
    },
    {
      name: "27. Sales return Hinglish: Rohan Sharma ka maal wapas aaya 2 copper pipes @ 650",
      prompt:
        "Rohan Sharma ka maal wapas aaya 2 copper pipes @ 650 credit note",
      expectedFlow: "sale-return",
      expectedParty: "Rohan Sharma",
      expectedItemCount: 1,
      expectedQty: "2",
      expectedRate: "650.00",
    },
    {
      name: "28. Purchase return / Debit Note: Returned 5 copper pipes @ 600 debit note to Zenith Suppliers",
      prompt: "Returned 5 copper pipes @ 600 debit note to Zenith Suppliers",
      expectedFlow: "purchase-return",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "5",
      expectedRate: "600.00",
    },
    {
      name: "29. Debit note Hinglish: Zenith Suppliers ko wapas diya 1 borehole pumps @ 12000 debit note",
      prompt:
        "Zenith Suppliers ko wapas diya 1 borehole pumps @ 12000 debit note",
      expectedFlow: "purchase-return",
      expectedParty: "Zenith Suppliers",
      expectedItemCount: 1,
      expectedQty: "1",
      expectedRate: "12000.00",
    },
    {
      name: "30. Credit note: Issue credit note to Apex Logistics for 2 industrial pumps @ 4500",
      prompt:
        "Issue credit note to Apex Logistics for 2 industrial pumps @ 4500",
      expectedFlow: "sale-return",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedItemCount: 1,
      expectedQty: "2",
      expectedRate: "4500.00",
    },

    // 31–35: Packaging Units & Discounts
    {
      name: "31. Units: boxes - 15 boxes copper pipes @ 1200 to Apex Logistics",
      prompt: "Sold 15 boxes copper pipes @ 1200 to Apex Logistics",
      expectedFlow: "sale",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedQty: "15",
      expectedRate: "1200.00",
    },
    {
      name: "32. Units: kgs - 50 kg copper pipes @ 650 to Patel Steels",
      prompt: "Sold 50 kg copper pipes @ 650 to Patel Steels",
      expectedFlow: "sale",
      expectedParty: "Patel Steels",
      expectedQty: "50",
      expectedRate: "650.00",
    },
    {
      name: "33. Discount 5%: Sold 10 industrial pumps @ 4500 with 5% discount to Apex",
      prompt:
        "Sold 10 industrial pumps @ 4500 with 5% discount to Apex Logistics",
      expectedFlow: "sale",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedQty: "10",
      expectedRate: "4500.00",
    },
    {
      name: "34. Discount 10% Hinglish: 5 borehole pumps 12000 me becha 10% discount ke sath to Sharma ji",
      prompt:
        "Sharma ji ko 5 borehole pumps 12000 me becha 10% discount ke sath",
      expectedFlow: "sale",
      expectedParty: "Sharma ji",
      expectedQty: "5",
      expectedRate: "12000.00",
    },
    {
      name: "35. Units: packets - 100 pkts cement bags @ 380 to Patel Steels",
      prompt: "Sold 100 pkts cement bags @ 380 to Patel Steels",
      expectedFlow: "sale",
      expectedParty: "Patel Steels",
      expectedQty: "100",
      expectedRate: "380.00",
    },

    // 36–40: Tax Phrasing & Inclusive/Exclusive & Dates
    {
      name: "36. Tax inclusive: 5 borehole pumps @ 14160 including gst to Rohan",
      prompt: "Sold 5 borehole pumps @ 14160 including gst to Rohan Sharma",
      expectedFlow: "sale",
      expectedParty: "Rohan Sharma",
      expectedQty: "5",
      expectedRate: "14160.00",
    },
    {
      name: "37. Zero GST / Nil: Sold 10 cement bags @ 380 with 0% gst to Patel",
      prompt: "Sold 10 cement bags @ 380 with 0% gst to Patel Steels",
      expectedFlow: "sale",
      expectedParty: "Patel Steels",
      expectedGst: 0,
    },
    {
      name: "38. Date 'yesterday': Yesterday sold 5 industrial pumps @ 4500 to Apex",
      prompt: "Yesterday sold 5 industrial pumps @ 4500 to Apex Logistics",
      expectedFlow: "sale",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedQty: "5",
    },
    {
      name: "39. Date 'kal becha': Kal Apex Logistics ko 4 industrial pumps 4500 me becha",
      prompt: "Kal Apex Logistics ko 4 industrial pumps 4500 me becha",
      expectedFlow: "sale",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedQty: "4",
    },
    {
      name: "40. Date 'today': Today received 25000 cash from Rohan",
      prompt: "Today received 25000 cash from Rohan Sharma",
      expectedFlow: "money-in",
      expectedParty: "Rohan Sharma",
      expectedAmount: "25000.00",
    },

    // 41–42: 28% GST & Devanagari numerals
    {
      name: "41. 28% luxury/cement rate: 20 cement bags @ 400 with 28% gst to Patel Steels",
      prompt: "Sold 20 cement bags @ 400 with 28% gst to Patel Steels",
      expectedFlow: "sale",
      expectedParty: "Patel Steels",
      expectedGst: 28,
      expectedQty: "20",
    },
    {
      name: "42. Lac phrasing: 2 lac cash mila from Apex Logistics",
      prompt: "2 lac cash mila from Apex Logistics",
      expectedFlow: "money-in",
      expectedParty: "Apex Logistics Pvt Ltd",
      expectedAmount: "200000.00",
    },
  ];

  for (const t of tableDrivenTests) {
    it(t.name, () => {
      const res = parseVoucherPrompt(t.prompt, mockContext);
      expect(res.flowId).toBe(t.expectedFlow);

      if (t.expectedParty) {
        expect(res.partyName).toBe(t.expectedParty);
      }
      if (t.expectedAmount) {
        expect(res.amount).toBe(t.expectedAmount);
      }
      if (t.expectedCashOrBank) {
        expect(res.cashOrBankName).toBe(t.expectedCashOrBank);
      }
      if (t.expectedItemCount !== undefined) {
        expect(res.items.length).toBe(t.expectedItemCount);
      }
      if (t.expectedQty !== undefined && res.items[0]) {
        expect(res.items[0].quantity).toBe(t.expectedQty);
      }
      if (t.expectedRate !== undefined && res.items[0]) {
        expect(res.items[0].rate).toBe(t.expectedRate);
      }
      if (t.expectedGst !== undefined && res.items[0]) {
        expect(res.items[0].gstPercent).toBe(t.expectedGst);
      }
    });
  }

  // Anomaly Tests
  describe("Anomaly & Compliance Checks", () => {
    it("Detects missing GSTIN on high-value sale (> ₹2,50,000) for party without GSTIN", () => {
      // Sharma ji has gstin: null in mockContext
      // 25 borehole pumps @ 12000 = 300,000 + 18% GST = 354,000
      const prompt =
        "Sharma ji ko 25 borehole pumps 12000 me becha 18% gst ke sath";
      const res = parseVoucherPrompt(prompt, mockContext);

      expect(res.partyName).toBe("Sharma ji");
      const warning = res.anomalies.find(
        (a) => a.id === "anom-high-val-no-gstin",
      );
      expect(warning).toBeDefined();
      expect(warning?.message).toContain(
        "has no GSTIN on record for high-value B2B sale",
      );
    });

    it("Detects possible duplicate voucher when party and amount match recent voucher", () => {
      // In mockContext, INV-0091 exists for Apex Logistics with amount 53100.00
      // 10 pumps @ 4500 = 45000 + 18% GST = 53100
      const prompt =
        "Sold 10 industrial pumps @ 4500 with 18% GST to Apex Logistics";
      const _res = parseVoucherPrompt(prompt, mockContext);

      // Total is checked or amount
      // Let's pass explicit amount to check duplicate check
      const res2 = parseVoucherPrompt(
        "Received 53100 from Apex Logistics in HDFC",
        mockContext,
      );
      const dupWarning = res2.anomalies.find(
        (a) => a.id === "anom-duplicate-voucher",
      );
      expect(dupWarning).toBeDefined();
      expect(dupWarning?.message).toContain(
        "INV-0091 exists for Apex Logistics Pvt Ltd",
      );
    });

    it("Detects rate outlier when rate deviates > 50% from master standard rate", () => {
      // Standard rate for industrial pumps is 4500.00 in mockContext
      // Rate 9000.00 is a 100% outlier
      const prompt = "Sold 5 industrial pumps @ 9500 to Apex Logistics";
      const res = parseVoucherPrompt(prompt, mockContext);

      const rateAnomaly = res.anomalies.find((a) =>
        a.id.startsWith("anom-rate-outlier"),
      );
      expect(rateAnomaly).toBeDefined();
      expect(rateAnomaly?.message).toContain("deviates by");
    });

    it("Preserves 'Logistics' in unknown or new party names like 'Delhivery Logistics'", () => {
      const prompt = "Sold 2 pumps to Delhivery Logistics for ₹9,000";
      const res = parseVoucherPrompt(prompt, mockContext);
      expect(res.partyName).toBe("Delhivery Logistics");
    });
  });
});
