import Decimal from "decimal.js";
import { z } from "zod";
import {
  ENTITY_ORDER,
  detectEntity,
  extractEntity,
  findNodes,
  isBusyDocument,
  parseBusyPayload,
  parseXml,
  tagText,
  type EntityKind,
  type ExtractedEntity,
  type ParsedBusyBundle,
  type VoucherRecord,
} from "@coridawn/kernel";
import { normaliseHeader, parseDelimitedText } from "@coridawn/services";
import { MASTER_IMPORT_CATALOG } from "./master-catalog";

export type ImporterKind = "tally_xml" | "busy_backup" | "excel_csv";
export type ImportTemplateKind = "parties" | "items" | "opening_balances";

export interface ImporterInput {
  content: string;
  filename?: string;
}

export interface ImporterParseResult<T> {
  source: ImporterKind;
  companyName?: string;
  entities: T[];
  warnings: string[];
  counts: Record<string, number>;
}

export interface AccountingImporter<T = unknown> {
  readonly id: ImporterKind;
  readonly label: string;
  readonly supportedExtensions: readonly string[];
  readonly blockedBinaryExtensions?: readonly string[];
  canHandle(input: ImporterInput): boolean;
  parse(input: ImporterInput): ImporterParseResult<T>;
}

export const BLOCKED_BINARY_BACKUP_EXTENSIONS = [
  ".900",
  ".tsf",
  ".sav",
  ".bds",
  ".bak",
] as const;

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Removes dangerous spreadsheet formula prefixes (`=`, `+`, `@`, control chars)
 * while leaving valid negative monetary strings such as `-1250.00` intact.
 */
export function sanitizeImportedCell(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const strippedLeadingControls = trimmed.replace(/^[\t\r\n]+/, "");
  if (/^[=@+]/.test(strippedLeadingControls)) {
    return strippedLeadingControls.replace(/^[=@+]+/, "").trim();
  }
  if (
    strippedLeadingControls.startsWith("-") &&
    !/^-\d+(?:\.\d+)?$/.test(strippedLeadingControls)
  ) {
    return strippedLeadingControls.replace(/^-+/, "").trim();
  }
  return strippedLeadingControls;
}

/** Escapes formula-leading text cells on CSV export to block CSV injection in Excel. */
export function formatSafeCsvCell(value: string | number): string {
  const text = String(value ?? "");
  const needsQuote = /^[=+\-@\t\r]/.test(text);
  const safe = needsQuote ? `'${text}` : text;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function assertNotBinaryBackup(filename?: string): void {
  const lower = (filename ?? "").trim().toLowerCase();
  const matched = BLOCKED_BINARY_BACKUP_EXTENSIONS.find((ext) =>
    lower.endsWith(ext),
  );
  if (matched) {
    throw new Error(
      `Binary backups (${matched}) cannot be read directly. Export XML, JSON, or CSV from Tally / BUSY / Vyapar first.`,
    );
  }
}

export class TallyXmlImporter implements AccountingImporter<ExtractedEntity> {
  readonly id = "tally_xml" as const;
  readonly label = "Tally Prime / ERP 9 XML";
  readonly supportedExtensions = [".xml"] as const;
  readonly blockedBinaryExtensions = [".900", ".tsf", ".sav"] as const;

  canHandle(input: ImporterInput): boolean {
    const sample = input.content.trim().slice(0, 4096).toLowerCase();
    return (
      sample.includes("<envelope") ||
      sample.includes("<tallymessage") ||
      (sample.includes("<company") && sample.includes("<startingfrom"))
    );
  }

  parse(input: ImporterInput): ImporterParseResult<ExtractedEntity> {
    assertNotBinaryBackup(input.filename);
    const root = parseXml(input.content);
    const companyNode = findNodes(root, "COMPANY", "COMPANYDETAILS")[0];
    const companyName = companyNode
      ? (tagText(companyNode, "NAME", "REMOTECOMPANYNAME") ??
        companyNode.attrs["name"])
      : undefined;

    const entities: ExtractedEntity[] = [];
    const counts: Record<string, number> = {};
    const warnings: string[] = [];

    for (const kind of ENTITY_ORDER) {
      const extracted = extractEntity(root, kind);
      if (extracted.records.length > 0) {
        entities.push(extracted);
        counts[kind] = extracted.records.length;
      }
    }

    if (entities.length === 0) {
      const guessed = detectEntity(root);
      warnings.push(
        guessed
          ? `Detected ${guessed} header but zero extractable records.`
          : "No Tally masters or vouchers found under <DATA>/<TALLYMESSAGE>.",
      );
    }

    return {
      source: this.id,
      companyName,
      entities,
      warnings,
      counts,
    };
  }
}

export class BusyBackupImporter implements AccountingImporter<ParsedBusyBundle> {
  readonly id = "busy_backup" as const;
  readonly label = "BUSY Accounting (XML / JSON / CSV)";
  readonly supportedExtensions = [".xml", ".json", ".csv"] as const;
  readonly blockedBinaryExtensions = [".bds", ".bak"] as const;

  canHandle(input: ImporterInput): boolean {
    const sample = input.content.trim().slice(0, 4096).toLowerCase();
    if (sample.includes("<envelope") || sample.includes("<tallymessage")) {
      return false;
    }
    return isBusyDocument(input.content, input.filename);
  }

  parse(input: ImporterInput): ImporterParseResult<ParsedBusyBundle> {
    assertNotBinaryBackup(input.filename);
    const bundle = parseBusyPayload(input.content, input.filename);
    const counts: Record<string, number> = {};
    for (const kind of ENTITY_ORDER) {
      const bucket = bundle.records.get(kind);
      if (bucket && bucket.length > 0) {
        counts[kind] = bucket.length;
      }
    }

    const warnings: string[] = [];
    if (Object.keys(counts).length === 0) {
      warnings.push(
        "No groups, ledgers, items, or vouchers found in BUSY backup.",
      );
    }

    return {
      source: this.id,
      companyName: bundle.profile.legalName,
      entities: [bundle],
      warnings,
      counts,
    };
  }
}

export const csvPartySchema = z.object({
  kind: z.literal("parties"),
  name: z.string().min(1),
  group: z.string().default(""),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  state: z.string().optional(),
  openingBalance: z.string(),
  drCr: z.enum(["Dr", "Cr"]),
});

export const csvItemSchema = z.object({
  kind: z.literal("items"),
  name: z.string().min(1),
  group: z.string().min(1),
  unit: z.string().min(1),
  hsnSac: z.string().optional(),
  gstRate: z.string(),
  openingQty: z.string(),
  openingRate: z.string(),
  sellingPrice: z.string(),
  defaultCostCentre: z.string().optional(),
  defaultProfitCentre: z.string().optional(),
});

export const csvOpeningBalanceSchema = z.object({
  kind: z.literal("opening_balances"),
  accountName: z.string().min(1),
  group: z.string().default(""),
  amount: z.string(),
  drCr: z.enum(["Dr", "Cr"]),
});

export type NormalizedCsvRow =
  | z.infer<typeof csvPartySchema>
  | z.infer<typeof csvItemSchema>
  | z.infer<typeof csvOpeningBalanceSchema>;

const HEADER_ALIASES: Record<string, string[]> = {
  name: [
    "name",
    "partyname",
    "customername",
    "vendorname",
    "suppliername",
    "ledgername",
    "accountname",
    "accounthead",
    "itemname",
    "productname",
  ],
  group: [
    "group",
    "accountgroup",
    "parent",
    "parentgroup",
    "category",
    "itemgroup",
    "under",
  ],
  gstin: ["gstin", "gstno", "gstnumber", "gstinno", "partygstin"],
  pan: ["pan", "panno", "pannumber"],
  phone: ["phone", "mobile", "mobileno", "contact", "phoneno", "telephone"],
  email: ["email", "emailid", "mail"],
  address: ["address", "billingaddress", "street"],
  state: ["state", "statename", "placeofsupply"],
  unit: ["unit", "uom", "baseunit", "unitname"],
  hsnSac: ["hsnsac", "hsn", "hsncode", "sac", "saccode"],
  gstRate: ["gstrate", "gst", "taxrate", "taxpercentage", "rateofgst"],
  openingQty: ["openingqty", "opqty", "openingquantity", "qty", "quantity"],
  openingRate: ["openingrate", "oprate", "costprice", "purchaseprice"],
  sellingPrice: ["sellingprice", "saleprice", "mrp", "salesrate", "rate"],
  defaultCostCentre: [
    "defaultcostcentre",
    "costcentre",
    "defaultcostcenter",
    "costcenter",
    "costcentrecode",
    "costcentercode",
    "department",
  ],
  defaultProfitCentre: [
    "defaultprofitcentre",
    "profitcentre",
    "defaultprofitcenter",
    "profitcenter",
    "profitcentrecode",
    "profitcentercode",
    "branchprofitcentre",
  ],
  openingBalance: [
    "openingbalance",
    "opbal",
    "openingbal",
    "balance",
    "amount",
  ],
  drCr: ["drcr", "balancetype", "side", "type", "debitcredit"],
};

function findColumnIndex(
  normalisedHeaders: string[],
  field: keyof typeof HEADER_ALIASES,
): number {
  const aliases = HEADER_ALIASES[field] ?? [];
  for (const alias of aliases) {
    const exact = normalisedHeaders.indexOf(alias);
    if (exact !== -1) return exact;
  }
  return -1;
}

function parseMoney(raw: string | undefined, decimals = 2): string {
  const cleaned = sanitizeImportedCell(raw ?? "")
    .replace(/[₹,\s]/g, "")
    .replace(/(?:dr|cr)\.?$/i, "");
  if (!cleaned) return new Decimal(0).toFixed(decimals);
  try {
    return new Decimal(cleaned).abs().toFixed(decimals);
  } catch {
    return new Decimal(0).toFixed(decimals);
  }
}

function inferDrCr(
  rawSide: string | undefined,
  rawAmount: string | undefined,
): "Dr" | "Cr" {
  const side = (rawSide ?? "").trim().toLowerCase();
  if (side === "cr" || side === "credit" || side === "c") return "Cr";
  if (side === "dr" || side === "debit" || side === "d") return "Dr";
  const amount = (rawAmount ?? "").trim().toLowerCase();
  if (/\bcr\.?$/.test(amount)) return "Cr";
  return "Dr";
}

function detectCsvTemplateKind(
  normalisedHeaders: string[],
): ImportTemplateKind {
  if (
    findColumnIndex(normalisedHeaders, "hsnSac") !== -1 ||
    findColumnIndex(normalisedHeaders, "unit") !== -1 ||
    findColumnIndex(normalisedHeaders, "sellingPrice") !== -1
  ) {
    return "items";
  }
  if (
    findColumnIndex(normalisedHeaders, "gstin") !== -1 ||
    findColumnIndex(normalisedHeaders, "phone") !== -1 ||
    findColumnIndex(normalisedHeaders, "email") !== -1
  ) {
    return "parties";
  }
  return "opening_balances";
}

export class ExcelCsvImporter implements AccountingImporter<NormalizedCsvRow> {
  readonly id = "excel_csv" as const;
  readonly label = "Excel / Vyapar / Busy CSV";
  readonly supportedExtensions = [".csv", ".tsv", ".txt"] as const;
  readonly blockedBinaryExtensions = BLOCKED_BINARY_BACKUP_EXTENSIONS;

  canHandle(input: ImporterInput): boolean {
    const trimmed = input.content.trim();
    if (!trimmed) return false;
    if (
      trimmed.startsWith("<") ||
      trimmed.startsWith("{") ||
      trimmed.startsWith("[")
    ) {
      return false;
    }
    const lower = (input.filename ?? "").toLowerCase();
    return (
      lower === "" ||
      lower.endsWith(".csv") ||
      lower.endsWith(".tsv") ||
      trimmed.includes(",") ||
      trimmed.includes("\t")
    );
  }

  parse(
    input: ImporterInput & { templateKind?: ImportTemplateKind },
  ): ImporterParseResult<NormalizedCsvRow> {
    assertNotBinaryBackup(input.filename);
    const table = parseDelimitedText(input.content);
    const normalisedHeaders = table.headers.map(normaliseHeader);
    const kind = input.templateKind ?? detectCsvTemplateKind(normalisedHeaders);

    const idx = {
      name: findColumnIndex(normalisedHeaders, "name"),
      group: findColumnIndex(normalisedHeaders, "group"),
      gstin: findColumnIndex(normalisedHeaders, "gstin"),
      pan: findColumnIndex(normalisedHeaders, "pan"),
      phone: findColumnIndex(normalisedHeaders, "phone"),
      email: findColumnIndex(normalisedHeaders, "email"),
      address: findColumnIndex(normalisedHeaders, "address"),
      state: findColumnIndex(normalisedHeaders, "state"),
      unit: findColumnIndex(normalisedHeaders, "unit"),
      hsnSac: findColumnIndex(normalisedHeaders, "hsnSac"),
      gstRate: findColumnIndex(normalisedHeaders, "gstRate"),
      openingQty: findColumnIndex(normalisedHeaders, "openingQty"),
      openingRate: findColumnIndex(normalisedHeaders, "openingRate"),
      sellingPrice: findColumnIndex(normalisedHeaders, "sellingPrice"),
      openingBalance: findColumnIndex(normalisedHeaders, "openingBalance"),
      drCr: findColumnIndex(normalisedHeaders, "drCr"),
    };

    if (idx.name === -1) {
      throw new Error(
        "Could not locate a Name column (expected Party Name, Item Name, or Account Name).",
      );
    }

    const cell = (row: string[], col: number): string =>
      col >= 0 ? sanitizeImportedCell(row[col] ?? "") : "";

    const entities: NormalizedCsvRow[] = [];
    const warnings: string[] = [];

    for (let i = 0; i < table.rows.length; i += 1) {
      const row = table.rows[i]!;
      const rowNumber = table.rowNumbers?.[i] ?? i + 2;
      const name = cell(row, idx.name);
      if (!name) continue;

      if (kind === "parties") {
        const gstinRaw = cell(row, idx.gstin).toUpperCase();
        if (gstinRaw && !GSTIN_REGEX.test(gstinRaw)) {
          warnings.push(
            `Row ${rowNumber}: GSTIN "${gstinRaw}" does not match 15-character Indian GSTIN format.`,
          );
        }
        const rawAmt =
          idx.openingBalance >= 0 ? row[idx.openingBalance] : undefined;
        const drCr = inferDrCr(cell(row, idx.drCr), rawAmt);
        const explicitGroup = cell(row, idx.group);
        if (!explicitGroup) {
          warnings.push(
            `Row ${rowNumber}: "${name}" has no Account Group column value — it will be placed in the Needs review queue instead of guessing.`,
          );
        }
        const parsed = csvPartySchema.parse({
          kind: "parties",
          name,
          group: explicitGroup,
          gstin: gstinRaw || undefined,
          pan: cell(row, idx.pan).toUpperCase() || undefined,
          phone: cell(row, idx.phone) || undefined,
          email: cell(row, idx.email) || undefined,
          address: cell(row, idx.address) || undefined,
          state: cell(row, idx.state) || undefined,
          openingBalance: parseMoney(rawAmt, 2),
          drCr,
        });
        entities.push(parsed);
      } else if (kind === "items") {
        const parsed = csvItemSchema.parse({
          kind: "items",
          name,
          group: cell(row, idx.group) || "Primary",
          unit: cell(row, idx.unit) || "NOS",
          hsnSac: cell(row, idx.hsnSac) || undefined,
          gstRate: parseMoney(cell(row, idx.gstRate), 2),
          openingQty: parseMoney(cell(row, idx.openingQty), 4),
          openingRate: parseMoney(cell(row, idx.openingRate), 2),
          sellingPrice: parseMoney(cell(row, idx.sellingPrice), 2),
        });
        entities.push(parsed);
      } else {
        const rawAmt =
          idx.openingBalance >= 0 ? row[idx.openingBalance] : undefined;
        const explicitGroup = cell(row, idx.group);
        if (!explicitGroup) {
          warnings.push(
            `Row ${rowNumber}: "${name}" has no Account Group — it requires assignment in the Needs review queue.`,
          );
        }
        const parsed = csvOpeningBalanceSchema.parse({
          kind: "opening_balances",
          accountName: name,
          group: explicitGroup,
          amount: parseMoney(rawAmt, 2),
          drCr: inferDrCr(cell(row, idx.drCr), rawAmt),
        });
        entities.push(parsed);
      }
    }

    return {
      source: this.id,
      entities,
      warnings,
      counts: { [kind]: entities.length },
    };
  }
}

export const IMPORTER_REGISTRY: readonly AccountingImporter[] = [
  new TallyXmlImporter(),
  new BusyBackupImporter(),
  new ExcelCsvImporter(),
];

export function detectAccountingImporter(
  input: ImporterInput,
): AccountingImporter | null {
  assertNotBinaryBackup(input.filename);
  return (
    IMPORTER_REGISTRY.find((importer) => importer.canHandle(input)) ?? null
  );
}

export function getImportTemplateCsv(
  kind: ImportTemplateKind | "cost_centres",
): {
  filename: string;
  csv: string;
} {
  if (kind === "cost_centres") {
    const spec = MASTER_IMPORT_CATALOG.cost_centres;
    const headers = spec.advancedColumns.map((c) =>
      c.header.replace(/\s*\*$/, ""),
    );
    const lines = [headers, ...spec.advancedSamples];
    return {
      filename: "coridawn-cost-centres-template.csv",
      csv:
        lines.map((r) => r.map(formatSafeCsvCell).join(",")).join("\n") + "\n",
    };
  }
  if (kind === "parties") {
    const lines = [
      [
        "Party Name",
        "Group",
        "GSTIN",
        "PAN",
        "Phone",
        "Email",
        "State",
        "Opening Balance",
        "Dr/Cr",
      ],
      [
        "Shree Ganesh Enterprises",
        "Sundry Debtors",
        "27AABCS1429B1Z5",
        "AABCS1429B",
        "9820112233",
        "accounts@ganesh.in",
        "Maharashtra",
        "45000.00",
        "Dr",
      ],
      [
        "Bharat Steel Suppliers",
        "Sundry Creditors",
        "29AAACB2894G1Z9",
        "AAACB2894G",
        "9845009911",
        "billing@bharatsteel.in",
        "Karnataka",
        "18500.00",
        "Cr",
      ],
    ];
    return {
      filename: "coridawn-parties-template.csv",
      csv:
        lines.map((r) => r.map(formatSafeCsvCell).join(",")).join("\n") + "\n",
    };
  }
  if (kind === "items") {
    const lines = [
      [
        "Item Name",
        "Group",
        "Unit",
        "HSN/SAC",
        "GST Rate",
        "Opening Qty",
        "Opening Rate",
        "Selling Price",
      ],
      [
        "LED Industrial Floodlight 100W",
        "Electricals",
        "NOS",
        "94054090",
        "18",
        "25",
        "950.00",
        "1350.00",
      ],
      [
        "Copper Armoured Cable 4C",
        "Cables",
        "MTR",
        "85444999",
        "18",
        "120",
        "180.00",
        "245.00",
      ],
    ];
    return {
      filename: "coridawn-items-template.csv",
      csv:
        lines.map((r) => r.map(formatSafeCsvCell).join(",")).join("\n") + "\n",
    };
  }
  const lines = [
    ["Account Name", "Group", "Opening Balance", "Dr/Cr"],
    ["HDFC Current A/c", "Bank Accounts", "250000.00", "Dr"],
    ["Petty Cash", "Cash-in-hand", "15000.00", "Dr"],
    ["Proprietor Capital", "Capital Account", "265000.00", "Cr"],
  ];
  return {
    filename: "coridawn-opening-balances-template.csv",
    csv: lines.map((r) => r.map(formatSafeCsvCell).join(",")).join("\n") + "\n",
  };
}

export interface TallyExportVoucherInput {
  voucherNumber: string;
  voucherType: string;
  date: string; // YYYY-MM-DD
  narration?: string | null;
  partyName?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  lines: Array<{
    accountName: string;
    debit: string;
    credit: string;
  }>;
}

const VOUCHER_TYPE_TO_TALLY: Record<string, string> = {
  sales: "Sales",
  purchase: "Purchase",
  receipt: "Receipt",
  payment: "Payment",
  journal: "Journal",
  contra: "Contra",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
  delivery_note: "Delivery Note",
  receipt_note: "Receipt Note",
  stock_journal: "Stock Journal",
  memorandum: "Memorandum",
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toTallyDate(iso: string): string {
  return iso.replace(/-/g, "");
}

/**
 * Serializes posted vouchers to Tally Prime DayBook XML (`<ENVELOPE>`).
 * Output is round-trip compatible with `TallyXmlImporter` and `@coridawn/kernel`.
 */
export function exportVouchersToTallyXml(params: {
  companyName: string;
  vouchers: TallyExportVoucherInput[];
}): string {
  const companyEscaped = escapeXml(params.companyName);
  const messages = params.vouchers
    .map((voucher) => {
      const tallyType =
        VOUCHER_TYPE_TO_TALLY[voucher.voucherType] ?? voucher.voucherType;
      const tallyDate = toTallyDate(voucher.date);
      const vchAttr = escapeXml(tallyType);
      const ledgerBlocks = voucher.lines
        .map((line) => {
          const debit = new Decimal(line.debit || "0");
          const credit = new Decimal(line.credit || "0");
          const isDebit = debit.gt(0);
          const absAmount = isDebit ? debit : credit;
          const signedAmount = isDebit
            ? absAmount.negated().toFixed(2)
            : absAmount.toFixed(2);
          return [
            "            <ALLLEDGERENTRIES.LIST>",
            `              <LEDGERNAME>${escapeXml(line.accountName)}</LEDGERNAME>`,
            `              <ISDEEMEDPOSITIVE>${isDebit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
            `              <AMOUNT>${signedAmount}</AMOUNT>`,
            "            </ALLLEDGERENTRIES.LIST>",
          ].join("\n");
        })
        .join("\n");

      return [
        '      <TALLYMESSAGE xmlns:UDF="TallyUDF">',
        `        <VOUCHER VCHTYPE="${vchAttr}" ACTION="Create">`,
        `          <DATE>${escapeXml(tallyDate)}</DATE>`,
        `          <VOUCHERTYPENAME>${vchAttr}</VOUCHERTYPENAME>`,
        `          <VOUCHERNUMBER>${escapeXml(voucher.voucherNumber)}</VOUCHERNUMBER>`,
        voucher.partyName
          ? `          <PARTYLEDGERNAME>${escapeXml(voucher.partyName)}</PARTYLEDGERNAME>`
          : "",
        voucher.partyGstin
          ? `          <PARTYGSTIN>${escapeXml(voucher.partyGstin)}</PARTYGSTIN>`
          : "",
        voucher.placeOfSupply
          ? `          <PLACEOFSUPPLY>${escapeXml(voucher.placeOfSupply)}</PLACEOFSUPPLY>`
          : "",
        voucher.narration
          ? `          <NARRATION>${escapeXml(voucher.narration)}</NARRATION>`
          : "",
        ledgerBlocks,
        "        </VOUCHER>",
        "      </TALLYMESSAGE>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<ENVELOPE>",
    "  <HEADER>",
    "    <TALLYREQUEST>Import Data</TALLYREQUEST>",
    "  </HEADER>",
    "  <BODY>",
    "    <IMPORTDATA>",
    "      <REQUESTDESC>",
    "        <REPORTNAME>Vouchers</REPORTNAME>",
    "        <STATICVARIABLES>",
    `          <SVCURRENTCOMPANY>${companyEscaped}</SVCURRENTCOMPANY>`,
    "        </STATICVARIABLES>",
    "      </REQUESTDESC>",
    "      <REQUESTDATA>",
    messages,
    "      </REQUESTDATA>",
    "    </IMPORTDATA>",
    "  </BODY>",
    "</ENVELOPE>",
    "",
  ].join("\n");
}

export type { EntityKind, ExtractedEntity, ParsedBusyBundle, VoucherRecord };

export * from "./universal-reader";
export * from "./field-mapper";
export * from "./master-catalog";
export * from "./topological-sort";
export * from "./google-sheets";
export * from "./smart-template";
export * from "./exceljs-templates";
export * from "./cpc-xlsx-export";
export * from "./catalog-workbook";
export * from "./registry-derived";
