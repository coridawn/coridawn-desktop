import {
  isBusyDocument,
  parseBusyCompanyProfile,
  stageBusyPayload,
} from "@indisoftpro/kernel";
import { createSql } from "@indisoftpro/db";
import type { CompanyImportAdapter, ImportCompanyProfile } from "./adapter";

export class BusyXmlAdapter implements CompanyImportAdapter {
  readonly id = "busy_xml";
  readonly name = "BUSY Accounting (XML / JSON / CSV)";
  readonly supportedExtensions = [".xml", ".json", ".csv"];

  detect(content: Buffer | string, filename?: string): boolean {
    return isBusyDocument(content, filename);
  }

  async readCompanyProfile(
    content: Buffer | string,
  ): Promise<ImportCompanyProfile> {
    return parseBusyCompanyProfile(content);
  }

  async streamMasters(
    jobId: string,
    content: Buffer | string,
  ): Promise<{ total: number }> {
    const source =
      typeof content === "string" ? content : content.toString("utf-8");
    const db = createSql();
    const res = await db.begin(async (tx) => {
      return stageBusyPayload(tx, {
        jobId,
        userId: "system",
        companyId: null,
        content: source,
      });
    });
    return { total: res.totalStaged };
  }

  async streamVouchers(): Promise<{ total: number }> {
    return { total: 0 };
  }
}
