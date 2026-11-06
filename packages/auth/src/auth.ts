import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createDb, schema } from "@indisoftpro/db";
import { authHooks } from "./hooks";
import { APP_URL, ACCOUNTS_URL } from "@indisoftpro/config/urls";

const db = createDb();

export const auth = betterAuth({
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
    useSecureCookies:
      process.env.NODE_ENV === "production" && process.env.QA_MODE !== "1",
    crossSubDomainCookies: {
      enabled:
        process.env.NODE_ENV === "production" && process.env.QA_MODE !== "1",
      // In production, set to parent domain (e.g., "indisoftpro.com")
      // In development (localhost), cookies work across ports without domain setting
      ...(process.env.NODE_ENV === "production" &&
        process.env.QA_MODE !== "1" && {
          domain: process.env.COOKIE_DOMAIN,
        }),
    },
  },
});

export type Session = typeof auth.$Infer.Session;
