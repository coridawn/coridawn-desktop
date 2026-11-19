import {
  assertTallyOutboundRequestSafe,
  detectTallyFlavor,
  sanitizeTallyXml,
  TallyCircuitBreaker,
} from "./tally-safety";

export class TallyTdlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TallyTdlError";
  }
}

export interface TallySyncPhaseSpec {
  id: string;
  label: string;
  collectionName: string;
  objectType:
    | "Group"
    | "Ledger"
    | "Unit"
    | "StockGroup"
    | "Godown"
    | "StockItem"
    | "Voucher";
  required?: boolean;
  usePeriod?: boolean;
}

/**
 * Ordered extraction sequence using self-contained inline TDL `<COLLECTION>`
 * definitions. Inline `<TDL><TDLMESSAGE><COLLECTION>` works identically on
 * Tally.ERP 9 and TallyPrime without depending on version-specific built-in
 * collection names like `"List of Units"` or Report vs Collection `"Day Book"`.
 */
export const TALLY_SYNC_PHASES: readonly TallySyncPhaseSpec[] = [
  {
    id: "groups",
    label: "Phase 1 · Account Groups",
    collectionName: "ISP_Groups",
    objectType: "Group",
    required: true,
  },
  {
    id: "ledgers",
    label: "Phase 2 · Ledgers & Parties",
    collectionName: "ISP_Ledgers",
    objectType: "Ledger",
    required: true,
  },
  {
    id: "units",
    label: "Phase 3a · Units of Measure",
    collectionName: "ISP_Units",
    objectType: "Unit",
    required: false,
  },
  {
    id: "stock_groups",
    label: "Phase 3b · Stock Groups",
    collectionName: "ISP_StockGroups",
    objectType: "StockGroup",
    required: false,
  },
  {
    id: "godowns",
    label: "Phase 3c · Godowns & Locations",
    collectionName: "ISP_Godowns",
    objectType: "Godown",
    required: false,
  },
  {
    id: "items",
    label: "Phase 3d · Stock Items & HSN",
    collectionName: "ISP_StockItems",
    objectType: "StockItem",
    required: false,
  },
  {
    id: "vouchers",
    label: "Phase 4 · Vouchers & Day Book",
    collectionName: "ISP_Vouchers",
    objectType: "Voucher",
    required: false,
    usePeriod: true,
  },
];

export function escapeTallyXmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Formats DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, or YYYYMMDD to Tally's YYYYMMDD.
 */
export function formatTallyYyyyMmDd(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d{8}$/.test(trimmed)) return trimmed;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) return `${isoMatch[1]}${isoMatch[2]}${isoMatch[3]}`;
  const dmyMatch = /^(\d{2})[/.-](\d{2})[/.-](\d{4})$/.exec(trimmed);
  if (dmyMatch) return `${dmyMatch[3]}${dmyMatch[2]}${dmyMatch[1]}`;
  return undefined;
}

export function buildTallyHandshakeXml(): string {
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>List of Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Fetches full Company master metadata (`BasicCompanyFormalName`, `StateName`,
 * `PriorStateName`, `Address`, `PinCode`, `Email`, `PhoneNumber`, `MobileNumber`,
 * `IncomeTaxNumber`, `GSTRegNumber`, `CMPGSTaxNumber`, `GSTRegistrationDetails.LIST`)
 * via inline TDL because Tally's built-in `List of Companies` omits statutory fields.
 */
export function buildTallyCompanyCollectionXml(companyName?: string): string {
  const companyBlock = companyName
    ? `<SVCURRENTCOMPANY>${escapeTallyXmlText(companyName)}</SVCURRENTCOMPANY>`
    : "";
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ISP_Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${companyBlock}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ISP_Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="Yes" ISOPTION="No" ISINTERNAL="No">
            <TYPE>Company</TYPE>
            <NATIVEMETHOD>*</NATIVEMETHOD>
            <FETCH>*, Name, GUID, BasicCompanyFormalName, MailingName, Address, StateName, PriorStateName, CountryName, PinCode, PhoneNumber, MobileNumber, Email, IncomeTaxNumber, GSTRegNumber, CMPGSTaxNumber, GSTRegistrationNumber, GSTRegistrationType, BooksFrom, StartingFrom, Address.List.*, GSTRegistrationDetails.List.*</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Direct Company object export fetching statutory registration & contact methods.
 */
export function buildTallyCompanyObjectXml(companyName: string): string {
  const safeName = escapeTallyXmlText(companyName);
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Object</TYPE>
    <SUBTYPE>Company</SUBTYPE>
    <ID TYPE="Name">${safeName}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>${safeName}</SVCURRENTCOMPANY>
      </STATICVARIABLES>
      <FETCHLIST>
        <FETCH>Name</FETCH>
        <FETCH>GUID</FETCH>
        <FETCH>BasicCompanyFormalName</FETCH>
        <FETCH>MailingName</FETCH>
        <FETCH>Address</FETCH>
        <FETCH>StateName</FETCH>
        <FETCH>PriorStateName</FETCH>
        <FETCH>CountryName</FETCH>
        <FETCH>PinCode</FETCH>
        <FETCH>PhoneNumber</FETCH>
        <FETCH>MobileNumber</FETCH>
        <FETCH>Email</FETCH>
        <FETCH>IncomeTaxNumber</FETCH>
        <FETCH>StartingFrom</FETCH>
        <FETCH>BooksFrom</FETCH>
        <FETCH>GSTRegNumber</FETCH>
        <FETCH>CMPGSTaxNumber</FETCH>
        <FETCH>GSTRegistrationNumber</FETCH>
        <FETCH>GSTRegistrationType</FETCH>
        <FETCH>GSTRegistrationDetails.List.*</FETCH>
      </FETCHLIST>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Queries TallyPrime 3.0+ Multi-GSTIN `TaxUnit` registrations (which hold
 * `GSTRegNumber`, `GSTRegistrationNumber`, `StateName`, `GSTRegistrationType`,
 * `EInvoiceApplicable`, `EWayBillApplicable`).
 */
export function buildTallyTaxUnitCollectionXml(companyName?: string): string {
  const companyBlock = companyName
    ? `<SVCURRENTCOMPANY>${escapeTallyXmlText(companyName)}</SVCURRENTCOMPANY>`
    : "";
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ISP_TaxUnits</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${companyBlock}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ISP_TaxUnits" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="Yes" ISOPTION="No" ISINTERNAL="No">
            <TYPE>TaxUnit</TYPE>
            <NATIVEMETHOD>*</NATIVEMETHOD>
            <FETCH>*, Name, GSTRegNumber, GSTRegistrationNumber, GSTIN, StateName, PriorStateName, GSTRegistrationType, EWayBillApplicable, EInvoiceApplicable</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyTdlCollectionXml(input: {
  collectionName: string;
  objectType: TallySyncPhaseSpec["objectType"];
  companyName?: string;
  fromDate?: string;
  toDate?: string;
}): string {
  const tallyFrom = formatTallyYyyyMmDd(input.fromDate);
  const tallyTo = formatTallyYyyyMmDd(input.toDate);
  const companyBlock = input.companyName
    ? `<SVCURRENTCOMPANY>${escapeTallyXmlText(input.companyName)}</SVCURRENTCOMPANY>`
    : "";
  const dateBlock =
    (tallyFrom
      ? `<SVFROMDATE TYPE="Date">${escapeTallyXmlText(tallyFrom)}</SVFROMDATE>`
      : "") +
    (tallyTo
      ? `<SVTODATE TYPE="Date">${escapeTallyXmlText(tallyTo)}</SVTODATE>`
      : "");

  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>${escapeTallyXmlText(input.collectionName)}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${companyBlock}
        ${dateBlock}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="${escapeTallyXmlText(input.collectionName)}" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="Yes" ISOPTION="No" ISINTERNAL="No">
            <TYPE>${escapeTallyXmlText(input.objectType)}</TYPE>
            <NATIVEMETHOD>*</NATIVEMETHOD>
            <FETCH>*</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Extracts `<LINEERROR>` diagnostic reported by Tally inside a `<RESPONSE>` XML envelope.
 */
export function extractTallyLineError(xml: string): string | null {
  const matches: string[] = [];
  const re = /<LINEERROR[^>]*>([\s\S]*?)<\/LINEERROR>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const clean = (m[1] ?? "").replace(/<[^>]+>/g, "").trim();
    if (clean) matches.push(clean);
  }
  return matches.length > 0 ? matches.join("; ") : null;
}

const defaultBridgeBreaker = new TallyCircuitBreaker();

export async function postToTallyBridge(input: {
  endpoint: string;
  xml: string;
  companyName?: string;
  timeoutMs?: number;
  maxAttempts?: number;
  breaker?: TallyCircuitBreaker;
}): Promise<{ text: string; serverHeader: string | null; flavor: string }> {
  assertTallyOutboundRequestSafe(input.xml, input.companyName);
  const breaker = input.breaker ?? defaultBridgeBreaker;
  breaker.assertClosed(input.endpoint);

  const timeoutMs = input.timeoutMs ?? 20_000;
  const maxAttempts = input.maxAttempts ?? 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(input.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          Accept: "text/xml, application/xml",
        },
        body: input.xml,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const err = new Error(`Tally endpoint responded HTTP ${res.status}`);
        lastError = err;
        if (attempt < maxAttempts) continue;
        breaker.recordFailure(input.endpoint);
        throw err;
      }

      const rawText = await res.text();
      const text = sanitizeTallyXml(rawText);
      const lineError = extractTallyLineError(text);
      if (lineError) {
        // Record success for transport reachability; surface TDL error without retrying.
        breaker.recordSuccess(input.endpoint);
        throw new TallyTdlError(
          `Tally XML Server returned error: ${lineError}`,
        );
      }

      breaker.recordSuccess(input.endpoint);
      const serverHeader = res.headers.get("server");
      return {
        text,
        serverHeader,
        flavor: detectTallyFlavor(text, serverHeader),
      };
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof TallyTdlError) {
        throw err;
      }
      if (err instanceof Error && err.name === "AbortError") {
        breaker.recordFailure(input.endpoint);
        throw new Error(
          `Tally listener at ${input.endpoint} did not finish within ${Math.round(timeoutMs / 1000)}s. Check Tally for any open prompt/dialog and retry.`,
          { cause: err },
        );
      }
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 250 * attempt));
        continue;
      }
      breaker.recordFailure(input.endpoint);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to reach local Tally listener");
}
