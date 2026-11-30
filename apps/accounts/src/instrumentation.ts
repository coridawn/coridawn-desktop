import {
  assertProductionEnv,
  formatSafeBootStatus,
} from "@indisoftpro/config/env";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (
    process.env.VERCEL_ENV === "production" ||
    process.env.PRODUCTION_ENV_GUARD === "1"
  ) {
    assertProductionEnv(process.env);
  }
  if (process.env.NODE_ENV === "production") {
    console.info(formatSafeBootStatus("accounts", process.env));
  }
}
