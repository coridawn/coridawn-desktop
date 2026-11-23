/**
 * TallyPrime / Tally.ERP 9 Bridge Safety Guards & XML Utilities
 *
 * Enforces:
 * 1. XML 1.0 illegal control-character stripping before parsing Tally responses.
 * 2. Outbound write whitelist guard: no <TALLYREQUEST>Import / Create / Alter payload
 *    may target a real company; writes are strictly gated to companies prefixed `ISP_`.
 * 3. Per-endpoint circuit breaker (3 consecutive failures -> 30s cooldown).
 * 4. TallyPrime vs Tally.ERP 9 version detection from XML envelope / HTTP headers.
 */

import { cleanTallyXml } from "@indisoftpro/kernel";

const OUTBOUND_WRITE_TAG_RE =
  /<TALLYREQUEST>\s*(Import|Create|Alter|Delete)\s*<\/TALLYREQUEST>/i;
const ENVELOPE_COMPANY_RE = /<SVCURRENTCOMPANY>([\s\S]*?)<\/SVCURRENTCOMPANY>/i;

export function sanitizeTallyXml(rawXml: string): string {
  if (!rawXml) return "";
  return cleanTallyXml(rawXml);
}

export function detectTallyFlavor(
  xmlBody: string,
  serverHeader?: string | null,
): "TallyPrime" | "Tally.ERP 9" {
  const combined = `${xmlBody}\n${serverHeader ?? ""}`.toLowerCase();
  if (combined.includes("tallyprime") || combined.includes("tally prime")) {
    return "TallyPrime";
  }
  return "Tally.ERP 9";
}

export function assertTallyOutboundRequestSafe(
  xmlPayload: string,
  targetCompanyName?: string,
): void {
  const writeMatch = xmlPayload.match(OUTBOUND_WRITE_TAG_RE);
  if (!writeMatch) {
    return;
  }

  const envelopeCompany =
    xmlPayload.match(ENVELOPE_COMPANY_RE)?.[1]?.trim() ?? "";
  const effectiveCompany = (targetCompanyName ?? envelopeCompany).trim();

  if (!effectiveCompany.startsWith("ISP_")) {
    throw new Error(
      `Tally safety guard blocked outbound "${writeMatch[1]}" request: company "${effectiveCompany || "unspecified"}" does not carry the ISP_ sandbox prefix.`,
    );
  }
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  now?: () => number;
}

interface EndpointCircuitState {
  failures: number;
  openedUntil: number;
}

export class TallyCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly circuits = new Map<string, EndpointCircuitState>();

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? (() => Date.now());
  }

  assertClosed(endpointKey: string): void {
    const state = this.circuits.get(endpointKey);
    if (!state) return;
    const current = this.now();
    if (state.openedUntil > current) {
      const retryInSec = Math.max(
        1,
        Math.ceil((state.openedUntil - current) / 1000),
      );
      throw new Error(
        `Tally bridge circuit open for ${endpointKey} after repeated failures; retrying in ${retryInSec}s.`,
      );
    }
    if (state.openedUntil > 0 && state.openedUntil <= current) {
      this.circuits.set(endpointKey, { failures: 0, openedUntil: 0 });
    }
  }

  recordSuccess(endpointKey: string): void {
    this.circuits.delete(endpointKey);
  }

  recordFailure(endpointKey: string): void {
    const prev = this.circuits.get(endpointKey) ?? {
      failures: 0,
      openedUntil: 0,
    };
    const failures = prev.failures + 1;
    const openedUntil =
      failures >= this.failureThreshold ? this.now() + this.cooldownMs : 0;
    this.circuits.set(endpointKey, { failures, openedUntil });
  }

  getState(endpointKey: string): {
    failures: number;
    isOpen: boolean;
    openedUntil: number;
  } {
    const state = this.circuits.get(endpointKey) ?? {
      failures: 0,
      openedUntil: 0,
    };
    return {
      failures: state.failures,
      isOpen: state.openedUntil > this.now(),
      openedUntil: state.openedUntil,
    };
  }

  reset(endpointKey?: string): void {
    if (endpointKey) {
      this.circuits.delete(endpointKey);
    } else {
      this.circuits.clear();
    }
  }
}

export class TallySequentialQueue {
  private readonly throttleMs: number;
  private readonly chains = new Map<string, Promise<void>>();
  private readonly lastCompletedAt = new Map<string, number>();

  constructor(throttleMs = 200) {
    this.throttleMs = throttleMs;
  }

  async enqueue<T>(endpointKey: string, task: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(endpointKey) ?? Promise.resolve();
    let release!: () => void;
    const currentGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.chains.set(
      endpointKey,
      previous.then(() => currentGate),
    );

    await previous;
    try {
      const last = this.lastCompletedAt.get(endpointKey) ?? 0;
      const elapsed = Date.now() - last;
      if (last > 0 && elapsed < this.throttleMs) {
        await new Promise((r) => setTimeout(r, this.throttleMs - elapsed));
      }
      return await task();
    } finally {
      this.lastCompletedAt.set(endpointKey, Date.now());
      release();
    }
  }
}

