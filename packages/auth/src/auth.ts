import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createDb, schema } from "@indisoftpro/db";
import { authHooks } from "./hooks";
import { APP_URL, ACCOUNTS_URL } from "@indisoftpro/config/urls";
import { getAuthRuntimeConfig, getTrustedAuthOrigins } from "./config";

const db = createDb();

function createAuthInstance() {
  const authRuntimeConfig = getAuthRuntimeConfig(
    process.env,
    APP_URL,
    ACCOUNTS_URL,
  );

  return betterAuth({
    secret: authRuntimeConfig.secret,
    baseURL: ACCOUNTS_URL,
    basePath: "/api/auth",
    trustedOrigins: getTrustedAuthOrigins(process.env),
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
        enabled: false,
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
}

type AuthInstance = ReturnType<typeof createAuthInstance>;
let cachedAuth: AuthInstance | undefined;

/** Returns the singleton Better Auth instance, initializing lazily on first runtime call. */
export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createAuthInstance();
  }
  return cachedAuth;
}

export const auth: AuthInstance = new Proxy({} as AuthInstance, {
  get(_target, prop) {
    if (prop === "then") return undefined;
    const real = getAuth() as unknown as Record<PropertyKey, unknown>;
    const val = Reflect.get(real, prop, real);
    return typeof val === "function" ? val.bind(real) : val;
  },
  has(_target, prop) {
    return Reflect.has(getAuth() as unknown as object, prop);
  },
});

export type Session = AuthInstance["$Infer"]["Session"];
