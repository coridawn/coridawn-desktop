import { GST_STATES } from "@indisoftpro/tax";
import type { CompanyImportAdapter, ImportCompanyProfile } from "./adapter";

function parseTallyDate(val: string): string | undefined {
  if (!val) return undefined;
  const clean = val.trim();
  // YYYYMMDD
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  return undefined;
}

function unescapeXml(val: string): string {
  return val
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function findTagValue(xml: string, tag: string): string | undefined {
  const openRegex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(openRegex);
  if (!match || !match[1]) return undefined;
  const raw = match[1].replace(/<!\[CDATA\[(.*?)\]\]>/gi, "$1").trim();
  return unescapeXml(raw);
}

function matchStateCode(stateName: string): string | undefined {
  if (!stateName) return undefined;
  const normalized = stateName.toLowerCase().trim();
  for (const s of GST_STATES) {
    if (
      s.name.toLowerCase() === normalized ||
      normalized.includes(s.name.toLowerCase())
    ) {
      return s.code;
    }
  }
  return undefined;
}

export class TallyXmlAdapter implements CompanyImportAdapter {
  readonly id = "tally_xml";
  readonly name = "TallyPrime XML Export";
  readonly supportedExtensions = [".xml"];

  detect(content: Buffer | string): boolean {
    const text =
      typeof content === "string"
        ? content
        : content.slice(0, 2048).toString("utf-8");
    const lower = text.toLowerCase();
    return (
      (lower.includes("<envelope") &&
        (lower.includes("tallymessage") || lower.includes("tally"))) ||
      lower.includes("<tallymessage") ||
      (lower.includes("<company") && lower.includes("<startingfrom"))
    );
  }

  async readCompanyProfile(
    content: Buffer | string,
  ): Promise<ImportCompanyProfile> {
    const xml =
      typeof content === "string" ? content : content.toString("utf-8");

    // Extract company name
    const legalName =
      findTagValue(xml, "SVCURRENTCOMPANY") ||
      findTagValue(xml, "COMPANYNAME") ||
      findTagValue(xml, "NAME") ||
      "Imported Tally Company";

    // Extract address lines
    const addressMatches =
      xml.match(/<ADDRESS[^>]*>([\s\S]*?)<\/ADDRESS>/gi) || [];
    const address =
      addressMatches
        .map((a) => a.replace(/<[^>]+>/g, "").trim())
        .filter(Boolean)
        .join(", ") || undefined;

    // State
    const stateName =
      findTagValue(xml, "STATENAME") || findTagValue(xml, "STATE") || "";
    const stateCode = matchStateCode(stateName);

    // GSTIN & PAN
    const gstin = findTagValue(xml, "GSTIN") || findTagValue(xml, "PARTYGSTIN");
    const pan =
      findTagValue(xml, "INCOMETAXNUMBER") ||
      findTagValue(xml, "PAN") ||
      (gstin && gstin.length >= 12 ? gstin.slice(2, 12) : undefined);

    // Dates
    const fyStartRaw =
      findTagValue(xml, "STARTINGFROM") ||
      findTagValue(xml, "FINANCIALYEARFROM");
    const booksBeginRaw =
      findTagValue(xml, "BOOKSFROM") || findTagValue(xml, "BOOKSBEGINNINGFROM");

    const fyStart = parseTallyDate(fyStartRaw || "") || "2026-04-01";
    const booksBeginDate = parseTallyDate(booksBeginRaw || "") || fyStart;

    // Currency
    const currency = findTagValue(xml, "CURRENCYNAME") || "INR";

    return {
      legalName,
      address,
      stateCode,
      gstin: gstin ? gstin.toUpperCase() : undefined,
      pan: pan ? pan.toUpperCase() : undefined,
      fyStart,
      booksBeginDate,
      currency:
        currency.toUpperCase().includes("INR") || currency === "₹"
          ? "INR"
          : currency,
      numberFormat: "indian",
      sourceAdapter: this.id,
    };
  }

  async streamMasters(): Promise<{ total: number }> {
    return { total: 0 };
  }

  async streamVouchers(): Promise<{ total: number }> {
    return { total: 0 };
  }
}
