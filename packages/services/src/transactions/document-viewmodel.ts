import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  round4,
} from "@coridawn/contracts/money";
import { GST_STATE_MAP } from "@coridawn/tax";
import { computeDocument, type DocumentComputeInput } from "./document-engine";

ensureMoneyDecimalConfig();

function formatDisplayRate(val: Decimal.Value): string {
  const r = round4(val);
  const dp = Math.min(4, Math.max(2, r.decimalPlaces()));
  return formatFixed(r, dp);
}

type DocumentType = NonNullable<DocumentComputeInput["documentType"]>;

export const UPI_VPA_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiVpa(upiId?: string | null): upiId is string {
  if (!upiId) return false;
  return UPI_VPA_REGEX.test(upiId.trim());
}

export function buildUpiUri(params: {
  upiId?: string | null;
  merchantName: string;
  outstandingAmount: string | number;
  voucherNumber: string;
}): string | null {
  if (!isValidUpiVpa(params.upiId)) return null;
  const outstanding = new Decimal(params.outstandingAmount || "0");
  if (!outstanding.isFinite() || outstanding.lte(0)) return null;
  const pa = encodeURIComponent(params.upiId.trim());
  const pn = encodeURIComponent(params.merchantName.trim() || "Merchant");
  const am = formatMoney(outstanding);
  const tn = encodeURIComponent(params.voucherNumber.trim() || "Invoice");
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export interface DocumentCompanyInput {
  legalName: string;
  tradeName?: string | null;
  gstin?: string | null;
  stateCode?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  email?: string | null;
  phone?: string | null;
  upiId?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  logoUrl?: string | null;
  signatoryName?: string | null;
  signatoryImageUrl?: string | null;
  defaultTerms?: string | null;
  defaultNotes?: string | null;
}

export interface DocumentVoucherInput {
  id: string;
  voucherType: string;
  voucherNumber: string;
  date: string;
  narration?: string | null;
  status: string;
  partyName?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  totalAmount?: string | null;
  roundOff?: string | null;
  isCancelled?: boolean | null;
}

export interface DocumentVoucherLineInput {
  id: string;
  accountId: string;
  debit: string;
  credit: string;
  ledgerName?: string | null;
  narration?: string | null;
  isParty?: boolean | null;
  gstRate?: string | null;
  taxAmount?: string | null;
}

export interface DocumentStockLineInput {
  id: string;
  stockItemId?: string | null;
  stockItemName: string;
  godownId?: string | null;
  godownName?: string | null;
  batchName?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
  quantity: string;
  unitSymbol?: string | null;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  rate: string;
  amount: string;
  discount?: string | null;
  hsnSac?: string | null;
  gstRate?: string | null;
}

export interface DocumentAccountOption {
  id: string;
  name: string;
  isParty?: boolean;
  partyType?: string | null;
}

export interface DocumentStockItemOption {
  id: string;
  name: string;
  hsnSac?: string | null;
  baseUnit?: string | null;
  gstRate?: string | null;
}

export interface DocumentEInvoiceInput {
  status?: string | null;
  irn?: string | null;
  ackNo?: string | null;
  ackDate?: string | null;
  qrPayload?: string | null;
}

export interface DocumentPartyDetail {
  gstin?: string | null;
  stateCode?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface BuildDocumentViewModelInput {
  voucher: DocumentVoucherInput;
  lines: DocumentVoucherLineInput[];
  stockLines: DocumentStockLineInput[];
  accounts: DocumentAccountOption[];
  stockItems: DocumentStockItemOption[];
  company: DocumentCompanyInput;
  partyDetail?: DocumentPartyDetail | null;
  eInvoice?: DocumentEInvoiceInput | null;
  settledAmount?: string | number | null;
  computerGeneratedNoteEnabled?: boolean;
}

export interface DocumentLineItemVM {
  id: string;
  description: string;
  hsnSac: string | null;
  quantity: string;
  unit: string;
  baseQty?: string | null;
  baseUnit?: string | null;
  conversionFactor?: string | null;
  rate: string;
  discount: string;
  taxableAmount: string;
  gstRatePct: string;
  taxAmount: string;
  lineTotal: string;
  godownName: string | null;
  batchName?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
}

export interface DocumentHsnSummaryVM {
  hsnSac: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  totalTax: string;
}

export interface VoucherDocumentViewModel {
  voucherId: string;
  voucherType: string;
  voucherNumber: string;
  date: string;
  status: string;
  isCancelled: boolean;
  documentTitle: string;
  narration: string | null;
  isInterState: boolean;
  placeOfSupplyLabel: string;
  company: {
    primaryName: string;
    secondaryLegalName: string | null;
    legalName: string;
    tradeName: string | null;
    addressLine: string;
    contactLine: string;
    gstin: string | null;
    pan: string | null;
    email: string | null;
    phone: string | null;
    stateCode: string | null;
    stateLabel: string;
    logoUrl: string | null;
    upiId: string | null;
    bankName: string | null;
    bankAccountNumber: string | null;
    bankIfsc: string | null;
    signatoryName: string | null;
    signatoryImageUrl: string | null;
    defaultTerms: string | null;
    defaultNotes: string | null;
  };
  party: {
    accountId: string | null;
    name: string;
    gstin: string | null;
    address: string | null;
    email: string | null;
    phone: string | null;
    stateCode: string | null;
    stateLabel: string;
  };
  items: DocumentLineItemVM[];
  taxSummaryByHsn: DocumentHsnSummaryVM[];
  totals: {
    subtotal: string;
    discountTotal: string;
    taxableAmount: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    totalTax: string;
    roundOff: string;
    grandTotal: string;
    settledAmount: string;
    outstandingAmount: string;
    amountInWords: string;
  };
  upiUri: string | null;
  showUpiQr: boolean;
  showSignatoryImage: boolean;
  eInvoice: {
    hasIrn: boolean;
    irn: string | null;
    ackNo: string | null;
    ackDate: string | null;
    qrPayload: string | null;
  };
  showComputerGeneratedNote: boolean;
}

const NON_PARTY_LEDGER_RE =
  /\b(discount|round\s*off|cgst|sgst|utgst|igst|cess|sales account|purchase account|sales return|purchase return)\b/i;

function isTaxAccountName(
  name: string,
): "cgst" | "sgst" | "igst" | "cess" | null {
  const n = name.toLowerCase();
  if (n.includes("cgst")) return "cgst";
  if (n.includes("sgst") || n.includes("utgst")) return "sgst";
  if (n.includes("igst")) return "igst";
  if (n.includes("cess")) return "cess";
  return null;
}

function isRoundOffName(name: string): boolean {
  return /round\s*[- ]?off/i.test(name);
}

function isDiscountName(name: string): boolean {
  return (
    /^discount\s+(allowed|received)$/i.test(name.trim()) ||
    /\bdiscount\s+(allowed|received)\b/i.test(name)
  );
}

function formatStateLabel(stateCode: string | null | undefined): string {
  if (!stateCode) return "—";
  const stateName = GST_STATE_MAP.get(stateCode);
  return stateName ? `${stateName} (${stateCode})` : stateCode;
}

function documentTitleForType(voucherType: string): string {
  switch (voucherType) {
    case "sales":
      return "Tax Invoice";
    case "purchase":
      return "Purchase Bill";
    case "credit_note":
      return "Credit Note";
    case "debit_note":
      return "Debit Note";
    case "receipt":
      return "Receipt Voucher";
    case "payment":
      return "Payment Voucher";
    case "contra":
      return "Contra Voucher";
    case "journal":
      return "Journal Voucher";
    default:
      return "Accounting Voucher";
  }
}

function toDocumentType(voucherType: string): DocumentType {
  switch (voucherType) {
    case "purchase":
      return "purchase";
    case "credit_note":
      return "sale-return";
    case "debit_note":
      return "purchase-return";
    default:
      return "sale";
  }
}

function indianWordsBelow1000(n: number): string {
  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ones[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(tens[Math.floor(n / 10)]!);
    n %= 10;
  }
  if (n > 0) {
    parts.push(ones[n]!);
  }
  return parts.join(" ");
}

export function amountInWordsINR(amountStr: string | number): string {
  const dec = D(amountStr || "0")
    .abs()
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const wholeStr = formatMoney(dec);
  const [rupeesRaw, paiseRaw] = wholeStr.split(".");
  if ((rupeesRaw?.length ?? 0) > 10) {
    return `Rupees ${wholeStr} Only`;
  }
  let n = parseInt(rupeesRaw || "0", 10);
  const paise = parseInt(paiseRaw || "0", 10);

  let words: string;
  if (n === 0) {
    words = "Zero";
  } else {
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const rest = n;

    const segs: string[] = [];
    if (crore > 0) segs.push(`${indianWordsBelow1000(crore)} Crore`);
    if (lakh > 0) segs.push(`${indianWordsBelow1000(lakh)} Lakh`);
    if (thousand > 0) segs.push(`${indianWordsBelow1000(thousand)} Thousand`);
    if (rest > 0) segs.push(indianWordsBelow1000(rest));
    words = segs.join(" ");
  }

  if (paise > 0) {
    return `${words} Rupees and ${indianWordsBelow1000(paise)} Paise Only`;
  }
  return `${words} Rupees Only`;
}

export function resolveVoucherParty(
  voucher: DocumentVoucherInput,
  lines: DocumentVoucherLineInput[],
  accounts: DocumentAccountOption[],
): {
  line: DocumentVoucherLineInput | null;
  account: DocumentAccountOption | null;
  name: string;
} {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const nameOf = (l: DocumentVoucherLineInput) =>
    l.ledgerName?.trim() || accMap.get(l.accountId)?.name?.trim() || "";

  const byFlag = lines.find((l) => l.isParty === true);
  const byAccParty = lines.find(
    (l) => accMap.get(l.accountId)?.isParty === true,
  );
  const byPartyType = lines.find((l) => {
    const pt = accMap.get(l.accountId)?.partyType;
    return pt === "debtor" || pt === "creditor";
  });
  const byNonSystem = lines.find((l) => {
    const nm = nameOf(l);
    return nm.length > 0 && !NON_PARTY_LEDGER_RE.test(nm);
  });

  const line = byFlag ?? byAccParty ?? byPartyType ?? null;
  const account = line ? (accMap.get(line.accountId) ?? null) : null;

  // Never let a discount/tax/round-off ledger masquerade as party name
  const voucherParty =
    voucher.partyName?.trim() &&
    !NON_PARTY_LEDGER_RE.test(voucher.partyName.trim())
      ? voucher.partyName.trim()
      : null;

  const resolvedLineName = line ? nameOf(line) : null;
  const safeLineName =
    resolvedLineName && !NON_PARTY_LEDGER_RE.test(resolvedLineName)
      ? resolvedLineName
      : null;

  const fallbackNonSysName = byNonSystem ? nameOf(byNonSystem) : null;
  const partyName =
    safeLineName ||
    voucherParty ||
    fallbackNonSysName ||
    "Walk-in / Cash Customer";

  return { line: line ?? byNonSystem ?? null, account, name: partyName };
}

export interface PaperHeaderBranchInput {
  gstin?: string | null;
  stateCode?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
}

/**
 * Resolves the authoritative seller/company paper header strictly from `company_profile`
 * (`company` row + optional branch GSTIN), NEVER falling back to user profile fields (DEC-09 / D9).
 */
export function resolvePaperCompanyHeader(
  company: DocumentCompanyInput & { pan?: string | null },
  branch?: PaperHeaderBranchInput | null,
) {
  const legalName = company.legalName?.trim() || "";
  const tradeName = company.tradeName?.trim() || null;
  const primaryName = tradeName || legalName;
  const secondaryLegalName =
    tradeName &&
    legalName &&
    tradeName.toLowerCase() !== legalName.toLowerCase()
      ? legalName
      : null;

  const gstin = branch?.gstin?.trim() || company.gstin?.trim() || null;
  const stateCode =
    branch?.stateCode?.trim() ||
    company.stateCode?.trim() ||
    (gstin && gstin.length >= 2 ? gstin.slice(0, 2) : null) ||
    null;
  const addressLine = [
    branch?.address ?? company.address,
    branch?.city ?? company.city,
    branch?.pincode ?? company.pincode,
  ]
    .filter(Boolean)
    .join(", ");
  const email = company.email?.trim() || null;
  const phone = company.phone?.trim() || null;
  const contactLine = [
    phone ? `Phone: ${phone}` : null,
    email ? `Email: ${email}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pan =
    company.pan?.trim() ||
    (gstin && gstin.length === 15 ? gstin.slice(2, 12) : null);

  return {
    primaryName,
    secondaryLegalName,
    legalName,
    tradeName,
    gstin,
    pan,
    stateCode,
    stateLabel: formatStateLabel(stateCode),
    addressLine,
    contactLine,
    email,
    phone,
    logoUrl: company.logoUrl ?? null,
    upiId: company.upiId?.trim() || null,
    bankName: company.bankName ?? null,
    bankAccountNumber: company.bankAccountNumber ?? null,
    bankIfsc: company.bankIfsc ?? null,
    signatoryName: company.signatoryName ?? null,
    signatoryImageUrl: company.signatoryImageUrl?.trim() || null,
    defaultTerms: company.defaultTerms ?? null,
    defaultNotes: company.defaultNotes ?? null,
  };
}

export function buildVoucherDocumentViewModel(
  input: BuildDocumentViewModelInput,
): VoucherDocumentViewModel {
  const {
    voucher,
    lines,
    stockLines,
    accounts,
    stockItems,
    company,
    partyDetail,
    eInvoice,
  } = input;

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const itemMap = new Map(stockItems.map((i) => [i.id, i]));
  const resolvedParty = resolveVoucherParty(voucher, lines, accounts);

  const header = resolvePaperCompanyHeader(company);
  const companyStateCode = header.stateCode;
  const partyStateCode =
    partyDetail?.stateCode ||
    (voucher.partyGstin ? voucher.partyGstin.slice(0, 2) : null) ||
    (partyDetail?.gstin ? partyDetail.gstin.slice(0, 2) : null) ||
    (voucher.placeOfSupply && /^\d{2}$/.test(voucher.placeOfSupply)
      ? voucher.placeOfSupply
      : null) ||
    companyStateCode;

  const isCreditFlow =
    voucher.voucherType === "sales" ||
    voucher.voucherType === "purchase_return" ||
    voucher.voucherType === "debit_note";

  // Extract tax, discount, and round-off ledgers directly from actual voucher lines
  let ledgerCgst = new Decimal(0);
  let ledgerSgst = new Decimal(0);
  let ledgerIgst = new Decimal(0);
  let ledgerCess = new Decimal(0);
  let ledgerRoundOff = new Decimal(0);
  let ledgerDocDiscount = new Decimal(0);
  let hasPostedTaxLine = false;

  const revenueOrExpenseLines: Array<{
    line: DocumentVoucherLineInput;
    name: string;
    amount: Decimal;
  }> = [];

  for (const line of lines) {
    const ledgerName =
      line.ledgerName?.trim() || accMap.get(line.accountId)?.name?.trim() || "";
    if (
      resolvedParty.line &&
      line.id === resolvedParty.line.id &&
      line.isParty
    ) {
      continue;
    }
    const taxKind = isTaxAccountName(ledgerName);
    const dr = new Decimal(line.debit || "0");
    const cr = new Decimal(line.credit || "0");
    const amt = dr.gt(0) ? dr : cr;

    if (taxKind) {
      hasPostedTaxLine = true;
      if (taxKind === "cgst") ledgerCgst = ledgerCgst.plus(amt);
      else if (taxKind === "sgst") ledgerSgst = ledgerSgst.plus(amt);
      else if (taxKind === "igst") ledgerIgst = ledgerIgst.plus(amt);
      else if (taxKind === "cess") ledgerCess = ledgerCess.plus(amt);
      continue;
    }

    if (isRoundOffName(ledgerName)) {
      // For sales: Cr roundOff increases total (+), Dr roundOff reduces total (-).
      // For purchase: Dr roundOff increases total (+), Cr roundOff reduces total (-).
      const signed = isCreditFlow ? cr.minus(dr) : dr.minus(cr);
      ledgerRoundOff = ledgerRoundOff.plus(signed);
      continue;
    }

    if (isDiscountName(ledgerName)) {
      ledgerDocDiscount = ledgerDocDiscount.plus(amt);
      continue;
    }

    // Also skip the resolved party line when `isParty` was false in older rows
    if (resolvedParty.line && line.id === resolvedParty.line.id) {
      continue;
    }

    revenueOrExpenseLines.push({ line, name: ledgerName, amount: amt });
  }

  const isInterState =
    ledgerIgst.gt(0) ||
    Boolean(
      companyStateCode && partyStateCode && companyStateCode !== partyStateCode,
    );

  const items: DocumentLineItemVM[] = [];
  let taxSummaryByHsn: DocumentHsnSummaryVM[] = [];
  let subtotal = new Decimal(0);
  let discountTotal = ledgerDocDiscount;
  let taxableAmount = new Decimal(0);
  let cgstTotal = ledgerCgst;
  let sgstTotal = ledgerSgst;
  let igstTotal = ledgerIgst;
  let cessTotal = ledgerCess;
  let roundOff = ledgerRoundOff;

  if (stockLines.length > 0) {
    const computed = computeDocument({
      documentType: toDocumentType(voucher.voucherType),
      supplierStateCode: companyStateCode || "27",
      placeOfSupplyStateCode: partyStateCode || companyStateCode || "27",
      documentDiscount: ledgerDocDiscount.gt(0)
        ? formatMoney(ledgerDocDiscount)
        : "0",
      roundOffOverride: ledgerRoundOff.isZero()
        ? voucher.roundOff && !D(voucher.roundOff).isZero()
          ? voucher.roundOff
          : null
        : formatMoney(ledgerRoundOff),
      lines: stockLines.map((sl, idx) => {
        const master = sl.stockItemId ? itemMap.get(sl.stockItemId) : undefined;
        const hsn = sl.hsnSac ?? master?.hsnSac ?? undefined;
        const ratePct = sl.gstRate ?? master?.gstRate ?? "0.00";
        return {
          key: sl.id || `sl-${idx}`,
          stockItemId: sl.stockItemId ?? undefined,
          description: sl.stockItemName || master?.name || "Item",
          hsnSac: hsn,
          qty: sl.quantity || "1",
          unit: sl.unitSymbol || master?.baseUnit || "Nos",
          rate: sl.rate || "0.00",
          discountAmount: sl.discount || "0.00",
          taxRatePct: ratePct,
        };
      }),
    });

    subtotal = new Decimal(computed.totals.subtotal);
    // Keep doc discount or line discounts reflected clearly
    const computedDiscount = new Decimal(
      computed.totals.lineDiscountTotal,
    ).plus(computed.totals.docDiscountTotal);
    discountTotal = computedDiscount;
    taxableAmount = new Decimal(computed.totals.taxableAmount);

    if (!hasPostedTaxLine) {
      cgstTotal = new Decimal(computed.totals.cgstTotal);
      sgstTotal = new Decimal(computed.totals.sgstTotal);
      igstTotal = new Decimal(computed.totals.igstTotal);
      cessTotal = new Decimal(computed.totals.cessTotal);
    }

    if (
      roundOff.isZero() &&
      voucher.roundOff &&
      !new Decimal(voucher.roundOff).isZero()
    ) {
      roundOff = new Decimal(voucher.roundOff);
    }

    for (let i = 0; i < stockLines.length; i++) {
      const sl = stockLines[i]!;
      const cl = computed.lines[i];
      const master = sl.stockItemId ? itemMap.get(sl.stockItemId) : undefined;
      const lineTax = cl
        ? new Decimal(cl.cgstAmount)
            .plus(cl.sgstAmount)
            .plus(cl.igstAmount)
            .plus(cl.cessAmount)
        : new Decimal(0);

      const baseUnitSym = master?.baseUnit || null;
      const effUnit =
        sl.enteredUnitSymbol || sl.unitSymbol || baseUnitSym || "Nos";
      const factorStr = sl.conversionFactor || "1";
      const rawEnteredQty = sl.enteredQty || sl.quantity || "0";
      const rawBaseQty = sl.baseQty
        ? sl.baseQty
        : (() => {
            try {
              const f = D(factorStr);
              if (f.gt(0) && !f.eq(1)) {
                return D(rawEnteredQty).abs().times(f).toString();
              }
            } catch {
              // ignore
            }
            return null;
          })();
      const formattedBaseQty = rawBaseQty
        ? formatMoney(D(rawBaseQty).abs()).replace(/\.00$/, "")
        : null;

      items.push({
        id: sl.id,
        description: sl.stockItemName || master?.name || "Stock item",
        hsnSac: sl.hsnSac || master?.hsnSac || null,
        quantity: formatMoney(D(rawEnteredQty).abs()).replace(/\.00$/, ""),
        unit: effUnit,
        baseQty: formattedBaseQty,
        baseUnit: baseUnitSym,
        conversionFactor:
          factorStr && !D(factorStr).eq(1) ? D(factorStr).toString() : null,
        rate: formatDisplayRate(sl.ratePerEnteredUnit || sl.rate || "0"),
        discount: formatMoney(D(sl.discount || "0")),
        taxableAmount: cl ? cl.taxableValue : formatMoney(D(sl.amount || "0")),
        gstRatePct: formatMoney(D(sl.gstRate ?? master?.gstRate ?? "0")),
        taxAmount: formatMoney(lineTax),
        lineTotal: cl ? cl.lineTotal : formatMoney(D(sl.amount || "0")),
        godownName: sl.godownName ?? null,
        batchName: sl.batchName ?? null,
        manufacturingDate: sl.manufacturingDate ?? null,
        expiryDate: sl.expiryDate ?? null,
      });
    }

    taxSummaryByHsn = computed.taxSummaryByHsn.map((h) => ({
      hsnSac: h.hsnSac === "N/A" ? "—" : h.hsnSac,
      taxableAmount: h.taxableAmount,
      cgstAmount: h.cgstAmount,
      sgstAmount: h.sgstAmount,
      igstAmount: h.igstAmount,
      cessAmount: h.cessAmount,
      totalTax: h.totalTax,
    }));
  } else {
    // Non-inventory accounting voucher: never guess 0.82/0.09/0.18 or "9983".
    for (const entry of revenueOrExpenseLines) {
      const netLineAmt = entry.amount.minus(
        ledgerDocDiscount.div(Math.max(1, revenueOrExpenseLines.length)),
      );
      subtotal = subtotal.plus(entry.amount);
      taxableAmount = taxableAmount.plus(
        netLineAmt.gt(0) ? netLineAmt : entry.amount,
      );
      items.push({
        id: entry.line.id,
        description: entry.line.narration?.trim() || entry.name || "Line item",
        hsnSac: null,
        quantity: "1",
        unit: "Nos",
        rate: formatMoney(entry.amount),
        discount: "0.00",
        taxableAmount: formatMoney(entry.amount),
        gstRatePct: entry.line.gstRate
          ? formatMoney(D(entry.line.gstRate))
          : "0.00",
        taxAmount: entry.line.taxAmount
          ? formatMoney(D(entry.line.taxAmount))
          : "0.00",
        lineTotal: formatMoney(entry.amount),
        godownName: null,
        batchName: null,
        manufacturingDate: null,
        expiryDate: null,
      });
    }
    if (revenueOrExpenseLines.length === 0) {
      // Fallback when only a single party/total line is stored
      const fallbackTotal = new Decimal(voucher.totalAmount || "0").minus(
        cgstTotal
          .plus(sgstTotal)
          .plus(igstTotal)
          .plus(cessTotal)
          .plus(roundOff),
      );
      subtotal = fallbackTotal.gte(0)
        ? fallbackTotal
        : new Decimal(voucher.totalAmount || "0");
      taxableAmount = subtotal;
    } else if (ledgerDocDiscount.gt(0)) {
      taxableAmount = Decimal.max(0, subtotal.minus(ledgerDocDiscount));
    }
    if (
      roundOff.isZero() &&
      voucher.roundOff &&
      !new Decimal(voucher.roundOff).isZero()
    ) {
      roundOff = new Decimal(voucher.roundOff);
    }
  }

  const totalTax = cgstTotal.plus(sgstTotal).plus(igstTotal).plus(cessTotal);
  const computedGrand = taxableAmount.plus(totalTax).plus(roundOff);
  const storedGrand = voucher.totalAmount
    ? new Decimal(voucher.totalAmount)
    : computedGrand;
  const grandTotal =
    storedGrand.gt(0) && computedGrand.minus(storedGrand).abs().lte("0.05")
      ? storedGrand
      : computedGrand;

  const settled = new Decimal(input.settledAmount || "0");
  const outstanding = Decimal.max(0, grandTotal.minus(settled));

  const isVoid = voucher.status === "reversed" || Boolean(voucher.isCancelled);
  const upiUri = !isVoid
    ? buildUpiUri({
        upiId: company.upiId,
        merchantName: header.primaryName,
        outstandingAmount: formatMoney(outstanding),
        voucherNumber: voucher.voucherNumber,
      })
    : null;

  const hasIrn = Boolean(
    eInvoice?.irn && (eInvoice.status === "generated" || eInvoice.qrPayload),
  );
  const showComputerGeneratedNote =
    hasIrn || Boolean(input.computerGeneratedNoteEnabled);

  const partyGstin = voucher.partyGstin || partyDetail?.gstin || null;

  return {
    voucherId: voucher.id,
    voucherType: voucher.voucherType,
    voucherNumber: voucher.voucherNumber,
    date: voucher.date,
    status: voucher.status,
    isCancelled: Boolean(voucher.isCancelled),
    documentTitle: documentTitleForType(voucher.voucherType),
    narration: voucher.narration ?? null,
    isInterState,
    placeOfSupplyLabel: formatStateLabel(
      voucher.placeOfSupply && /^\d{2}$/.test(voucher.placeOfSupply)
        ? voucher.placeOfSupply
        : partyStateCode || companyStateCode,
    ),
    company: {
      primaryName: header.primaryName,
      secondaryLegalName: header.secondaryLegalName,
      legalName: header.legalName,
      tradeName: header.tradeName,
      addressLine: header.addressLine,
      contactLine: header.contactLine,
      gstin: header.gstin,
      pan: header.pan,
      email: header.email,
      phone: header.phone,
      stateCode: header.stateCode,
      stateLabel: header.stateLabel,
      logoUrl: header.logoUrl,
      upiId: header.upiId,
      bankName: header.bankName,
      bankAccountNumber: header.bankAccountNumber,
      bankIfsc: header.bankIfsc,
      signatoryName: header.signatoryName,
      signatoryImageUrl: header.signatoryImageUrl,
      defaultTerms: header.defaultTerms,
      defaultNotes: header.defaultNotes,
    },
    party: {
      accountId:
        resolvedParty.account?.id ?? resolvedParty.line?.accountId ?? null,
      name: resolvedParty.name,
      gstin: partyGstin,
      address: partyDetail?.address ?? null,
      email: partyDetail?.email ?? null,
      phone: partyDetail?.phone ?? null,
      stateCode: partyStateCode,
      stateLabel: formatStateLabel(partyStateCode),
    },
    items,
    taxSummaryByHsn,
    totals: {
      subtotal: formatMoney(subtotal),
      discountTotal: formatMoney(discountTotal),
      taxableAmount: formatMoney(taxableAmount),
      cgstTotal: formatMoney(cgstTotal),
      sgstTotal: formatMoney(sgstTotal),
      igstTotal: formatMoney(igstTotal),
      cessTotal: formatMoney(cessTotal),
      totalTax: formatMoney(totalTax),
      roundOff: formatMoney(roundOff),
      grandTotal: formatMoney(grandTotal),
      settledAmount: formatMoney(settled),
      outstandingAmount: formatMoney(outstanding),
      amountInWords: amountInWordsINR(formatMoney(grandTotal)),
    },
    upiUri,
    showUpiQr: Boolean(upiUri),
    showSignatoryImage: Boolean(company.signatoryImageUrl?.trim()),
    eInvoice: {
      hasIrn,
      irn: eInvoice?.irn ?? null,
      ackNo: eInvoice?.ackNo ?? null,
      ackDate: eInvoice?.ackDate ?? null,
      qrPayload: eInvoice?.qrPayload ?? null,
    },
    showComputerGeneratedNote,
  };
}

function pdfText(text: string): string {
  const ascii = text
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  return `(${ascii})`;
}

export type PdfPaperFormat =
  | "a4"
  | "a4-landscape"
  | "a5"
  | "a5-landscape"
  | "letter"
  | "thermal-80"
  | "thermal-58";

const PDF_MEDIABOX_PT: Record<
  Exclude<PdfPaperFormat, "thermal-80" | "thermal-58">,
  [number, number]
> = {
  a4: [595.28, 841.89],
  "a4-landscape": [841.89, 595.28],
  a5: [419.53, 595.28],
  "a5-landscape": [595.28, 419.53],
  letter: [612, 792],
};

export interface RenderVoucherPdfOptions {
  format?: PdfPaperFormat;
}

/**
 * Pure TypeScript PDF 1.4 renderer driven directly by VoucherDocumentViewModel so PDF
 * downloads and email attachments match print and Voucher Studio to the paisa.
 * Supports multi-page A4 pagination and 80mm / 58mm thermal receipt roll widths.
 */
export function renderVoucherPdfBuffer(
  vm: VoucherDocumentViewModel,
  options?: RenderVoucherPdfOptions,
): Buffer {
  const format: PdfPaperFormat = options?.format ?? "a4";

  const assemblePdf = (
    pageStreams: string[],
    mediaWidth: number,
    mediaHeight: number,
  ): Buffer => {
    const pageObjIds: number[] = [];
    const pageAndStreamObjects: string[] = [];
    for (let i = 0; i < pageStreams.length; i++) {
      const pageId = 5 + i * 2;
      const streamId = 6 + i * 2;
      const content = pageStreams[i] ?? "";
      const len = Buffer.byteLength(content, "utf8");
      pageObjIds.push(pageId);
      pageAndStreamObjects.push(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${mediaWidth} ${mediaHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>\nendobj\n`,
        `${streamId} 0 obj\n<< /Length ${len} >>\nstream\n${content}\nendstream\nendobj\n`,
      );
    }

    const objects: string[] = [
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj\n`,
      "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
      "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
      ...pageAndStreamObjects,
    ];

    let body = "%PDF-1.4\n";
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(body, "utf8"));
      body += obj;
    }
    const xrefOffset = Buffer.byteLength(body, "utf8");
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(body + xref + trailer, "utf8");
  };

  if (format === "thermal-80" || format === "thermal-58") {
    const is58 = format === "thermal-58";
    const pageW = is58 ? 164.41 : 226.77;
    const marginX = 8;
    const rightX = pageW - marginX;
    const maxChars = is58 ? 26 : 38;
    const pageH = Math.max(420, 260 + vm.items.length * 26);
    const ops: string[] = [];
    let ty = pageH - 22;

    const tText = (
      x: number,
      font: "F1" | "F2",
      size: number,
      text: string,
      yy = ty,
    ) => {
      ops.push(
        `BT /${font} ${size} Tf 1 0 0 1 ${x} ${yy} Tm ${pdfText(text)} Tj ET`,
      );
    };
    const tLine = (yy = ty) => {
      ops.push(`0.5 w ${marginX} ${yy} m ${rightX} ${yy} l S`);
    };

    tText(
      marginX,
      "F2",
      is58 ? 9 : 11,
      vm.company.legalName.toUpperCase().slice(0, maxChars),
    );
    ty -= 12;
    if (vm.company.gstin) {
      tText(marginX, "F1", 7, `GSTIN: ${vm.company.gstin}`);
      ty -= 10;
    }
    tText(
      marginX,
      "F2",
      8,
      `${vm.documentTitle} #${vm.voucherNumber}`.slice(0, maxChars),
    );
    ty -= 10;
    tText(marginX, "F1", 7, `Date: ${vm.date}`);
    ty -= 10;
    if (vm.party.name) {
      tText(marginX, "F1", 7, `Party: ${vm.party.name}`.slice(0, maxChars));
      ty -= 10;
    }
    tLine(ty);
    ty -= 12;

    for (const item of vm.items) {
      tText(marginX, "F2", 7.5, item.description.slice(0, maxChars));
      ty -= 10;
      tText(
        marginX,
        "F1",
        7,
        `${item.quantity} ${item.unit}${
          item.conversionFactor &&
          item.baseQty &&
          item.baseUnit &&
          item.unit.toLowerCase() !== item.baseUnit.toLowerCase()
            ? ` (${item.baseQty} ${item.baseUnit})`
            : ""
        } x Rs.${item.rate} (${D(item.gstRatePct || "0").toString()}%)`.slice(
          0,
          is58 ? 20 : 28,
        ),
      );
      tText(is58 ? 114 : 162, "F2", 7.5, `Rs.${item.taxableAmount}`);
      ty -= 13;
    }

    tLine(ty + 4);
    ty -= 10;
    tText(marginX, "F1", 7.5, "Taxable:");
    tText(is58 ? 114 : 162, "F1", 7.5, `Rs.${vm.totals.taxableAmount}`);
    ty -= 10;
    const taxSum = formatMoney(
      D(vm.totals.cgstTotal)
        .plus(vm.totals.sgstTotal)
        .plus(vm.totals.igstTotal)
        .plus(vm.totals.cessTotal),
    );
    tText(marginX, "F1", 7.5, "GST:");
    tText(is58 ? 114 : 162, "F1", 7.5, `Rs.${taxSum}`);
    ty -= 12;
    tText(marginX, "F2", is58 ? 8.5 : 9.5, "TOTAL:");
    tText(
      is58 ? 110 : 156,
      "F2",
      is58 ? 8.5 : 9.5,
      `Rs.${vm.totals.grandTotal}`,
    );
    ty -= 16;
    if (vm.showUpiQr && vm.company.upiId) {
      tText(marginX, "F1", 7, `UPI: ${vm.company.upiId}`.slice(0, maxChars));
      ty -= 12;
    }
    tText(marginX, "F2", 7.5, "THANK YOU! VISIT AGAIN");

    return assemblePdf([ops.join("\n")], pageW, pageH);
  }

  // A4 Multi-page Renderer (595 x 842 pt)
  const pagesOps: string[][] = [[]];
  let currentOps = pagesOps[0]!;
  let y = 795;

  const drawText = (
    x: number,
    font: "F1" | "F2",
    size: number,
    text: string,
    yy = y,
  ) => {
    currentOps.push(
      `BT /${font} ${size} Tf 1 0 0 1 ${x} ${yy} Tm ${pdfText(text)} Tj ET`,
    );
  };
  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width = 0.7,
  ) => {
    currentOps.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  const drawTableHeader = () => {
    drawLine(40, y, 555, y, 1);
    y -= 14;
    drawText(40, "F2", 9, "#");
    drawText(58, "F2", 9, "Item & Description");
    drawText(250, "F2", 9, "HSN");
    drawText(305, "F2", 9, "Qty");
    drawText(365, "F2", 9, "Rate");
    drawText(435, "F2", 9, "GST");
    drawText(480, "F2", 9, "Amount");
    y -= 6;
    drawLine(40, y, 555, y, 1);
    y -= 14;
  };

  const startContinuationPage = () => {
    currentOps = [];
    pagesOps.push(currentOps);
    y = 795;
    drawText(
      40,
      "F2",
      11,
      `${vm.company.legalName.toUpperCase()} — ${vm.documentTitle} #${vm.voucherNumber} (cont.)`,
      y,
    );
    y -= 18;
  };

  drawText(40, "F2", 16, vm.company.legalName.toUpperCase(), y);
  drawText(410, "F2", 14, vm.documentTitle.toUpperCase(), y);
  y -= 16;

  if (vm.company.addressLine) {
    drawText(40, "F1", 9, vm.company.addressLine.slice(0, 72), y);
  }
  drawText(410, "F1", 9, `Invoice No: ${vm.voucherNumber}`, y);
  y -= 13;

  const gstState = [
    vm.company.gstin ? `GSTIN: ${vm.company.gstin}` : null,
    `State: ${vm.company.stateLabel}`,
  ]
    .filter(Boolean)
    .join(" | ");
  drawText(40, "F1", 9, gstState, y);
  drawText(410, "F1", 9, `Date: ${vm.date}`, y);
  y -= 13;

  if (vm.company.contactLine) {
    drawText(40, "F1", 8, vm.company.contactLine.slice(0, 72), y);
  }
  drawText(410, "F1", 9, `Place of Supply: ${vm.placeOfSupplyLabel}`, y);
  y -= 12;

  drawLine(40, y, 555, y, 1.2);
  y -= 16;

  drawText(40, "F2", 9, "BILLED TO", y);
  drawText(310, "F2", 9, "DOCUMENT STATUS", y);
  y -= 13;
  drawText(40, "F2", 11, vm.party.name, y);
  drawText(310, "F1", 9, `Status: ${vm.status.toUpperCase()}`, y);
  y -= 13;

  if (vm.party.gstin) {
    drawText(40, "F1", 9, `GSTIN: ${vm.party.gstin}`, y);
    y -= 12;
  }
  if (vm.party.address) {
    drawText(40, "F1", 9, vm.party.address.slice(0, 56), y);
    y -= 12;
  }
  drawText(40, "F1", 9, `State: ${vm.party.stateLabel}`, y);
  y -= 14;

  drawTableHeader();

  for (let idx = 0; idx < vm.items.length; idx++) {
    if (y < 95) {
      startContinuationPage();
      drawTableHeader();
    }
    const item = vm.items[idx]!;
    const gstDec = D(item.gstRatePct || "0");
    drawText(40, "F1", 9, String(idx + 1));
    drawText(58, "F1", 9, item.description.slice(0, 32));
    drawText(250, "F1", 9, (item.hsnSac || "-").slice(0, 8));
    drawText(305, "F1", 9, `${item.quantity} ${item.unit}`.slice(0, 12));
    drawText(365, "F1", 9, `Rs. ${item.rate}`);
    drawText(
      435,
      "F1",
      9,
      `${gstDec.isInteger() ? gstDec.toString() : formatMoney(gstDec)}%`,
    );
    drawText(480, "F1", 9, `Rs. ${item.taxableAmount}`);
    if (
      item.conversionFactor &&
      item.baseQty &&
      item.baseUnit &&
      item.unit.toLowerCase() !== item.baseUnit.toLowerCase()
    ) {
      y -= 11;
      drawText(
        305,
        "F1",
        7.5,
        `(= ${item.baseQty} ${item.baseUnit})`.slice(0, 20),
      );
    }
    y -= 15;
  }

  if (y < 230) {
    startContinuationPage();
  }

  y -= 6;
  drawLine(40, y, 555, y, 0.8);
  y -= 16;

  drawText(340, "F1", 9, "Taxable Amount:", y);
  drawText(485, "F2", 9, `Rs. ${vm.totals.taxableAmount}`, y);
  y -= 13;

  if (!new Decimal(vm.totals.discountTotal).isZero()) {
    drawText(340, "F1", 9, "Discount:", y);
    drawText(485, "F1", 9, `-Rs. ${vm.totals.discountTotal}`, y);
    y -= 13;
  }

  if (!new Decimal(vm.totals.cgstTotal).isZero()) {
    drawText(340, "F1", 9, "CGST:", y);
    drawText(485, "F1", 9, `Rs. ${vm.totals.cgstTotal}`, y);
    y -= 13;
  }
  if (!new Decimal(vm.totals.sgstTotal).isZero()) {
    drawText(340, "F1", 9, "SGST / UTGST:", y);
    drawText(485, "F1", 9, `Rs. ${vm.totals.sgstTotal}`, y);
    y -= 13;
  }
  if (!new Decimal(vm.totals.igstTotal).isZero()) {
    drawText(340, "F1", 9, "IGST:", y);
    drawText(485, "F1", 9, `Rs. ${vm.totals.igstTotal}`, y);
    y -= 13;
  }
  if (!new Decimal(vm.totals.cessTotal).isZero()) {
    drawText(340, "F1", 9, "Cess:", y);
    drawText(485, "F1", 9, `Rs. ${vm.totals.cessTotal}`, y);
    y -= 13;
  }
  if (!new Decimal(vm.totals.roundOff).isZero()) {
    const r = new Decimal(vm.totals.roundOff);
    drawText(340, "F1", 9, "Round Off:", y);
    drawText(
      485,
      "F1",
      9,
      `${r.isPositive() ? "+" : "-"}Rs. ${formatMoney(r.abs())}`,
      y,
    );
    y -= 13;
  }

  drawLine(340, y + 4, 555, y + 4, 1);
  y -= 10;
  drawText(340, "F2", 11, "GRAND TOTAL:", y);
  drawText(485, "F2", 11, `Rs. ${vm.totals.grandTotal}`, y);
  y -= 18;

  drawText(
    40,
    "F2",
    9,
    `Amount Chargeable (in words): ${vm.totals.amountInWords}`,
    y,
  );
  y -= 24;

  if (vm.showUpiQr && vm.company.upiId) {
    drawText(
      40,
      "F2",
      9,
      `UPI ID: ${vm.company.upiId} (Outstanding: Rs. ${vm.totals.outstandingAmount})`,
      y,
    );
    y -= 14;
  }

  if (vm.eInvoice.hasIrn && vm.eInvoice.irn) {
    drawText(40, "F1", 8, `IRN: ${vm.eInvoice.irn}`, y);
    y -= 14;
  }

  drawText(400, "F2", 9, `For ${vm.company.legalName}`, y);
  y -= 28;
  drawLine(400, y + 8, 555, y + 8, 0.7);
  drawText(
    400,
    "F1",
    8,
    vm.company.signatoryName || "Authorised Signatory",
    y - 2,
  );

  if (vm.showComputerGeneratedNote) {
    drawText(
      40,
      "F1",
      8,
      "This is an electronically generated tax document and does not require a physical signature.",
      y - 16,
    );
  }

  if (pagesOps.length > 1) {
    for (let i = 0; i < pagesOps.length; i++) {
      pagesOps[i]!.push(
        `BT /F1 8 Tf 1 0 0 1 490 28 Tm ${pdfText(`Page ${i + 1} of ${pagesOps.length}`)} Tj ET`,
      );
    }
  }

  const [mediaW, mediaH] = PDF_MEDIABOX_PT[format] ?? PDF_MEDIABOX_PT.a4;
  return assemblePdf(
    pagesOps.map((p) => p.join("\n")),
    mediaW,
    mediaH,
  );
}
