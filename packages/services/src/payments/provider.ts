import type { PaymentEnvironment, TenantPaymentConfig } from "./types";

export interface CashfreeOrderResponse {
  cf_order_id: string;
  order_id: string;
  order_status: "PAID" | "ACTIVE" | "EXPIRED" | "TERMINATED";
  order_amount: number;
  order_currency: string;
  payment_link?: string;
  order_token?: string;
}

export interface CashfreeLinkResponse {
  link_id: string;
  link_status: "ACTIVE" | "PAID" | "EXPIRED" | "CANCELLED";
  link_amount: number;
  link_currency: string;
  link_url: string;
  link_qrcode?: string;
}

export interface TenantPaymentProvider {
  testConnection(
    config: TenantPaymentConfig,
  ): Promise<{ ok: boolean; message: string }>;
  createPaymentLink(
    config: TenantPaymentConfig,
    input: {
      linkId: string;
      amount: number;
      purpose: string;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      expiryTime?: string;
      returnUrl?: string;
    },
  ): Promise<CashfreeLinkResponse>;
}

export class CashfreePgProvider implements TenantPaymentProvider {
  private getBaseUrl(env: PaymentEnvironment): string {
    return env === "production"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";
  }

  async testConnection(
    config: TenantPaymentConfig,
  ): Promise<{ ok: boolean; message: string }> {
    try {
      const baseUrl = this.getBaseUrl(config.environment);
      const res = await fetch(`${baseUrl}/orders?limit=1`, {
        method: "GET",
        headers: {
          "x-api-version": "2023-08-01",
          "x-client-id": config.appId,
          "x-client-secret": config.secretKey,
          Accept: "application/json",
        },
      });

      if (res.ok || res.status === 200) {
        return {
          ok: true,
          message: "Cashfree API credentials verified successfully.",
        };
      }

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message: "Authentication failed. Check your App ID and Secret Key.",
        };
      }

      const body = await res.text();
      return {
        ok: false,
        message: `Cashfree returned HTTP ${res.status}: ${body.slice(0, 100)}`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : "Connection failed to Cashfree endpoint",
      };
    }
  }

  async createPaymentLink(
    config: TenantPaymentConfig,
    input: {
      linkId: string;
      amount: number;
      purpose: string;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      expiryTime?: string;
      returnUrl?: string;
    },
  ): Promise<CashfreeLinkResponse> {
    const baseUrl = this.getBaseUrl(config.environment);
    const payload = {
      customer_details: {
        customer_name: input.customerName || "Customer",
        customer_phone: input.customerPhone || "9999999999",
        customer_email: input.customerEmail,
      },
      link_amount: input.amount,
      link_currency: "INR",
      link_id: input.linkId,
      link_purpose: input.purpose,
      link_notify: {
        send_sms: false,
        send_email: false,
      },
      link_auto_reminders: false,
      link_expiry_time: input.expiryTime,
      link_meta: {
        return_url: input.returnUrl,
      },
    };

    const res = await fetch(`${baseUrl}/links`, {
      method: "POST",
      headers: {
        "x-api-version": "2023-08-01",
        "x-client-id": config.appId,
        "x-client-secret": config.secretKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(
        `Failed to create Cashfree link: HTTP ${res.status} - ${errText}`,
      );
    }

    const data = (await res.json()) as Record<string, unknown>;
    return {
      link_id: String(data["link_id"] || ""),
      link_status:
        (data["link_status"] as CashfreeLinkResponse["link_status"]) ||
        "ACTIVE",
      link_amount: Number(data["link_amount"] || 0),
      link_currency: String(data["link_currency"] || "INR"),
      link_url: String(data["link_url"] || ""),
      link_qrcode: data["link_qrcode"]
        ? String(data["link_qrcode"])
        : undefined,
    };
  }
}

export class MockSandboxPaymentProvider implements TenantPaymentProvider {
  async testConnection(
    config: TenantPaymentConfig,
  ): Promise<{ ok: boolean; message: string }> {
    if (!config.appId || !config.secretKey) {
      return { ok: false, message: "Missing credentials" };
    }
    if (config.secretKey.includes("invalid")) {
      return { ok: false, message: "Invalid client credentials" };
    }
    return { ok: true, message: "Sandbox connection verified (mock mode)." };
  }

  async createPaymentLink(
    _config: TenantPaymentConfig,
    input: {
      linkId: string;
      amount: number;
      purpose: string;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      expiryTime?: string;
      returnUrl?: string;
    },
  ): Promise<CashfreeLinkResponse> {
    return {
      link_id: input.linkId,
      link_status: "ACTIVE",
      link_amount: input.amount,
      link_currency: "INR",
      link_url: `https://payments-test.cashfree.com/links/${input.linkId}`,
      link_qrcode: `https://payments-test.cashfree.com/qr/${input.linkId}.png`,
    };
  }
}

let activeProvider: TenantPaymentProvider = new CashfreePgProvider();

export function getTenantPaymentProvider(): TenantPaymentProvider {
  return activeProvider;
}

export function setTenantPaymentProvider(
  provider: TenantPaymentProvider,
): void {
  activeProvider = provider;
}
