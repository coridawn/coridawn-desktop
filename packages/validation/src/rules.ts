import Decimal from "decimal.js";
import { findTdsTcsRule, resolvePartyPan } from "@coridawn/tax";
import {
  checkGstinExtended,
  checkHsnSacFormat,
  checkIfscFormat,
  checkPanFormat,
  checkPinCodeMatch,
  checkTanFormat,
  checkUdyamFormat,
  checkUpiVpaFormat,
  GST_VOUCHER_NO_REGEX,
} from "./indian-formats";
import {
  summarizeIssues,
  type ValidationIssue,
  type ValidationSummary,
} from "./types";

export interface VoucherValidationInput {
  flowId:
    | "sale"
    | "purchase"
    | "money-in"
    | "money-out"
    | "adjustment"
    | "transfer"
    | "sale-return"
    | "purchase-return";
  date: string;
  today?: string;
  fyFrom?: string;
  fyTo?: string;
  lockedUptoDate?: string | null;
  voucherNumber?: string;
  voucherNumberUnique?: boolean;
  customVoucherNumber?: boolean;
  supplierBillNumber?: string;
  supplierDuplicateBillFound?: boolean;
  party?: {
    id?: string;
    name?: string;
    partyType?: string | null;
    gstin?: string | null;
    gstinStatus?: string | null;
    gstTaxpayerType?: string | null;
    gstRegistrationType?: string | null;
    pan?: string | null;
    aadhaarSeedingStatus?: string | null;
    gstReturnStatus?: { itcRiskStatus?: string | null } | null;
    stateCode?: string | null;
    creditLimit?: string | null;
    outstanding?: string | null;
    creditPeriodDays?: number | null;
    isMsme?: boolean;
  } | null;
  placeOfSupplyStateCode?: string | null;
  companyStateCode?: string | null;
  turnoverAbove5Cr?: boolean;
  isServiceVoucher?: boolean;
  isReverseCharge?: boolean;
  items?: Array<{
    key?: string;
    description?: string;
    quantity?: string;
    rate?: string;
    stockItemId?: string | null;
    hsnSac?: string | null;
    taxRatePct?: string | number;
    availableStock?: string | null;
    negativeStockPolicy?: "block" | "warn" | "allow";
  }>;
  journalLines?: Array<{
    accountId?: string;
    accountName?: string;
    debit?: string;
    credit?: string;
  }>;
  cashAccountId?: string;
  toAccountId?: string;
  grandTotal?: string;
  roundOff?: string;
  tdsSectionCode?: string | null;
  tcsSectionCode?: string | null;
  creditPeriodDays?: number | null;
}

function diffDays(aIso: string, bIso: string): number {
  const a = Date.parse(`${aIso}T00:00:00Z`);
  const b = Date.parse(`${bIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((a - b) / 86_400_000);
}

export function validateVoucherCandidate(
  input: VoucherValidationInput,
): ValidationSummary {
  const issues: ValidationIssue[] = [];
  const today = input.today ?? new Date().toISOString().slice(0, 10);

  // 1. Date vs Financial Year / Period Lock / Future / Backdated
  if (input.lockedUptoDate && input.date <= input.lockedUptoDate) {
    issues.push({
      id: "date-period-locked",
      code: "PERIOD_LOCKED",
      severity: "blocking",
      field: "date",
      targetId: "voucher-date-input",
      title: "Period locked",
      messageEn: `Books are locked up to ${input.lockedUptoDate}. Pick a date after ${input.lockedUptoDate}.`,
      messageHi: `${input.lockedUptoDate} तक खाते लॉक हैं। इसके बाद की तारीख चुनें।`,
    });
  }
  if (
    input.fyFrom &&
    input.fyTo &&
    (input.date < input.fyFrom || input.date > input.fyTo)
  ) {
    issues.push({
      id: "date-outside-fy",
      code: "OUT_OF_FY",
      severity: "warning",
      field: "date",
      targetId: "voucher-date-input",
      title: "Date outside active financial year",
      messageEn: `${input.date} falls outside FY ${input.fyFrom} to ${input.fyTo}. Check before posting.`,
      messageHi: `तारीख ${input.date} चुने गए वित्तीय वर्ष (${input.fyFrom}–${input.fyTo}) से बाहर है।`,
    });
  }
  const futureDays = diffDays(input.date, today);
  if (futureDays > 7) {
    issues.push({
      id: "date-future",
      code: "FUTURE_DATE",
      severity: "warning",
      field: "date",
      targetId: "voucher-date-input",
      title: "Post-dated entry",
      messageEn: `Date is ${futureDays} days in the future. Confirm this is intentional.`,
      messageHi: `तारीख आज से ${futureDays} दिन आगे की है। पोस्ट करने से पहले जांच लें।`,
    });
  } else if (futureDays < -90) {
    issues.push({
      id: "date-backdated",
      code: "BACKDATED_ENTRY",
      severity: "warning",
      field: "date",
      targetId: "voucher-date-input",
      title: "Backdated entry (> 90 days)",
      messageEn: `Entry is dated ${Math.abs(futureDays)} days ago, which may impact closed GST periods.`,
      messageHi: `यह एंट्री ${Math.abs(futureDays)} दिन पुरानी है, जिससे पुराने GST रिटर्न प्रभावित हो सकते हैं।`,
    });
  }

  // 2. Voucher number rules
  if (input.voucherNumberUnique === false) {
    issues.push({
      id: "dup-voucher-no",
      code: "DUPLICATE_VOUCHER_NO",
      severity: "blocking",
      field: "voucherNumber",
      targetId: "voucher-number-button",
      title: "Duplicate document number",
      messageEn:
        "This voucher number is already used. Pick the next serial number.",
      messageHi: "यह वाउचर नंबर पहले से उपयोग में है। अगला नंबर चुनें।`,",
    });
  }
  if (input.customVoucherNumber && input.voucherNumber) {
    const clean = input.voucherNumber.trim().toUpperCase();
    if (!GST_VOUCHER_NO_REGEX.test(clean)) {
      issues.push({
        id: "bad-voucher-format",
        code: "INVALID_VOUCHER_NO",
        severity: "blocking",
        field: "voucherNumber",
        targetId: "voucher-number-button",
        title: "Invalid document number format (CGST Rule 46)",
        messageEn: "Use up to 16 chars containing only A-Z, 0-9, / or -.",
        messageHi: "केवल 16 अक्षर (A-Z, 0-9, / या -) का उपयोग करें।",
        fix: {
          label: "Normalize format",
          actionType: "normalize_number",
          patch: {
            voucherNumber: clean.replace(/[^A-Z0-9/-]/g, "").slice(0, 16),
          },
        },
      });
    }
  }

  // 3. Party Group Check & Duplicate Supplier Bill #
  const requiresParty = [
    "sale",
    "purchase",
    "sale-return",
    "purchase-return",
    "money-in",
    "money-out",
  ].includes(input.flowId);
  if (requiresParty && !input.party) {
    issues.push({
      id: "missing-party",
      code: "MISSING_PARTY",
      severity: "blocking",
      field: "partyAccountId",
      targetId: "party-picker-button",
      title: "Missing party",
      messageEn: "Select a customer or supplier ledger before posting.",
      messageHi: "पोस्ट करने से पहले ग्राहक या सप्लायर चुनें।",
    });
  } else if (input.party?.partyType) {
    const expectSide =
      input.flowId === "purchase" ||
      input.flowId === "purchase-return" ||
      input.flowId === "money-out"
        ? "creditor"
        : "debtor";
    if (input.party.partyType !== expectSide) {
      issues.push({
        id: "wrong-party-group",
        code: "WRONG_PARTY_GROUP",
        severity: "blocking",
        field: "partyAccountId",
        targetId: "party-picker-button",
        title: "Wrong party group",
        messageEn: `"${input.party.name ?? "Selected party"}" belongs to ${input.party.partyType === "creditor" ? "Suppliers" : "Customers"}, not expected side.`,
        messageHi: "चुना गया खाता गलत ग्रुप (Customer/Supplier) में है।",
      });
    }
  }

  if (
    input.flowId === "purchase" &&
    input.supplierDuplicateBillFound &&
    input.supplierBillNumber?.trim()
  ) {
    issues.push({
      id: "dup-supplier-bill",
      code: "DUPLICATE_SUPPLIER_BILL",
      severity: "warning",
      field: "reference",
      targetId: "supplier-bill-input",
      title: "Duplicate supplier bill number",
      messageEn: `Bill "${input.supplierBillNumber}" was already booked for this supplier.`,
      messageHi: `इस सप्लायर का बिल नंबर "${input.supplierBillNumber}" पहले भी दर्ज हो चुका है।`,
    });
  }

  // 4. GSTIN vs Place of Supply mismatch
  if (input.party?.gstin) {
    const gstCheck = checkGstinExtended(input.party.gstin, {
      expectedStateCode: input.party.stateCode ?? input.placeOfSupplyStateCode,
      expectedPan: input.party.pan,
    });
    if (!gstCheck.valid) {
      issues.push({
        id: "bad-party-gstin",
        code: "INVALID_GSTIN",
        severity: "blocking",
        field: "partyGstin",
        targetId: "party-picker-button",
        title: "Invalid party GSTIN",
        messageEn: gstCheck.reason ?? "Party GSTIN checksum failed.",
        messageHi: "पार्टी का GSTIN नंबर या चेकसम गलत है।",
      });
    } else if (
      input.flowId === "sale" &&
      gstCheck.extractedState &&
      input.placeOfSupplyStateCode &&
      gstCheck.extractedState !== input.placeOfSupplyStateCode
    ) {
      issues.push({
        id: "pos-state-mismatch",
        code: "POS_GSTIN_MISMATCH",
        severity: "warning",
        field: "placeOfSupplyStateCode",
        title: "Place of supply differs from party GSTIN state",
        messageEn: `Party GSTIN is in state ${gstCheck.extractedState}, while Place of Supply is ${input.placeOfSupplyStateCode}.`,
        messageHi: `पार्टी GSTIN राज्य ${gstCheck.extractedState} का है लेकिन Place of Supply ${input.placeOfSupplyStateCode} है।`,
        fix: {
          label: `Sync POS to ${gstCheck.extractedState}`,
          actionType: "sync_pos",
          patch: { placeOfSupplyStateCode: gstCheck.extractedState },
        },
      });
    }
  }

  // 4b. Statutory status guardrails (Cancelled/Suspended GSTIN, Composition ITC, Sec 16(2)(aa), Sec 206AA)
  if (input.party?.gstinStatus) {
    const st = input.party.gstinStatus.trim().toLowerCase();
    if (
      st === "cancelled" ||
      st === "canceled" ||
      st === "suspended" ||
      st === "inactive"
    ) {
      issues.push({
        id: "party-gstin-inactive",
        code: "GSTIN_INACTIVE",
        severity: "warning",
        field: "partyGstin",
        targetId: "party-picker-button",
        title: `Party GSTIN is ${input.party.gstinStatus}`,
        messageEn: `GSTN reports ${input.party.name ?? "this party"}'s GSTIN as ${input.party.gstinStatus}. Verify registration before claiming ITC or issuing B2B invoices.`,
        messageHi: `पार्टी का GSTIN ${input.party.gstinStatus} है। ट्रांजेक्शन से पहले पोर्टल पर स्थिति जांचें।`,
      });
    }
  }
  const isCompositionSupplier =
    (input.party?.gstRegistrationType ?? "").toLowerCase() === "composition" ||
    (input.party?.gstTaxpayerType ?? "").toLowerCase().includes("composition");
  if (input.flowId === "purchase" && isCompositionSupplier) {
    issues.push({
      id: "composition-vendor-no-itc",
      code: "COMPOSITION_ITC_BLOCKED",
      severity: "warning",
      field: "partyAccountId",
      targetId: "party-picker-button",
      title: "Composition dealer — ITC not eligible",
      messageEn: `${input.party?.name ?? "Supplier"} is registered under Composition Scheme (Sec. 10). Composition dealers cannot charge GST or pass Input Tax Credit — enter purchase lines at 0% GST.`,
      messageHi:
        "यह सप्लायर कम्पोजीशन डीलर है — इस खरीद पर इनपुट टैक्स क्रेडिट (ITC) मान्य नहीं है।",
    });
  }
  if (
    input.flowId === "purchase" &&
    input.party?.gstReturnStatus?.itcRiskStatus === "itc_at_risk"
  ) {
    issues.push({
      id: "vendor-gstr1-pending-itc-risk",
      code: "VENDOR_ITC_AT_RISK",
      severity: "warning",
      field: "partyAccountId",
      targetId: "party-picker-button",
      title: "Supplier ITC at risk (Sec. 16(2)(aa))",
      messageEn: `Supplier ${input.party?.name ?? ""} has pending GSTR-1 returns on GSTN. ITC will only be claimable after supplier files GSTR-1.`,
      messageHi:
        "सप्लायर का GSTR-1 लंबित है — धारा 16(2)(aa) के तहत ITC जोखिम में है।",
    });
  }
  if (
    (input.flowId === "purchase" || input.tdsSectionCode) &&
    input.party?.aadhaarSeedingStatus === "N"
  ) {
    issues.push({
      id: "inoperative-pan-206aa",
      code: "INOPERATIVE_PAN_TDS",
      severity: "warning",
      field: "tdsSectionCode",
      title: "Inoperative PAN — 20% TDS u/s 206AA",
      messageEn: `${input.party?.name ?? "Party"}'s PAN is inoperative (Aadhaar not seeded). Apply 20% TDS rate under Sec. 206AA.`,
      messageHi:
        "पार्टी का PAN निष्क्रिय है (आधार से लिंक नहीं)। धारा 206AA के तहत 20% TDS लागू होगा।",
    });
  }

  // 5. Item rows: HSN/SAC, negative stock, catalog link
  const itemFlows = ["sale", "purchase", "sale-return", "purchase-return"];
  const grandTotalD = new Decimal(input.grandTotal || "0");
  if (itemFlows.includes(input.flowId)) {
    const items = input.items ?? [];
    if (items.length === 0) {
      issues.push({
        id: "missing-items",
        code: "EMPTY_ITEMS",
        severity: "blocking",
        field: "items",
        targetId: "line-0-item",
        title: "No line items",
        messageEn: "Add at least one item or service line with quantity > 0.",
        messageHi: "कम से कम एक आइटम या सेवा जोड़ें।",
      });
    } else {
      items.forEach((it, idx) => {
        if (
          !input.isServiceVoucher &&
          !it.stockItemId &&
          it.description?.trim()
        ) {
          issues.push({
            id: `uncataloged-item-${idx}`,
            code: "ITEM_NOT_IN_CATALOG",
            severity: "blocking",
            field: `items.${idx}.stockItemId`,
            targetId: `line-${idx}-item`,
            title: `Line #${idx + 1} not in catalog`,
            messageEn:
              "Select an item from your catalog or enable Service entry mode.",
            messageHi: `पंक्ति #${idx + 1} कैटलॉग से चुनें या Service मोड चालू करें।`,
          });
        }
        const hsnRes = checkHsnSacFormat(it.hsnSac, {
          isService: Boolean(input.isServiceVoucher),
          turnoverAbove5Cr: Boolean(input.turnoverAbove5Cr),
        });
        if (!hsnRes.valid && it.description?.trim()) {
          issues.push({
            id: `hsn-sac-${idx}`,
            code: "HSN_SAC_CHECK",
            severity: "warning",
            field: `items.${idx}.hsnSac`,
            targetId: `line-${idx}-item`,
            title: `Line #${idx + 1} HSN/SAC`,
            messageEn: hsnRes.messageEn ?? "Verify HSN/SAC digits.",
            messageHi: hsnRes.messageHi ?? "HSN/SAC कोड जांचें।",
          });
        }
        if (
          (input.flowId === "sale" || input.flowId === "purchase-return") &&
          !input.isServiceVoucher &&
          it.availableStock !== undefined &&
          it.availableStock !== null
        ) {
          const reqQty = new Decimal(it.quantity || "0");
          const avail = new Decimal(it.availableStock || "0");
          if (reqQty.gt(avail)) {
            issues.push({
              id: `neg-stock-${idx}`,
              code: "NEGATIVE_STOCK_RISK",
              severity:
                it.negativeStockPolicy === "block" ? "blocking" : "warning",
              field: `items.${idx}.quantity`,
              targetId: `line-${idx}-item`,
              title: `Low stock on ${it.description || `line #${idx + 1}`}`,
              messageEn: `Selling ${reqQty.toFixed(2)} against ${avail.toFixed(2)} available.`,
              messageHi: `उपलब्ध स्टॉक (${avail.toFixed(2)}) से अधिक मात्रा (${reqQty.toFixed(2)}) बेची जा रही है।`,
            });
          }
        }
      });
    }

    // E-Way Bill / E-Invoice hints
    if (!input.isServiceVoucher && grandTotalD.gte(50000)) {
      issues.push({
        id: "eway-threshold",
        code: "EWAY_BILL_THRESHOLD",
        severity: "info",
        field: "grandTotal",
        title: "E-Way Bill threshold (₹50,000)",
        messageEn:
          "Consignment value >= ₹50,000 may require an E-Way Bill under CGST Rule 138.",
        messageHi:
          "₹50,000 या अधिक मूल्य के माल परिवहन के लिए E-Way Bill आवश्यक हो सकता है।",
      });
    }
    if (
      input.flowId === "sale" &&
      input.turnoverAbove5Cr &&
      input.party?.gstin
    ) {
      issues.push({
        id: "einvoice-applicable",
        code: "EINVOICE_ELIGIBLE",
        severity: "info",
        field: "partyGstin",
        title: "E-Invoice (IRN) applicable",
        messageEn:
          "B2B invoice with registered GSTIN — generate IRN after posting.",
        messageHi: "पंजीकृत B2B चालान है — पोस्ट करने के बाद IRN बनाएं।",
      });
    }
  }

  // 6. Round-off sanity check (> ₹5)
  const ro = new Decimal(input.roundOff || "0").abs();
  if (ro.gt(5)) {
    issues.push({
      id: "large-round-off",
      code: "LARGE_ROUND_OFF",
      severity: "warning",
      field: "roundOff",
      title: "Unusually high round-off",
      messageEn: `Round-off is ₹${ro.toFixed(2)} (> ₹5.00). Reset to ₹0.00 or check decimals.`,
      messageHi: `राउंड-ऑफ ₹${ro.toFixed(2)} बहुत अधिक है। इसे जांचें।`,
      fix: {
        label: "Reset round-off to 0",
        actionType: "adjust_round_off",
        patch: { roundOff: "0.00", autoRoundOff: true },
      },
    });
  }

  // 7. Credit limit breach on sales
  if (
    input.flowId === "sale" &&
    input.party?.creditLimit &&
    new Decimal(input.party.creditLimit).gt(0)
  ) {
    const newExposure = new Decimal(input.party.outstanding || "0").plus(
      grandTotalD,
    );
    const limit = new Decimal(input.party.creditLimit);
    if (newExposure.gt(limit)) {
      issues.push({
        id: "credit-limit-breach",
        code: "CREDIT_LIMIT_EXCEEDED",
        severity: "warning",
        field: "partyAccountId",
        targetId: "party-picker-button",
        title: "Customer credit limit exceeded",
        messageEn: `Exposure ₹${newExposure.toFixed(2)} exceeds limit ₹${limit.toFixed(2)}.`,
        messageHi: `ग्राहक बकाया सीमा (₹${limit.toFixed(2)}) पार हो गई है।`,
      });
    }
  }

  // 8. MSME 45-day Sec. 43B(h) payment terms risk
  if (
    input.flowId === "purchase" &&
    input.party?.isMsme &&
    (input.creditPeriodDays ?? input.party.creditPeriodDays ?? 0) > 45
  ) {
    issues.push({
      id: "msme-45d-risk",
      code: "MSME_43BH_RISK",
      severity: "warning",
      field: "creditPeriodDays",
      title: "MSME 45-day Sec. 43B(h) risk",
      messageEn:
        "Credit terms exceed 45 days for an MSME supplier, risking disallowance u/s 43B(h).",
      messageHi:
        "MSME सप्लायर के लिए 45 दिन से अधिक भुगतान अवधि Sec. 43B(h) के अंतर्गत टैक्स कटौती रोक सकती है।",
      fix: {
        label: "Set credit days to 45",
        actionType: "cap_msme_days",
        patch: { creditPeriodDays: 45 },
      },
    });
  }

  // 9. Statutory TDS / TCS hints + missing PAN alert
  if (
    input.flowId === "purchase" &&
    !input.tdsSectionCode &&
    grandTotalD.gte(30000) &&
    input.isServiceVoucher
  ) {
    const suggested = findTdsTcsRule("194C_OTH");
    issues.push({
      id: "tds-threshold-hint",
      code: "TDS_SECTION_HINT",
      severity: "warning",
      field: "tdsSectionCode",
      title: "Check TDS applicability (Sec. 393 / 194C/194J)",
      messageEn:
        "Service bill >= ₹30,000 without TDS selected. Verify if 194C/194J applies.",
      messageHi:
        "₹30,000+ के सेवा बिल पर TDS नहीं चुना गया है। जांचें कि 194C/194J लागू है या नहीं।",
      fix: suggested
        ? {
            label: "Apply 194C (2%)",
            actionType: "apply_tds",
            patch: {
              tdsSectionCode: suggested.code,
              tdsRate: suggested.ratePercent,
            },
          }
        : undefined,
    });
  }

  if (input.tdsSectionCode || input.tcsSectionCode) {
    const pan = resolvePartyPan({
      pan: input.party?.pan,
      gstin: input.party?.gstin,
    });
    if (!pan && input.party) {
      issues.push({
        id: "tds-no-pan",
        code: "TDS_PAN_MISSING",
        severity: "warning",
        field: "partyAccountId",
        title: "Party PAN missing — higher TDS/TCS rate applied",
        messageEn:
          "Without a valid PAN, Sec. 206AA applies 20% (or 5% for 194Q/194O/206C).",
        messageHi: "PAN न होने के कारण उच्च दर (20% / 5%) लागू होगी।",
      });
    }
  }

  // 10. Journal checks (Dr = Cr & same ledger on both sides)
  if (input.flowId === "adjustment") {
    const jLines = input.journalLines ?? [];
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    const drAccounts = new Set<string>();
    const crAccounts = new Set<string>();
    for (const l of jLines) {
      const d = new Decimal(l.debit || "0");
      const c = new Decimal(l.credit || "0");
      dr = dr.plus(d);
      cr = cr.plus(c);
      if (l.accountId && d.gt(0)) drAccounts.add(l.accountId);
      if (l.accountId && c.gt(0)) crAccounts.add(l.accountId);
    }
    if (dr.isZero() || !dr.equals(cr)) {
      issues.push({
        id: "unbalanced-journal",
        code: "UNBALANCED_JOURNAL",
        severity: "blocking",
        field: "journal",
        title: "Debit and Credit totals must match",
        messageEn: `Total Debit ₹${dr.toFixed(2)} does not equal Total Credit ₹${cr.toFixed(2)}.`,
        messageHi: `कुल डेबिट (₹${dr.toFixed(2)}) और क्रेडिट (₹${cr.toFixed(2)}) बराबर नहीं हैं।`,
      });
    }
    for (const id of drAccounts) {
      if (crAccounts.has(id)) {
        issues.push({
          id: `same-ledger-${id}`,
          code: "SAME_LEDGER_DR_CR",
          severity: "warning",
          field: "journal",
          title: "Same ledger on Debit and Credit",
          messageEn:
            "An account appears on both Debit and Credit sides of this journal.",
          messageHi: "एक ही खाता डेबिट और क्रेडिट दोनों तरफ चुना गया है।",
        });
        break;
      }
    }
  }

  // 11. Transfer checks
  if (
    input.flowId === "transfer" &&
    input.cashAccountId &&
    input.toAccountId &&
    input.cashAccountId === input.toAccountId
  ) {
    issues.push({
      id: "same-transfer-account",
      code: "SAME_TRANSFER_ACCOUNT",
      severity: "blocking",
      field: "toAccountId",
      title: "Select two different accounts",
      messageEn:
        "From and To accounts cannot be the same for a contra transfer.",
      messageHi: "ट्रांसफर के लिए दोनों खाते अलग होने चाहिए।",
    });
  }

  return summarizeIssues(issues);
}

export function validatePartyCandidate(input: {
  name?: string | null;
  gstin?: string | null;
  pan?: string | null;
  stateCode?: string | null;
  pinCode?: string | null;
  bankIfsc?: string | null;
  upiVpa?: string | null;
}): ValidationSummary {
  const issues: ValidationIssue[] = [];
  if (!input.name?.trim()) {
    issues.push({
      id: "party-name-req",
      code: "NAME_REQUIRED",
      severity: "blocking",
      field: "name",
      title: "Party name required",
      messageEn: "Enter the customer or supplier name.",
      messageHi: "पार्टी का नाम लिखें।",
    });
  }
  const gst = checkGstinExtended(input.gstin, {
    expectedStateCode: input.stateCode,
    expectedPan: input.pan,
  });
  if (!gst.valid) {
    issues.push({
      id: "party-gstin-bad",
      code: "INVALID_GSTIN",
      severity: "blocking",
      field: "gstin",
      title: "Invalid GSTIN",
      messageEn: gst.reason ?? "Check GSTIN checksum.",
      messageHi: "GSTIN चेकसम गलत है।",
    });
  } else {
    if (gst.stateMismatch && gst.extractedState) {
      issues.push({
        id: "party-gstin-state",
        code: "GSTIN_STATE_MISMATCH",
        severity: "warning",
        field: "stateCode",
        title: "State code mismatch with GSTIN",
        messageEn: `GSTIN starts with ${gst.extractedState}, while state code is ${input.stateCode}.`,
        messageHi: `GSTIN राज्य कोड ${gst.extractedState} से मेल नहीं खा रहा।`,
        fix: {
          label: `Use state ${gst.extractedState}`,
          actionType: "set_field",
          patch: { stateCode: gst.extractedState },
        },
      });
    }
    if (gst.panMismatch && gst.extractedPan) {
      issues.push({
        id: "party-gstin-pan",
        code: "GSTIN_PAN_MISMATCH",
        severity: "warning",
        field: "pan",
        title: "PAN differs from GSTIN",
        messageEn: `GSTIN embeds PAN ${gst.extractedPan}, which differs from ${input.pan}.`,
        messageHi: `पार्टी PAN और GSTIN में दर्ज PAN (${gst.extractedPan}) अलग हैं।`,
        fix: {
          label: `Sync PAN ${gst.extractedPan}`,
          actionType: "set_field",
          patch: { pan: gst.extractedPan },
        },
      });
    }
  }
  const panRes = checkPanFormat(input.pan);
  if (!panRes.valid) {
    issues.push({
      id: "party-pan-bad",
      code: "INVALID_PAN",
      severity: "blocking",
      field: "pan",
      title: "Invalid PAN format",
      messageEn: "PAN must follow AAAAA0000A format (10 chars).",
      messageHi: "PAN का प्रारूप AAAAA0000A (10 अक्षर/अंक) होना चाहिए।",
    });
  }
  const pinRes = checkPinCodeMatch(input.pinCode, input.stateCode);
  if (!pinRes.valid) {
    issues.push({
      id: "party-pin-bad",
      code: "INVALID_PIN",
      severity: "warning",
      field: "pinCode",
      title: "Invalid PIN code",
      messageEn: "Enter a valid 6-digit Indian PIN code.",
      messageHi: "6 अंकों का सही पिन कोड दर्ज करें।",
    });
  } else if (!pinRes.stateMatches) {
    issues.push({
      id: "party-pin-state",
      code: "PIN_STATE_MISMATCH",
      severity: "warning",
      field: "pinCode",
      title: "PIN code doesn't match selected state",
      messageEn: `PIN ${input.pinCode} usually maps to state ${pinRes.expectedStates?.join("/")}.`,
      messageHi: `पिन कोड ${input.pinCode} चुने हुए राज्य से मेल नहीं खाता।`,
    });
  }
  if (!checkIfscFormat(input.bankIfsc)) {
    issues.push({
      id: "party-ifsc-bad",
      code: "INVALID_IFSC",
      severity: "warning",
      field: "bankIfsc",
      title: "Invalid IFSC code",
      messageEn:
        "IFSC must be 11 characters with '0' as the 5th character (e.g. HDFC0001234).",
      messageHi: "IFSC कोड 11 अक्षर/अंक का होना चाहिए (5वाँ अक्षर 0)।",
    });
  }
  if (!checkUpiVpaFormat(input.upiVpa)) {
    issues.push({
      id: "party-upi-bad",
      code: "INVALID_UPI",
      severity: "warning",
      field: "upiVpa",
      title: "Invalid UPI ID",
      messageEn: "UPI VPA should look like name@bank.",
      messageHi: "सही UPI ID (जैसे name@bank) दर्ज करें।",
    });
  }
  return summarizeIssues(issues);
}

export function validateItemCandidate(input: {
  name?: string | null;
  hsnSac?: string | null;
  itemType?: "stock" | "service";
  gstRate?: string | number | null;
  turnoverAbove5Cr?: boolean;
}): ValidationSummary {
  const issues: ValidationIssue[] = [];
  if (!input.name?.trim()) {
    issues.push({
      id: "item-name-req",
      code: "NAME_REQUIRED",
      severity: "blocking",
      field: "name",
      title: "Item name required",
      messageEn: "Enter an item or service name.",
      messageHi: "आइटम या सेवा का नाम लिखें।",
    });
  }
  const hsnCheck = checkHsnSacFormat(input.hsnSac, {
    isService: input.itemType === "service",
    turnoverAbove5Cr: input.turnoverAbove5Cr,
  });
  if (!hsnCheck.valid) {
    issues.push({
      id: "item-hsn-sac",
      code: "HSN_SAC_CHECK",
      severity: "warning",
      field: "hsnSac",
      title: "Check HSN / SAC code",
      messageEn: hsnCheck.messageEn ?? "Verify HSN/SAC format.",
      messageHi: hsnCheck.messageHi ?? "HSN/SAC कोड जांचें।",
    });
  }
  if (
    input.gstRate !== undefined &&
    input.gstRate !== null &&
    input.gstRate !== ""
  ) {
    const r = Number(input.gstRate);
    const validSlabs = [0, 0.25, 3, 5, 12, 18, 28];
    if (!Number.isFinite(r) || !validSlabs.includes(r)) {
      issues.push({
        id: "item-gst-slab",
        code: "NON_STANDARD_GST_RATE",
        severity: "warning",
        field: "gstRate",
        title: "Non-standard GST slab",
        messageEn: `${input.gstRate}% is outside standard GST slabs (0, 0.25, 3, 5, 12, 18, 28%). Check with your accountant.`,
        messageHi: `${input.gstRate}% मानक GST स्लैब (0, 5, 12, 18, 28%) से अलग है।`,
      });
    }
  }
  return summarizeIssues(issues);
}

export function validateOpeningBalancesCandidate(
  rows: Array<{ balance: string; type: "Dr" | "Cr" }>,
): ValidationSummary {
  let dr = new Decimal(0);
  let cr = new Decimal(0);
  for (const r of rows) {
    const amt = new Decimal(r.balance || "0").abs();
    if (r.type === "Dr") dr = dr.plus(amt);
    else cr = cr.plus(amt);
  }
  const diff = dr.minus(cr);
  const issues: ValidationIssue[] = [];
  if (!diff.isZero()) {
    issues.push({
      id: "ob-unbalanced",
      code: "UNBALANCED_OPENING_BALANCES",
      severity: "warning",
      field: "openingBalances",
      title: "Opening Balances difference",
      messageEn: `Dr ₹${dr.toFixed(2)} vs Cr ₹${cr.toFixed(2)} (Diff ₹${diff.abs().toFixed(2)}). Difference goes to Opening Balance Difference suspense until resolved.`,
      messageHi: `ओपनिंग बैलेंस में ₹${diff.abs().toFixed(2)} का अंतर है।`,
    });
  }
  return summarizeIssues(issues);
}

export function validateSettingsCandidate(input: {
  gstin?: string | null;
  pan?: string | null;
  tan?: string | null;
  udyamNumber?: string | null;
  stateCode?: string | null;
  pinCode?: string | null;
  upiVpa?: string | null;
}): ValidationSummary {
  const base = validatePartyCandidate({
    name: "Company Profile",
    gstin: input.gstin,
    pan: input.pan,
    stateCode: input.stateCode,
    pinCode: input.pinCode,
    upiVpa: input.upiVpa,
  });
  const issues = [...base.issues];
  if (!checkTanFormat(input.tan)) {
    issues.push({
      id: "co-tan-bad",
      code: "INVALID_TAN",
      severity: "warning",
      field: "tan",
      title: "Invalid TAN format",
      messageEn: "TAN must follow AAAA00000A format (10 chars).",
      messageHi: "TAN प्रारूप AAAA00000A (10 अक्षर/अंक) होना चाहिए।",
    });
  }
  if (!checkUdyamFormat(input.udyamNumber)) {
    issues.push({
      id: "co-udyam-bad",
      code: "INVALID_UDYAM",
      severity: "warning",
      field: "udyamNumber",
      title: "Invalid Udyam registration number",
      messageEn: "Udyam must follow UDYAM-XX-00-0000000 format.",
      messageHi: "उद्यम नंबर UDYAM-XX-00-0000000 प्रारूप में होना चाहिए।",
    });
  }
  return summarizeIssues(issues);
}

export interface DraftFixProposalItem {
  issueId: string;
  title: string;
  label: string;
  patch: Record<string, unknown>;
}

/** Builds a draft-only review diff for "Fix with Scout" — requires user confirmation before applying. */
export function buildScoutDraftFixPlan(issues: ValidationIssue[]): {
  mode: "draft";
  requiresConfirmation: true;
  fixes: DraftFixProposalItem[];
  unfixableCount: number;
} {
  const fixes: DraftFixProposalItem[] = [];
  let unfixableCount = 0;
  for (const issue of issues) {
    if (issue.fix) {
      fixes.push({
        issueId: issue.id,
        title: issue.title,
        label: issue.fix.label,
        patch: issue.fix.patch,
      });
    } else if (issue.severity === "blocking" || issue.severity === "warning") {
      unfixableCount += 1;
    }
  }
  return {
    mode: "draft",
    requiresConfirmation: true,
    fixes,
    unfixableCount,
  };
}
/** @deprecated Use buildScoutDraftFixPlan */
export const buildIndiDraftFixPlan = buildScoutDraftFixPlan;
