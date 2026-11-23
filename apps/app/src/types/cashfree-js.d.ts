declare module "@cashfreepayments/cashfree-js" {
  export interface CashfreeInitOptions {
    mode: "sandbox" | "production";
  }

  export interface CashfreeSubscriptionsCheckoutOptions {
    subsSessionId: string;
    redirectTarget?: "_self" | "_blank" | "_top" | "_modal";
  }

  export interface CashfreeCheckoutResult {
    error?: { message?: string };
    redirect?: boolean;
  }

  export interface CashfreeInstance {
    subscriptionsCheckout(
      options: CashfreeSubscriptionsCheckoutOptions,
    ): Promise<CashfreeCheckoutResult | void>;
  }

  export function load(
    options: CashfreeInitOptions,
  ): Promise<CashfreeInstance | null>;
}
