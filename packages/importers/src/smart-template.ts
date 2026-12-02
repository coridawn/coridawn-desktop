import { deflateRawSync } from "node:zlib";
import type { MappableEntityType } from "./field-mapper";
import { MASTER_IMPORT_CATALOG } from "./master-catalog";

export interface SmartTemplateContext {
  companyName?: string;
  accountGroups?: string[];
  stockGroups?: string[];
  stockCategories?: string[];
  units?: string[];
  godowns?: string[];
  costCategories?: string[];
  costCentres?: string[];
  profitCentres?: string[];
  ledgers?: string[];
  states?: string[];
}

export interface SmartTemplateSpec {
  sheetName: string;
  filename: string;
  headers: string[];
  exampleRows: string[][];
  dropdownsByColumnIndex: Record<number, string[]>;
}

const DEFAULT_STATES = [
  "Maharashtra",
  "Karnataka",
  "Gujarat",
  "Delhi",
  "Tamil Nadu",
  "Telangana",
  "Uttar Pradesh",
  "West Bengal",
  "Rajasthan",
  "Haryana",
];

const DEFAULT_UNITS = [
  "NOS",
  "PCS",
  "KGS",
  "BOX",
  "MTR",
  "LTR",
  "BAG",
  "SET",
  "PKT",
];

const DEFAULT_PARTY_GROUPS = [
  "Sundry Debtors",
  "Sundry Creditors",
  "Bank Accounts",
  "Cash-in-hand",
  "Loans (Liability)",
];

const DEFAULT_ACCOUNT_GROUPS = [
  "Sundry Debtors",
  "Sundry Creditors",
  "Bank Accounts",
  "Cash-in-hand",
  "Capital Account",
  "Sales Accounts",
  "Purchase Accounts",
  "Direct Expenses",
  "Indirect Expenses",
  "Duties & Taxes",
];

export function buildSmartTemplateSpec(
  entityType: MappableEntityType,
  ctx: SmartTemplateContext = {},
): SmartTemplateSpec {
  const states =
    ctx.states && ctx.states.length > 0 ? ctx.states : DEFAULT_STATES;
  const units = ctx.units && ctx.units.length > 0 ? ctx.units : DEFAULT_UNITS;

  if (entityType === "parties") {
    const groups =
      ctx.accountGroups && ctx.accountGroups.length > 0
        ? ctx.accountGroups
        : DEFAULT_PARTY_GROUPS;
    return {
      sheetName: "Parties",
      filename: "indisoftpro-parties-smart-template.xlsx",
      headers: [
        "Party Name",
        "Account Group",
        "GSTIN",
        "PAN",
        "Phone",
        "Email",
        "State",
        "Opening Balance",
        "Dr/Cr",
      ],
      exampleRows: [
        [
          "Shree Ganesh Enterprises",
          groups[0] ?? "Sundry Debtors",
          "27AABCS1429B1Z5",
          "AABCS1429B",
          "9820112233",
          "accounts@ganesh.in",
          states[0] ?? "Maharashtra",
          "45000.00",
          "Dr",
        ],
        [
          "Bharat Steel Suppliers",
          groups[1] ?? "Sundry Creditors",
          "29AAACB2894G1Z9",
          "AAACB2894G",
          "9845009911",
          "billing@bharatsteel.in",
          states[1] ?? "Karnataka",
          "18500.00",
          "Cr",
        ],
      ],
      dropdownsByColumnIndex: {
        1: groups.slice(0, 20),
        6: states.slice(0, 20),
        8: ["Dr", "Cr"],
      },
    };
  }

  if (entityType === "items") {
    return {
      sheetName: "Items",
      filename: "indisoftpro-items-smart-template.xlsx",
      headers: [
        "Item Name",
        "SKU",
        "Stock Group",
        "Unit",
        "HSN/SAC",
        "GST Rate",
        "Opening Qty",
        "Opening Rate",
        "Selling Price",
      ],
      exampleRows: [
        [
          "LED Industrial Floodlight 100W",
          "LED-FL-100W",
          "Electricals",
          units[0] ?? "NOS",
          "94054090",
          "18",
          "25",
          "950.00",
          "1350.00",
        ],
        [
          "Copper Armoured Cable 4C",
          "CAB-CU-4C",
          "Cables",
          units[4] ?? "MTR",
          "85444999",
          "18",
          "120",
          "180.00",
          "245.00",
        ],
      ],
      dropdownsByColumnIndex: {
        3: units.slice(0, 20),
        5: ["0", "5", "12", "18", "28"],
      },
    };
  }

  if (entityType === "vouchers") {
    return {
      sheetName: "Vouchers",
      filename: "indisoftpro-vouchers-smart-template.xlsx",
      headers: [
        "Voucher Date",
        "Voucher Number",
        "Voucher Type",
        "Party Name",
        "Counter Ledger",
        "Amount",
        "Narration",
      ],
      exampleRows: [
        [
          "2025-04-15",
          "INV-2025-001",
          "sales",
          "Shree Ganesh Enterprises",
          "Sales",
          "11800.00",
          "Tax invoice for electrical supplies",
        ],
        [
          "2025-04-16",
          "PUR-2025-001",
          "purchase",
          "Bharat Steel Suppliers",
          "Purchases",
          "8260.00",
          "Purchase bill for raw material",
        ],
      ],
      dropdownsByColumnIndex: {
        2: ["sales", "purchase", "receipt", "payment", "journal", "contra"],
      },
    };
  }

  if (entityType === "opening_balances") {
    const groups =
      ctx.accountGroups && ctx.accountGroups.length > 0
        ? ctx.accountGroups
        : DEFAULT_ACCOUNT_GROUPS;

    return {
      sheetName: "Opening Balances",
      filename: "indisoftpro-opening-balances-smart-template.xlsx",
      headers: ["Account Name", "Account Group", "Opening Balance", "Dr/Cr"],
      exampleRows: [
        ["HDFC Current A/c", "Bank Accounts", "250000.00", "Dr"],
        ["Petty Cash", "Cash-in-hand", "15000.00", "Dr"],
        ["Proprietor Capital", "Capital Account", "265000.00", "Cr"],
      ],
      dropdownsByColumnIndex: {
        1: groups.slice(0, 20),
        3: ["Dr", "Cr"],
      },
    };
  }

  const catalog = MASTER_IMPORT_CATALOG[entityType];
  return {
    sheetName: "Data Entry",
    filename: `indisoftpro-${entityType.replaceAll("_", "-")}-smart-template.xlsx`,
    headers: catalog.basicColumns.map((c) => c.header.replace(/\s*\*$/, "")),
    exampleRows: catalog.basicSamples,
    dropdownsByColumnIndex: {},
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function indexToColLetters(colIndex: number): string {
  let n = colIndex + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    const byte = buf[i]!;
    crc = (CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const uncompressedSize = file.data.length;
    const crc = crc32(file.data);
    const compressed = deflateRawSync(file.data);
    const compressedSize = compressed.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedSize, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedSize, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, eocd]);
}

/**
 * Generates a genuine OpenXML `.xlsx` workbook buffer with:
 * - Styled bold header row (`s="1"`)
 * - Frozen top header row (`ySplit="1"`)
 * - Example rows
 * - Excel `<dataValidations>` dropdown lists for company groups, units, states, GST slabs, and Dr/Cr
 */
export function generateSmartTemplateXlsx(
  entityType: MappableEntityType,
  ctx: SmartTemplateContext = {},
): { filename: string; buffer: Buffer; spec: SmartTemplateSpec } {
  const spec = buildSmartTemplateSpec(entityType, ctx);
  const allRows = [spec.headers, ...spec.exampleRows];

  const rowsXml = allRows
    .map((row, rowIdx) => {
      const rNum = rowIdx + 1;
      const styleAttr = rowIdx === 0 ? ' s="1"' : "";
      const cellsXml = row
        .map((cell, colIdx) => {
          const colLetter = indexToColLetters(colIdx);
          const ref = `${colLetter}${rNum}`;
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join("");

  const validationEntries = Object.entries(spec.dropdownsByColumnIndex);
  const dataValidationsXml =
    validationEntries.length > 0
      ? `<dataValidations count="${validationEntries.length}">` +
        validationEntries
          .map(([colIdxStr, options]) => {
            const colLetter = indexToColLetters(Number(colIdxStr));
            const formulaList = `"${escapeXml(options.join(",").slice(0, 240))}"`;
            return `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="0" sqref="${colLetter}2:${colLetter}500"><formula1>${formulaList}</formula1></dataValidation>`;
          })
          .join("") +
        `</dataValidations>`
      : "";

  const colsXml =
    `<cols>` +
    spec.headers
      .map(
        (_, idx) =>
          `<col min="${idx + 1}" max="${idx + 1}" width="22" customWidth="1"/>`,
      )
      .join("") +
    `</cols>`;

  const sheetXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    colsXml,
    `<sheetData>${rowsXml}</sheetData>`,
    dataValidationsXml,
    "</worksheet>",
  ].join("");

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets><sheet name="${escapeXml(spec.sheetName)}" sheetId="1" r:id="rId1"/></sheets>`,
    "</workbook>",
  ].join("");

  const workbookRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    "</Relationships>",
  ].join("");

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    "</Relationships>",
  ].join("");

  const stylesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>',
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill></fills>',
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>',
    "</styleSheet>",
  ].join("");

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    "</Types>",
  ].join("");

  const buffer = createZipBuffer([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: Buffer.from(workbookRelsXml, "utf8"),
    },
    { name: "xl/styles.xml", data: Buffer.from(stylesXml, "utf8") },
    {
      name: "xl/worksheets/sheet1.xml",
      data: Buffer.from(sheetXml, "utf8"),
    },
  ]);

  return {
    filename: spec.filename,
    buffer,
    spec,
  };
}
