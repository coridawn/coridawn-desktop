/**
 * Shared pure helpers for Google Places Autocomplete (New) component extraction,
 * Plus Code stripping, Indian GST state code bias/mapping, and GSTIN address parsing.
 * Safe for both browser Client Components and Node.js server services.
 */

export interface PlaceAddressComponentInput {
  longText?: string;
  shortText?: string;
  types?: string[];
}

export interface ExtractedIndianPlaceAddress {
  placeId: string;
  formattedAddress: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string | null;
  district: string | null;
  pincode: string | null;
  stateName: string | null;
  gstStateCode: string | null;
}

const STANDALONE_PLUS_CODE_RE =
  /^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{2,4}$/i;
const LEADING_PLUS_CODE_RE =
  /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}(?=\s|,|$)/i;
const VALID_PIN_RE = /\b([1-9]\d{5})\b/;

export const INDIAN_STATE_NAME_TO_GST_CODE: Record<string, string> = {
  "jammu and kashmir": "01",
  "jammu & kashmir": "01",
  "himachal pradesh": "02",
  punjab: "03",
  chandigarh: "04",
  uttarakhand: "05",
  uttaranchal: "05",
  haryana: "06",
  delhi: "07",
  "nct of delhi": "07",
  "new delhi": "07",
  rajasthan: "08",
  "uttar pradesh": "09",
  bihar: "10",
  sikkim: "11",
  "arunachal pradesh": "12",
  nagaland: "13",
  manipur: "14",
  mizoram: "15",
  tripura: "16",
  meghalaya: "17",
  assam: "18",
  "west bengal": "19",
  jharkhand: "20",
  odisha: "21",
  orissa: "21",
  chhattisgarh: "22",
  chattisgarh: "22",
  "madhya pradesh": "23",
  gujarat: "24",
  "daman and diu": "26",
  "dadra and nagar haveli": "26",
  "dadra and nagar haveli and daman and diu": "26",
  "dadra & nagar haveli and daman & diu": "26",
  maharashtra: "27",
  karnataka: "29",
  goa: "30",
  lakshadweep: "31",
  kerala: "32",
  "tamil nadu": "33",
  puducherry: "34",
  pondicherry: "34",
  "andaman and nicobar islands": "35",
  "andaman & nicobar islands": "35",
  telangana: "36",
  "andhra pradesh": "37",
  ladakh: "38",
};

/**
 * Approximate geographic centers per GST state code for lightweight `locationBias`
 * on Google Places Autocomplete (New) — zero extra API calls.
 */
export const INDIAN_STATE_CENTERS: Record<
  string,
  { latitude: number; longitude: number }
> = {
  "01": { latitude: 34.0837, longitude: 74.7973 },
  "02": { latitude: 31.1048, longitude: 77.1734 },
  "03": { latitude: 30.901, longitude: 75.8573 },
  "04": { latitude: 30.7333, longitude: 76.7794 },
  "05": { latitude: 30.3165, longitude: 78.0322 },
  "06": { latitude: 28.4595, longitude: 77.0266 },
  "07": { latitude: 28.6139, longitude: 77.209 },
  "08": { latitude: 26.9124, longitude: 75.7873 },
  "09": { latitude: 26.8467, longitude: 80.9462 },
  "10": { latitude: 25.5941, longitude: 85.1376 },
  "11": { latitude: 27.3389, longitude: 88.6065 },
  "12": { latitude: 27.0844, longitude: 93.6053 },
  "13": { latitude: 25.6751, longitude: 94.1086 },
  "14": { latitude: 24.817, longitude: 93.9368 },
  "15": { latitude: 23.7271, longitude: 92.7176 },
  "16": { latitude: 23.8315, longitude: 91.2868 },
  "17": { latitude: 25.5788, longitude: 91.8933 },
  "18": { latitude: 26.1445, longitude: 91.7362 },
  "19": { latitude: 22.5726, longitude: 88.3639 },
  "20": { latitude: 23.3441, longitude: 85.3096 },
  "21": { latitude: 20.2961, longitude: 85.8245 },
  "22": { latitude: 21.2514, longitude: 81.6296 },
  "23": { latitude: 23.2599, longitude: 77.4126 },
  "24": { latitude: 23.0225, longitude: 72.5714 },
  "26": { latitude: 20.3974, longitude: 72.8328 },
  "27": { latitude: 19.076, longitude: 72.8777 },
  "29": { latitude: 12.9716, longitude: 77.5946 },
  "30": { latitude: 15.4909, longitude: 73.8278 },
  "31": { latitude: 10.5667, longitude: 72.6417 },
  "32": { latitude: 9.9312, longitude: 76.2673 },
  "33": { latitude: 13.0827, longitude: 80.2707 },
  "34": { latitude: 11.9416, longitude: 79.8083 },
  "35": { latitude: 11.6234, longitude: 92.7265 },
  "36": { latitude: 17.385, longitude: 78.4867 },
  "37": { latitude: 16.5062, longitude: 80.648 },
  "38": { latitude: 34.1526, longitude: 77.5771 },
};

export function resolveIndianGstStateCode(
  stateName: string | null | undefined,
): string | null {
  if (!stateName) return null;
  const key = stateName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/&/g, "and");
  return INDIAN_STATE_NAME_TO_GST_CODE[key] ?? null;
}

export function isGooglePlusCode(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (STANDALONE_PLUS_CODE_RE.test(trimmed)) return true;
  // Also match standalone leading token followed only by city/whitespace (e.g. "G7QR+83X New Delhi")
  const tokens = trimmed.split(/\s+/);
  return tokens.length === 1 && STANDALONE_PLUS_CODE_RE.test(tokens[0]!);
}

export function stripPlusCodesFromText(raw: string | null | undefined): string {
  if (!raw) return "";
  const seen = new Set<string>();
  const cleanedSegments: string[] = [];

  for (const seg of raw.split(",")) {
    let next = seg.trim();
    if (!next) continue;
    // Strip leading Plus Code token inside a comma segment (e.g., "G7QR+83X Main Market")
    next = next
      .replace(LEADING_PLUS_CODE_RE, "")
      .replace(/^[-,\s]+/, "")
      .trim();
    if (!next || isGooglePlusCode(next)) continue;
    const key = next.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleanedSegments.push(next);
  }

  return cleanedSegments.join(", ");
}

function dedupeStrings(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const clean = (val ?? "").trim();
    if (!clean || isGooglePlusCode(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function extractIndianPlaceAddress(input: {
  placeId: string;
  formattedAddress?: string | null;
  fallbackMainText?: string | null;
  addressComponents?: readonly PlaceAddressComponentInput[];
}): ExtractedIndianPlaceAddress {
  const comps = (input.addressComponents ?? []).filter(
    (c) =>
      !c.types?.includes("plus_code") &&
      !isGooglePlusCode(c.longText) &&
      !isGooglePlusCode(c.shortText),
  );

  const pick = (type: string): string | null => {
    const val = comps.find((c) => c.types?.includes(type))?.longText?.trim();
    if (!val || isGooglePlusCode(val)) return null;
    return val;
  };

  const subpremise = pick("subpremise");
  const premise = pick("premise");
  const streetNo = pick("street_number");
  const route = pick("route");
  const sublocality2 = pick("sublocality_level_2");
  const sublocality1 = pick("sublocality_level_1");
  const neighborhood = pick("neighborhood");
  const sublocality = pick("sublocality");
  const locality = pick("locality");
  const adminLevel3 = pick("administrative_area_level_3");
  const adminLevel2 = pick("administrative_area_level_2");
  const stateName = pick("administrative_area_level_1");
  const rawPin = pick("postal_code");
  const pincode = rawPin ? (VALID_PIN_RE.exec(rawPin)?.[1] ?? null) : null;
  const gstStateCode = resolveIndianGstStateCode(stateName);

  const city = locality ?? adminLevel3 ?? adminLevel2 ?? sublocality1 ?? null;
  const district = adminLevel2;

  const streetPart = [streetNo, route].filter(Boolean).join(" ").trim() || null;
  const line1Parts = dedupeStrings([subpremise, premise, streetPart]);

  const nonBuildingTokens = new Set(
    [
      sublocality2,
      sublocality1,
      neighborhood,
      sublocality,
      locality,
      adminLevel3,
      adminLevel2,
      stateName,
      pincode,
      "india",
    ]
      .filter((s): s is string => Boolean(s))
      .map((s) => s.trim().toLowerCase()),
  );

  const cleanFormatted = stripPlusCodesFromText(input.formattedAddress);

  let addressLine1 = line1Parts.join(", ");
  if (!addressLine1) {
    const cleanMain = stripPlusCodesFromText(input.fallbackMainText);
    if (
      cleanMain &&
      !isGooglePlusCode(cleanMain) &&
      !nonBuildingTokens.has(cleanMain.toLowerCase())
    ) {
      addressLine1 = cleanMain;
    } else if (cleanFormatted) {
      const firstMeaningful = cleanFormatted
        .split(",")
        .map((s) => s.trim())
        .find((s) => {
          if (!s || isGooglePlusCode(s)) return false;
          const lower = s.toLowerCase();
          if (lower === "india") return false;
          if (pincode && lower === pincode) return false;
          if (stateName && lower === stateName.toLowerCase()) return false;
          if (city && lower === city.toLowerCase()) return false;
          return true;
        });
      addressLine1 = firstMeaningful ?? cleanFormatted;
    }
  }

  const line1Lower = addressLine1.toLowerCase();
  const line2Parts = dedupeStrings([
    sublocality2,
    sublocality1,
    neighborhood,
    sublocality,
  ]).filter((part) => {
    const lower = part.toLowerCase();
    if (city && lower === city.toLowerCase()) return false;
    if (line1Lower.includes(lower)) return false;
    return true;
  });

  const addressLine2 = line2Parts.length > 0 ? line2Parts.join(", ") : null;

  const formattedAddress =
    cleanFormatted ||
    dedupeStrings([addressLine1, addressLine2, city, stateName, pincode]).join(
      ", ",
    );

  return {
    placeId: input.placeId,
    formattedAddress,
    addressLine1,
    addressLine2,
    city,
    district,
    pincode,
    stateName,
    gstStateCode,
  };
}

function cleanGstinToken(raw: unknown): string {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  const trimmed = String(raw).trim().replace(/\s+/g, " ");
  if (
    !trimmed ||
    trimmed === "-" ||
    /^(?:n\/a|na|null|nil|none)$/i.test(trimmed)
  ) {
    return "";
  }
  return trimmed;
}

/**
 * Extracts structured `addressLine1`, `addressLine2`, `city`, `pincode`, and
 * deduplicated `formattedAddress` from GSTN `address_details` and/or raw GSTIN address strings.
 */
export function extractGstinAddressLines(input: {
  address?: string | null;
  addressDetails?: Record<string, unknown> | null;
  city?: string | null;
  stateName?: string | null;
  pincode?: string | null;
}): {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  pincode: string | null;
  formattedAddress: string | null;
} {
  const details = input.addressDetails ?? {};
  const floor = cleanGstinToken(
    details.flno ?? details.floor_no ?? details.floor,
  );
  const bno = cleanGstinToken(
    details.bno ?? details.building_no ?? details.door_no,
  );
  const bnm = cleanGstinToken(
    details.bnm ?? details.building_name ?? details.building,
  );
  const street = cleanGstinToken(details.st ?? details.street);
  const locality = cleanGstinToken(details.loc ?? details.locality);
  const landmark = cleanGstinToken(details.lmd ?? details.landmark);
  const detailCity = cleanGstinToken(
    details.city ?? details.dst ?? details.district,
  );
  const detailState = cleanGstinToken(details.stcd ?? details.state);
  const rawPin = cleanGstinToken(
    input.pincode ?? details.pincode ?? details.pncd,
  );
  const pinMatch =
    VALID_PIN_RE.exec(rawPin)?.[1] ??
    VALID_PIN_RE.exec(input.address ?? "")?.[1] ??
    null;

  const resolvedCity = cleanGstinToken(input.city) || detailCity || null;
  const resolvedState = cleanGstinToken(input.stateName) || detailState || null;

  const structuredLine1Parts = dedupeStrings([floor, bno, bnm, street]);
  let addressLine1 =
    structuredLine1Parts.length > 0 ? structuredLine1Parts.join(", ") : null;

  const line2Candidates = dedupeStrings([locality, landmark]).filter((part) => {
    const lower = part.toLowerCase();
    if (resolvedCity && lower === resolvedCity.toLowerCase()) return false;
    if (addressLine1 && addressLine1.toLowerCase().includes(lower))
      return false;
    return true;
  });
  let addressLine2 =
    line2Candidates.length > 0 ? line2Candidates.join(", ") : null;

  const rawAddress = stripPlusCodesFromText(input.address);
  if (!addressLine1 && rawAddress) {
    const excludeLower = new Set(
      [resolvedCity, resolvedState, pinMatch, "india"]
        .filter((s): s is string => Boolean(s))
        .map((s) => s.toLowerCase()),
    );
    const segments = rawAddress
      .split(",")
      .map((s) => s.trim())
      .filter((s) => {
        if (!s || isGooglePlusCode(s)) return false;
        const lower = s.toLowerCase();
        if (excludeLower.has(lower)) return false;
        if (pinMatch && lower === pinMatch) return false;
        return true;
      });

    if (segments.length >= 3 && !addressLine2) {
      // Keep leading building/floor/street segments in addressLine1 and last area/locality in addressLine2
      addressLine2 = segments[segments.length - 1] ?? null;
      addressLine1 = segments.slice(0, segments.length - 1).join(", ");
    } else if (segments.length > 0) {
      addressLine1 = segments.join(", ");
    } else {
      addressLine1 = rawAddress;
    }
  }

  const formattedAddress =
    rawAddress ||
    dedupeStrings([
      addressLine1,
      addressLine2,
      resolvedCity,
      resolvedState,
      pinMatch,
    ]).join(", ") ||
    null;

  return {
    addressLine1: addressLine1 || null,
    addressLine2: addressLine2 || null,
    city: resolvedCity,
    pincode: pinMatch,
    formattedAddress,
  };
}
