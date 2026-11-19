import crypto from "node:crypto";
import type { CheckoutSessionInput, CheckoutSessionOutput } from "./types";

export interface IBillingProvider {
  createSubscription(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput>;
  getSubscription(subscriptionId: string): Promise<{
    status: string;
    currentPeriodEnd?: string;
  } | null>;
  cancelSubscription(subscriptionId: string): Promise<boolean>;
  verifyWebhookSignature(
    timestamp: string,
    rawBody: string,
    signature: string,
  ): boolean;
}

export class MockBillingProvider implements IBillingProvider {
  private secret = "mock_cashfree_secret_key_dev";

  async createSubscription(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput> {
    const mockSubId = `sub_mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    return {
      ok: true,
      subscriptionId: mockSubId,
      authSessionId: `auth_${mockSubId}`,
      paymentUrl: `${input.returnUrl}?subscription_id=${mockSubId}&status=SUCCESS`,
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

  verifyWebhookSignature(
    timestamp: string,
    rawBody: string,
    signature: string,
  ): boolean {
    const now = Math.floor(Date.now() / 1000);
    const ts = Number(timestamp);
    if (Number.isNaN(ts) || Math.abs(now - ts) > 300) {
      // 5-minute replay window check
      return false;
    }
    const signatureData = timestamp + rawBody;
    const expected = crypto
      .createHmac("sha256", process.env.CASHFREE_SECRET_KEY || this.secret)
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
    const signatureData = timestamp + rawBody;
    return crypto
      .createHmac("sha256", process.env.CASHFREE_SECRET_KEY || this.secret)
      .update(signatureData)
      .digest("base64");
  }
}

export class CashfreeBillingProvider implements IBillingProvider {
  private appId: string;
  private secretKey: string;
  private baseUrl: string;

  constructor() {
    this.appId = process.env.CASHFREE_APP_ID || "";
    this.secretKey = process.env.CASHFREE_SECRET_KEY || "";
    const env = process.env.CASHFREE_ENV || "sandbox";
    this.baseUrl =
      env === "production"
        ? "https://api.cashfree.com/pg"
        : "https://sandbox.cashfree.com/pg";
  }

  async createSubscription(
    input: CheckoutSessionInput,
  ): Promise<CheckoutSessionOutput> {
    if (!this.appId || !this.secretKey) {
      throw new Error(
        "Missing CASHFREE_APP_ID or CASHFREE_SECRET_KEY env variables.",
      );
    }

    const payload = {
      subscription_id: `sub_${input.companyId.slice(0, 8)}_${Date.now().toString(36)}`,
      customer_details: {
        customer_id: input.userId,
        customer_email: input.userEmail || "billing@indisoftpro.com",
        customer_phone: input.userPhone || "9999999999",
      },
      plan_details: {
        plan_id: `plan_${input.planName.toLowerCase()}_${input.interval}`,
      },
      authorization_details: {
        authorization_amount: 1,
        payment_methods: [input.paymentMethod],
      },
      subscription_expiry_time: new Date(
        Date.now() + 365 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      return_url: input.returnUrl,
    };

    const res = await fetch(`${this.baseUrl}/subscriptions`, {
      method: "POST",
      headers: {
        "x-client-id": this.appId,
        "x-client-secret": this.secretKey,
        "x-api-version": "2023-08-01",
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
    };

    return {
      ok: true,
      subscriptionId: data.subscription_id,
      authSessionId: data.subscription_session_id,
      paymentUrl: data.authorization_details?.payment_link,
      status: "trialing",
      message: "Cashfree authorization session created.",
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
          "x-api-version": "2023-08-01",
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

  async cancelSubscription(subscriptionId: string): Promise<boolean> {
    if (!this.appId || !this.secretKey) return false;
    const res = await fetch(
      `${this.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
      {
        method: "POST",
        headers: {
          "x-client-id": this.appId,
          "x-client-secret": this.secretKey,
          "x-api-version": "2023-08-01",
        },
      },
    );
    return res.ok;
  }

  verifyWebhookSignature(
    timestamp: string,
    rawBody: string,
    signature: string,
  ): boolean {
    if (!this.secretKey) return false;
    const now = Math.floor(Date.now() / 1000);
    const ts = Number(timestamp);
    if (Number.isNaN(ts) || Math.abs(now - ts) > 300) {
      return false;
    }
    const signatureData = timestamp + rawBody;
    const expected = crypto
      .createHmac("sha256", this.secretKey)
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
  const provider = process.env.BILLING_PROVIDER || "mock";
  if (
    provider === "cashfree" &&
    process.env.CASHFREE_APP_ID &&
    process.env.CASHFREE_SECRET_KEY
  ) {
    return new CashfreeBillingProvider();
  }
  return new MockBillingProvider();
}
