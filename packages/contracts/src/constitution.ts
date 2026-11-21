export const BUSINESS_CONSTITUTIONS = [
  {
    value: "proprietorship",
    label: "Proprietorship",
    panChars: ["P"],
    description: "Sole proprietor / individual business",
  },
  {
    value: "partnership",
    label: "Partnership Firm",
    panChars: ["F"],
    description: "Registered or unregistered partnership firm",
  },
  {
    value: "llp",
    label: "Limited Liability Partnership (LLP)",
    panChars: ["F"],
    description: "LLP incorporated under LLP Act, 2008",
  },
  {
    value: "pvt_ltd",
    label: "Private Limited Company",
    panChars: ["C"],
    description: "Private company under Companies Act, 2013",
  },
  {
    value: "public_ltd",
    label: "Public Limited Company",
    panChars: ["C"],
    description: "Public company (listed or unlisted)",
  },
  {
    value: "opc",
    label: "One Person Company (OPC)",
    panChars: ["C"],
    description: "Single-member company under Companies Act, 2013",
  },
  {
    value: "huf",
    label: "Hindu Undivided Family (HUF)",
    panChars: ["H"],
    description: "HUF assessed separately under Income Tax Act",
  },
  {
    value: "others",
    label: "Others",
    panChars: ["T", "A", "B", "G", "L", "J"],
    description: "Trust, Society, AOP/BOI, Government, Local Authority, etc.",
  },
] as const;

export type BusinessConstitution =
  (typeof BUSINESS_CONSTITUTIONS)[number]["value"];

export const BUSINESS_CONSTITUTION_VALUES = BUSINESS_CONSTITUTIONS.map(
  (c) => c.value,
) as readonly BusinessConstitution[];

const PAN_CHAR_DESCRIPTIONS: Record<string, string> = {
  P: "Individual / Proprietorship",
  F: "Partnership Firm / LLP",
  C: "Company (Pvt Ltd / Public Ltd / OPC)",
  H: "Hindu Undivided Family (HUF)",
  T: "Trust",
  A: "Association of Persons (AOP)",
  B: "Body of Individuals (BOI)",
  G: "Government",
  L: "Local Authority",
  J: "Artificial Juridical Person",
};

/**
 * Non-blocking soft warning when the 4th character of PAN (entity status)
 * does not match the selected business constitution.
 */
export function checkPanConstitutionWarning(
  pan: string | null | undefined,
  constitution: BusinessConstitution | string | null | undefined,
): string | null {
  const cleanPan = (pan ?? "").trim().toUpperCase();
  if (cleanPan.length < 4 || !constitution) return null;
  const char4 = cleanPan[3]!;
  const meta = BUSINESS_CONSTITUTIONS.find((c) => c.value === constitution);
  if (!meta) return null;
  if ((meta.panChars as readonly string[]).includes(char4)) return null;
  const panDesc = PAN_CHAR_DESCRIPTIONS[char4] ?? `entity code "${char4}"`;
  return `PAN 4th character "${char4}" typically indicates ${panDesc}, which differs from "${meta.label}". Please double-check before saving.`;
}

/**
 * Maps a raw GST portal constitution string (e.g. "Private Limited Company", "Proprietorship",
 * "Society/ Club/ Trust/ AOP") into our canonical 8-option constitution + optional specify text.
 */
export function mapGstinConstitutionToCanonical(
  raw: string | null | undefined,
): {
  constitution: BusinessConstitution;
  constitutionOther: string | null;
} | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  if (lower.includes("one person") || /\bopc\b/.test(lower)) {
    return { constitution: "opc", constitutionOther: null };
  }
  if (lower.includes("public limited") || lower.includes("public ltd")) {
    return { constitution: "public_ltd", constitutionOther: null };
  }
  if (lower.includes("private limited") || lower.includes("pvt")) {
    return { constitution: "pvt_ltd", constitutionOther: null };
  }
  if (
    lower.includes("limited liability partnership") ||
    /\bllp\b/.test(lower)
  ) {
    return { constitution: "llp", constitutionOther: null };
  }
  if (lower.includes("partnership")) {
    return { constitution: "partnership", constitutionOther: null };
  }
  if (lower.includes("proprietor") || lower.includes("individual")) {
    return { constitution: "proprietorship", constitutionOther: null };
  }
  if (lower.includes("hindu undivided") || /\bhuf\b/.test(lower)) {
    return { constitution: "huf", constitutionOther: null };
  }
  return { constitution: "others", constitutionOther: text };
}
