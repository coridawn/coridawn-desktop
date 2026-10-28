import type { CompanyImportAdapter, ImportCompanyProfile } from "./adapter";

export class CsvTemplateAdapter implements CompanyImportAdapter {
  readonly id = "csv_template";
  readonly name = "Indisoftpro CSV Template";
  readonly supportedExtensions = [".csv", ".txt"];

  detect(content: Buffer | string): boolean {
    const text =
      typeof content === "string"
        ? content
        : content.slice(0, 1024).toString("utf-8");
    const lower = text.toLowerCase();
    return (
      lower.includes("company_name") ||
      lower.includes("legal_name") ||
      (lower.includes("gstin") && lower.includes("state_code"))
    );
  }

  async readCompanyProfile(
    content: Buffer | string,
  ): Promise<ImportCompanyProfile> {
    const text =
      typeof content === "string" ? content : content.toString("utf-8");
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new Error("CSV file does not contain header and data rows");
    }

    const headerLine = lines[0];
    const dataLine = lines[1];
    if (!headerLine || !dataLine) {
      throw new Error("CSV file does not contain header and data rows");
    }

    const headers = headerLine
      .split(",")
      .map((h) => h.trim().toLowerCase().replace(/['"]/g, ""));
    const values = dataLine
      .split(",")
      .map((v) => v.trim().replace(/['"]/g, ""));

    const data: Record<string, string> = {};
    headers.forEach((h, i) => {
      data[h] = values[i] || "";
    });

    const legalName =
      data.legal_name || data.company_name || data.name || "Imported Company";
    const gstin = data.gstin || undefined;
    const pan =
      data.pan ||
      (gstin && gstin.length >= 12 ? gstin.slice(2, 12) : undefined);
    const stateCode =
      data.state_code || (gstin ? gstin.slice(0, 2) : undefined);

    return {
      legalName,
      tradeName: data.trade_name || undefined,
      businessType: data.business_type || undefined,
      gstin,
      pan,
      stateCode,
      address: data.address || undefined,
      email: data.email || undefined,
      phone: data.phone || undefined,
      fyStart: data.fy_start || "2026-04-01",
      booksBeginDate: data.books_begin_date || data.fy_start || "2026-04-01",
      currency: "INR",
      numberFormat: "indian",
      sourceAdapter: this.id,
    };
  }
}
