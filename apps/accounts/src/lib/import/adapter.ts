export interface ImportCompanyProfile {
  legalName: string;
  tradeName?: string;
  businessType?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  address?: string;
  email?: string;
  phone?: string;
  fyStart?: string; // YYYY-MM-DD
  booksBeginDate?: string; // YYYY-MM-DD
  currency?: string;
  numberFormat?: string;
  sourceAdapter: string;
}

export interface CompanyImportAdapter {
  readonly id: string;
  readonly name: string;
  readonly supportedExtensions: readonly string[];

  /**
   * Detects whether the content matches this adapter format by examining file contents/headers.
   */
  detect(content: Buffer | string, filename?: string): boolean;

  /**
   * Extracts initial company profile from export for prefilling in the Review step.
   */
  readCompanyProfile(content: Buffer | string): Promise<ImportCompanyProfile>;

  /**
   * Streaming parsers for masters/vouchers used during background job processing.
   */
  streamMasters?(
    jobId: string,
    content: Buffer | string,
  ): Promise<{ total: number }>;
  streamVouchers?(
    jobId: string,
    content: Buffer | string,
  ): Promise<{ total: number }>;
}
