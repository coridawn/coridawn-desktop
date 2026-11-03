export function isBillingEnabled(): boolean {
  const val =
    typeof process !== "undefined"
      ? (process.env.BILLING_ENABLED ?? process.env.NEXT_PUBLIC_BILLING_ENABLED)
      : undefined;
  if (val === "false" || val === "0") return false;
  return true;
}
