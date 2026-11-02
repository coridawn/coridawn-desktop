import type { Period, ReportScope } from "@indisoftpro/contracts";
import { hostedProvider, ruleProvider, type AiProvider } from "@indisoftpro/ai";
import {
  ask,
  createAiConfigStore,
  indiaCalendarDate,
  type AskResult,
} from "@indisoftpro/services/ai";
import type { Tenant } from "./tenant-context";

/** Indian financial year: 1 April to 31 March. */
export function currentFy(today = new Date()): Period {
  const year =
    today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  const iso = (value: Date) => value.toISOString().slice(0, 10);
  return {
    key: "this_fy",
    from: iso(new Date(year, 3, 1)),
    to: iso(new Date(year + 1, 2, 31)),
  };
}

export function scopeFor(
  tenant: Tenant,
  period: Period = currentFy(),
): ReportScope {
  return {
    companyId: tenant.companyId,
    userId: tenant.userId,
    period,
  };
}

/**
 * The hosted model stays off unless a key is configured for the server and the
 * company's owner has consented. Everything else is the no-model rules.
 */
export function assistantProvider(input: {
  hostedConsent: boolean;
  key?: string;
  model?: string;
}): AiProvider {
  if (!input.hostedConsent) return ruleProvider();
  const key = input.key;
  if (!key) return ruleProvider();
  return hostedProvider({
    apiKey: key,
    model: input.model ?? "gemini-2.0-flash",
  });
}

export async function askForTenant(
  tenant: Tenant,
  input: {
    question: string;
    scopeMode?: "company" | "all";
    today?: string;
  },
): Promise<AskResult> {
  const scope = scopeFor(tenant);
  const configStore = createAiConfigStore();
  const config = await configStore.get(scope);
  const key = process.env.GEMINI_API_KEY;
  let hostedConsent = false;
  let capped = false;

  if (config.hostedEnabled && config.consentAt && config.consentBy && key) {
    const reservation = await configStore.reserveHostedCall(
      scope,
      indiaCalendarDate(),
    );
    hostedConsent = reservation === "allowed";
    capped = reservation === "cap_exceeded";
  }

  const provider = assistantProvider({
    hostedConsent,
    key,
    model: process.env.GEMINI_MODEL,
  });

  const result = await ask({
    scope,
    userId: tenant.userId,
    question: input.question,
    scopeMode: input.scopeMode ?? "company",
    today: input.today,
    provider,
  });
  if (!capped) return result;

  return {
    ...result,
    envelope: {
      ...result.envelope,
      skeleton: `Hosted AI has reached this company's daily limit. It resets at midnight India Standard Time. ${result.envelope.skeleton}`,
    },
  };
}
