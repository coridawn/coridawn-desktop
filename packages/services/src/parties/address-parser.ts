const PHONE_IN_ADDRESS_REGEX =
  /(?:\+?91[\s-]?)?[6-9]\d{9}\b|\b0\d{2,4}[\s-]?\d{6,8}\b/g;
const PIN_IN_ADDRESS_REGEX = /\b([1-9]\d{5})\b/;

/**
 * Normalizes structured party address fields (`addressLine1`, `addressLine2`, `city`, `pincode`),
 * extracting any embedded Indian phone numbers from legacy free-text addresses with `phoneExtractedReview`.
 */
export function parseAndMigratePartyAddressContact(input: {
  address?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  phone?: string | null;
  email?: string | null;
}): {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  cleanAddress: string | null;
  phoneExtractedReview: boolean;
} {
  let workingAddress = input.address?.trim() || "";
  let extractedPhone: string | null = null;
  let phoneExtractedReview = false;

  const existingPhone = input.phone?.trim() || null;
  const phoneMatches = workingAddress.match(PHONE_IN_ADDRESS_REGEX);
  if (!existingPhone && phoneMatches && phoneMatches.length > 0) {
    extractedPhone = phoneMatches[0]!.trim();
    phoneExtractedReview = true;
    workingAddress = workingAddress
      .replace(PHONE_IN_ADDRESS_REGEX, "")
      .replace(/\b(?:ph|phone|mob|mobile|tel|contact)\s*[:.-]*\s*/gi, "")
      .replace(/[,;\s]+$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  let extractedPin: string | null = input.pincode?.trim() || null;
  if (!extractedPin && workingAddress) {
    const pinMatch = workingAddress.match(PIN_IN_ADDRESS_REGEX);
    if (pinMatch) {
      extractedPin = pinMatch[1]!;
    }
  }

  const line1 = input.addressLine1?.trim() || workingAddress || null;
  const line2 = input.addressLine2?.trim() || null;
  const city = input.city?.trim() || null;
  const parts = [line1, line2, city, extractedPin].filter(Boolean);
  const cleanAddress =
    parts.length > 0 ? parts.join(", ") : workingAddress || null;

  return {
    addressLine1: line1,
    addressLine2: line2,
    city,
    pincode: extractedPin,
    phone: existingPhone ?? extractedPhone,
    email: input.email?.trim() || null,
    cleanAddress,
    phoneExtractedReview,
  };
}
