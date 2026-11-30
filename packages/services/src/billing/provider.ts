import crypto from "node:crypto";
import { getDefaultFromEmail, resolveUrls } from "@indisoftpro/config/urls";
import type { CheckoutSessionInput, CheckoutSessionOutput } from "./types";

export interface IBillingProvider {
  readonly mode: "mock" | "cashfree";
  createSubscription(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput>;
  getSubscription(subscriptionId: string): Promise<{
    status: string;
    currentPeriodEnd?: string;
  } | null>;
  cancelSubscription(subscriptionId: string): Promise<boolean>;
  manageSubscription?(
    subscriptionId: string,
    action: "PAUSE" | "ACTIVATE" | "CANCEL",
  ): Promise<{ ok: boolean; manageUrl?: string; status?: string }>;
  verifyWebhookSignature(
    timestamp: string,
    rawBody: string,
    signature: string,
  ): boolean;
}

export interface CashfreeBillingEnvConfig {
  mode: "mock" | "cashfree";
  env: "sandbox" | "production";
  appId: string;
  secretKey: string;
  webhookSecret: string;
  allowMock: boolean;
  appUrl: string;
}

let loggedLiveDevNotice = false;

export function resolveCashfreeBillingConfig(
  envMap: Record<string, string | undefined> = process.env,
): CashfreeBillingEnvConfig {
  const appId = (
    envMap.CASHFREE_SUBSCRIPTIONS_CLIENT_ID ||
    envMap.CASHFREE_CLIENT_ID ||
    envMap.CASHFREE_APP_ID ||
    ""
  ).trim();
  const secretKey = (
    envMap.CASHFREE_SUBSCRIPTIONS_CLIENT_SECRET ||
    envMap.CASHFREE_CLIENT_SECRET ||
    envMap.CASHFREE_SECRET_KEY ||
    ""
  ).trim();
  const webhookSecret = (
    envMap.CASHFREE_WEBHOOK_SECRET || secretKey
  ).trim();
  const rawEnv = (
    envMap.CASHFREE_SUBSCRIPTIONS_ENV ||
    envMap.CASHFREE_ENV ||
    (envMap.NODE_ENV === "production" ? "production" : "sandbox")
  )
    .trim()
    .toLowerCase();
  const env: "sandbox" | "production" =
    rawEnv === "production" ? "production" : "sandbox";
  const allowMock = envMap.CASHFREE_ALLOW_MOCK === "true";
  const explicitProvider = (envMap.BILLING_PROVIDER || "").trim().toLowerCase();
  const hasCreds = Boolean(appId && secretKey);
  const appUrl = resolveUrls(envMap).appUrl.replace(/\/+$/, "");

  if (explicitProvider === "mock") {
    return {
      mode: "mock",
      env,
      appId,
      secretKey,
      webhookSecret,
      allowMock: true,
      appUrl,
    };
  }

  if (hasCreds) {
    return {
      mode: "cashfree",
      env,
      appId,
      secretKey,
      webhookSecret,
      allowMock,
      appUrl,
    };
  }

  const explicitDisallowMock = envMap.CASHFREE_ALLOW_MOCK === "false";
  const explicitCashfree = explicitProvider === "cashfree";

  if (
    (envMap.NODE_ENV === "production" && !allowMock) ||
    explicitDisallowMock ||
    (explicitCashfree && !allowMock)
  ) {
    throw new Error(
      "Cashfree Subscriptions credentials missing (set CASHFREE_APP_ID + CASHFREE_SECRET_KEY or CASHFREE_ALLOW_MOCK=true).",
    );
  }

  return {
    mode: "mock",
    env,
    appId,
    secretKey,
    webhookSecret,
    allowMock: true,
    appUrl,
  };
}

export class MockBillingProvider implements IBillingProvider {
  readonly mode = "mock" as const;
  private secret = "mock_cashfree_secret_key_dev";

  async createSubscription(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput> {
    const mockSubId = `sub_mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const sep = input.returnUrl.includes("?") ? "&" : "?";
    return {
      ok: true,
      subscriptionId: mockSubId,
      authSessionId: `auth_${mockSubId}`,
      paymentUrl: `${input.returnUrl}${sep}subscription_id=${mockSubId}&status=SUCCESS`,
      providerMode: "mock",
      providerEnv: "sandbox",
      status: "active",
      message: `Mock authorization succeeded via ${input.paymentMethod.toUpperCase()}.`,
    };
  }

  async getSubscription(_subscriptionId: string) {
    return {
      status: "ACTIVE",
      currentPeriodEnd: new Date(
        Date.now() + 30 * 24 * 60 * 60 * 1000,
      ).toISOString(),
    };
  }

  async cancelSubscription(_subscriptionId: string) {
    return true;
  }

  async manageSubscription(
    _subscriptionId: string,
    action: "PAUSE" | "ACTIVATE" | "CANCEL",
  ) {
    return { ok: true, status: action };
  }

  verifyWebhookSignature(
    timestamp: string,
    rawBody: string,
    signature: string,
  ): boolean {
    const now = Math.floor(Date.now() / 1000);
    const ts = Number(timestamp);
    if (Number.isNaN(ts) || Math.abs(now - ts) > 300) {
      return false;
    }
    const secret =
      process.env.CASHFREE_WEBHOOK_SECRET ||
      process.env.CASHFREE_SECRET_KEY ||
      this.secret;
    const signatureData = timestamp + rawBody;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(signatureData)
      .digest("base64");
    try {
      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expected),
      );
    } catch {
      return false;
    }
  }

  generateTestSignature(timestamp: string, rawBody: string): string {
    const secret =
      process.env.CASHFREE_WEBHOOK_SECRET ||
      process.env.CASHFREE_SECRET_KEY ||
      this.secret;
    const signatureData = timestamp + rawBody;
    return crypto
      .createHmac("sha256", secret)
      .update(signatureData)
      .digest("base64");
  }
}

export function resolveCashfreePlanId(
  planName: string,
  interval: "monthly" | "yearly",
): string {
  const envKey = `CASHFREE_PLAN_${planName.toUpperCase()}_${interval.toUpperCase()}`;
  const override = process.env[envKey]?.trim();
  if (override) return override;
  return `plan_${planName.toLowerCase()}_${interval}`;
}

export class CashfreeBillingProvider implements IBillingProvider {
  readonly mode = "cashfree" as const;
  private env: "sandbox" | "production";
  private appId: string;
  private secretKey: string;
  private webhookSecret: string;
  private baseUrl: string;
  private appUrl: string;

  constructor(config?: CashfreeBillingEnvConfig) {
    const resolved = config ?? resolveCashfreeBillingConfig();
    this.env = resolved.env;
    this.appId = resolved.appId;
    this.secretKey = resolved.secretKey;
    this.webhookSecret = resolved.webhookSecret || resolved.secretKey;
    this.appUrl = resolved.appUrl;
    this.baseUrl =
      resolved.env === "production"
        ? "https://api.cashfree.com/pg"
        : "https://sandbox.cashfree.com/pg";
  }

  private resolveReturnUrl(returnUrl: string): string {
    if (/^https?:\/\//i.test(returnUrl)) return returnUrl;
    const path = returnUrl.startsWith("/") ? returnUrl : `/${returnUrl}`;
    return `${this.appUrl}${path}`;
  }

  async createSubscription(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput> {
    if (!this.appId || !this.secretKey) {
      throw new Error(
        "Missing CASHFREE_APP_ID or CASHFREE_SECRET_KEY env variables.",
      );
    }

    const paymentMethods =
      input.paymentMethod === "upi"
        ? ["upi"]
        : input.paymentMethod === "card"
          ? ["card"]
          : ["enach", "card", "upi"];

    const payload = {
      subscription_id: `sub_${input.companyId.slice(0, 8)}_${Date.now().toString(36)}`,
      customer_details: {
        customer_id: input.userId,
        customer_name: "Indisoftpro Workspace",
        customer_email: input.userEmail || getDefaultFromEmail(process.env, "billing"),
        customer_phone: input.userPhone || "9999999999",
      },
      plan_details: {
        plan_id: resolveCashfreePlanId(input.planName, input.interval),
      },
      authorization_details: {
        authorization_amount: 1,
        authorization_amount_refund: true,
        payment_methods: paymentMethods,
      },
      subscription_meta: {
        return_url: this.resolveReturnUrl(input.returnUrl),
        notification_channel: ["EMAIL", "SMS"],
      },
      subscription_tags: {
        company_id: input.companyId,
        plan_name: input.planName,
        interval: input.interval,
        use_promo: String(Boolean(input.usePromo)),
      },
      subscription_expiry_time: new Date(
        Date.now() + 365 * 24 * 60 * 60 * 1000,
      ).toISOString(),
    };

    const res = await fetch(`${this.baseUrl}/subscriptions`, {
      method: "POST",
      headers: {
        "x-client-id": this.appId,
        "x-client-secret": this.secretKey,
        "x-api-version": "2025-01-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(
        `Cashfree createSubscription failed (${res.status}): ${err}`,
      );
    }

    const data = (await res.json()) as {
      subscription_id: string;
      subscription_session_id?: string;
      authorization_details?: { payment_link?: string };
      subscription_payment_link?: string;
    };

    return {
      ok: true,
      subscriptionId: data.subscription_id,
      authSessionId: data.subscription_session_id,
      paymentUrl:
        data.authorization_details?.payment_link ??
        data.subscription_payment_link,
      providerMode: "cashfree",
      providerEnv: this.env,
      status: "trialing",
      message: "Cashfree AutoPay mandate session created.",
    };
  }

  async getSubscription(subscriptionId: string) {
    if (!this.appId || !this.secretKey) return null;
    const res = await fetch(
      `${this.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        headers: {
          "x-client-id": this.appId,
          "x-client-secret": this.secretKey,
          "x-api-version": "2025-01-01",
        },
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      subscription_status: string;
      current_cycle_end?: string;
    };
    return {
      status: data.subscription_status,
      currentPeriodEnd: data.current_cycle_end,
    };
  }

  async manageSubscription(
    subscriptionId: string,
    action: "PAUSE" | "ACTIVATE" | "CANCEL",
  ): Promise<{ ok: boolean; manageUrl?: string; status?: string }> {
    if (!this.appId || !this.secretKey) return { ok: false };
    const res = await fetch(
      `${this.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}/manage`,
      {
        method: "POST",
        headers: {
          "x-client-id": this.appId,
          "x-client-secret": this.secretKey,
          "x-api-version": "2025-01-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action }),
      },
    );
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      subscription_status?: string;
      manage_url?: string;
    };
    return {
      ok: true,
      manageUrl: data.manage_url,
      status: data.subscription_status,
    };
  }

  async cancelSubscription(subscriptionId: string): Promise<boolean> {
    const res = await this.manageSubscription(subscriptionId, "CANCEL");
    if (res.ok) return true;
    if (!this.appId || !this.secretKey) return false;
    const fallback = await fetch(
      `${this.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
      {
        method: "POST",
        headers: {
          "x-client-id": this.appId,
          "x-client-secret": this.secretKey,
          "x-api-version": "2025-01-01",
        },
      },
    );
    return fallback.ok;
  }

  verifyWebhookSignature(
    timestamp: string,
    rawBody: string,
    signature: string,
  ): boolean {
    if (!this.webhookSecret) return false;
    const now = Math.floor(Date.now() / 1000);
    const ts = Number(timestamp);
    if (Number.isNaN(ts) || Math.abs(now - ts) > 300) {
      return false;
    }
    const signatureData = timestamp + rawBody;
    const expected = crypto
      .createHmac("sha256", this.webhookSecret)
      .update(signatureData)
      .digest("base64");
    try {
      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expected),
      );
    } catch {
      return false;
    }
  }
}

export function getBillingProvider(): IBillingProvider {
  const config = resolveCashfreeBillingConfig();
  if (config.mode === "cashfree") {
    if (process.env.NODE_ENV !== "production" && !loggedLiveDevNotice) {
      loggedLiveDevNotice = true;
      console.info(
        `[billing] Cashfree Subscriptions active in ${process.env.NODE_ENV ?? "dev"} (${config.env})`,
      );
    }
    return new CashfreeBillingProvider(config);
  }
  return new MockBillingProvider();
}
