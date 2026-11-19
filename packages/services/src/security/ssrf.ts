import { URL } from "node:url";

const PRIVATE_IPV4_PATTERNS = [
  /^127\./, // 127.0.0.0/8 (Loopback)
  /^10\./, // 10.0.0.0/8 (Private)
  /^192\.168\./, // 192.168.0.0/16 (Private)
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./, // 172.16.0.0/12 (Private)
  /^169\.254\./, // 169.254.0.0/16 (Link-local / AWS metadata)
  /^0\./, // 0.0.0.0/8
];

const FORBIDDEN_HOSTNAMES = new Set([
  "localhost",
  "loopback",
  "metadata.google.internal",
  "169.254.169.254",
]);

/**
 * Validates that an outbound URL is safe from Server-Side Request Forgery (SSRF).
 * Blocks internal infrastructure, loopback addresses, cloud metadata endpoints, and non-HTTP protocols.
 */
export function isSsrfSafeUrl(rawUrl: string): {
  safe: boolean;
  reason?: string;
} {
  try {
    const parsed = new URL(rawUrl);

    // 1. Only allow HTTP and HTTPS protocols
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        safe: false,
        reason: `Forbidden protocol: '${parsed.protocol}'. Only http: and https: are permitted.`,
      };
    }

    const hostname = parsed.hostname.toLowerCase();
    const cleanHost = hostname.replace(/^\[|\]$/g, "");

    // 2. Reject forbidden hostnames
    if (
      FORBIDDEN_HOSTNAMES.has(cleanHost) ||
      cleanHost.endsWith(".local") ||
      cleanHost.endsWith(".internal")
    ) {
      return {
        safe: false,
        reason: `Target hostname '${hostname}' is an internal or cloud-metadata address.`,
      };
    }

    // 3. Reject private IPv4 ranges
    for (const pattern of PRIVATE_IPV4_PATTERNS) {
      if (pattern.test(cleanHost)) {
        return {
          safe: false,
          reason: `Target address '${hostname}' belongs to a reserved private network range.`,
        };
      }
    }

    // 4. Reject IPv6 loopback / unique local
    if (
      cleanHost === "::1" ||
      cleanHost === "::" ||
      cleanHost.startsWith("fe80:") ||
      cleanHost.startsWith("fc00:")
    ) {
      return {
        safe: false,
        reason: "IPv6 loopback and unique local addresses are prohibited.",
      };
    }

    return { safe: true };
  } catch {
    return { safe: false, reason: "Malformed URL syntax." };
  }
}
