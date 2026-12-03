import {
  assertTallyOutboundRequestSafe,
  detectTallyFlavor,
  sanitizeTallyXml,
  TallyCircuitBreaker,
  TallySequentialQueue,
} from "./tally-safety";

export class TallyTdlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TallyTdlError";
  }
}

export class TallyResponseTooLargeError extends Error {
  readonly maxBytes: number;
  constructor(maxBytes: number) {
    super(
      `Tally XML response exceeded the ${Math.round(maxBytes / (1024 * 1024))} MB streaming threshold; subdividing date window.`,
    );
    this.name = "TallyResponseTooLargeError";
    this.maxBytes = maxBytes;
  }
}

export const MAX_TALLY_RESPONSE_BYTES = 25 * 1024 * 1024;

export type TallyObjectType =
  | "Group"
  | "Unit"
  | "Currency"
  | "StockGroup"
  | "StockCategory"
  | "Godown"
  | "CostCentre"
  | "VoucherType"
  | "Ledger"
  | "PriceList"
  | "StockItem"
  | "Voucher";

export interface TallySyncPhaseSpec {
  id: string;
  label: string;
  collectionName: string;
  objectType: TallyObjectType;
  required?: boolean;
  usePeriod?: boolean;
}

export const TALLY_EXPLICIT_FETCH_FIELDS: Record<
  TallyObjectType,
  readonly string[]
> = {
  Group: [
    "NAME",
    "PARENT",
    "GUID",
    "ALIAS",
    "DESCRIPTION",
    "ISSUBLEDGER",
    "ISREVENUE",
    "AFFECTSGROSSPROFIT",
  ],
  Unit: [
    "NAME",
    "ORIGINALNAME",
    "ISSIMPLEUNIT",
    "DECIMALPLACES",
    "BASEUNITS",
    "ADDITIONALUNITS",
    "CONVERSION",
    "GUID",
  ],
  Currency: ["NAME", "SYMBOL", "FORMALNAME", "DECIMALPLACES", "GUID"],
  StockGroup: [
    "NAME",
    "PARENT",
    "GUID",
    "ALIAS",
    "DESCRIPTION",
    "HSNDETAILS.LIST",
    "GSTDETAILS.LIST",
    "RATEDETAILS.LIST",
    "COSTINGMETHOD",
    "VALUATIONMETHOD",
    "SHOULDQUANTITIESBEADDED",
  ],
  StockCategory: ["NAME", "PARENT", "GUID", "ALIAS", "DESCRIPTION"],
  Godown: ["NAME", "PARENT", "GUID", "ALIAS", "DESCRIPTION", "ADDRESS.LIST"],
  CostCentre: ["NAME", "PARENT", "GUID", "ALIAS", "CATEGORY"],
  VoucherType: [
    "NAME",
    "PARENT",
    "GUID",
    "VCHPREFIX",
    "VCHSUFFIX",
    "VCHSTARTINGNUMBER",
    "VCHNUMBERINGPADDING",
    "ISINACTIVE",
  ],
  Ledger: [
    "NAME",
    "PARENT",
    "GUID",
    "ALIAS",
    "DESCRIPTION",
    "OPENINGBALANCE",
    "CLOSINGBALANCE",
    "ISBILLWISEON",
    "PARTYGSTIN",
    "GSTREGISTRATIONTYPE",
    "GSTAPPLICABLE",
    "LEDSTATENAME",
    "INCOMETAXNUMBER",
    "EMAIL",
    "LEDGERPHONE",
    "CREDITLIMIT",
    "CREDITPERIOD",
    "LEDGERGSTREGDETAILS.LIST",
    "GSTDETAILS.LIST",
    "BILLALLOCATIONS.LIST",
    "ADDRESS.LIST",
    "BANKDETAILS.LIST",
  ],
  PriceList: [
    "NAME",
    "GUID",
    "PRICELEVEL",
    "APPLICABLEFROM",
    "PRICELEVELLIST.LIST",
  ],
  StockItem: [
    "NAME",
    "PARENT",
    "CATEGORY",
    "GUID",
    "ALIAS",
    "DESCRIPTION",
    "BASEUNITS",
    "ADDITIONALUNITS",
    "ALTCONVERSION",
    "CONVERSION",
    "DENOMINATOR",
    "OPENINGBALANCE",
    "OPENINGRATE",
    "OPENINGVALUE",
    "CLOSINGBALANCE",
    "CLOSINGVALUE",
    "HSNCODE",
    "HSNDESCRIPTION",
    "GSTAPPLICABLE",
    "GSTTYPEOFSUPPLY",
    "GSTSUPPLYTYPE",
    "COSTINGMETHOD",
    "VALUATIONMETHOD",
    "MRP",
    "REORDERLEVEL",
    "REORDERBASE",
    "MINIMUMORDERQTY",
    "MINIMUMORDERBASE",
    "ISBATCHWISEON",
    "ISSERIALNUMBERWISE",
    "STANDARDCOST",
    "STANDARDSELLINGPRICE",
    "HSNDETAILS.LIST",
    "GSTDETAILS.LIST",
    "RATEDETAILS.LIST",
    "BATCHALLOCATIONS.LIST",
  ],
  Voucher: [
    "DATE",
    "GUID",
    "REMOTEID",
    "VOUCHERTYPENAME",
    "VOUCHERNUMBER",
    "VOUCHERSUBTYPE",
    "REFERENCE",
    "REFERENCEDATE",
    "NARRATION",
    "PARTYLEDGERNAME",
    "PARTYGSTIN",
    "PLACEOFSUPPLY",
    "ISINVOICE",
    "ISCANCELLED",
    "ISOPTIONAL",
    "ISPOSTDATED",
    "EFFECTIVEDATE",
    "ALLLEDGERENTRIES.LIST",
    "LEDGERENTRIES.LIST",
    "ALLINVENTORYENTRIES.LIST",
    "INVENTORYENTRIESIN.LIST",
    "INVENTORYENTRIESOUT.LIST",
    "BILLALLOCATIONS.LIST",
    "BATCHALLOCATIONS.LIST",
    "CATEGORYALLOCATIONS.LIST",
    "COSTCENTREALLOCATIONS.LIST",
    "HSNDETAILS.LIST",
    "STATEWISEDETAILS.LIST",
    "RATEDETAILS.LIST",
    "GST.LIST",
    "GSTDETAILS.LIST",
  ],
};

/**
 * Ordered 12-entity extraction sequence matching kernel ENTITY_ORDER.
 * Every inline TDL `<COLLECTION>` uses `ISINITIALIZE="No"` and an explicit
 * whitelisted `<FETCH>` list (never `<FETCH>*</FETCH>` or `<NATIVEMETHOD>*</NATIVEMETHOD>`).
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
    id: "units",
    label: "Phase 2a · Units of Measure",
    collectionName: "ISP_Units",
    objectType: "Unit",
    required: false,
  },
  {
    id: "currencies",
    label: "Phase 2b · Currencies",
    collectionName: "ISP_Currencies",
    objectType: "Currency",
    required: false,
  },
  {
    id: "stock_groups",
    label: "Phase 2c · Stock Groups",
    collectionName: "ISP_StockGroups",
    objectType: "StockGroup",
    required: false,
  },
  {
    id: "stock_categories",
    label: "Phase 2d · Stock Categories",
    collectionName: "ISP_StockCategories",
    objectType: "StockCategory",
    required: false,
  },
  {
    id: "godowns",
    label: "Phase 2e · Godowns & Locations",
    collectionName: "ISP_Godowns",
    objectType: "Godown",
    required: false,
  },
  {
    id: "cost_centres",
    label: "Phase 2f · Cost Centres",
    collectionName: "ISP_CostCentres",
    objectType: "CostCentre",
    required: false,
  },
  {
    id: "voucher_types",
    label: "Phase 2g · Voucher Types",
    collectionName: "ISP_VoucherTypes",
    objectType: "VoucherType",
    required: false,
  },
  {
    id: "ledgers",
    label: "Phase 3 · Ledgers & Parties",
    collectionName: "ISP_Ledgers",
    objectType: "Ledger",
    required: true,
  },
  {
    id: "price_lists",
    label: "Phase 4a · Price Lists",
    collectionName: "ISP_PriceLists",
    objectType: "PriceList",
    required: false,
  },
  {
    id: "items",
    label: "Phase 4b · Stock Items & HSN",
    collectionName: "ISP_StockItems",
    objectType: "StockItem",
    required: false,
  },
  {
    id: "vouchers",
    label: "Phase 5 · Vouchers & Day Book",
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

/**
 * Splits a date window `[from, to]` into slices of `windowDays` (default 7 days)
 * in Tally's `YYYYMMDD` format so full-year voucher pulls never overload TallyPrime's
 * single-threaded XML server.
 */
export function chunkTallyDateWindows(
  fromRaw: string,
  toRaw: string,
  windowDays = 7,
): Array<{ from: string; to: string }> {
  const fromYmd = formatTallyYyyyMmDd(fromRaw) ?? "20260401";
  const toYmd = formatTallyYyyyMmDd(toRaw) ?? "20270331";
  const parseYmd = (ymd: string) =>
    new Date(
      Date.UTC(
        Number(ymd.slice(0, 4)),
        Number(ymd.slice(4, 6)) - 1,
        Number(ymd.slice(6, 8)),
      ),
    );
  const fmtYmd = (d: Date) =>
    `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(
      d.getUTCDate(),
    ).padStart(2, "0")}`;

  const start = parseYmd(fromYmd);
  const end = parseYmd(toYmd);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  ) {
    return [{ from: fromYmd, to: toYmd }];
  }

  const stepDays = Math.max(1, Math.floor(windowDays));
  const windows: Array<{ from: string; to: string }> = [];
  let cursor = new Date(start.getTime());
  while (cursor <= end) {
    const sliceEnd = new Date(cursor.getTime());
    sliceEnd.setUTCDate(sliceEnd.getUTCDate() + stepDays - 1);
    const boundedEnd = sliceEnd > end ? end : sliceEnd;
    windows.push({ from: fmtYmd(cursor), to: fmtYmd(boundedEnd) });
    cursor = new Date(boundedEnd.getTime());
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return windows;
}

/**
 * Single lightweight handshake query using inline `ISP_Companies` with explicit scalar fields
 * and `ISINITIALIZE="No"`.
 */
export function buildTallyHandshakeXml(companyName?: string): string {
  return buildTallyCompanyCollectionXml(companyName);
}

/**
 * Fetches Company master metadata using explicit whitelisted `<FETCH>` tags and `ISINITIALIZE="No"`.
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
          <COLLECTION NAME="ISP_Companies" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TYPE>Company</TYPE>
            <FETCH>Name, GUID, BasicCompanyFormalName, MailingName, Address, StateName, PriorStateName, CountryName, PinCode, PhoneNumber, MobileNumber, Email, IncomeTaxNumber, GSTRegNumber, CMPGSTaxNumber, GSTRegistrationNumber, GSTRegistrationType, BooksFrom, StartingFrom, Address.List, GSTRegistrationDetails.List</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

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
        <FETCH>GSTRegistrationDetails.List</FETCH>
      </FETCHLIST>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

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
          <COLLECTION NAME="ISP_TaxUnits" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TYPE>TaxUnit</TYPE>
            <FETCH>Name, GSTRegNumber, GSTRegistrationNumber, GSTIN, StateName, PriorStateName, GSTRegistrationType, EWayBillApplicable, EInvoiceApplicable</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyTdlCollectionXml(input: {
  collectionName: string;
  objectType: TallyObjectType;
  companyName?: string;
  fromDate?: string;
  toDate?: string;
  fetchFields?: readonly string[];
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

  const fields =
    input.fetchFields ?? TALLY_EXPLICIT_FETCH_FIELDS[input.objectType];
  const fetchTags = fields
    .map((f) => `            <FETCH>${escapeTallyXmlText(f)}</FETCH>`)
    .join("\n");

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
          <COLLECTION NAME="${escapeTallyXmlText(input.collectionName)}" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No">
            <TYPE>${escapeTallyXmlText(input.objectType)}</TYPE>
${fetchTags}
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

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
const defaultBridgeQueue = new TallySequentialQueue(200);

async function readStreamWithLimit(
  res: Response,
  maxBytes: number,
  abort: () => void,
): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new TallyResponseTooLargeError(maxBytes);
    }
    return text;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          abort();
          throw new TallyResponseTooLargeError(maxBytes);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

export async function postToTallyBridge(input: {
  endpoint: string;
  xml: string;
  companyName?: string;
  timeoutMs?: number;
  maxAttempts?: number;
  maxBytes?: number;
  breaker?: TallyCircuitBreaker;
  queue?: TallySequentialQueue;
}): Promise<{
  text: string;
  latencyMs: number;
  serverHeader: string | null;
  flavor: string;
}> {
  assertTallyOutboundRequestSafe(input.xml, input.companyName);
  const breaker = input.breaker ?? defaultBridgeBreaker;
  const queue = input.queue ?? defaultBridgeQueue;
  const maxBytes = input.maxBytes ?? MAX_TALLY_RESPONSE_BYTES;
  const timeoutMs = input.timeoutMs ?? 20_000;
  const maxAttempts = input.maxAttempts ?? 2;

  return queue.enqueue(input.endpoint, async () => {
    breaker.assertClosed(input.endpoint);
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();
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

        const latencyMs = Date.now() - startedAt;
        if (!res.ok) {
          clearTimeout(timer);
          const err = new Error(`Tally endpoint responded HTTP ${res.status}`);
          lastError = err;
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 250 * 2 ** (attempt - 1)));
            continue;
          }
          breaker.recordFailure(input.endpoint);
          throw err;
        }

        const rawText = await readStreamWithLimit(res, maxBytes, () =>
          controller.abort(),
        );
        clearTimeout(timer);

        const text = sanitizeTallyXml(rawText);
        const lineError = extractTallyLineError(text);
        if (lineError) {
          breaker.recordSuccess(input.endpoint);
          throw new TallyTdlError(
            `Tally XML Server returned error: ${lineError}`,
          );
        }

        breaker.recordSuccess(input.endpoint);
        const serverHeader = res.headers.get("server");
        return {
          text,
          latencyMs,
          serverHeader,
          flavor: detectTallyFlavor(text, serverHeader),
        };
      } catch (err) {
        clearTimeout(timer);
        if (
          err instanceof TallyTdlError ||
          err instanceof TallyResponseTooLargeError
        ) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          lastError = new Error(
            `Tally listener at ${input.endpoint} did not finish within ${Math.round(timeoutMs / 1000)}s. Check Tally for any open prompt/dialog and retry.`,
            { cause: err },
          );
        } else {
          lastError = err;
        }
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 250 * 2 ** (attempt - 1)));
          continue;
        }
        breaker.recordFailure(input.endpoint);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Failed to reach local Tally listener");
  });
}

/**
 * Fetches vouchers across `[fromDate, toDate]` in 7-day chunks, automatically
 * subdividing down to 1-day windows if a chunk exceeds `maxBytes` or times out.
 */
export async function fetchTallyVouchersChunked(input: {
  endpoint: string;
  companyName?: string;
  fromDate: string;
  toDate: string;
  windowDays?: number;
  timeoutMs?: number;
  maxBytes?: number;
  breaker?: TallyCircuitBreaker;
  queue?: TallySequentialQueue;
}): Promise<{ xmlChunks: string[]; totalLatencyMs: number }> {
  const initialWindows = chunkTallyDateWindows(
    input.fromDate,
    input.toDate,
    input.windowDays ?? 7,
  );
  const pending = [...initialWindows];
  const xmlChunks: string[] = [];
  let totalLatencyMs = 0;

  while (pending.length > 0) {
    const win = pending.shift()!;
    const xmlReq = buildTallyTdlCollectionXml({
      collectionName: "ISP_Vouchers",
      objectType: "Voucher",
      companyName: input.companyName,
      fromDate: win.from,
      toDate: win.to,
    });
    try {
      const res = await postToTallyBridge({
        endpoint: input.endpoint,
        xml: xmlReq,
        companyName: input.companyName,
        timeoutMs: input.timeoutMs ?? 20_000,
        maxAttempts: 2,
        maxBytes: input.maxBytes,
        breaker: input.breaker,
        queue: input.queue,
      });
      xmlChunks.push(res.text);
      totalLatencyMs += res.latencyMs;
    } catch (err) {
      const canSubdivide = win.from !== win.to;
      if (err instanceof TallyResponseTooLargeError && canSubdivide) {
        const subWindows = chunkTallyDateWindows(win.from, win.to, 1);
        if (subWindows.length > 1) {
          pending.unshift(...subWindows);
          continue;
        }
      }
      throw err;
    }
  }

  return { xmlChunks, totalLatencyMs };
}
