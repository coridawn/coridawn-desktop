export function isBillingEnabled(): boolean {
  const val =
    typeof process !== "undefined"
      ? (process.env.BILLING_ENABLED ?? process.env.NEXT_PUBLIC_BILLING_ENABLED)
      : undefined;
  return val === "true" || val === "1";
}
