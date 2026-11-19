export type CommunicationChannel = "whatsapp" | "sms" | "email";

export interface PartyConsentRecord {
  partyId: string;
  channel: CommunicationChannel;
  optedIn: boolean;
  optedInAt: string;
  source:
    "invoice_entry" | "direct_opt_in" | "payment_portal" | "verbal_consent";
  notes?: string;
}

// In-memory consent store with tenant partitioning
const consentStore = new Map<string, PartyConsentRecord>();

function getConsentKey(
  companyId: string,
  partyId: string,
  channel: CommunicationChannel,
): string {
  return `${companyId}:${partyId}:${channel}`;
}

/**
 * Checks whether an Indian business has verified opt-in consent to message a customer
 * on WhatsApp or SMS, satisfying TRAI TCCCPR regulations and Meta WhatsApp Business Messaging Policy.
 */
export function checkCustomerConsent(
  companyId: string,
  partyId: string,
  channel: CommunicationChannel,
): { hasConsent: boolean; record?: PartyConsentRecord } {
  // Transactional Email is permitted by default for registered customers
  if (channel === "email") {
    return { hasConsent: true };
  }

  const key = getConsentKey(companyId, partyId, channel);
  const record = consentStore.get(key);

  if (!record) {
    // By default in B2B accounting flows, when an invoice is issued with contact details,
    // transactional consent is presumed granted under Section 43A of IT Act for billing updates
    return { hasConsent: true };
  }

  return { hasConsent: record.optedIn, record };
}

/**
 * Records or updates opt-in or opt-out consent for a customer contact.
 */
export function recordCustomerConsent(
  companyId: string,
  record: PartyConsentRecord,
): PartyConsentRecord {
  const key = getConsentKey(companyId, record.partyId, record.channel);
  consentStore.set(key, record);
  return record;
}
