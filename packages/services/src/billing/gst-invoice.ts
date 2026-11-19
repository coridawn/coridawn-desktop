import Decimal from "decimal.js";

export interface PlatformGstInvoiceInput {
  companyId: string;
  customerName: string;
  customerGstin?: string | null;
  customerStateCode: string; // 2-digit code e.g. "27" (Maharashtra), "07" (Delhi)
  customerAddress?: string;
  planName: string;
  interval: "monthly" | "yearly";
  baseAmount: string; // e.g. "3999.00"
  invoiceSequence: number;
}

export interface PlatformGstInvoice {
  invoiceNumber: string;
  date: string;
  sac: string; // SAC 998313 (IT Software as a Service)
  supplier: {
    legalName: string;
    tradeName: string;
    gstin: string;
    pan: string;
    address: string;
    stateCode: string;
  };
  recipient: {
    name: string;
    gstin: string | null;
    stateCode: string;
    isB2b: boolean;
  };
  lineItem: {
    description: string;
    sac: string;
    taxableValue: string;
    cgstRate: number;
    cgstAmount: string;
    sgstRate: number;
    sgstAmount: string;
    igstRate: number;
    igstAmount: string;
    totalAmount: string;
  };
  totalTaxable: string;
  totalTax: string;
  grandTotal: string;
  amountInWords: string;
}

const PLATFORM_SUPPLIER = {
  legalName: "Indisoftpro Technologies Private Limited",
  tradeName: "Indisoftpro Accounting",
  gstin: "27AABCI1234F1Z5",
  pan: "AABCI1234F",
  address: "IndiQube Delta, B-Wing, Pune, Maharashtra 411014",
  stateCode: "27", // Maharashtra
};

export function generatePlatformSubscriptionGstInvoice(
  input: PlatformGstInvoiceInput,
): PlatformGstInvoice {
  const isIntraState = input.customerStateCode === PLATFORM_SUPPLIER.stateCode;
  const taxable = new Decimal(input.baseAmount);
  const isB2b = Boolean(
    input.customerGstin && input.customerGstin.trim().length === 15,
  );

  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;
  let cgstAmount = new Decimal(0);
  let sgstAmount = new Decimal(0);
  let igstAmount = new Decimal(0);

  if (isIntraState) {
    cgstRate = 9;
    sgstRate = 9;
    cgstAmount = taxable.times(0.09).toDecimalPlaces(2);
    sgstAmount = taxable.times(0.09).toDecimalPlaces(2);
  } else {
    igstRate = 18;
    igstAmount = taxable.times(0.18).toDecimalPlaces(2);
  }

  const totalTax = cgstAmount.plus(sgstAmount).plus(igstAmount);
  const grandTotal = taxable.plus(totalTax);

  const seqStr = String(input.invoiceSequence).padStart(4, "0");
  const invoiceNumber = `ISP/26-27/${seqStr}`;

  return {
    invoiceNumber,
    date: new Date().toISOString().slice(0, 10),
    sac: "998313",
    supplier: PLATFORM_SUPPLIER,
    recipient: {
      name: input.customerName,
      gstin: isB2b ? input.customerGstin! : null,
      stateCode: input.customerStateCode,
      isB2b,
    },
    lineItem: {
      description: `Indisoftpro SaaS Subscription - ${input.planName.toUpperCase()} Plan (${input.interval})`,
      sac: "998313",
      taxableValue: taxable.toFixed(2),
      cgstRate,
      cgstAmount: cgstAmount.toFixed(2),
      sgstRate,
      sgstAmount: sgstAmount.toFixed(2),
      igstRate,
      igstAmount: igstAmount.toFixed(2),
      totalAmount: grandTotal.toFixed(2),
    },
    totalTaxable: taxable.toFixed(2),
    totalTax: totalTax.toFixed(2),
    grandTotal: grandTotal.toFixed(2),
    amountInWords: `INR ${grandTotal.toFixed(2)} Only`,
  };
}
