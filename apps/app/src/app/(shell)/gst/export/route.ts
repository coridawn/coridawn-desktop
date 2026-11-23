import { createGstService, type GstSummary } from "@indisoftpro/services/gst";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

const gst = createGstService();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SECTIONS = [
  "outward",
  "inward",
  "credit-notes",
  "debit-notes",
  "hsn",
  "sections",
  "net",
] as const;

type Section = (typeof SECTIONS)[number];

function isSection(value: string | null): value is Section {
  return SECTIONS.includes(value as Section);
}

/** Header plus body rows of decimal strings; nothing is reformatted here. */
function tableOf(
  summary: GstSummary,
  section: Section,
): { header: string[]; rows: string[][] } {
  const rates = {
    outward: summary.outward,
    inward: summary.inward,
    "credit-notes": summary.creditNotes,
    "debit-notes": summary.debitNotes,
  };
  if (section in rates) {
    return {
      header: ["Rate", "Taxable value", "CGST", "SGST", "IGST", "Cess"],
      rows: rates[section as keyof typeof rates].map((row) => [
        row.rate,
        row.taxable,
        row.cgst,
        row.sgst,
        row.igst,
        row.cess,
      ]),
    };
  }
  if (section === "hsn") {
    return {
      header: [
        "HSN/SAC",
        "Rate",
        "Taxable value",
        "CGST",
        "SGST",
        "IGST",
        "Cess",
      ],
      rows: summary.hsn.map((row) => [
        row.hsnSac,
        row.rate,
        row.taxable,
        row.cgst,
        row.sgst,
        row.igst,
        row.cess,
      ]),
    };
  }
  if (section === "sections") {
    return {
      header: ["Section", "Documents", "Taxable value", "Tax"],
      rows: [
        [
          "B2B",
          String(summary.b2b.count),
          summary.b2b.taxable,
          summary.b2b.tax,
        ],
        [
          "B2C",
          String(summary.b2c.count),
          summary.b2c.taxable,
          summary.b2c.tax,
        ],
      ],
    };
  }
  return {
    header: ["Head", "Amount"],
    rows: [
      ["CGST", summary.net.cgst],
      ["SGST", summary.net.sgst],
      ["IGST", summary.net.igst],
      ["Cess", summary.net.cess],
      ["Net payable", summary.net.payable],
    ],
  };
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function toCsv(table: { header: string[]; rows: string[][] }): string {
  return [table.header, ...table.rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

function xmlCell(value: string, type: "String" | "Number"): string {
  const escaped = value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  return `<Cell><Data ss:Type="${type}">${escaped}</Data></Cell>`;
}

/**
 * SpreadsheetML in an .xls file. Excel opens it without a plugin; every amount
 * stays the decimal string the database produced.
 */
function toSpreadsheetXml(
  table: { header: string[]; rows: string[][] },
  title: string,
): string {
  const numeric = /^-?\d+(\.\d+)?$/;
  const rows = [table.header, ...table.rows]
    .map(
      (row) =>
        `<Row>${row
          .map((cell) =>
            xmlCell(cell, numeric.test(cell) ? "Number" : "String"),
          )
          .join("")}</Row>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${title}">
  <Table>${rows}</Table>
 </Worksheet>
</Workbook>`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const section = params.get("section");
  const kindRaw = params.get("kind");
  const kind = kindRaw === "xls" ? "xls" : kindRaw === "json" ? "json" : "csv";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";

  if (!DATE.test(from) || !DATE.test(to) || from > to) {
    return new Response("The download link is incomplete.", { status: 400 });
  }
  if (kind === "json" && section !== "gstr1" && section !== "gstr3b") {
    return new Response("Choose gstr1 or gstr3b for JSON portal export.", {
      status: 400,
    });
  }
  if (kind !== "json" && !isSection(section)) {
    return new Response("The download link is incomplete.", { status: 400 });
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return new Response("Sign in to download this report.", { status: 401 });
  }

  const scope = reportScope(resolution.tenant, {
    key: "custom",
    from,
    to,
  });

  if (kind === "json") {
    try {
      const payload =
        section === "gstr1"
          ? await gst.exportGstr1Json(scope, from, to)
          : await gst.exportGstr3bJson(scope, from, to);
      const { meta: _meta, ...portalCleanPayload } = payload;
      const fileName = `${section}-${from}-to-${to}.json`;
      return new Response(JSON.stringify(portalCleanPayload, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${fileName}"`,
        },
      });
    } catch (error) {
      return new Response(
        error instanceof Error
          ? error.message
          : "The JSON export could not be built.",
        { status: 500 },
      );
    }
  }

  if (!isSection(section)) {
    return new Response("Invalid export section.", { status: 400 });
  }
  let summary: GstSummary;
  try {
    summary = await gst.getSummary(scope, from, to);
  } catch (error) {
    return new Response(
      error instanceof Error ? error.message : "The report could not be built.",
      { status: 500 },
    );
  }

  const table = tableOf(summary, section);
  const name = `gst-${section}-${from}-to-${to}.${kind}`;
  if (kind === "xls") {
    return new Response(toSpreadsheetXml(table, `GST ${section}`), {
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  }
  return new Response(toCsv(table), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
