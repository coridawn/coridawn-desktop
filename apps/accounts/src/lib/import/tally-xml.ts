import {
  decodeErpBuffer,
  extractTallyCompanyProfile,
  isTallyJsonContent,
  isTallyXmlContent,
} from "@indisoftpro/kernel";
import type { CompanyImportAdapter, ImportCompanyProfile } from "./adapter";

export class TallyXmlAdapter implements CompanyImportAdapter {
  readonly id = "tally_xml";
  readonly name = "TallyPrime Export (XML / JSON)";
  readonly supportedExtensions = [".xml", ".json"];

  detect(content: Buffer | string, filename?: string): boolean {
    const text =
      typeof content === "string" ? content : decodeErpBuffer(content);
    return isTallyXmlContent(text) || isTallyJsonContent(text, filename);
  }

  async readCompanyProfile(
    content: Buffer | string,
  ): Promise<ImportCompanyProfile> {
    const text =
      typeof content === "string" ? content : decodeErpBuffer(content);
    return extractTallyCompanyProfile(text);
  }

  async streamMasters(): Promise<{ total: number }> {
    return { total: 0 };
  }

  async streamVouchers(): Promise<{ total: number }> {
    return { total: 0 };
  }
}
