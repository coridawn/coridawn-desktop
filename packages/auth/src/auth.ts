import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createDb, schema } from "@indisoftpro/db";
import { authHooks } from "./hooks";
import { APP_URL, ACCOUNTS_URL } from "@indisoftpro/config/urls";
import { getAuthRuntimeConfig } from "./config";

const db = createDb();
const authRuntimeConfig = getAuthRuntimeConfig(
  process.env,
  APP_URL,
  ACCOUNTS_URL,
);

export const auth = betterAuth({
  secret: authRuntimeConfig.secret,
  baseURL: ACCOUNTS_URL,
  basePath: "/api/auth",
  trustedOrigins: [ACCOUNTS_URL, APP_URL],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.authAccount,
      verification: schema.verification,
      rateLimit: schema.rateLimit,
    },
  }),
  rateLimit: {
    storage: "database",
  },
  databaseHooks: authHooks,
  emailAndPassword: {
    enabled: false, // We use Google + email OTP only
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60 * 24 * 7, // 7 days
    },
    additionalFields: {
      activeCompanyId: {
        type: "string",
        required: false,
      },
    },
  },
  advanced: {
    cookiePrefix: "indisoftpro",
    useSecureCookies: authRuntimeConfig.useSecureCookies,
    crossSubDomainCookies: authRuntimeConfig.crossSubDomainCookies,
  },
});

export type Session = typeof auth.$Infer.Session;
