import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { GST_STATES } from "@indisoftpro/tax";
import { extractEntity } from "./tally";
import { ENTITY_ORDER, parseTallyDate } from "./types";
import { findNodes, parseXml, tagList, tagText, type XmlNode } from "./xml";

interface SqlExecutor {
  execute: (query: SQL) => Promise<unknown>;
}

export interface TallyCompanyProfile {
  legalName: string;
  tradeName?: string;
  gstin?: string;
  pan?: string;
  gstRegistrationType?: "regular" | "composition" | "unregistered";
  stateName?: string;
  stateCode?: string;
  address?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  fyStart: string;
  booksBeginDate: string;
  currency: string;
  numberFormat: "indian";
  sourceAdapter: "tally_xml";
  sourceFormat?: "xml" | "json";
}

const PLURAL_WRAPPER_TO_TAG: Record<string, string> = {
  groups: "GROUP",
  account_groups: "GROUP",
  accountgroups: "GROUP",
  ledgers: "LEDGER",
  accounts: "LEDGER",
  units: "UNIT",
  stockgroups: "STOCKGROUP",
  stock_groups: "STOCKGROUP",
  stockcategories: "STOCKCATEGORY",
  stock_categories: "STOCKCATEGORY",
  godowns: "GODOWN",
  costcentres: "COSTCENTRE",
  cost_centres: "COSTCENTRE",
  currencies: "CURRENCY",
  vouchertypes: "VOUCHERTYPE",
  voucher_types: "VOUCHERTYPE",
  stockitems: "STOCKITEM",
  stock_items: "STOCKITEM",
  pricelists: "PRICELIST",
  price_lists: "PRICELIST",
  pricelevels: "PRICELEVEL",
  vouchers: "VOUCHER",
  daybook: "VOUCHER",
  day_book: "VOUCHER",
  transactions: "VOUCHER",
  companies: "COMPANY",
};

const TALLY_SINGLETON_KEYS = new Set([
  "group",
  "ledger",
  "unit",
  "stockgroup",
  "stockcategory",
  "godown",
  "costcentre",
  "currency",
  "vouchertype",
  "stockitem",
  "pricelist",
  "pricelevel",
  "voucher",
  "company",
]);

const PROMOTE_TO_ATTR_KEYS = new Set([
  "name",
  "guid",
  "vchtype",
  "vouchertypename",
  "action",
  "remoteid",
  "reservedname",
  "vouchernumber",
  "date",
  "partyledgername",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks whether decoded text looks like a Tally XML export or response.
 */
export function isTallyXmlContent(text: string): boolean {
  const sample = text.trimStart().slice(0, 65536).toLowerCase();
  if (!sample.startsWith("<")) return false;
  if (sample.includes("<envelope")) return true;
  if (sample.includes("<tallymessage")) return true;
  if (sample.includes("<requestdata") || sample.includes("<importdata"))
    return true;
  if (sample.includes("<tallyrequest")) return true;
  if (
    sample.includes("<response") &&
    (sample.includes("<ledger") ||
      sample.includes("<group") ||
      sample.includes("<stockitem") ||
      sample.includes("<voucher") ||
      sample.includes("<company") ||
      sample.includes("<collection"))
  ) {
    return true;
  }
  if (
    sample.includes("<company") &&
    (sample.includes("<startingfrom") ||
      sample.includes("<booksfrom") ||
      sample.includes("<remoteguid"))
  ) {
    return true;
  }
  if (
    sample.includes("<collection") &&
    (sample.includes("<ledger") ||
      sample.includes("<group") ||
      sample.includes("<stockitem") ||
      sample.includes("<voucher") ||
      sample.includes("<unit"))
  ) {
    return true;
  }
  return false;
}

function collectKeyHints(value: unknown, out: Set<string>, depth = 0): void {
  if (depth > 10 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 12)) {
      collectKeyHints(item, out, depth + 1);
    }
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    out.add(key.toLowerCase());
    if (depth < 10) {
      collectKeyHints(child, out, depth + 1);
    }
  }
}

/**
 * Detects TallyPrime native JSON exports (`Master.json`, `Transactions.json`,
 * `DayBook.json`, `ENVELOPE` JSON, or `tallymessage` arrays) while avoiding
 * false matches on BUSY JSON files.
 */
export function isTallyJsonContent(text: string, filename?: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return false;
  }

  const keys = new Set<string>();
  collectKeyHints(parsed, keys);
  if (keys.size === 0) return false;

  // Explicit BUSY payloads are handled by BusyXmlAdapter/stageBusyPayload.
  if (
    keys.has("busy") ||
    keys.has("openingdr") ||
    keys.has("openingcr") ||
    keys.has("opening_dr") ||
    (keys.has("accounts") && !keys.has("tallymessage") && !keys.has("envelope"))
  ) {
    return false;
  }

  const strongTallyKeys = [
    "tallymessage",
    "importdata",
    "requestdata",
    "requestdesc",
    "staticvariables",
    "svcurrentcompany",
    "ledgerentries.list",
    "allledgerentries.list",
    "allinventoryentries.list",
    "hsndetails.list",
    "gstdetails.list",
    "languagename.list",
    "vouchertypename",
    "partyledgername",
    "isdeemedpositive",
    "baseunits",
  ];
  if (strongTallyKeys.some((k) => keys.has(k))) return true;

  if (
    keys.has("envelope") &&
    (keys.has("body") || keys.has("header") || keys.has("data"))
  ) {
    return true;
  }

  const tallyCollectionKeys = [
    "group",
    "groups",
    "ledger",
    "ledgers",
    "stockitem",
    "stockitems",
    "stock_item",
    "stock_items",
    "stockgroup",
    "stockgroups",
    "stockcategory",
    "stockcategories",
    "godown",
    "godowns",
    "costcentre",
    "costcentres",
    "vouchertype",
    "vouchertypes",
    "unit",
    "units",
    "daybook",
    "day_book",
    "voucher",
    "vouchers",
  ];
  const matchedCollections = tallyCollectionKeys.filter((k) => keys.has(k));
  if (matchedCollections.length >= 2) return true;

  const lowerFile = (filename ?? "").toLowerCase();
  if (
    matchedCollections.length === 1 &&
    (lowerFile.includes("master") ||
      lowerFile.includes("tally") ||
      lowerFile.includes("daybook") ||
      lowerFile.includes("transaction") ||
      lowerFile.includes("voucher") ||
      keys.has("openingbalance") ||
      keys.has("parent") ||
      keys.has("partygstin") ||
      keys.has("hsncode"))
  ) {
    return true;
  }

  return false;
}

function makeNode(
  name: string,
  attrs: Record<string, string> = {},
  children: XmlNode[] = [],
  text = "",
): XmlNode {
  return { name, attrs, children, text };
}

function extractLanguageListName(
  obj: Record<string, unknown>,
): string | undefined {
  for (const [key, val] of Object.entries(obj)) {
    if (key.toLowerCase() !== "languagename.list") continue;
    const entries = Array.isArray(val) ? val : [val];
    for (const entry of entries) {
      if (!isPlainObject(entry)) continue;
      for (const [subKey, subVal] of Object.entries(entry)) {
        if (subKey.toLowerCase() === "name.list") {
          if (Array.isArray(subVal)) {
            const first = subVal.find((x) => typeof x === "string" && x.trim());
            if (typeof first === "string") return first.trim();
          } else if (isPlainObject(subVal)) {
            for (const [nKey, nVal] of Object.entries(subVal)) {
              if (nKey.toLowerCase() === "name") {
                if (typeof nVal === "string" && nVal.trim()) return nVal.trim();
                if (Array.isArray(nVal)) {
                  const first = nVal.find(
                    (x) => typeof x === "string" && x.trim(),
                  );
                  if (typeof first === "string") return first.trim();
                }
              }
            }
          }
        }
      }
    }
  }
  return undefined;
}

function jsonObjectToXmlNode(
  tagName: string,
  obj: Record<string, unknown>,
): XmlNode {
  const attrs: Record<string, string> = {};
  const children: XmlNode[] = [];
  let text = "";

  const applyAttrBag = (bag: unknown) => {
    if (!isPlainObject(bag)) return;
    for (const [k, v] of Object.entries(bag)) {
      if (v !== null && v !== undefined && typeof v !== "object") {
        attrs[k.toLowerCase()] = String(v);
      }
    }
  };

  for (const [rawKey, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue;
    const lowerKey = rawKey.toLowerCase();

    if (
      lowerKey === "attributes" ||
      lowerKey === "@attributes" ||
      lowerKey === "$"
    ) {
      applyAttrBag(value);
      continue;
    }

    if (lowerKey === "#text" || lowerKey === "_text" || lowerKey === "$t") {
      if (typeof value !== "object") {
        text += String(value);
      }
      continue;
    }

    if (rawKey.startsWith("@") && typeof value !== "object") {
      attrs[rawKey.slice(1).toLowerCase()] = String(value);
      continue;
    }

    const mappedTag = PLURAL_WRAPPER_TO_TAG[lowerKey];
    if (mappedTag && Array.isArray(value)) {
      for (const item of value) {
        if (isPlainObject(item)) {
          children.push(jsonObjectToXmlNode(mappedTag, item));
        }
      }
      continue;
    }

    if (Array.isArray(value)) {
      const hasObject = value.some((item) => isPlainObject(item));
      if (!hasObject && lowerKey.endsWith(".list")) {
        const innerTag = rawKey.slice(0, -5);
        const listNode = makeNode(rawKey);
        for (const scalar of value) {
          if (
            scalar === null ||
            scalar === undefined ||
            typeof scalar === "object"
          ) {
            continue;
          }
          listNode.children.push(makeNode(innerTag, {}, [], String(scalar)));
        }
        children.push(listNode);
        continue;
      }

      for (const item of value) {
        if (isPlainObject(item)) {
          children.push(jsonObjectToXmlNode(rawKey, item));
        } else if (item !== null && item !== undefined) {
          children.push(makeNode(rawKey, {}, [], String(item)));
        }
      }
      continue;
    }

    if (isPlainObject(value)) {
      // Single wrapper `{ GROUPS: { GROUP: [...] } }` or `{ LEDGER: {...} }`
      if (
        mappedTag &&
        !(
          mappedTag.toLowerCase() in
          Object.fromEntries(
            Object.keys(value).map((k) => [k.toLowerCase(), true]),
          )
        )
      ) {
        children.push(jsonObjectToXmlNode(mappedTag, value));
      } else {
        children.push(jsonObjectToXmlNode(rawKey, value));
      }
      continue;
    }

    const str = String(value);
    if (PROMOTE_TO_ATTR_KEYS.has(lowerKey) && !(lowerKey in attrs)) {
      attrs[lowerKey] = str;
    }
    children.push(makeNode(rawKey, {}, [], str));
  }

  // Synthesize missing NAME on Tally master records when TallyPrime emits LANGUAGENAME.LIST only.
  if (
    TALLY_SINGLETON_KEYS.has(tagName.toLowerCase()) &&
    !attrs["name"] &&
    !children.some((c) => c.name.toLowerCase() === "name")
  ) {
    const langName = extractLanguageListName(obj);
    if (langName) {
      attrs["name"] = langName;
      children.push(makeNode("NAME", {}, [], langName));
    }
  }

  // In TallyPrime 7+ JSON exports, TALLYMESSAGE carries sibling METADATA with NAME/ACTION/GUID.
  if (tagName.toLowerCase() === "tallymessage") {
    const metaNode = children.find((c) => c.name.toLowerCase() === "metadata");
    if (metaNode) {
      const metaName = metaNode.children.find(
        (c) => c.name.toLowerCase() === "name",
      )?.text;
      const metaAction = metaNode.children.find(
        (c) => c.name.toLowerCase() === "action",
      )?.text;
      const metaGuid = metaNode.children.find(
        (c) => c.name.toLowerCase() === "guid",
      )?.text;
      for (const child of children) {
        if (TALLY_SINGLETON_KEYS.has(child.name.toLowerCase())) {
          if (metaName && !child.attrs["name"]) child.attrs["name"] = metaName;
          if (metaAction && !child.attrs["action"])
            child.attrs["action"] = metaAction;
          if (metaGuid && !child.attrs["guid"]) child.attrs["guid"] = metaGuid;
        }
      }
    }
  }

  return makeNode(tagName, attrs, children, text);
}

function inferEntityTagFromItem(
  item: Record<string, unknown>,
  filenameHint?: string,
): string {
  const keys = new Set(Object.keys(item).map((k) => k.toLowerCase()));
  if (
    keys.has("vouchertypename") ||
    keys.has("allledgerentries.list") ||
    keys.has("ledgerentries.list")
  ) {
    return "VOUCHER";
  }
  if (
    keys.has("baseunits") ||
    keys.has("hsncode") ||
    keys.has("openingvalue")
  ) {
    return "STOCKITEM";
  }
  if (
    keys.has("symbol") &&
    (keys.has("issimpleunit") || keys.has("decimalplaces"))
  ) {
    return "UNIT";
  }
  if (
    keys.has("partygstin") ||
    keys.has("openingbalance") ||
    keys.has("billallocations.list")
  ) {
    return "LEDGER";
  }
  if (keys.has("isrevenue") || keys.has("isprimary")) {
    return "GROUP";
  }
  const lower = (filenameHint ?? "").toLowerCase();
  if (
    lower.includes("voucher") ||
    lower.includes("daybook") ||
    lower.includes("transaction")
  ) {
    return "VOUCHER";
  }
  if (lower.includes("item") || lower.includes("stock")) return "STOCKITEM";
  if (lower.includes("unit")) return "UNIT";
  if (lower.includes("group")) return "GROUP";
  return "LEDGER";
}

/**
 * Converts any parsed TallyPrime JSON payload into a canonical `<ENVELOPE><BODY><DATA>...</DATA></BODY></ENVELOPE>`
 * `XmlNode` tree so `@indisoftpro/kernel`'s Tally extractor processes XML and JSON identically.
 */
export function parseTallyJsonToXmlNode(
  text: string,
  filenameHint?: string,
): XmlNode {
  const parsed: unknown = JSON.parse(text);

  if (Array.isArray(parsed)) {
    const dataChildren: XmlNode[] = [];
    for (const item of parsed) {
      if (!isPlainObject(item)) continue;
      const itemKeys = Object.keys(item);
      if (
        itemKeys.length === 1 &&
        (TALLY_SINGLETON_KEYS.has(itemKeys[0]!.toLowerCase()) ||
          itemKeys[0]!.toLowerCase() === "tallymessage")
      ) {
        const k = itemKeys[0]!;
        const v = item[k];
        if (isPlainObject(v)) {
          dataChildren.push(jsonObjectToXmlNode(k, v));
          continue;
        }
      }
      dataChildren.push(
        jsonObjectToXmlNode(inferEntityTagFromItem(item, filenameHint), item),
      );
    }
    return makeNode("ENVELOPE", {}, [
      makeNode("BODY", {}, [makeNode("DATA", {}, dataChildren)]),
    ]);
  }

  if (!isPlainObject(parsed)) {
    throw new Error("Tally JSON root must be an object or array.");
  }

  const envelopeKey = Object.keys(parsed).find(
    (k) => k.toLowerCase() === "envelope",
  );
  const rawRoot =
    envelopeKey && isPlainObject(parsed[envelopeKey])
      ? (parsed[envelopeKey] as Record<string, unknown>)
      : parsed;

  // Locate or construct <DATA> container so dataScope(root) always sees every object.
  const rootNode = jsonObjectToXmlNode("ENVELOPE", rawRoot);

  const findDirectDescendant = (
    node: XmlNode,
    target: string,
  ): XmlNode | undefined => {
    const queue = [...node.children];
    while (queue.length > 0) {
      const next = queue.shift()!;
      if (next.name.toLowerCase() === target.toLowerCase()) return next;
      queue.push(...next.children);
    }
    return undefined;
  };

  const existingData = findDirectDescendant(rootNode, "DATA");
  if (existingData) {
    return rootNode;
  }

  const requestData = findDirectDescendant(rootNode, "REQUESTDATA");
  if (requestData) {
    // Wrap REQUESTDATA contents into a sibling <DATA> node so dataScope finds everything cleanly.
    const body = findDirectDescendant(rootNode, "BODY") ?? rootNode;
    body.children.push(makeNode("DATA", {}, requestData.children));
    return rootNode;
  }

  return makeNode("ENVELOPE", rootNode.attrs, [
    makeNode("BODY", {}, [makeNode("DATA", {}, rootNode.children)]),
  ]);
}

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

function cleanGstinCandidate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const norm = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (norm.length === 15 && GSTIN_PATTERN.test(norm)) return norm;
  if (norm.length === 15 && /^[0-9]{2}[A-Z0-9]{13}$/.test(norm)) return norm;
  return undefined;
}

function normalizeGstRegType(
  raw: string | undefined,
): "regular" | "composition" | "unregistered" | undefined {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  if (!lower) return undefined;
  if (lower.includes("composition")) return "composition";
  if (
    lower.includes("unregistered") ||
    lower.includes("consumer") ||
    lower.includes("not applicable")
  ) {
    return "unregistered";
  }
  if (lower.includes("regular") || lower.includes("sez")) return "regular";
  return undefined;
}

function normalizePincode(
  raw: string | undefined,
  addressFallback?: string,
): string | undefined {
  if (raw) {
    const digits = raw.replace(/\D/g, "");
    if (digits.length === 6) return digits;
  }
  if (addressFallback) {
    const m = addressFallback.match(/\b(\d{6})\b/);
    if (m?.[1]) return m[1];
  }
  return undefined;
}

function normalizePhone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.slice(0, 60);
}

function parseProfileDate(raw: string | undefined): string {
  if (!raw) return "2026-04-01";
  const parsed = parseTallyDate(raw.trim());
  if (parsed) return parsed;
  const clean = raw.trim();
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  return "2026-04-01";
}

function resolveStateCode(
  stateName?: string,
  gstin?: string,
): string | undefined {
  if (stateName) {
    const norm = stateName.trim().toLowerCase();
    const hit = GST_STATES.find(
      (s) =>
        s.name.toLowerCase() === norm || norm.includes(s.name.toLowerCase()),
    );
    if (hit) return hit.code;
  }
  if (gstin && /^\d{2}[A-Z0-9]{13}$/i.test(gstin.trim())) {
    return gstin.trim().slice(0, 2);
  }
  return undefined;
}

function firstTagInNodes(
  nodes: XmlNode[],
  ...tags: string[]
): string | undefined {
  for (const node of nodes) {
    for (const tag of tags) {
      const direct = tagText(node, tag);
      if (direct?.trim()) return direct.trim();
      const attr = node.attrs[tag.toLowerCase()];
      if (attr?.trim()) return attr.trim();
      const nested = findNodes(node, tag)
        .map((n) => n.text.trim())
        .find(Boolean);
      if (nested) return nested;
    }
  }
  return undefined;
}

/**
 * Extracts normalized Company Profile across Tally `<COMPANY>`, `<TAXUNIT>`,
 * `<GSTREGISTRATIONDETAILS.LIST>`, and fallback voucher `<CMPGSTIN>` nodes.
 * Intentionally avoids reading customer/supplier `<LEDGER>` `PARTYGSTIN` values.
 */
export function extractTallyCompanyProfileFromNodes(
  roots: XmlNode[],
  options?: { targetCompanyName?: string; sourceFormat?: "xml" | "json" },
): TallyCompanyProfile {
  const companyNodes = roots.flatMap((r) => findNodes(r, "COMPANY"));
  const targetLower = options?.targetCompanyName?.trim().toLowerCase();
  const svCurrent =
    firstTagInNodes(roots, "SVCURRENTCOMPANY") ?? options?.targetCompanyName;
  const preferredCompany =
    (targetLower
      ? companyNodes.find(
          (c) =>
            (tagText(c, "NAME") ?? c.attrs["name"] ?? "")
              .trim()
              .toLowerCase() === targetLower,
        )
      : undefined) ?? companyNodes[0];

  const scopedCompanyNodes = preferredCompany
    ? [preferredCompany]
    : companyNodes;

  // TaxUnit (TallyPrime 3+/4+/5+ GST Registration Alteration) & GST registration sub-lists
  const taxUnitNodes = roots.flatMap((r) =>
    findNodes(
      r,
      "TAXUNIT",
      "GSTREGISTRATIONDETAILS.LIST",
      "STATEREGISTRATIONDETAILS.LIST",
      "GSTREGISTRATION.LIST",
    ),
  );
  const companyAndTaxNodes = [...scopedCompanyNodes, ...taxUnitNodes];

  const legalName =
    firstTagInNodes(scopedCompanyNodes, "NAME") ||
    svCurrent ||
    firstTagInNodes(roots, "COMPANYNAME", "SVCURRENTCOMPANY") ||
    "Imported Tally Company";

  const tradeName =
    firstTagInNodes(
      scopedCompanyNodes,
      "BASICCOMPANYFORMALNAME",
      "MAILINGNAME",
      "FORMALNAME",
    ) || legalName;

  // Search TaxUnit & Company nodes cleanly for company GSTIN
  const gstinTagPriority = [
    "GSTREGNUMBER",
    "CMPGSTAXNUMBER",
    "GSTREGISTRATIONNUMBER",
    "CMPGSTIN",
    "COMPANYGSTIN",
    "GSTIN",
    "VATREGISTRATIONNUMBER",
  ];
  let gstin: string | undefined;
  for (const node of companyAndTaxNodes) {
    for (const tag of gstinTagPriority) {
      const candidate = cleanGstinCandidate(firstTagInNodes([node], tag));
      if (candidate) {
        gstin = candidate;
        break;
      }
    }
    if (gstin) break;
  }

  // Fallback to company GSTIN emitted on vouchers if Company/TaxUnit collections omitted it
  if (!gstin) {
    const voucherNodes = roots.flatMap((r) => findNodes(r, "VOUCHER"));
    for (const v of voucherNodes.slice(0, 50)) {
      const candidate = cleanGstinCandidate(
        firstTagInNodes([v], "CMPGSTIN", "COMPANYGSTIN"),
      );
      if (candidate) {
        gstin = candidate;
        break;
      }
    }
  }

  const rawStateName =
    firstTagInNodes(
      scopedCompanyNodes,
      "STATENAME",
      "PRIORSTATENAME",
      "LEDSTATENAME",
      "STATE",
    ) || firstTagInNodes(taxUnitNodes, "STATENAME", "STATE");
  const stateCode = resolveStateCode(rawStateName, gstin);
  const stateName =
    rawStateName ||
    (stateCode
      ? GST_STATES.find((s) => s.code === stateCode)?.name
      : undefined);

  const rawPan = firstTagInNodes(
    scopedCompanyNodes,
    "INCOMETAXNUMBER",
    "PAN",
    "PANNUMBER",
  );
  const pan =
    (rawPan
      ? rawPan
          .toUpperCase()
          .replace(/[^0-9A-Z]/g, "")
          .slice(0, 10)
      : undefined) ||
    (gstin && gstin.length >= 12
      ? gstin.slice(2, 12).toUpperCase()
      : undefined);

  const gstRegistrationType = normalizeGstRegType(
    firstTagInNodes(
      [...taxUnitNodes, ...scopedCompanyNodes],
      "GSTREGISTRATIONTYPE",
      "REGISTRATIONTYPE",
    ),
  );

  const addressLines: string[] = [];
  for (const co of scopedCompanyNodes) {
    for (const line of tagList(co, "ADDRESS")) {
      if (line && !addressLines.includes(line)) addressLines.push(line);
    }
    for (const addrNode of findNodes(co, "ADDRESS")) {
      const t = addrNode.text.trim();
      if (t && !addressLines.includes(t)) addressLines.push(t);
    }
  }
  const address = addressLines.length > 0 ? addressLines.join(", ") : undefined;

  const pincode = normalizePincode(
    firstTagInNodes(scopedCompanyNodes, "PINCODE", "PIN", "POSTALCODE"),
    address,
  );
  const phone = normalizePhone(
    firstTagInNodes(
      scopedCompanyNodes,
      "MOBILENUMBER",
      "PHONENUMBER",
      "TELEPHONENUMBER",
      "CONTACTNUMBER",
      "MOBILE",
      "PHONE",
    ),
  );
  const email = firstTagInNodes(
    scopedCompanyNodes,
    "EMAIL",
    "EMAILID",
    "EMAILADDRESS",
  )?.toLowerCase();

  const fyRaw = firstTagInNodes(
    scopedCompanyNodes,
    "STARTINGFROM",
    "FINANCIALYEARFROM",
    "FYSTART",
  );
  const booksRaw = firstTagInNodes(
    scopedCompanyNodes,
    "BOOKSFROM",
    "BOOKSBEGINNINGFROM",
    "BOOKSBEGINDATE",
  );
  const fyStart = parseProfileDate(fyRaw);
  const booksBeginDate = booksRaw ? parseProfileDate(booksRaw) : fyStart;

  return {
    legalName,
    tradeName,
    gstin,
    pan: pan && pan.length === 10 ? pan : undefined,
    gstRegistrationType,
    stateName,
    stateCode,
    address,
    pincode,
    phone,
    email,
    fyStart,
    booksBeginDate,
    currency: "INR",
    numberFormat: "indian",
    sourceAdapter: "tally_xml",
    sourceFormat: options?.sourceFormat,
  };
}

/**
 * Extracts normalized company profile metadata from either Tally XML or Tally JSON.
 */
export function extractTallyCompanyProfile(
  content: string,
): TallyCompanyProfile {
  const trimmed = content.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const jsonRoot = parseTallyJsonToXmlNode(trimmed);
      return extractTallyCompanyProfileFromNodes([jsonRoot], {
        sourceFormat: "json",
      });
    } catch {
      return {
        legalName: "Imported Tally Company",
        fyStart: "2026-04-01",
        booksBeginDate: "2026-04-01",
        currency: "INR",
        numberFormat: "indian",
        sourceAdapter: "tally_xml",
        sourceFormat: "json",
      };
    }
  }

  try {
    const xmlRoot = parseXml(trimmed);
    return extractTallyCompanyProfileFromNodes([xmlRoot], {
      sourceFormat: "xml",
    });
  } catch {
    return {
      legalName: "Imported Tally Company",
      fyStart: "2026-04-01",
      booksBeginDate: "2026-04-01",
      currency: "INR",
      numberFormat: "indian",
      sourceAdapter: "tally_xml",
      sourceFormat: "xml",
    };
  }
}

/**
 * Parses and stages a TallyPrime JSON export (`Master.json`, `Transactions.json`,
 * `DayBook.json`, `ENVELOPE` JSON) into `import_artifact`, `import_staging`, and
 * `import_stage_progress` using the canonical `@indisoftpro/kernel` Tally mapper.
 */
export async function stageTallyJson(
  tx: SqlExecutor,
  input: {
    jobId: string;
    userId: string;
    companyId: string | null;
    json: string;
    filename?: string;
    sequence?: number;
  },
): Promise<{
  profile: TallyCompanyProfile;
  stagedByEntity: Record<string, number>;
  totalStaged: number;
}> {
  const root = parseTallyJsonToXmlNode(input.json, input.filename);
  const profile = extractTallyCompanyProfile(input.json);
  const contentHash = createHash("sha256").update(input.json).digest("hex");

  await tx.execute(sql`
    INSERT INTO import_artifact (job_id, user_id, entity, sequence, content, byte_length, content_hash)
    VALUES (${input.jobId}, ${input.userId}, 'tally_json', ${input.sequence ?? 0},
            ${input.json}, ${input.json.length}, ${contentHash})
    ON CONFLICT (job_id, entity, sequence, content_hash) DO NOTHING
  `);

  const stagedByEntity: Record<string, number> = {};
  let totalStaged = 0;

  for (const entity of ENTITY_ORDER) {
    const extracted = extractEntity(root, entity);
    if (extracted.records.length === 0) continue;

    let stagedCount = 0;
    const seen = new Set<string>();
    for (const item of extracted.records) {
      if (seen.has(item.sourceKey)) continue;
      seen.add(item.sourceKey);
      const payloadHash = createHash("sha256")
        .update(JSON.stringify(item.payload))
        .digest("hex");
      const res = await tx.execute(sql`
        INSERT INTO import_staging
          (job_id, user_id, company_id, entity, source_key, source_guid, source_name, payload, payload_hash)
        VALUES
          (${input.jobId}, ${input.userId}, ${input.companyId}, ${entity}, ${item.sourceKey},
           ${item.sourceGuid ?? null}, ${item.sourceName}, ${JSON.stringify(item.payload)}::jsonb,
           ${payloadHash})
        ON CONFLICT (job_id, entity, source_key) DO NOTHING
        RETURNING id
      `);
      if ((res as unknown[]).length > 0) {
        stagedCount += 1;
        totalStaged += 1;
      }
    }

    stagedByEntity[entity] = stagedCount;
    await tx.execute(sql`
      INSERT INTO import_stage_progress (job_id, entity, source_total, staged, status, updated_at)
      VALUES (${input.jobId}, ${entity}, ${extracted.records.length}, ${stagedCount}, 'staged', NOW())
      ON CONFLICT (job_id, entity) DO UPDATE
        SET source_total = import_stage_progress.source_total + EXCLUDED.source_total,
            staged = import_stage_progress.staged + EXCLUDED.staged,
            status = 'staged',
            updated_at = NOW()
    `);
  }

  await tx.execute(sql`
    UPDATE import_job
    SET stage = 'data_received',
        source_company = COALESCE(source_company, ${profile.legalName}),
        updated_at = NOW()
    WHERE id = ${input.jobId}
  `);

  return { profile, stagedByEntity, totalStaged };
}
