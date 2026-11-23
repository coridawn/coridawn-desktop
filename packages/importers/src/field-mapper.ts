import Decimal from "decimal.js";
import { normaliseHeader } from "@indisoftpro/services";
import { sanitizeImportedCell } from "./index";

export type MappableEntityType =
  | "parties"
  | "items"
  | "opening_balances"
  | "vouchers";

export type MappingConfidenceTier =
  | "exact"
  | "high"
  | "suggested"
  | "unmapped";

export interface TargetFieldDefinition {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export interface ColumnMappingSuggestion {
  sourceColumnIndex: number;
  sourceHeader: string;
  targetField: string | null;
  confidence: number;
  tier: MappingConfidenceTier;
  reason: string;
}

export interface AutoMappingResult {
  entityType: MappableEntityType;
  targetFields: TargetFieldDefinition[];
  suggestions: ColumnMappingSuggestion[];
  columnMap: Record<string, number>; // targetField -> sourceColumnIndex
  overallConfidence: number;
}

export interface TransformedImportRow {
  rowNumber: number;
  values: Record<string, string>;
  errors: string[];
  warnings: string[];
}

export interface TransformRowsResult {
  entityType: MappableEntityType;
  validRows: TransformedImportRow[];
  invalidRows: TransformedImportRow[];
  warnings: string[];
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i;
const HSN_REGEX = /^\d{4}(?:\d{2})?(?:\d{2})?$/;
const PHONE_REGEX = /^(?:\+?91[-\s]?)?[6-9]\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX =
  /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{8})$/;
const MONEY_REGEX =
  /^[₹$]?\s*-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,4})?(?:\s*(?:dr|cr)\.?)?$/i;
const UQC_REGEX =
  /^(?:PCS|NOS|KGS|KG|GMS|BOX|MTR|LTR|BAG|SET|PKT|DOZ|TON|QTL|SQM|SQF|UNT|BTL|CAN|ROL)$/i;
const DR_CR_REGEX = /^(?:dr|cr|debit|credit|d|c)\.?$/i;
const GST_SLAB_REGEX = /^(?:0|0\.25|3|5|12|18|28)(?:\.0+)?%?$/;

export const ENTITY_TARGET_FIELDS: Record<
  MappableEntityType,
  TargetFieldDefinition[]
> = {
  parties: [
    {
      key: "name",
      label: "Party / Ledger Name",
      required: true,
      aliases: [
        "name",
        "partyname",
        "customername",
        "vendorname",
        "suppliername",
        "ledgername",
        "accountname",
        "accounthead",
        "businessname",
        "tradename",
        "legalname",
        "clientname",
        "buyername",
      ],
    },
    {
      key: "group",
      label: "Account Group",
      required: false,
      aliases: [
        "group",
        "accountgroup",
        "parent",
        "parentgroup",
        "under",
        "ledgergroup",
        "partytype",
        "category",
        "grouptype",
      ],
    },
    {
      key: "gstin",
      label: "GSTIN",
      required: false,
      aliases: [
        "gstin",
        "gstno",
        "gstnumber",
        "gstinno",
        "partygstin",
        "gstinuin",
        "gstregistrationno",
        "tin",
      ],
    },
    {
      key: "pan",
      label: "PAN",
      required: false,
      aliases: ["pan", "panno", "pannumber", "incometaxno", "itpan"],
    },
    {
      key: "phone",
      label: "Phone / Mobile",
      required: false,
      aliases: [
        "phone",
        "mobile",
        "mobileno",
        "mobilenumber",
        "contact",
        "contactno",
        "phoneno",
        "phonenumber",
        "telephone",
        "whatsapp",
      ],
    },
    {
      key: "email",
      label: "Email",
      required: false,
      aliases: ["email", "emailid", "emailaddress", "mail", "e-mail"],
    },
    {
      key: "state",
      label: "State / Place of Supply",
      required: false,
      aliases: [
        "state",
        "statename",
        "placeofsupply",
        "billingstate",
        "pos",
        "statecode",
      ],
    },
    {
      key: "address",
      label: "Address",
      required: false,
      aliases: [
        "address",
        "billingaddress",
        "street",
        "addressline1",
        "fulladdress",
        "city",
      ],
    },
    {
      key: "openingBalance",
      label: "Opening Balance",
      required: false,
      aliases: [
        "openingbalance",
        "opbal",
        "openingbal",
        "balance",
        "amount",
        "opbalance",
        "currentbalance",
        "receivable",
        "payable",
      ],
    },
    {
      key: "drCr",
      label: "Dr / Cr",
      required: false,
      aliases: [
        "drcr",
        "balancetype",
        "side",
        "type",
        "debitcredit",
        "dr/cr",
        "nature",
      ],
    },
    {
      key: "creditLimit",
      label: "Credit Limit",
      required: false,
      aliases: ["creditlimit", "maxcredit", "limit"],
    },
    {
      key: "creditDays",
      label: "Credit Days",
      required: false,
      aliases: ["creditdays", "paymentterms", "duedays", "creditperiod"],
    },
  ],
  items: [
    {
      key: "name",
      label: "Item Name",
      required: true,
      aliases: [
        "name",
        "itemname",
        "productname",
        "stockitem",
        "item",
        "product",
        "description",
        "particulars",
        "stockitemname",
      ],
    },
    {
      key: "sku",
      label: "SKU / Item Code",
      required: false,
      aliases: [
        "sku",
        "itemcode",
        "productcode",
        "code",
        "partno",
        "partnumber",
        "barcode",
        "alias",
      ],
    },
    {
      key: "group",
      label: "Stock Group / Category",
      required: false,
      aliases: [
        "group",
        "stockgroup",
        "itemgroup",
        "category",
        "parent",
        "under",
        "productgroup",
      ],
    },
    {
      key: "unit",
      label: "Unit (UOM)",
      required: false,
      aliases: [
        "unit",
        "uom",
        "baseunit",
        "unitname",
        "units",
        "measure",
        "uqc",
      ],
    },
    {
      key: "hsnSac",
      label: "HSN / SAC Code",
      required: false,
      aliases: [
        "hsnsac",
        "hsn",
        "hsncode",
        "sac",
        "saccode",
        "hsnno",
        "tariffcode",
      ],
    },
    {
      key: "gstRate",
      label: "GST Rate (%)",
      required: false,
      aliases: [
        "gstrate",
        "gst",
        "taxrate",
        "taxpercentage",
        "rateofgst",
        "gst%",
        "igstrate",
        "tax%",
      ],
    },
    {
      key: "openingQty",
      label: "Opening Quantity",
      required: false,
      aliases: [
        "openingqty",
        "opqty",
        "openingquantity",
        "qty",
        "quantity",
        "stockqty",
        "initialstock",
        "currentstock",
      ],
    },
    {
      key: "openingRate",
      label: "Opening / Purchase Rate",
      required: false,
      aliases: [
        "openingrate",
        "oprate",
        "costprice",
        "purchaseprice",
        "purchaserate",
        "buyprice",
        "standardcost",
      ],
    },
    {
      key: "sellingPrice",
      label: "Selling Price / MRP",
      required: false,
      aliases: [
        "sellingprice",
        "saleprice",
        "mrp",
        "salesrate",
        "rate",
        "price",
        "unitprice",
        "listprice",
      ],
    },
  ],
  opening_balances: [
    {
      key: "accountName",
      label: "Account / Ledger Name",
      required: true,
      aliases: [
        "accountname",
        "ledgername",
        "name",
        "account",
        "ledger",
        "particulars",
        "accounthead",
      ],
    },
    {
      key: "group",
      label: "Account Group",
      required: false,
      aliases: [
        "group",
        "accountgroup",
        "parent",
        "parentgroup",
        "under",
        "category",
      ],
    },
    {
      key: "amount",
      label: "Opening Balance Amount",
      required: true,
      aliases: [
        "amount",
        "openingbalance",
        "opbal",
        "balance",
        "openingbal",
        "netbalance",
        "closingbalance",
      ],
    },
    {
      key: "drCr",
      label: "Dr / Cr",
      required: false,
      aliases: [
        "drcr",
        "balancetype",
        "side",
        "type",
        "debitcredit",
        "dr/cr",
      ],
    },
  ],
  vouchers: [
    {
      key: "date",
      label: "Voucher Date",
      required: true,
      aliases: [
        "date",
        "voucherdate",
        "invoicedate",
        "billdate",
        "txndate",
        "entrydate",
        "vchdate",
      ],
    },
    {
      key: "voucherNumber",
      label: "Voucher / Invoice No",
      required: false,
      aliases: [
        "vouchernumber",
        "voucherno",
        "vchno",
        "invoiceno",
        "invoicenumber",
        "billno",
        "billnumber",
        "refno",
        "docno",
      ],
    },
    {
      key: "voucherType",
      label: "Voucher Type",
      required: false,
      aliases: [
        "vouchertype",
        "vchtype",
        "type",
        "transactiontype",
        "entrytype",
        "doctype",
      ],
    },
    {
      key: "partyName",
      label: "Party / Account Name",
      required: true,
      aliases: [
        "partyname",
        "party",
        "customername",
        "vendorname",
        "ledgername",
        "accountname",
        "particulars",
        "debitaccount",
      ],
    },
    {
      key: "counterAccountName",
      label: "Counter / Sales / Purchase Ledger",
      required: false,
      aliases: [
        "counteraccount",
        "counterledger",
        "salesledger",
        "purchaseledger",
        "creditaccount",
        "accounthead",
        "ledger",
      ],
    },
    {
      key: "amount",
      label: "Amount",
      required: true,
      aliases: [
        "amount",
        "total",
        "totalamount",
        "netamount",
        "invoiceamount",
        "billamount",
        "value",
        "grossamount",
      ],
    },
    {
      key: "narration",
      label: "Narration / Remarks",
      required: false,
      aliases: [
        "narration",
        "remarks",
        "description",
        "notes",
        "memo",
        "comment",
      ],
    },
  ],
};

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1).fill(0);

  for (let i = 0; i < a.length; i += 1) {
    curr[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const cost = a[i] === b[j] ? 0 : 1;
      curr[j + 1] = Math.min(
        (curr[j] ?? 0) + 1,
        (prev[j + 1] ?? 0) + 1,
        (prev[j] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j] ?? 0;
    }
  }
  return prev[b.length] ?? a.length;
}

function tokenizeHeader(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function computeFuzzyHeaderScore(
  rawHeader: string,
  normHeader: string,
  field: TargetFieldDefinition,
): number {
  if (!normHeader) return 0;
  const headerTokens = tokenizeHeader(rawHeader);
  let best = 0;

  for (const alias of field.aliases) {
    if (normHeader === alias) return 1.0;

    // Substring containment when alias is >= 4 chars
    if (
      alias.length >= 4 &&
      (normHeader.includes(alias) || alias.includes(normHeader))
    ) {
      const ratio =
        Math.min(normHeader.length, alias.length) /
        Math.max(normHeader.length, alias.length);
      best = Math.max(best, 0.78 + ratio * 0.16);
    }

    // Normalized Levenshtein similarity
    const maxLen = Math.max(normHeader.length, alias.length);
    if (maxLen > 0) {
      const dist = levenshteinDistance(normHeader, alias);
      const sim = 1 - dist / maxLen;
      if (sim >= 0.72) {
        best = Math.max(best, sim * 0.92);
      }
    }

    // Token overlap
    if (headerTokens.includes(alias)) {
      best = Math.max(best, 0.86);
    }
  }

  return Math.min(0.94, best);
}

/**
 * Signal 3: Profiles up to 20 non-empty sample values in a column to infer accounting field types
 * even when headers are completely generic (`Col1`, `Field_A`, etc.).
 */
function computeValuePatternScore(
  colSamples: string[],
  fieldKey: string,
  rawHeader: string,
): number {
  const nonEmpty = colSamples
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .slice(0, 20);
  if (nonEmpty.length === 0) return 0;

  const matchRate = (re: RegExp) =>
    nonEmpty.filter((v) => re.test(v)).length / nonEmpty.length;

  switch (fieldKey) {
    case "gstin": {
      const rate = matchRate(GSTIN_REGEX);
      return rate >= 0.5 ? 0.7 + rate * 0.15 : 0;
    }
    case "pan": {
      const rate = matchRate(PAN_REGEX);
      return rate >= 0.5 ? 0.68 + rate * 0.15 : 0;
    }
    case "hsnSac": {
      const rate = matchRate(HSN_REGEX);
      return rate >= 0.6 ? 0.68 + rate * 0.14 : 0;
    }
    case "phone": {
      const rate = matchRate(PHONE_REGEX);
      return rate >= 0.5 ? 0.68 + rate * 0.15 : 0;
    }
    case "email": {
      const rate = matchRate(EMAIL_REGEX);
      return rate >= 0.5 ? 0.7 + rate * 0.15 : 0;
    }
    case "date": {
      const rate = matchRate(DATE_REGEX);
      return rate >= 0.6 ? 0.68 + rate * 0.15 : 0;
    }
    case "unit": {
      const rate = matchRate(UQC_REGEX);
      return rate >= 0.5 ? 0.68 + rate * 0.15 : 0;
    }
    case "drCr": {
      const rate = matchRate(DR_CR_REGEX);
      return rate >= 0.6 ? 0.7 + rate * 0.15 : 0;
    }
    case "gstRate": {
      const rate = matchRate(GST_SLAB_REGEX);
      const headerHint = /gst|tax|%/i.test(rawHeader) ? 0.1 : 0;
      return rate >= 0.7 ? 0.65 + rate * 0.1 + headerHint : 0;
    }
    case "openingBalance":
    case "amount":
    case "sellingPrice":
    case "openingRate": {
      const rate = matchRate(MONEY_REGEX);
      if (rate < 0.7) return 0;
      return 0.65 + rate * 0.08;
    }
    default:
      return 0;
  }
}

export class FieldMappingEngine {
  static autoMapColumns(params: {
    entityType: MappableEntityType;
    headers: string[];
    sampleRows: string[][];
    presetMap?: Record<string, string>; // sourceNormalizedHeader -> targetFieldKey
  }): AutoMappingResult {
    const targetFields = ENTITY_TARGET_FIELDS[params.entityType];
    const normalisedHeaders = params.headers.map(normaliseHeader);

    type CandidateMatch = {
      colIdx: number;
      fieldKey: string;
      score: number;
      tier: MappingConfidenceTier;
      reason: string;
    };

    const candidates: CandidateMatch[] = [];

    for (let colIdx = 0; colIdx < params.headers.length; colIdx += 1) {
      const rawHeader = params.headers[colIdx] ?? "";
      const normHeader = normalisedHeaders[colIdx] ?? "";
      const colSamples = params.sampleRows.map((r) => r[colIdx] ?? "");

      // Check saved company preset first
      const presetTarget = params.presetMap?.[normHeader];
      if (
        presetTarget &&
        targetFields.some((f) => f.key === presetTarget)
      ) {
        candidates.push({
          colIdx,
          fieldKey: presetTarget,
          score: 1.0,
          tier: "exact",
          reason: "Saved mapping preset",
        });
        continue;
      }

      for (const field of targetFields) {
        // Signal 1: Exact normalized header alias match
        if (normHeader && field.aliases.includes(normHeader)) {
          candidates.push({
            colIdx,
            fieldKey: field.key,
            score: 1.0,
            tier: "exact",
            reason: `Exact header match (${field.label})`,
          });
          continue;
        }

        // Signal 2: Fuzzy token overlap & Levenshtein distance
        const fuzzyScore = computeFuzzyHeaderScore(
          rawHeader,
          normHeader,
          field,
        );

        // Signal 3: Value pattern profiling across sample rows
        const patternScore = computeValuePatternScore(
          colSamples,
          field.key,
          rawHeader,
        );

        if (fuzzyScore >= 0.75) {
          const combined = Math.min(
            0.94,
            fuzzyScore + (patternScore > 0 ? 0.04 : 0),
          );
          candidates.push({
            colIdx,
            fieldKey: field.key,
            score: combined,
            tier: "high",
            reason: `Header similarity (${Math.round(combined * 100)}%)`,
          });
        } else if (patternScore >= 0.65) {
          candidates.push({
            colIdx,
            fieldKey: field.key,
            score: patternScore,
            tier: "suggested",
            reason: `Detected ${field.label} value pattern`,
          });
        }
      }
    }

    // Greedy highest-score bipartite assignment (one target field per source column)
    candidates.sort((a, b) => b.score - a.score);
    const assignedCols = new Set<number>();
    const assignedFields = new Set<string>();
    const matchByCol = new Map<number, CandidateMatch>();
    const columnMap: Record<string, number> = {};

    for (const cand of candidates) {
      if (
        assignedCols.has(cand.colIdx) ||
        assignedFields.has(cand.fieldKey)
      ) {
        continue;
      }
      assignedCols.add(cand.colIdx);
      assignedFields.add(cand.fieldKey);
      matchByCol.set(cand.colIdx, cand);
      columnMap[cand.fieldKey] = cand.colIdx;
    }

    const suggestions: ColumnMappingSuggestion[] = params.headers.map(
      (header, colIdx) => {
        const match = matchByCol.get(colIdx);
        if (!match) {
          return {
            sourceColumnIndex: colIdx,
            sourceHeader: header,
            targetField: null,
            confidence: 0,
            tier: "unmapped",
            reason: "No matching field detected",
          };
        }
        return {
          sourceColumnIndex: colIdx,
          sourceHeader: header,
          targetField: match.fieldKey,
          confidence: Number(match.score.toFixed(2)),
          tier: match.tier,
          reason: match.reason,
        };
      },
    );

    const mappedScores = suggestions
      .filter((s) => s.targetField !== null)
      .map((s) => s.confidence);
    const overallConfidence =
      mappedScores.length > 0
        ? Number(
            (
              mappedScores.reduce((acc, v) => acc + v, 0) / mappedScores.length
            ).toFixed(2),
          )
        : 0;

    return {
      entityType: params.entityType,
      targetFields,
      suggestions,
      columnMap,
      overallConfidence,
    };
  }

  static transformRows(params: {
    entityType: MappableEntityType;
    rows: string[][];
    columnMap: Record<string, number>;
  }): TransformRowsResult {
    const targetFields = ENTITY_TARGET_FIELDS[params.entityType];
    const validRows: TransformedImportRow[] = [];
    const invalidRows: TransformedImportRow[] = [];
    const warnings: string[] = [];

    const normalizeDecimal = (raw: string, decimals = 2): string => {
      const cleaned = sanitizeImportedCell(raw)
        .replace(/[₹$,\s]/g, "")
        .replace(/(?:dr|cr)\.?$/i, "");
      if (!cleaned) return new Decimal(0).toFixed(decimals);
      try {
        return new Decimal(cleaned).abs().toFixed(decimals);
      } catch {
        return new Decimal(0).toFixed(decimals);
      }
    };

    const inferSide = (rawSide: string, rawAmount: string): "Dr" | "Cr" => {
      const side = rawSide.trim().toLowerCase();
      if (side === "cr" || side === "credit" || side === "c") return "Cr";
      if (side === "dr" || side === "debit" || side === "d") return "Dr";
      if (/\bcr\.?$/i.test(rawAmount.trim())) return "Cr";
      return "Dr";
    };

    for (let i = 0; i < params.rows.length; i += 1) {
      const row = params.rows[i]!;
      const rowNumber = i + 2;
      const values: Record<string, string> = {};
      const rowErrors: string[] = [];
      const rowWarnings: string[] = [];

      for (const field of targetFields) {
        const colIdx = params.columnMap[field.key];
        const rawCell =
          colIdx !== undefined && colIdx >= 0 ? (row[colIdx] ?? "") : "";
        values[field.key] = sanitizeImportedCell(rawCell);
      }

      // Skip completely empty rows
      if (Object.values(values).every((v) => v === "")) {
        continue;
      }

      for (const field of targetFields) {
        if (field.required && !values[field.key]) {
          rowErrors.push(`Missing required field "${field.label}"`);
        }
      }

      if (params.entityType === "parties") {
        const rawBalCol = params.columnMap["openingBalance"];
        const rawBal =
          rawBalCol !== undefined && rawBalCol >= 0
            ? (row[rawBalCol] ?? "")
            : "";
        values["openingBalance"] = normalizeDecimal(
          values["openingBalance"] ?? "",
          2,
        );
        values["drCr"] = inferSide(values["drCr"] ?? "", rawBal);
        if (values["gstin"]) {
          values["gstin"] = values["gstin"].toUpperCase();
          if (!GSTIN_REGEX.test(values["gstin"])) {
            rowWarnings.push(
              `Row ${rowNumber}: GSTIN "${values["gstin"]}" is not a standard 15-char Indian GSTIN.`,
            );
          }
        }
        if (values["pan"]) {
          values["pan"] = values["pan"].toUpperCase();
        }
      } else if (params.entityType === "items") {
        values["group"] = values["group"] || "Primary";
        values["unit"] = (values["unit"] || "NOS").toUpperCase();
        values["gstRate"] = normalizeDecimal(
          (values["gstRate"] ?? "0").replace(/%/g, ""),
          2,
        );
        values["openingQty"] = normalizeDecimal(
          values["openingQty"] ?? "0",
          4,
        );
        values["openingRate"] = normalizeDecimal(
          values["openingRate"] ?? "0",
          2,
        );
        values["sellingPrice"] = normalizeDecimal(
          values["sellingPrice"] ?? "0",
          2,
        );
      } else if (params.entityType === "opening_balances") {
        const rawAmtCol = params.columnMap["amount"];
        const rawAmt =
          rawAmtCol !== undefined && rawAmtCol >= 0
            ? (row[rawAmtCol] ?? "")
            : "";
        values["amount"] = normalizeDecimal(values["amount"] ?? "0", 2);
        values["drCr"] = inferSide(values["drCr"] ?? "", rawAmt);
      } else if (params.entityType === "vouchers") {
        values["amount"] = normalizeDecimal(values["amount"] ?? "0", 2);
        values["voucherType"] = (values["voucherType"] || "sales").toLowerCase();
      }

      warnings.push(...rowWarnings);
      const item: TransformedImportRow = {
        rowNumber,
        values,
        errors: rowErrors,
        warnings: rowWarnings,
      };
      if (rowErrors.length > 0) {
        invalidRows.push(item);
      } else {
        validRows.push(item);
      }
    }

    return {
      entityType: params.entityType,
      validRows,
      invalidRows,
      warnings,
    };
  }
}
