export interface GoldenLine {
  description: string;
  hsnSac: string;
  qty: string;
  unit: string;
  rate: string;
  discountPct?: string;
  discountAmt?: string;
  taxRatePct: string;
  isTaxInclusive?: boolean;
}

export interface GoldenCase {
  id: string;
  title: string;
  isInterState: boolean;
  isReverseCharge?: boolean;
  documentDiscount?: string;
  lines: GoldenLine[];
  expected: {
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    totalTax: string;
    roundOff: string;
    grandTotal: string;
    amountInWords?: string;
  };
}

export const GOLDEN_CASES: Record<string, GoldenCase> = {
  G1: {
    id: "G1",
    title: "Intra-state standard 18% (10 x 4500)",
    isInterState: false,
    lines: [
      {
        description: "Industrial Pumps Model X",
        hsnSac: "8413",
        qty: "10",
        unit: "Nos",
        rate: "4500.00",
        taxRatePct: "18.00",
      },
    ],
    expected: {
      taxableAmount: "45,000.00",
      cgstAmount: "4,050.00",
      sgstAmount: "4,050.00",
      igstAmount: "0.00",
      totalTax: "8,100.00",
      roundOff: "0.00",
      grandTotal: "53,100.00",
      amountInWords: "Fifty Three Thousand One Hundred Rupees Only",
    },
  },
  G2: {
    id: "G2",
    title: "Inter-state standard 18% (10 x 4500)",
    isInterState: true,
    lines: [
      {
        description: "Industrial Pumps Model X",
        hsnSac: "8413",
        qty: "10",
        unit: "Nos",
        rate: "4500.00",
        taxRatePct: "18.00",
      },
    ],
    expected: {
      taxableAmount: "45,000.00",
      cgstAmount: "0.00",
      sgstAmount: "0.00",
      igstAmount: "8,100.00",
      totalTax: "8,100.00",
      roundOff: "0.00",
      grandTotal: "53,100.00",
      amountInWords: "Fifty Three Thousand One Hundred Rupees Only",
    },
  },
  G3: {
    id: "G3",
    title: "Tax-inclusive 53,100 @ 18%",
    isInterState: false,
    lines: [
      {
        description: "Industrial Pumps Model X",
        hsnSac: "8413",
        qty: "1",
        unit: "Nos",
        rate: "53100.00",
        taxRatePct: "18.00",
        isTaxInclusive: true,
      },
    ],
    expected: {
      taxableAmount: "45,000.00",
      cgstAmount: "4,050.00",
      sgstAmount: "4,050.00",
      igstAmount: "0.00",
      totalTax: "8,100.00",
      roundOff: "0.00",
      grandTotal: "53,100.00",
    },
  },
  G5_DOWN: {
    id: "G5_DOWN",
    title: "Round off downward (47.20 -> 47.00)",
    isInterState: false,
    lines: [
      {
        description: "Precision Pin 10mm",
        hsnSac: "8482",
        qty: "10",
        unit: "Nos",
        rate: "4.00",
        taxRatePct: "18.00",
      },
    ],
    expected: {
      taxableAmount: "40.00",
      cgstAmount: "3.60",
      sgstAmount: "3.60",
      igstAmount: "0.00",
      totalTax: "7.20",
      roundOff: "-0.20",
      grandTotal: "47.00",
    },
  },
};
