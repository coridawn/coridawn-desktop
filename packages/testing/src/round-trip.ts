import Decimal from "decimal.js";
import {
  D,
  FIELD_REGISTRY,
  formatFixed,
  type FieldEntity,
  type FieldSpec,
} from "@coridawn/contracts";

export interface RoundTripMismatch {
  entity: string;
  key: string;
  mode: FieldSpec["roundTrip"];
  expected: unknown;
  actual: unknown;
  reason: string;
}

export interface RoundTripComparisonResult {
  ok: boolean;
  checked: number;
  mismatches: RoundTripMismatch[];
}

const SYNTHETIC_GSTINS = [
  "27AAAAA0000A1Z2",
  "29AAAAA0000A1ZY",
  "07AAAAA0000A1Z4",
] as const;

const SYNTHETIC_PANS = ["AAAAA0000A", "SYNTH0000A", "DUMMY0000A"] as const;

function stableUuid(seedNum: number): string {
  const hex = seedNum.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}`;
}

function stableNumericString(
  seed: number,
  precision: number,
  integerScale = 100,
): string {
  const whole = new Decimal(seed).mul(integerScale).add(125);
  if (precision <= 0) {
    return whole.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString();
  }
  const fracStep = new Decimal(1).div(new Decimal(10).pow(precision));
  const val = whole.add(fracStep.mul((seed % 7) + 1));
  return formatFixed(val, precision);
}

/**
 * Generates a deterministic, valid, privacy-safe fixture value matching a `FieldSpec`.
 */
export function buildValidFieldValue(
  spec: FieldSpec,
  seed = 1,
  overrides?: Record<string, unknown>,
): unknown {
  if (overrides && spec.key in overrides) {
    return overrides[spec.key];
  }

  const keyLower = spec.key.toLowerCase();

  if (spec.kind === "bool") {
    return seed % 2 === 1;
  }

  if (spec.kind === "date") {
    const day = String((seed % 20) + 10).padStart(2, "0");
    return `2026-04-${day}`;
  }

  if (spec.kind === "enum" && spec.importer?.enumValues?.length) {
    return spec.importer.enumValues[seed % spec.importer.enumValues.length];
  }

  if (spec.kind === "ref") {
    return stableUuid(seed * 97 + spec.key.length);
  }

  if (spec.kind === "money") {
    return stableNumericString(seed, spec.precision ?? 2, 100);
  }

  if (spec.kind === "rate") {
    if (keyLower.includes("gst") || keyLower.includes("rate")) {
      return keyLower.includes("gst")
        ? "18.00"
        : stableNumericString(seed, spec.precision ?? 2, 50);
    }
    return stableNumericString(seed, spec.precision ?? 2, 50);
  }

  if (spec.kind === "qty") {
    if (keyLower.includes("decimal") || keyLower.includes("places")) {
      return 2;
    }
    if (keyLower.includes("days") || keyLower.includes("sortorder")) {
      return (seed % 30) + 1;
    }
    return stableNumericString(seed, spec.precision ?? 4, 10);
  }

  if (spec.kind === "ratio") {
    return stableNumericString(seed, spec.precision ?? 6, 12);
  }

  if (spec.kind === "json") {
    if (keyLower === "tags") return [`tag-${String(seed)}`];
    if (keyLower === "attachments" || keyLower === "media") return [];
    if (
      keyLower === "variants" ||
      keyLower === "bomcomponents" ||
      keyLower === "taxslabs" ||
      keyLower === "suppliers"
    )
      return [];
    if (keyLower === "packeddimensions") {
      return { length: "10", width: "10", height: "5", unit: "cm" };
    }
    if (keyLower === "transportdetails") {
      return { vehicleNo: "MH01AB0001", transporterName: "Synth Freight" };
    }
    if (keyLower === "billingaddress" || keyLower === "shippingaddress") {
      return {
        line1: "101 Synthetic Lane",
        city: "Mumbai",
        stateCode: "27",
        pincode: "400001",
      };
    }
    return { source: "p1-4-parity", seed };
  }

  // Domain-specific synthetic string rules (privacy check compliant)
  if (keyLower.includes("gstin")) {
    return SYNTHETIC_GSTINS[seed % SYNTHETIC_GSTINS.length];
  }
  if (keyLower.includes("pan")) {
    return SYNTHETIC_PANS[seed % SYNTHETIC_PANS.length];
  }
  if (keyLower.includes("ifsc")) {
    return "SYNT0000001";
  }
  if (keyLower.includes("email")) {
    return `synth-${spec.entity}-${String(seed)}@example.com`;
  }
  if (keyLower.includes("phone") || keyLower.includes("mobile")) {
    return `98000000${String((seed % 89) + 10)}`;
  }
  if (keyLower.includes("pincode")) {
    return "400001";
  }
  if (keyLower.includes("statecode") || keyLower === "countryoforigin") {
    return keyLower === "countryoforigin" ? "IN" : "27";
  }
  if (keyLower.includes("hsn") || keyLower === "saccode") {
    return "84713010";
  }
  if (keyLower.includes("uqc")) {
    return "PCS-PIECES";
  }
  if (keyLower.includes("color")) {
    return `${"#"}336699`;
  }
  if (keyLower.includes("currency")) {
    return "INR";
  }
  if (spec.importer?.example && spec.importer.example.trim() !== "") {
    return spec.importer.example;
  }

  return `${spec.entity}-${spec.key}-${String(seed)}`;
}

/**
 * Generates a full valid fixture payload containing every `stored` `FieldSpec` for an entity.
 */
export function buildValidEntityFixture(
  entity: FieldEntity,
  seed = 1,
  overrides?: Record<string, unknown>,
  registry: readonly FieldSpec[] = FIELD_REGISTRY,
): {
  specs: readonly FieldSpec[];
  payload: Record<string, unknown>;
} {
  const specs = registry.filter(
    (s) => s.entity === entity && s.persistence === "stored",
  );
  const payload: Record<string, unknown> = {};
  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i]!;
    payload[spec.key] = buildValidFieldValue(spec, seed + i, overrides);
  }
  return { specs, payload };
}

function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function tryCompareDecimal(expected: unknown, actual: unknown): boolean {
  const left = normalizeText(expected);
  const right = normalizeText(actual);
  if (left === "" && right === "") return true;
  if (left === "" || right === "") return false;
  try {
    return D(left).eq(D(right));
  } catch {
    return false;
  }
}

/**
 * Compares an expected persisted value against the round-tripped GET/hydrated value
 * strictly honoring `spec.roundTrip` (`"exact"` vs `"normalized"`).
 */
export function compareRoundTripValue(
  spec: FieldSpec,
  expected: unknown,
  actual: unknown,
): { ok: boolean; reason?: string } {
  const numericKind =
    spec.kind === "money" ||
    spec.kind === "rate" ||
    spec.kind === "qty" ||
    spec.kind === "ratio";

  if (spec.roundTrip === "normalized") {
    if (numericKind) {
      if (tryCompareDecimal(expected, actual)) {
        return { ok: true };
      }
      return {
        ok: false,
        reason: `Normalized decimal mismatch: expected '${String(expected)}', got '${String(actual)}'`,
      };
    }

    if (spec.kind === "date") {
      const expDate = normalizeText(expected).slice(0, 10);
      const actDate = normalizeText(actual).slice(0, 10);
      return expDate === actDate
        ? { ok: true }
        : {
            ok: false,
            reason: `Normalized date mismatch: expected '${expDate}', got '${actDate}'`,
          };
    }

    const expStr = normalizeText(expected).toUpperCase();
    const actStr = normalizeText(actual).toUpperCase();
    return expStr === actStr
      ? { ok: true }
      : {
          ok: false,
          reason: `Normalized string mismatch: expected '${expStr}', got '${actStr}'`,
        };
  }

  // Exact mode
  if (spec.kind === "bool") {
    const ok = Boolean(expected) === Boolean(actual);
    return ok
      ? { ok: true }
      : {
          ok: false,
          reason: `Boolean mismatch: expected ${String(Boolean(expected))}, got ${String(Boolean(actual))}`,
        };
  }

  if (spec.kind === "json") {
    const ok =
      JSON.stringify(expected ?? null) === JSON.stringify(actual ?? null);
    return ok
      ? { ok: true }
      : {
          ok: false,
          reason: `JSON mismatch: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
        };
  }

  if (numericKind) {
    if (tryCompareDecimal(expected, actual)) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `Numeric mismatch: expected '${String(expected)}', got '${String(actual)}'`,
    };
  }

  if (expected === actual) {
    return { ok: true };
  }

  const expNorm = expected === undefined || expected === "" ? null : expected;
  const actNorm = actual === undefined || actual === "" ? null : actual;
  if (expNorm === actNorm) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: `Exact value mismatch: expected '${String(expected)}', got '${String(actual)}'`,
  };
}

/**
 * Compares every stored `FieldSpec` in `specs` between `expected` input and `actual` round-tripped record.
 */
export function compareRoundTripRecord(
  specs: readonly FieldSpec[],
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
): RoundTripComparisonResult {
  const mismatches: RoundTripMismatch[] = [];
  let checked = 0;

  for (const spec of specs) {
    if (spec.persistence !== "stored") continue;
    if (!(spec.key in expected)) continue;
    checked += 1;
    const expVal = expected[spec.key];
    const actVal = actual[spec.key];
    const res = compareRoundTripValue(spec, expVal, actVal);
    if (!res.ok) {
      mismatches.push({
        entity: spec.entity,
        key: spec.key,
        mode: spec.roundTrip,
        expected: expVal,
        actual: actVal,
        reason: res.reason ?? "Value mutated or dropped during round-trip",
      });
    }
  }

  return {
    ok: mismatches.length === 0,
    checked,
    mismatches,
  };
}
