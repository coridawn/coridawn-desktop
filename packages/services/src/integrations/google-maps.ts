import Decimal from "decimal.js";
import { sanitizeApiKey } from "@coridawn/ai";

export const INDIAN_STATE_TO_GST_CODE: Record<string, string> = {
  "jammu and kashmir": "01",
  "jammu & kashmir": "01",
  "himachal pradesh": "02",
  "punjab": "03",
  "chandigarh": "04",
  "uttarakhand": "05",
  "uttaranchal": "05",
  "haryana": "06",
  "delhi": "07",
  "nct of delhi": "07",
  "new delhi": "07",
  "rajasthan": "08",
  "uttar pradesh": "09",
  "bihar": "10",
  "sikkim": "11",
  "arunachal pradesh": "12",
  "nagaland": "13",
  "manipur": "14",
  "mizoram": "15",
  "tripura": "16",
  "meghalaya": "17",
  "assam": "18",
  "west bengal": "19",
  "jharkhand": "20",
  "odisha": "21",
  "orissa": "21",
  "chhattisgarh": "22",
  "madhya pradesh": "23",
  "gujarat": "24",
  "daman and diu": "25",
  "dadra and nagar haveli": "26",
  "dadra and nagar haveli and daman and diu": "26",
  "maharashtra": "27",
  "andhra pradesh": "37",
  "karnataka": "29",
  "goa": "30",
  "lakshadweep": "31",
  "kerala": "32",
  "tamil nadu": "33",
  "puducherry": "34",
  "pondicherry": "34",
  "andaman and nicobar islands": "35",
  "telangana": "36",
  "ladakh": "38",
};

export function resolveGstStateCodeFromName(
  stateName: string | null | undefined,
): string | null {
  if (!stateName) return null;
  const clean = stateName
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^a-z0-9\s&]/g, "")
    .trim();
  return INDIAN_STATE_TO_GST_CODE[clean] ?? null;
}

function getGoogleMapsServerKey(): string | null {
  const serverKey = sanitizeApiKey(
    process.env.GOOGLE_MAPS_SERVER_API_KEY,
    "GOOGLE_MAPS_SERVER_API_KEY",
  );
  if (serverKey.value) return serverKey.value;
  if (serverKey.warning) console.warn(`[google-maps] ${serverKey.warning}`);

  const publicKey = sanitizeApiKey(
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY",
  );
  if (publicKey.warning) console.warn(`[google-maps] ${publicKey.warning}`);
  return publicKey.value;
}

export interface IndianAddressSuggestion {
  placeId: string;
  description: string;
  formattedAddress: string;
  addressLine1: string;
  city: string | null;
  district: string | null;
  pincode: string | null;
  stateName: string | null;
  gstStateCode: string | null;
  lat: number | null;
  lng: number | null;
}

export async function autocompleteIndianAddress(
  query: string,
  sessionToken?: string,
): Promise<{
  configured: boolean;
  suggestions: IndianAddressSuggestion[];
  error?: string;
}> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 3) {
    return { configured: Boolean(getGoogleMapsServerKey()), suggestions: [] };
  }

  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) {
    return { configured: false, suggestions: [] };
  }

  try {
    const autoRes = await fetch(
      "https://places.googleapis.com/v1/places:autocomplete",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
        },
        body: JSON.stringify({
          input: cleanQuery,
          includedRegionCodes: ["in"],
          ...(sessionToken ? { sessionToken } : {}),
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );

    if (!autoRes.ok) {
      return {
        configured: true,
        suggestions: [],
        error: `Google Places lookup returned HTTP ${autoRes.status}`,
      };
    }

    const autoJson = (await autoRes.json()) as {
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
        };
      }>;
    };

    const predictions = (autoJson.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter(
        (p): p is { placeId: string; text?: { text?: string } } =>
          Boolean(p?.placeId),
      )
      .slice(0, 5);

    const resolved = await Promise.all(
      predictions.map(async (pred): Promise<IndianAddressSuggestion> => {
        const fallbackDesc = pred.text?.text ?? cleanQuery;
        try {
          const detailRes = await fetch(
            `https://places.googleapis.com/v1/places/${encodeURIComponent(pred.placeId)}`,
            {
              headers: {
                "X-Goog-Api-Key": apiKey,
                "X-Goog-FieldMask":
                  "id,formattedAddress,addressComponents,location",
              },
              signal: AbortSignal.timeout(5_000),
            },
          );
          if (!detailRes.ok) {
            return {
              placeId: pred.placeId,
              description: fallbackDesc,
              formattedAddress: fallbackDesc,
              addressLine1: fallbackDesc,
              city: null,
              district: null,
              pincode: null,
              stateName: null,
              gstStateCode: null,
              lat: null,
              lng: null,
            };
          }
          const detail = (await detailRes.json()) as {
            formattedAddress?: string;
            location?: { latitude?: number; longitude?: number };
            addressComponents?: Array<{
              longText?: string;
              shortText?: string;
              types?: string[];
            }>;
          };

          const comps = detail.addressComponents ?? [];
          const pick = (type: string) =>
            comps.find((c) => c.types?.includes(type))?.longText?.trim() ?? null;

          const city = pick("locality") ?? pick("sublocality_level_1");
          const district = pick("administrative_area_level_2");
          const stateName = pick("administrative_area_level_1");
          const pincode = pick("postal_code");
          const gstStateCode = resolveGstStateCodeFromName(stateName);
          const formatted = detail.formattedAddress?.trim() || fallbackDesc;

          return {
            placeId: pred.placeId,
            description: fallbackDesc,
            formattedAddress: formatted,
            addressLine1: formatted,
            city,
            district,
            pincode,
            stateName,
            gstStateCode,
            lat: detail.location?.latitude ?? null,
            lng: detail.location?.longitude ?? null,
          };
        } catch {
          return {
            placeId: pred.placeId,
            description: fallbackDesc,
            formattedAddress: fallbackDesc,
            addressLine1: fallbackDesc,
            city: null,
            district: null,
            pincode: null,
            stateName: null,
            gstStateCode: null,
            lat: null,
            lng: null,
          };
        }
      }),
    );

    return { configured: true, suggestions: resolved };
  } catch (err) {
    return {
      configured: true,
      suggestions: [],
      error: err instanceof Error ? err.message : "Places lookup failed",
    };
  }
}

export async function calculateEwayDistanceKm(
  originAddressOrPin: string,
  destinationAddressOrPin: string,
): Promise<{
  configured: boolean;
  distanceKm: string | null;
  durationText: string | null;
  error?: string;
}> {
  const origin = originAddressOrPin.trim();
  const destination = destinationAddressOrPin.trim();
  if (!origin || !destination) {
    return {
      configured: Boolean(getGoogleMapsServerKey()),
      distanceKm: null,
      durationText: null,
      error: "Both dispatch and destination address or PIN code are required.",
    };
  }

  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) {
    return {
      configured: false,
      distanceKm: null,
      durationText: null,
    };
  }

  try {
    const res = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
        },
        body: JSON.stringify({
          origin: {
            address: /\bindia\b/i.test(origin) ? origin : `${origin}, India`,
          },
          destination: {
            address: /\bindia\b/i.test(destination)
              ? destination
              : `${destination}, India`,
          },
          travelMode: "DRIVE",
          units: "METRIC",
        }),
        signal: AbortSignal.timeout(7_000),
      },
    );

    if (!res.ok) {
      return {
        configured: true,
        distanceKm: null,
        durationText: null,
        error: `Google Routes API returned HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as {
      routes?: Array<{ distanceMeters?: number; duration?: string }>;
    };
    const route = json.routes?.[0];
    if (
      !route ||
      route.distanceMeters === undefined ||
      route.distanceMeters === null
    ) {
      return {
        configured: true,
        distanceKm: null,
        durationText: null,
        error: "No road route found between these locations.",
      };
    }

    const kmDec = new Decimal(String(route.distanceMeters))
      .div(1000)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const distanceKm = kmDec.lt(1) ? "1" : kmDec.toString();

    let durationText: string | null = null;
    if (route.duration) {
      const secsMatch = /^(\d+)/.exec(route.duration.trim());
      if (secsMatch?.[1]) {
        const totalMins = new Decimal(secsMatch[1])
          .div(60)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        const hrs = totalMins.div(60).floor();
        const mins = totalMins.minus(hrs.times(60));
        durationText = hrs.gt(0)
          ? `${hrs.toString()}h ${mins.toString()}m`
          : `${mins.toString()}m`;
      }
    }

    return { configured: true, distanceKm, durationText };
  } catch (err) {
    return {
      configured: true,
      distanceKm: null,
      durationText: null,
      error: err instanceof Error ? err.message : "Route calculation failed",
    };
  }
}
